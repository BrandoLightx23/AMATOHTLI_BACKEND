'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const pool = require('../config/db');
const originalQuery = pool.query;
const { obtenerColecciones, obtenerTodos, _coleccionesCache } = require('../views/api-view');
const { catalogService } = require('../lib/catalog-service');

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}
function clearCaches() {
  catalogService.cache.clear();
  _coleccionesCache.clear();
}
test.beforeEach(clearCaches);
test.after(() => { pool.query = originalQuery; });

test('GET /colecciones deriva totales del catálogo fusionado', async () => {
  pool.query = async (query) => {
    if (query.includes('FROM colecciones c')) {
      return { rows: [
        { id: 2, nombre: 'Colección', slug: 'coleccion' },
        { id: 3, nombre: 'Vacía', slug: 'vacia' },
      ] };
    }
    return { rows: [
      { id: 1, coleccion_id: 2, fecha: null },
      { id: 2, coleccion_id: 2, fecha: null },
    ] };
  };
  const res = response();
  await obtenerColecciones({ query: {} }, res);
  const propia = res.body.find((c) => c.id === 2);
  const vacia = res.body.find((c) => c.id === 3);
  assert.deepEqual(propia, { id: 2, nombre: 'Colección', slug: 'coleccion', total: 2 });
  assert.equal(vacia.total, 0);
  // Las virtuales importadas se suman desde el mismo catálogo.
  assert.ok(res.body.some((c) => c.id === 44 && c.total > 0));
  assert.ok(res.body.some((c) => c.id === 45 && c.total > 0));
});

test('GET /objects remains unfiltered without coleccion_id', async () => {
  const calls = [];
  pool.query = async (...args) => {
    calls.push(args);
    return { rows: [{ id: 1, coleccion_id: 7, fecha: null }] };
  };
  const res = response();
  await obtenerTodos({ query: {} }, res);
  assert.equal(calls.length, 1);
  assert.doesNotMatch(calls[0][0], /WHERE o\.coleccion_id/);
  assert.deepEqual(calls[0][1], ['es']);
  assert.deepEqual(Object.keys(res.body), ['total', 'archivos']);
  assert.equal(res.body.total, res.body.archivos.length);
  assert.ok(res.body.archivos.some((a) => a.id === 1 && a.coleccion_id === 7));
  assert.match(calls[0][0], /SELECT o\.id, o\.coleccion_id,/);
});

test('GET /objects filters using a parameter and preserves the response envelope', async () => {
  let called;
  pool.query = async (...args) => {
    called = args;
    return { rows: [{ id: 1, coleccion_id: 42, fecha: null }] };
  };
  const res = response();
  await obtenerTodos({ query: { coleccion_id: '42' } }, res);
  assert.match(called[0], /WHERE o\.coleccion_id = \$1/);
  assert.deepEqual(called[1], [42, 'es']);
  assert.deepEqual(Object.keys(res.body), ['total', 'archivos']);
  assert.equal(res.body.total, 1);
  assert.equal(res.body.archivos[0].coleccion_id, 42);
});

test('GET /objects rejects invalid collection IDs before querying', async () => {
  let queryCount = 0;
  pool.query = async () => { queryCount++; return { rows: [] }; };
  for (const coleccion_id of ['0', '-1', '1.5', 'abc', ['1', '2']]) {
    const res = response();
    await obtenerTodos({ query: { coleccion_id } }, res);
    assert.equal(res.statusCode, 400, String(coleccion_id));
    assert.equal(res.body.error, res.body.message);
  }
  assert.equal(queryCount, 0);
});
