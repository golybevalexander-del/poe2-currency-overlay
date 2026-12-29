# poe2-overlay-api (Cloudflare Worker)

Edge proxy for the POE2 Currency Overlay. Serves cached currency-exchange data so
that every overlay user hits the edge cache, not the upstream API.

## Endpoints

| Route | Description |
|---|---|
| `GET /v1/leagues` | League list |
| `GET /v1/snapshot?league=<name>` | Currency-exchange pair snapshot |
| `GET /v1/health` | Shows which upstream is active (`ggg` or `poe2scout`) |
| `POST /v1/stash-sample` | Optional PNG sample and diagnostics submission |
| `GET /v1/stash-sample/list` | Private sample listing; requires `SAMPLE_ADMIN_KEY` |
| `POST /v1/stash-sample/control` | Close/reopen submissions; bearer admin credential required |

## Credential handling

- The confidential GGG OAuth client credential is stored **only** in Cloudflare's
  encrypted secret store (`wrangler secret put GGG_CLIENT_ID` / `GGG_CLIENT_SECRET`).
- It is never committed, never logged, and never sent to overlay clients.
- Clients receive only cached JSON price data; there is nothing sensitive to leak.
- Until GGG grants credentials, the worker automatically serves the poe2scout
  public API instead - same response shapes, zero client changes needed later.

## Load profile

Responses are edge-cached for 10 minutes per league. Upstream sees at most
**1 request per league per 10 minutes** (plus rare token refreshes), independent of
how many overlay users exist within each edge cache location. Snapshot cache keys
contain only the route, validated league, and selected upstream (`ggg` or
`poe2scout`); ignored query parameters cannot create extra cache entries.

## Sample upload coordination

`SAMPLE_COORDINATOR` is a SQLite-backed Durable Object binding, exported as
`SampleCoordinator`. Every upload and control request uses the same object name,
`global`. Do not shard this object: it is the serialization boundary for the
global budget and administrative closure.

The object persists global daily and per-submitter fixed seven-day counters in
one atomic record, reserving both before either R2 write. Limits remain 200 samples
per UTC day and 12 per submitter per seven-day bucket. Invalid bodies do not consume
quota. An R2 error or interrupted upload after reservation conservatively consumes
the reservation, because a write may already have succeeded. Neither raw IPs nor
admin credentials are forwarded to or stored in the object; submitters retain the
existing truncated IP-hash identifier. The submitter map resets at the next
seven-day bucket when another valid upload is processed.

Uploads stream through a byte counter before multipart parsing, regardless of
`Content-Length`. The entire multipart body is capped at 24 MiB + 64 KiB, images at
24 MiB, and text metadata at 8192 UTF-8 bytes. PNG signature checks occur before
reading the bounded image into the R2 buffer. These checks do not decode images.
Use platform request/rate limits as additional ingress protection; the coordinator
deliberately processes one upload at a time.

Control requests require `Authorization: Bearer <SAMPLE_ADMIN_KEY>` and a JSON body
`{"disabled":true}` to close or `{"disabled":false}` to reopen. A successful close
response is sent only after earlier image/metadata writes have settled and the
closed flag is durably stored. Subsequent uploads cannot write until reopened.
It can therefore take as long as an in-progress upload to acknowledge closure.
Closing does not delete previously stored samples.

### Setup and migration (operator action required)

No deployment or resource provisioning is performed by the local tests.

1. Keep submissions unavailable at ingress during cutover and drain requests to
   the old Worker before switching versions. Old versions using KV do not
   participate in the new serialization boundary.
2. Deploy the R2 binding, `SAMPLE_COORDINATOR` binding, and
   `sample-coordinator-v1` SQLite class migration from `wrangler.toml`, using an
   account/plan that supports Durable Objects. Configure `SAMPLE_ADMIN_KEY` as a
   Worker secret. Retain the same object namespace and name on future releases.
3. New objects start **closed**. Existing KV counters and the KV `disabled` flag
   are not imported or consulted. To avoid granting a fresh allowance in an old
   quota window, leave the new coordinator closed until the previous fixed
   seven-day bucket has ended (this also spans the previous daily window), or
   arrange a separately reviewed counter migration before reopening.
4. Reopen through the authenticated control endpoint only when the old version
   has drained and the quota cutover is safe; then restore ingress. The previous
   KV kill-switch commands no longer control this version. Remove the obsolete
   KV namespace only after retiring all versions that use it.

Missing bindings, coordinator/storage errors, or an unset closed-state record
return an explicit 503 and do not fall back to uncoordinated writes. Never reopen
by reverting to the old KV implementation while uploads are active.

## Local checks

With Node.js 24, run from the repository root:

```powershell
node --test backend\test\backend.test.mjs
```

Tests use in-memory storage, dummy byte arrays, and mocked upstream fetches. They
do not contact Cloudflare, submit screenshots, or exercise production endpoints.

## Deploy

```bash
cd backend
npx wrangler login
npx wrangler deploy
# when GGG credentials arrive:
npx wrangler secret put GGG_CLIENT_ID
npx wrangler secret put GGG_CLIENT_SECRET
```
