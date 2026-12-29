import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../src/index.js';
import { SampleCoordinator } from '../src/samples.js';

const origin = 'https://worker.test';
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function fixture({ disabled = false, put, failStorage = false } = {}) {
  const records = new Map([['disabled', disabled]]);
  const writes = [];
  const storage = {
    async get(key) {
      await Promise.resolve();
      if (failStorage) throw new Error('test storage failure');
      return structuredClone(records.get(key));
    },
    async put(key, value) {
      await Promise.resolve();
      if (failStorage) throw new Error('test storage failure');
      records.set(key, structuredClone(value));
    },
  };
  const env = {
    SAMPLE_ADMIN_KEY: 'test-admin',
    STASH_SAMPLES: {
      async put(...args) {
        if (put) await put(...args);
        writes.push(args);
      },
    },
  };
  let coordinator = new SampleCoordinator({ storage }, env);
  const forwarded = [];
  env.SAMPLE_COORDINATOR = {
    idFromName(name) { assert.equal(name, 'global'); return name; },
    get() {
      return { fetch(request) {
        forwarded.push(request);
        return coordinator.fetch(request);
      } };
    },
  };
  return { env, records, writes, forwarded, storage,
    restart() { coordinator = new SampleCoordinator({ storage }, env); } };
}

function upload({ ip = '192.0.2.1', meta = '{"dummy":true}', image = png, kind = 'stash' } = {}) {
  const form = new FormData();
  form.set('image', new Blob([image], { type: 'image/png' }), 'dummy.png');
  if (meta !== undefined) form.set('meta', meta);
  form.set('kind', kind);
  return new Request(`${origin}/v1/stash-sample`, {
    method: 'POST', headers: { 'cf-connecting-ip': ip }, body: form,
  });
}

function control(disabled, key = 'test-admin') {
  return new Request(`${origin}/v1/stash-sample/control`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ disabled }),
  });
}

function streamedUpload(lengthHeader) {
  let chunks = 0;
  let cancelled = false;
  const headers = { 'content-type': 'multipart/form-data; boundary=dummy' };
  if (lengthHeader !== undefined) headers['content-length'] = lengthHeader;
  const request = new Request(`${origin}/v1/stash-sample`, {
    method: 'POST', headers, duplex: 'half',
    body: new ReadableStream({
      pull(controller) {
        chunks++;
        if (chunks <= 30) controller.enqueue(new Uint8Array(1024 * 1024));
        else controller.close();
      },
      cancel() { cancelled = true; },
    }),
  });
  return { request, cancelled: () => cancelled, chunks: () => chunks };
}

test('snapshot cache ignores irrelevant parameters but separates league and upstream', async (t) => {
  const keys = [];
  const upstreams = [];
  const stored = new Map();
  const pending = [];
  t.mock.method(globalThis, 'fetch', async (input) => {
    upstreams.push(String(input));
    if (String(input).endsWith('/oauth/token')) {
      return Response.json({ access_token: 'dummy-token', expires_in: 3600 });
    }
    return Response.json({ dummy: true });
  });
  const previousCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  t.after(() => {
    if (previousCaches) Object.defineProperty(globalThis, 'caches', previousCaches);
    else delete globalThis.caches;
  });
  globalThis.caches = { default: {
    async match(key) { keys.push(key.url); return stored.get(key.url)?.clone(); },
    async put(key, response) { stored.set(key.url, response); },
  } };
  const get = async (path, env = {}) => {
    const response = await worker.fetch(new Request(`${origin}${path}`), env, {
      waitUntil(promise) { pending.push(promise); },
    });
    await Promise.all(pending);
    return response;
  };
  assert.equal((await get('/v1/snapshot?league=Test%20League&noise=1')).status, 200);
  assert.equal((await get('/v1/snapshot?noise=2&league=Test+League&source=ggg')).status, 200);
  assert.equal(keys[0], keys[1]);
  assert.equal(upstreams.length, 1);
  await get('/v1/snapshot?league=Other');
  assert.notEqual(keys[0], keys[2]);
  await get('/v1/snapshot?league=Test%20League', {
    GGG_CLIENT_ID: 'dummy-client', GGG_CLIENT_SECRET: 'dummy-secret',
  });
  assert.notEqual(keys[0], keys[3]);
  const before = keys.length;
  for (const suffix of ['', '?league=', '?league=+++', '?league=A&league=B', '?league=%00',
    `?league=${'a'.repeat(129)}`]) {
    assert.equal((await get(`/v1/snapshot${suffix}`)).status, 400);
  }
  assert.equal(keys.length, before, 'invalid leagues must not hit cache');
});

