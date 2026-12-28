const IMAGE_MAX_BYTES = 24 * 1024 * 1024;
const BODY_MAX_BYTES = IMAGE_MAX_BYTES + 64 * 1024;
const META_MAX_BYTES = 8192;
const PER_SUBMITTER = 12;
const GLOBAL_PER_DAY = 200;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function reply(obj, status = 200) {
  return Response.json(obj, { status, headers: {
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
  } });
}

export async function forwardSampleRequest(request, env, control = false) {
  if (!env.SAMPLE_COORDINATOR || !env.STASH_SAMPLES) {
    return reply({ error: 'submissions unavailable: storage or coordinator not configured' }, 503);
  }
  try {
    const headers = new Headers();
    for (const name of ['content-type', 'content-length']) {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name));
    }
    if (!control) {
      const ip = request.headers.get('cf-connecting-ip') || 'unknown';
      const digest = await crypto.subtle.digest('SHA-256',
        new TextEncoder().encode(`poe2-stash-sample:${ip}`));
      headers.set('x-submitter', [...new Uint8Array(digest).slice(0, 8)]
        .map((b) => b.toString(16).padStart(2, '0')).join(''));
    }
    const stub = env.SAMPLE_COORDINATOR.get(env.SAMPLE_COORDINATOR.idFromName('global'));
    return await stub.fetch(new Request(`https://samples.internal/${control ? 'control' : 'upload'}`, {
      method: 'POST', headers, body: request.body, duplex: 'half',
    }));
  } catch (error) {
    console.error('Sample coordinator unavailable', error);
    return reply({ error: 'submissions unavailable' }, 503);
  }
}

async function boundedBody(request, limit) {
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) {
    await request.body?.cancel();
    return null;
  }
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function currentQuota(saved) {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const week = Math.floor(now / 604800000);
  return {
    day, week,
    total: saved?.day === day ? saved.total : 0,
    submitters: saved?.week === week ? saved.submitters : {},
  };
}

function quotaError(quota, submitter) {
  if (quota.total >= GLOBAL_PER_DAY) {
    return reply({ error: 'daily limit reached, try tomorrow' }, 429);
  }
  if ((quota.submitters[submitter] || 0) >= PER_SUBMITTER) {
    return reply({ error: `that is all ${PER_SUBMITTER} for this week - thank you` }, 429);
  }
  return null;
}

export class SampleCoordinator {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.queue = Promise.resolve();
  }

  fetch(request) {
    // Keep authorization, reservations, both R2 writes, and close acknowledgments in
    // one queue: Durable Object events otherwise interleave at asynchronous I/O.
    const response = this.queue.then(() => this.handle(request)).catch((error) => {
      console.error('Sample operation failed', error);
      return reply({ error: 'submissions unavailable' }, 503);
    });
    this.queue = response.then(() => undefined);
    return response;
  }

  async handle(request) {
    const path = new URL(request.url).pathname;
    if (request.method !== 'POST') return reply({ error: 'POST only' }, 405);
    if (path === '/control') {
      const bytes = await boundedBody(request, 1024);
      if (!bytes) return reply({ error: 'too large' }, 413);
      let config;
      try { config = JSON.parse(new TextDecoder().decode(bytes)); }
      catch { return reply({ error: 'expected JSON disabled boolean' }, 400); }
      if (!config || typeof config.disabled !== 'boolean') {
        return reply({ error: 'expected JSON disabled boolean' }, 400);
      }
      await this.storage.put('disabled', config.disabled);
      return reply({ ok: true, disabled: config.disabled });
    }
    if (path !== '/upload') return reply({ error: 'not found' }, 404);
    if (await this.storage.get('disabled') !== false) {
      return reply({ error: 'submissions closed' }, 503);
    }
    if (!this.env.STASH_SAMPLES) return reply({ error: 'sample storage not configured' }, 503);
    const submitter = request.headers.get('x-submitter') || '';
    if (!/^[a-f0-9]{16}$/.test(submitter)) return reply({ error: 'invalid submitter' }, 400);
    const quota = currentQuota(await this.storage.get('quota'));
    const denied = quotaError(quota, submitter);
    if (denied) return denied;

    const bytes = await boundedBody(request, BODY_MAX_BYTES);
    if (!bytes) return reply({ error: 'too large' }, 413);
    let form;
    try {
      form = await new Response(bytes, {
        headers: { 'content-type': request.headers.get('content-type') || '' },
      }).formData();
    } catch { return reply({ error: 'expected multipart/form-data' }, 400); }
    const file = form.get('image');
    if (!file || typeof file === 'string') return reply({ error: 'image field required' }, 400);
    if (!file.size) return reply({ error: 'empty image' }, 400);
    if (file.size > IMAGE_MAX_BYTES) return reply({ error: 'too large' }, 413);
    const signature = new Uint8Array(await file.slice(0, PNG_MAGIC.length).arrayBuffer());
    if (!PNG_MAGIC.every((byte, i) => signature[i] === byte)) {
      return reply({ error: 'png only' }, 415);
    }
    const meta = form.get('meta') || '';
    if (typeof meta !== 'string' || new TextEncoder().encode(meta).byteLength > META_MAX_BYTES) {
      return reply({ error: 'metadata must be text of at most 8192 bytes' }, 400);
    }
    const kind = ['stash', 'reprice'].includes(form.get('kind')) ? form.get('kind') : 'stash';

    // Re-evaluate the clock after reading the body, then persist BOTH reservations in
    // one atomic record before R2. Never refund uncertain writes after storage errors.
    const reserved = currentQuota(await this.storage.get('quota'));
    const limit = quotaError(reserved, submitter);
    if (limit) return limit;
    reserved.total++;
    reserved.submitters[submitter] = (reserved.submitters[submitter] || 0) + 1;
    await this.storage.put('quota', reserved);

    const id = crypto.randomUUID();
    const key = `${kind}/${reserved.day}/${id}`;
    await this.env.STASH_SAMPLES.put(`${key}.png`, await file.arrayBuffer(),
      { httpMetadata: { contentType: 'image/png' } });
    if (meta) {
      await this.env.STASH_SAMPLES.put(`${key}.json`, meta,
        { httpMetadata: { contentType: 'application/json' } });
    }
    return reply({ ok: true, id });
  }
}
