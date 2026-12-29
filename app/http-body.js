'use strict';

function readBody(response, maxBytes, abort, label) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let finished = false;
    const fail = (error) => {
      if (finished) return;
      finished = true;
      reject(error);
      abort();
    };
    const oversized = () => fail(new Error(`${label} response exceeds ${maxBytes} bytes`));
    response.on('error', fail);
    response.on('aborted', () => fail(new Error(`${label} response was interrupted`)));
    response.on('close', () => {
      if (!finished) fail(new Error(`${label} response was interrupted`));
    });
    response.on('data', (chunk) => {
      if (finished) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > maxBytes) { oversized(); return; }
      chunks.push(buffer);
    });
    response.on('end', () => {
      if (finished) return;
      finished = true;
      resolve(Buffer.concat(chunks, size).toString('utf8'));
    });
    const length = response.headers?.['content-length'];
    const declared = Array.isArray(length) ? length[0] : length;
    if (declared != null && /^\d+$/.test(String(declared)) && Number(declared) > maxBytes) oversized();
  });
}

module.exports = { readBody };
