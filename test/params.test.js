'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');

const pool = require('../config/db');
const originalQuery = pool.query;
const {
  ParamValidationError,
  YEAR_MIN,
  YEAR_MAX,
  readString,
  readEnum,
  readBoolean,
  readInt,
  readPathInt,
} = require('../lib/params');
const apiRouter = require('../routes/api');
const { catalogService } = require('../lib/catalog-service');
const { _coleccionesCache } = require('../views/api-view');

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
  pool.query = originalQuery;
  await new Promise((resolve) => server.close(resolve));
});

test('readString rechaza arreglos y valores no string', () => {
  assert.equal(readString({}, 'q'), undefined);
  assert.equal(readString({ q: '' }, 'q'), '');
  assert.equal(readString({ q: 'figura' }, 'q'), 'figura');

  for (const value of [['a', 'b'], 1, null, { a: 1 }]) {
    assert.throws(() => readString({ q: value }, 'q'), ParamValidationError);
  }
});

test('readEnum acepta solo valores permitidos', () => {
  assert.equal(readEnum({}, 'idioma', ['es', 'en'], { defaultValue: 'es' }), 'es');
  assert.equal(readEnum({ idioma: 'en' }, 'idioma', ['es', 'en']), 'en');

  for (const value of ['fr', 'ES', '', ['es', 'en'], 1]) {
    assert.throws(
      () => readEnum({ idioma: value }, 'idioma', ['es', 'en']),
      ParamValidationError
    );
  }
});

test('readBoolean acepta solo booleanos estrictos', () => {
  assert.equal(readBoolean({}, 'sin_fecha'), false);
  assert.equal(readBoolean({ sin_fecha: 'true' }, 'sin_fecha'), true);
  assert.equal(readBoolean({ sin_fecha: '1' }, 'sin_fecha'), true);
  assert.equal(readBoolean({ sin_fecha: 'false' }, 'sin_fecha'), false);
  assert.equal(readBoolean({ sin_fecha: '0' }, 'sin_fecha'), false);

  for (const value of ['yes', '2', '', 'TRUE', ['true', 'false'], 1]) {
    assert.throws(
      () => readBoolean({ sin_fecha: value }, 'sin_fecha'),
      ParamValidationError
    );
  }
});

test('la validación estricta de enteros rechaza decimales, basura y arreglos', () => {
  assert.equal(readInt({ n: '42' }, 'n'), 42);
  assert.equal(readInt({ n: '-42' }, 'n'), -42);
  assert.equal(readInt({}, 'n'), undefined);

  const invalidos = [
    'Infinity',
    '-Infinity',
    'NaN',
    '1.5',
    '1.0',
    '1,5',
    '1e3',
    '0x10',
    ' 1',
    '1 ',
    '',
    'abc',
    '12abc',
    '--1',
    '+1',
    '9007199254740992',
    ['1', '2'],
    1,
    null,
  ];
  for (const value of invalidos) {
    assert.throws(() => readInt({ n: value }, 'n'), ParamValidationError, String(value));
  }
});

test('la validación estricta de enteros respeta rangos y parámetros de ruta', () => {
  assert.equal(readInt({ n: '1' }, 'n', { min: 1 }), 1);
  assert.equal(readInt({ n: '10000' }, 'n', { min: YEAR_MIN, max: YEAR_MAX }), 10000);
  assert.throws(() => readInt({ n: '0' }, 'n', { min: 1 }), ParamValidationError);
  assert.throws(() => readInt({ n: '10001' }, 'n', { min: YEAR_MIN, max: YEAR_MAX }), ParamValidationError);
  assert.throws(() => readInt({ n: '-10001' }, 'n', { min: YEAR_MIN, max: YEAR_MAX }), ParamValidationError);

  assert.equal(readPathInt({ year: '1500' }, 'year'), 1500);
  assert.throws(() => readPathInt({}, 'year'), ParamValidationError);
  assert.throws(() => readPathInt({ year: '1.5' }, 'year'), ParamValidationError);
  assert.throws(() => readPathInt({ year: 'Infinity' }, 'year'), ParamValidationError);
});

