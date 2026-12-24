'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { createApp, resolveTrustProxy } = require('../app');

function startApp(options) {
  const app = createApp(options);
  const server = app.listen(0);

  return new Promise((resolve) => {
    server.once('listening', () => {
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${server.address().port}`,
      });
    });
  });
}

function stopApp(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

const noopLogStream = { write() {} };

test('resolveTrustProxy usa un valor numérico por defecto y respeta el entorno', () => {
  assert.equal(resolveTrustProxy({}), 1);
  assert.equal(resolveTrustProxy({ TRUST_PROXY: 'false' }), false);
  assert.equal(resolveTrustProxy({ TRUST_PROXY: '2' }), 2);
  assert.equal(resolveTrustProxy({ TRUST_PROXY: 'loopback' }), 'loopback');
});

test('el rate limiting global devuelve 429 JSON al exceder el límite', async () => {
  const { server, baseUrl } = await startApp({
    logStream: noopLogStream,
    rateLimit: { max: 2, windowMs: 60_000 },
  });

  try {
    for (let i = 0; i < 2; i++) {
      const res = await fetch(`${baseUrl}/api`);
      assert.equal(res.status, 200);
      await res.arrayBuffer();
    }

    const limited = await fetch(`${baseUrl}/api`);
    assert.equal(limited.status, 429);
    assert.match(limited.headers.get('content-type') || '', /application\/json/);
    assert.equal(limited.headers.get('ratelimit-limit'), '2');
    assert.equal(limited.headers.get('ratelimit-remaining'), '0');
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
    assert.deepEqual(await limited.json(), { error: 'Too Many Requests', message: 'Too Many Requests' });
  } finally {
    await stopApp(server);
  }
});

test('el límite se aplica por IP respetando trust proxy', async () => {
  const { server, baseUrl } = await startApp({
    logStream: noopLogStream,
    trustProxy: 1,
    rateLimit: { max: 1, windowMs: 60_000 },
  });

  try {
    const requestFrom = (ip) => fetch(`${baseUrl}/api`, {
      headers: { 'X-Forwarded-For': ip },
    });

    let res = await requestFrom('203.0.113.10');
    assert.equal(res.status, 200);
    await res.arrayBuffer();

    res = await requestFrom('203.0.113.10');
    assert.equal(res.status, 429);
    await res.arrayBuffer();

    res = await requestFrom('203.0.113.11');
    assert.equal(res.status, 200);
    await res.arrayBuffer();
  } finally {
    await stopApp(server);
  }
});

test('el límite se reinicia al terminar la ventana', async () => {
  let current = 1_000;
  const { server, baseUrl } = await startApp({
    logStream: noopLogStream,
    rateLimit: {
      max: 1,
      windowMs: 500,
      now: () => current,
    },
  });

  try {
    let res = await fetch(`${baseUrl}/api`);
    assert.equal(res.status, 200);
    await res.arrayBuffer();

    res = await fetch(`${baseUrl}/api`);
    assert.equal(res.status, 429);
    await res.arrayBuffer();

    current += 500;

    res = await fetch(`${baseUrl}/api`);
    assert.equal(res.status, 200);
    await res.arrayBuffer();
  } finally {
    await stopApp(server);
  }
});