test('concurrent uploads reserve both allowances atomically and retain them across restart', async () => {
  const f = fixture();
  const responses = await Promise.all(Array.from({ length: 25 }, () =>
    worker.fetch(upload(), f.env)));
  assert.equal(responses.filter((r) => r.status === 200).length, 12);
  assert.equal(responses.filter((r) => r.status === 429).length, 13);
  assert.equal(f.writes.filter(([key]) => key.endsWith('.png')).length, 12);
  assert.equal(f.records.get('quota').total, 12);
  assert.deepEqual(Object.values(f.records.get('quota').submitters), [12]);
  f.restart();
  assert.equal((await worker.fetch(upload(), f.env)).status, 429);
  for (const request of f.forwarded) {
    assert.equal(request.headers.has('cf-connecting-ip'), false);
    assert.match(request.headers.get('x-submitter'), /^[a-f0-9]{16}$/);
  }
  assert.equal(JSON.stringify([...f.records]).includes('192.0.2.1'), false);
});

test('concurrent distinct submitters cannot exceed the global daily limit', async () => {
  const f = fixture();
  const responses = await Promise.all(Array.from({ length: 215 }, (_, i) =>
    worker.fetch(upload({ ip: `192.0.2.${i}` }), f.env)));
  assert.equal(responses.filter((r) => r.status === 200).length, 200);
  assert.equal(responses.filter((r) => r.status === 429).length, 15);
  assert.equal(f.writes.filter(([key]) => key.endsWith('.png')).length, 200);
  assert.equal(f.records.get('quota').total, 200);
});

test('daily rollover retains the weekly allowance; weekly rollover releases it', async (t) => {
  const f = fixture();
  const now = 604800000 * 2900 + 86400000 * 2;
  t.mock.method(Date, 'now', () => now);
  assert.equal((await worker.fetch(upload(), f.env)).status, 200);
  const saved = f.records.get('quota');
  const submitter = Object.keys(saved.submitters)[0];
  f.records.set('quota', {
    ...saved, day: 'old-day', total: 200, submitters: { [submitter]: 12 },
  });
  assert.equal((await worker.fetch(upload(), f.env)).status, 429);
  f.records.set('quota', {
    ...saved, day: 'old-day', week: saved.week - 1, total: 200,
    submitters: { [submitter]: 12 },
  });
  assert.equal((await worker.fetch(upload(), f.env)).status, 200);
  assert.equal(f.records.get('quota').total, 1);
  assert.deepEqual(Object.values(f.records.get('quota').submitters), [1]);
});

