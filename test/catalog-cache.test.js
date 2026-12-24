'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { createTtlCache } = require('../lib/ttl-cache');
const { createCatalogService, catalogService } = require('../lib/catalog-service');
const { virtualRows } = require('../lib/museum-enrichment');
const { manualVirtualRows } = require('../lib/manual-museums');
const pool = require('../config/db');
const { obtenerTodos } = require('../views/api-view');

const originalQuery = pool.query;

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
});

test('createTtlCache devuelve valores vigentes y los invalida al expirar', () => {
  let current = 1_000;
  const cache = createTtlCache({ ttlMs: 500, now: () => current });

  cache.set('clave', { ok: true });
  assert.deepEqual(cache.get('clave'), { ok: true });
  assert.equal(cache.stats().hits, 1);

  current += 500;
  assert.equal(cache.get('clave'), undefined);
  assert.equal(cache.stats().misses, 1);
});

test('la caché guarda el catálogo enriquecido completo y se invalida por TTL', async () => {
  let current = 1_000;
  let queries = 0;
  let version = 0;

  const db = {
    async query() {
      queries += 1;
      return {
        rows: [
          {
            id: 190,
            coleccion_id: 2,
            numero_inventario: 'inv-190',
            titulo: 'Ubicación',
            estilo_cultura: 'Maya',
            lugar_origen: 'México',
            fecha: null,
          },
          {
            id: 2777,
            coleccion_id: 13,
            numero_inventario: '2025.2777',
            titulo: 'Museo',
            estilo_cultura: 'Maya',
            lugar_origen: 'México',
            fecha: null,
          },
          {
            id: 2765,
            coleccion_id: 24,
            numero_inventario: 'inv-2765',
            titulo: 'Manual',
            estilo_cultura: 'Maya',
            lugar_origen: 'México',
            fecha: null,
          },
          {
            id: 1000,
            coleccion_id: 2,
            numero_inventario: '2025.614',
            titulo: 'Valdivia',
            estilo_cultura: 'Valdivia',
            lugar_origen: 'Ecuador',
            fecha: 'fecha errónea',
          },
          {
            id: 3058,
            coleccion_id: 25,
            numero_inventario: 'foto-sala',
            titulo: 'Foto de sala',
            lugar_origen: 'México',
          },
          {
            id: 2000,
            coleccion_id: 2,
            numero_inventario: `version-${version}`,
            titulo: `version-${version}`,
            estilo_cultura: 'Maya',
            lugar_origen: 'México',
            fecha: null,
          },
        ],
      };
    },
  };

  const service = createCatalogService({
    db,
    ttlMs: 500,
    now: () => current,
  });

  const first = await service.getCatalog({ idioma: 'es' });
  assert.equal(queries, 1);

  assert.equal(first.find((row) => row.id === 1000).fecha, '2300 a. C. – 2000 a. C.');
  assert.equal(first.find((row) => row.id === 190).ubicacion_precision, 'pais');
  assert.equal(first.find((row) => row.id === 190).pais_override, 'Mexico');
  assert.ok(first.find((row) => row.id === 2777).museum_enrichment);
  assert.ok(first.find((row) => row.id === 2765).museum_enrichment);
  assert.equal(first.some((row) => String(row.id) === '3058'), false);
  assert.ok(first.some((row) => String(row.id) === String(virtualRows('es')[0].id)));
  assert.ok(first.some((row) => String(row.id) === String(manualVirtualRows('es')[0].id)));

  const completeLength = first.length;
  assert.ok(completeLength > 40);

  version = 1;
  const cached = await service.getCatalog({ idioma: 'es' });
  assert.equal(queries, 1);
  assert.strictEqual(cached, first);
  assert.equal(cached.length, completeLength);
  assert.equal(cached.find((row) => row.id === 2000).titulo, 'version-0');

  current += 500;
  const refreshed = await service.getCatalog({ idioma: 'es' });
  assert.equal(queries, 2);
  assert.notStrictEqual(refreshed, first);
  assert.equal(refreshed.find((row) => row.id === 2000).titulo, 'version-1');
  assert.equal(refreshed.length, completeLength);
});

test('obtenerTodos mantiene el contrato completo y el total igual al arreglo devuelto', async () => {
  catalogService.cache.clear();
  let queries = 0;

  pool.query = async () => {
    queries += 1;
    return {
      rows: [
        {
          id: 1000,
          coleccion_id: 2,
          numero_inventario: '2025.614',
          titulo: 'Valdivia',
          estilo_cultura: 'Maya',
          lugar_origen: 'Ecuador',
          fecha: 'fecha errónea',
        },
        {
          id: 2000,
          coleccion_id: 2,
          numero_inventario: 'pieza-2000',
          titulo: 'Pieza',
          estilo_cultura: 'Maya',
          lugar_origen: 'Perú',
          fecha: null,
        },
      ],
    };
  };

  try {
    const first = response();
    await obtenerTodos({ query: {} }, first);

    assert.equal(first.statusCode, 200);
    assert.deepEqual(Object.keys(first.body).sort(), ['archivos', 'total']);
    assert.equal(Array.isArray(first.body.archivos), true);
    assert.equal(first.body.total, first.body.archivos.length);
    assert.ok(first.body.total > 40);
    assert.equal(
      first.body.archivos.find((item) => item.id === 1000).yearRaw,
      '2300 a. C. – 2000 a. C.'
    );

    const second = response();
    await obtenerTodos({ query: {} }, second);
    assert.deepEqual(second.body, first.body);
    assert.equal(queries, 1);

    const filtered = response();
    await obtenerTodos({ query: { cultura: 'Maya' } }, filtered);
    assert.equal(filtered.statusCode, 200);
    assert.equal(filtered.body.total, filtered.body.archivos.length);
    assert.equal(queries, 1);
  } finally {
    pool.query = originalQuery;
    catalogService.cache.clear();
  }
});
