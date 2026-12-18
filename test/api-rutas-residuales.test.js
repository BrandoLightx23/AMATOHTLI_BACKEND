'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');

const apiRouter = require('../routes/api');

let server;
let baseUrl;

test.before(async () => {
  const app = express();
  app.use('/api', apiRouter);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('las rutas retiradas de la API pública responden 404', async () => {
  const retiradas = [
    '/api/proxy?url=https%3A%2F%2Fexample.com%2Fpieza.jpg',
    '/api/check-urls',
    '/api/wiki/2025.614',
  ];

  for (const ruta of retiradas) {
    const res = await fetch(baseUrl + ruta);
    assert.equal(res.status, 404, `${ruta} debe responder 404`);
    await res.arrayBuffer();
  }
});

test('la API activa sigue registrada en el router', async () => {
  const res = await fetch(baseUrl + '/api');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    mensaje: 'API funcionando con Base de Datos SQL Real',
  });
});