test('la API responde 400 JSON ante toda clase de parámetro inválido sin consultar BD', async () => {
  let queryCount = 0;
  pool.query = async () => {
    queryCount++;
    return { rows: [] };
  };

  const rutasInvalidas = [
    '/api/objects?q=a&q=b',
    '/api/objects?cultura=Maya&cultura=Mexica',
    '/api/objects?material=ceramic&material=jade',
    '/api/objects?region=Mexico&region=Peru',
    '/api/objects?idioma=es&idioma=en',
    '/api/objects?sin_fecha=true&sin_fecha=1',
    '/api/objects?year_min=100&year_min=200',
    '/api/objects?year_max=200&year_max=300',
    '/api/objects?coleccion_id=1&coleccion_id=2',
    '/api/objects?year_min=Infinity',
    '/api/objects?year_max=-Infinity',
    '/api/objects?year_min=1.5',
    '/api/objects?year_max=1e3',
    '/api/objects?year_min=abc',
    '/api/objects?year_min=-10001',
    '/api/objects?year_max=10001',
    '/api/objects?year_min=9007199254740992',
    '/api/objects?year_min=2000&year_max=1000',
    '/api/objects?sin_fecha=yes',
    '/api/objects?sin_fecha=',
    '/api/objects?idioma=fr',
    '/api/objects?coleccion_id=0',
    '/api/objects?coleccion_id=-1',
    '/api/objects?coleccion_id=1.5',
    '/api/objects?coleccion_id=abc',
    '/api/colecciones?idioma=es&idioma=en',
    '/api/colecciones?idioma=xx',
    '/api/filters?coleccion_id=1&coleccion_id=2',
    '/api/filters?coleccion_id=0',
    '/api/filters?coleccion_id=abc',
    '/api/objects/anio/1.5',
    '/api/objects/anio/Infinity',
    '/api/objects/anio/abc',
    '/api/objects/anio/1e3',
    '/api/objects/anio/-10001',
    '/api/objects/anio/10001',
    '/api/objects/anio/1500?idioma=es&idioma=en',
    '/api/objects/anio/1500?idioma=fr',
    '/api/objects/desconocidos?idioma=fr',
    '/api/objects/buscar?q=a&q=b',
    '/api/objects/buscar?q=figura&idioma=fr',
  ];

  for (const ruta of rutasInvalidas) {
    const res = await fetch(baseUrl + ruta);
    assert.equal(res.status, 400, ruta);
    assert.match(res.headers.get('content-type') || '', /application\/json/, ruta);
    const body = await res.json();
    assert.equal(typeof body.message, 'string', ruta);
  }
  assert.equal(queryCount, 0);
});

test('las consultas válidas equivalentes al frontend siguen respondiendo 200', async () => {
  pool.query = async () => ({
    rows: [{ id: 1, coleccion_id: 7, fecha: null, titulo: 'Pieza', estilo_cultura: 'Maya' }],
  });

  const rutasValidas = [
    '/api/colecciones',
    '/api/colecciones?idioma=es',
    '/api/colecciones?idioma=en',
    '/api/objects',
    '/api/objects?idioma=es',
    '/api/objects?idioma=en',
    '/api/objects?coleccion_id=7',
    '/api/objects?cultura=Maya&material=ceramic&region=Mexico&q=figura',
    '/api/objects?year_min=100&year_max=1550&sin_fecha=false&idioma=en',
    '/api/objects?sin_fecha=1',
    '/api/filters',
    '/api/filters?coleccion_id=7',
    '/api/objects/anio/1500',
    '/api/objects/anio/1500?idioma=en',
    '/api/objects/desconocidos?idioma=es',
    '/api/objects/buscar?q=figura',
    '/api/objects/buscar?q=figura&idioma=en',
    '/api/objects/buscar?q=',
    '/api/regions',
  ];

  for (const ruta of rutasValidas) {
    const res = await fetch(baseUrl + ruta);
    assert.equal(res.status, 200, ruta);
    assert.match(res.headers.get('content-type') || '', /application\/json/, ruta);
    await res.json();
  }
});

test('los parámetros válidos llegan intactos a los handlers', async () => {
  catalogService.cache.clear();
  _coleccionesCache.clear();
  const calls = [];
  pool.query = async (...args) => {
    calls.push(args);
    return { rows: [] };
  };

  let res = await fetch(baseUrl + '/api/objects?coleccion_id=7&year_min=100&year_max=1550&sin_fecha=false&idioma=en');
  assert.equal(res.status, 200);
  await res.json();
  assert.match(calls[0][0], /WHERE o\.coleccion_id = \$1/);
  assert.deepEqual(calls[0][1], [7, 'en']);

  calls.length = 0;
  res = await fetch(baseUrl + '/api/filters?coleccion_id=7');
  assert.equal(res.status, 200);
  await res.json();
  assert.match(calls[0][0], /WHERE o\.coleccion_id = \$1/);
  assert.deepEqual(calls[0][1], [7, 'es']);

  calls.length = 0;
  catalogService.cache.clear();
  res = await fetch(baseUrl + '/api/objects/anio/1500?idioma=en');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.year, 1500);
  assert.deepEqual(calls[0][1], ['en']);
});
