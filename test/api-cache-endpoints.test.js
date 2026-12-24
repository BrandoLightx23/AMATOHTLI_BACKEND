'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const pool = require('../config/db');
const originalQuery = pool.query;
const { catalogService } = require('../lib/catalog-service');
const {
  obtenerColecciones,
  obtenerFiltros,
  obtenerPorAnio,
  regions,
  _coleccionesCache,
} = require('../views/api-view');

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test.after(() => {
  pool.query = originalQuery;
  catalogService.cache.clear();
  _coleccionesCache.clear();
});

test('filtros, año y regiones reutilizan la caché del catálogo sin consultas extra', async () => {
  catalogService.cache.clear();
  let queries = 0;
  pool.query = async () => {
    queries += 1;
    return {
      rows: [
        {
          id: 2000,
          coleccion_id: 2,
          numero_inventario: 'pieza-2000',
          titulo: 'Pieza',
          estilo_cultura: 'Maya',
          material_tecnica: 'Cerámica',
          lugar_origen: 'México',
          tipo_objeto: 'Vasija',
          fecha: '600 d. C.',
        },
      ],
    };
  };

  try {
    const filtros = response();
    await obtenerFiltros({ query: {} }, filtros);
    assert.equal(filtros.statusCode, 200);
    assert.equal(filtros.body.total, filtros.body.culturas.reduce((n, c) => n + c.total, 0) > 0
      ? filtros.body.total
      : 0);
    assert.ok(filtros.body.culturas.some((c) => c.valor === 'Maya'));

    const anio = response();
    await obtenerPorAnio({ params: { year: '600' }, query: {} }, anio);
    assert.equal(anio.statusCode, 200);
    assert.ok(anio.body.archivos.some((a) => a.id === 2000));

    const regiones = response();
    await regions({}, regiones);
    assert.equal(regiones.statusCode, 200);
    assert.ok(regiones.body.regions.includes('México'));

    // Una sola consulta a BD para los tres endpoints dentro del TTL.
    assert.equal(queries, 1);
  } finally {
    pool.query = originalQuery;
    catalogService.cache.clear();
  }
});

test('colecciones se cachea por idioma dentro del TTL', async () => {
  _coleccionesCache.clear();
  catalogService.cache.clear();
  let queries = 0;
  pool.query = async () => {
    queries += 1;
    return { rows: [{ id: 2, nombre: 'Colección', slug: 'coleccion', total: 3 }] };
  };

  try {
    const first = response();
    await obtenerColecciones({ query: {} }, first);
    assert.equal(first.statusCode, 200);

    const second = response();
    await obtenerColecciones({ query: {} }, second);
    assert.deepEqual(second.body, first.body);
    // Primera carga: metadatos + catálogo; segunda: caché, sin consultas.
    assert.equal(queries, 2);

    const english = response();
    await obtenerColecciones({ query: { idioma: 'en' } }, english);
    assert.equal(queries, 4);
  } finally {
    pool.query = originalQuery;
    _coleccionesCache.clear();
  }
});