test('closure waits for image and metadata writes, then prevents later writes', async () => {
  const imageStarted = deferred();
  const allowImage = deferred();
  const metadataStarted = deferred();
  const allowMetadata = deferred();
  const f = fixture({ put: async (key) => {
    if (key.endsWith('.png')) {
      imageStarted.resolve();
      await allowImage.promise;
    } else {
      metadataStarted.resolve();
      await allowMetadata.promise;
    }
  } });
  const uploading = worker.fetch(upload(), f.env);
  await imageStarted.promise;
  let acknowledged = false;
  const closing = worker.fetch(control(true), f.env).then((response) => {
    acknowledged = true;
    return response;
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(acknowledged, false);
  allowImage.resolve();
  await metadataStarted.promise;
  assert.equal(acknowledged, false);
  allowMetadata.resolve();
  assert.equal((await uploading).status, 200);
  assert.equal((await closing).status, 200);
  assert.equal(f.writes.length, 2);
  assert.equal((await worker.fetch(upload(), f.env)).status, 503);
  f.restart();
  assert.equal((await worker.fetch(upload(), f.env)).status, 503);
  assert.equal(f.writes.length, 2);
});

test('new objects start closed and only authenticated control can reopen', async () => {
  const f = fixture({ disabled: undefined });
  f.records.delete('disabled');
  assert.equal((await worker.fetch(upload(), f.env)).status, 503);
  assert.equal((await worker.fetch(control(false, 'wrong'), f.env)).status, 401);
  assert.equal((await worker.fetch(upload(), f.env)).status, 503);
  assert.equal((await worker.fetch(control(false), f.env)).status, 200);
  assert.equal((await worker.fetch(upload({ kind: 'reprice' }), f.env)).status, 200);
  assert.match(f.writes[0][0], /^reprice\//);
});

test('body limit counts streamed bytes without trusting Content-Length or parsing multipart', async (t) => {
  t.mock.method(Response.prototype, 'formData', () => {
    assert.fail('oversized streams must be rejected before multipart parsing');
  });
  for (const declared of [undefined, '1', String(100 * 1024 * 1024)]) {
    const f = fixture();
    const stream = streamedUpload(declared);
    assert.equal((await worker.fetch(stream.request, f.env)).status, 413);
    assert.equal(stream.cancelled(), true);
    assert.ok(stream.chunks() < 30, 'stop reading as soon as limit is exceeded');
    assert.equal(f.writes.length, 0);
    assert.equal(f.records.has('quota'), false);
  }
});

test('bounded image and metadata validation happens before reservations or writes', async () => {
  const f = fixture();
  for (const [options, status] of [
    [{ image: new Uint8Array() }, 400],
    [{ image: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) }, 415],
    [{ image: new Uint8Array(24 * 1024 * 1024 + 1) }, 413],
    [{ meta: 'a'.repeat(8193) }, 400],
    [{ meta: '\u00e9'.repeat(4097) }, 400],
    [{ meta: new Blob(['dummy']) }, 400],
  ]) {
    assert.equal((await worker.fetch(upload(options), f.env)).status, status);
  }
  assert.equal(f.writes.length, 0);
  assert.equal(f.records.has('quota'), false);
  assert.equal((await worker.fetch(upload({ meta: 'a'.repeat(8192) }), f.env)).status, 200);
});

test('missing bindings and storage failures fail closed; uncertain R2 writes keep reservation', async (t) => {
  t.mock.method(console, 'error', () => {});
  const f = fixture();
  assert.equal((await worker.fetch(upload(), {})).status, 503);
  const unavailable = fixture({ failStorage: true });
  assert.equal((await worker.fetch(upload(), unavailable.env)).status, 503);
  assert.equal(unavailable.writes.length, 0);
  const failedR2 = fixture({ put: async () => { throw new Error('test R2 failure'); } });
  assert.equal((await worker.fetch(upload(), failedR2.env)).status, 503);
  assert.equal(failedR2.records.get('quota').total, 1);
  assert.deepEqual(Object.values(failedR2.records.get('quota').submitters), [1]);
  assert.equal((await worker.fetch(control(true), failedR2.env)).status, 200);
  assert.equal((await worker.fetch(upload(), failedR2.env)).status, 503);
  assert.equal(f.writes.length, 0);
});

test('a failed reservation cannot write R2; metadata failure cannot refund an image', async (t) => {
  t.mock.method(console, 'error', () => {});
  const f = fixture();
  const put = f.storage.put;
  f.storage.put = async (key, value) => {
    if (key === 'quota') throw new Error('test reservation failure');
    return put(key, value);
  };
  assert.equal((await worker.fetch(upload(), f.env)).status, 503);
  assert.equal(f.writes.length, 0);
  const partial = fixture({ put: async (key) => {
    if (key.endsWith('.json')) throw new Error('test metadata failure');
  } });
  assert.equal((await worker.fetch(upload(), partial.env)).status, 503);
  assert.equal(partial.writes.length, 1);
  assert.equal(partial.records.get('quota').total, 1);
  assert.equal((await worker.fetch(control(true), partial.env)).status, 200);
  assert.equal((await worker.fetch(upload(), partial.env)).status, 503);
  assert.equal(partial.writes.length, 1);
});
