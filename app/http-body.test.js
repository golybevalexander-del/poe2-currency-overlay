'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { readBody } = require('./http-body');

test('response limits count received bytes, preserve UTF-8 chunks and abort oversized bodies', async () => {
  const response = new EventEmitter();
  response.headers = {};
  const bytes = Buffer.from('\u00e9');
  const body = readBody(response, 2, () => assert.fail('unexpected abort'), 'Sample');
  response.emit('data', bytes.subarray(0, 1));
  response.emit('data', bytes.subarray(1));
  response.emit('end');
  response.emit('close');
  assert.equal(await body, '\u00e9');
  for (const headers of [{}, { 'content-length': '1' }, { 'content-length': '3' }]) {
    const stream = new EventEmitter();
    stream.headers = headers;
    let aborted = 0;
    const result = readBody(stream, 2, () => { aborted++; }, 'Sample');
    stream.emit('data', Buffer.from('abc'));
    stream.emit('end');
    await assert.rejects(result, /exceeds 2 bytes/);
    assert.equal(aborted, 1);
  }
});

test('interrupted response bodies reject instead of resolving partial JSON', async () => {
  for (const event of ['aborted', 'close', 'error']) {
    const response = new EventEmitter();
    let aborted = false;
    const result = readBody(response, 10, () => { aborted = true; }, 'Sample');
    response.emit('data', Buffer.from('{'));
    response.emit(event, new Error('interrupted'));
    await assert.rejects(result, /interrupted/);
    assert.equal(aborted, true);
  }
});

function loadClient(file, replacements) {
  const filename = path.join(__dirname, '..', file);
  const localRequire = createRequire(filename);
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    require: (name) => Object.hasOwn(replacements, name) ? replacements[name] : localRequire(name),
    module, exports: module.exports, __dirname: path.dirname(filename), Buffer, setTimeout, clearTimeout,
  });
  return module.exports;
}

test('Currency Exchange client rejects an oversized hourly response before parsing', async () => {
  const requests = [];
  const client = loadClient('cx-feed.js', {
    https: {
      get: (_options, callback) => {
        const request = new EventEmitter();
        request.destroy = () => { request.destroyed = true; };
        requests.push(request);
        queueMicrotask(() => {
          const response = new EventEmitter();
          response.statusCode = 200;
          response.headers = { 'content-length': String(64 * 1024 * 1024 + 1) };
          callback(response);
          if (!request.destroyed) {
            response.emit('data', Buffer.from('{"markets":[]}'));
            response.emit('end');
          }
        });
        return request;
      },
    },
  });
  await assert.rejects(client.getCxPairMap('Standard'), /Currency Exchange response exceeds/);
  assert.equal(requests.length, 3);
  assert.ok(requests.every((request) => request.destroyed));
});

test('Trade API client aborts an oversized response and surfaces the limit error', async () => {
  const requests = [];
  const client = loadClient('trade2.js', {
    electron: {
      net: {
        request: () => {
          const request = new EventEmitter();
          request.setHeader = () => {};
          request.write = () => {};
          request.abort = () => { request.aborted = true; };
          request.end = () => queueMicrotask(() => {
            const response = new EventEmitter();
            response.statusCode = 200;
            response.headers = { 'content-length': String(8 * 1024 * 1024 + 1) };
            request.emit('response', response);
            if (!request.aborted) {
              response.emit('data', Buffer.from('{"result":[]}'));
              response.emit('end');
            }
          });
          requests.push(request);
          return request;
        },
      },
    },
  });
  await assert.rejects(client.leagues(), /Trade API response exceeds/);
  assert.ok(requests.every((request) => request.aborted));
});
