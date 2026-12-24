'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');

const pool = require('../config/db');
const originalQuery = pool.query;
const apiView = require('../views/api-view');
const { catalogService } = require('../lib/catalog-service');
const { resolvePort } = require('../app');

function response() {
  return {
    statusCode: 200, body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}
const ROWS = [
  { id: 1, coleccion_id: 13, coleccion_nombre: 'Maya', fecha: '600 a. C. – 200 a. C.',
    titulo: 'Pieza a.C.', estilo_cultura: 'Maya', material_tecnica: 'Cerámica',
    tipo_objeto: 'Vasija', lugar_origen: 'Petén', imagen_url: 'img.jpg',
    translated_fields: { material_tecnica: 'Ceramic', tipo_objeto: 'Vessel' } },
  { id: 2, coleccion_id: 13, coleccion_nombre: 'Maya', fecha: '',
    titulo: 'Sin fecha', estilo_cultura: 'Maya', material_tecnica: 'Piedra',
    tipo_objeto: 'Escultura', lugar_origen: 'Petén', imagen_url: 'img2.jpg' },
];
test.beforeEach(() => {
  catalogService.cache.clear();
  apiView._coleccionesCache.clear();
  pool.query = async () => ({ rows: ROWS });
});
test.after(() => { pool.query = originalQuery; });

test('/anio negativo devuelve piezas a.C. con coleccion_nombre', async () => {
  const res = response();
  await apiView.obtenerPorAnio({ params: { year: '-400' }, query: {} }, res);
  const pieza = res.body.archivos.find((a) => a.id === 1);
  assert.ok(pieza);
  assert.equal(pieza.year, -400);
  assert.equal(pieza.coleccion_nombre, 'Maya');
  assert.equal(pieza.thumbnail, 'img.jpg');
  assert.ok(res.body.archivos.every((a) => a.year >= -400 && a.year <= -301));
});

test('/desconocidos solo piezas sin fecha interpretable', async () => {
  const res = response();
  await apiView.obtenerDesconocidos({ query: {} }, res);
  assert.ok(res.body.archivos.some((a) => a.id === 2));
  assert.ok(!res.body.archivos.some((a) => a.id === 1));
  assert.ok(res.body.archivos.every((a) => a.year === null));
});

test('/filters respeta idioma y rango firmado', async () => {
  const res = response();
  await apiView.obtenerFiltros({ query: { idioma: 'en' } }, res);
  assert.ok(res.body.fechaMin <= -400);
  assert.ok(res.body.sinFecha >= 1);
  assert.ok(res.body.materiales.some((m) => m.valor === 'Ceramic'));
  const bad = response();
  await apiView.obtenerFiltros({ query: { idioma: 'fr' } }, bad);
  assert.equal(bad.statusCode, 400);
});

test('resolvePort estricto', () => {
  assert.equal(resolvePort({}), 3000);
  assert.equal(resolvePort({ PORT: ' 8080 ' }), 8080);
  for (const PORT of ['0', '0x10', '1e3', '3000.0', 'abc', '70000']) {
    assert.throws(() => resolvePort({ PORT }), RangeError, PORT);
  }
});
