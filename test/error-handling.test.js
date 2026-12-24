'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { createApp } = require('../app');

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

function createLogCapture() {
  let buffer = '';
  return {
    stream: {
      write(chunk) {
        buffer += String(chunk);
        return true;
      },
    },
    text: () => buffer,
  };
}

async function waitForLog(capture, pattern) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const text = capture.text();
    if (pattern.test(text)) return text;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return capture.text();
}

async function withNodeEnv(value, fn) {
  const previous = process.env.NODE_ENV;
  if (value === undefined) {
    delete process.env.NODE_ENV;
  } else {
    process.env.NODE_ENV = value;
  }

  try {
    return await fn();
  } finally {
    if (previous === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previous;
    }
  }
}

test('las rutas inexistentes responden 404 en JSON', async () => {
  const log = createLogCapture();
  const { server, baseUrl } = await startApp({ logStream: log.stream });

  try {
    for (const path of ['/no-existe?token=secreto', '/api/ruta-inexistente?q=oculto']) {
      const res = await fetch(baseUrl + path);
      assert.equal(res.status, 404, path);
      assert.match(res.headers.get('content-type') || '', /application\/json/, path);
      assert.deepEqual(await res.json(), { error: 'Not Found', message: 'Not Found' }, path);
    }
  } finally {
    await stopApp(server);
  }
});

test('el log de acceso omite la query string', async () => {
  const log = createLogCapture();
  const { server, baseUrl } = await startApp({ logStream: log.stream });

  try {
    const res = await fetch(`${baseUrl}/api?token=secreto&q=figura`);
    assert.equal(res.status, 200);
    await res.arrayBuffer();

    const text = await waitForLog(log, /GET \/api 200/);
    assert.match(text, /GET \/api 200/);
    assert.doesNotMatch(text, /secreto/);
    assert.doesNotMatch(text, /figura/);
    assert.doesNotMatch(text, /\?/);
  } finally {
    await stopApp(server);
  }
});

test('los errores no controlados responden JSON genérico en default y production', async () => {
  for (const nodeEnv of [undefined, 'production']) {
    await withNodeEnv(nodeEnv, async () => {
      const log = createLogCapture();
      const { server, baseUrl } = await startApp({
        logStream: log.stream,
        setup(app) {
          app.get('/__error', () => {
            throw new Error('detalle-sensible-stack');
          });
          app.get('/__error400', () => {
            const error = new Error('detalle-sensible-400');
            error.status = 400;
            throw error;
          });
        },
      });

      try {
        let res = await fetch(`${baseUrl}/__error?token=secreto`);
        assert.equal(res.status, 500);
        assert.match(res.headers.get('content-type') || '', /application\/json/);
        let raw = await res.text();
        assert.doesNotMatch(raw, /detalle-sensible-stack|detalle-sensible-400|stack/i);
        assert.deepEqual(JSON.parse(raw), { error: 'Internal Server Error', message: 'Internal Server Error' });

        res = await fetch(`${baseUrl}/__error400?token=secreto`);
        assert.equal(res.status, 400);
        assert.match(res.headers.get('content-type') || '', /application\/json/);
        raw = await res.text();
        assert.doesNotMatch(raw, /detalle-sensible/);
        assert.deepEqual(JSON.parse(raw), { error: 'Bad Request', message: 'Bad Request' });

        res = await fetch(`${baseUrl}/api/objects?token=secreto`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{"roto":',
        });
        assert.equal(res.status, 400);
        assert.match(res.headers.get('content-type') || '', /application\/json/);
        raw = await res.text();
        assert.doesNotMatch(raw, /SyntaxError|JSON|roto|stack/i);
        assert.deepEqual(JSON.parse(raw), { error: 'Bad Request', message: 'Bad Request' });

        const logs = await waitForLog(log, /GET \/__error 500/);
        assert.match(logs, /GET \/__error 500/);
        assert.match(logs, /POST \/api\/objects 400/);
        assert.doesNotMatch(logs, /secreto/);
        assert.doesNotMatch(logs, /\?/);
      } finally {
        await stopApp(server);
      }
    });
  }
});
