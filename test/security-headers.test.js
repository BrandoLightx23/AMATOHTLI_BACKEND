'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { createApp } = require('../app');

let server;
let baseUrl;

test.before(async () => {
  const app = createApp({ logStream: { write() {} } });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('las respuestas incluyen cabeceras de seguridad y ocultan X-Powered-By', async () => {
  const res = await fetch(`${baseUrl}/api`);

  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');

  const hsts = res.headers.get('strict-transport-security') || '';
  assert.match(hsts, /max-age=\d+/);
  assert.doesNotMatch(hsts, /preload/i);

  assert.equal(res.headers.get('content-security-policy'), null);
  await res.arrayBuffer();
});

test('CORS anuncia solo GET, HEAD y OPTIONS manteniendo orígenes abiertos', async () => {
  const preflight = await fetch(`${baseUrl}/api`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://cliente.example',
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'Content-Type',
    },
  });

  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');

  const methods = (preflight.headers.get('access-control-allow-methods') || '')
    .split(',')
    .map((method) => method.trim())
    .filter(Boolean)
    .sort();

  assert.deepEqual(methods, ['GET', 'HEAD', 'OPTIONS']);
  await preflight.arrayBuffer();

  const getRes = await fetch(`${baseUrl}/api`, {
    headers: { Origin: 'https://cliente.example' },
  });

  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get('access-control-allow-origin'), '*');
  await getRes.arrayBuffer();
});
