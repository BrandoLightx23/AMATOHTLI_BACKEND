'use strict';

const pool = require('../config/db');
const { applyCorrections } = require('./corrections');
const { applyLocations } = require('./locations');
const { applyManualMuseums, manualVirtualRows } = require('./manual-museums');
const { applyMuseumEnrichment, virtualRows } = require('./museum-enrichment');
const { applyDuplicates } = require('./duplicates');
const { createTtlCache } = require('./ttl-cache');

const DEFAULT_CATALOG_CACHE_TTL_MS = 30_000;

function getCatalogCacheTtlMs(env = process.env) {
  const value = Number(env.CATALOG_CACHE_TTL_MS);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_CATALOG_CACHE_TTL_MS;
}

function enrichCatalog(rows, idioma = 'es', virtualCollectionId = null) {
  const enriched = applyCorrections(applyLocations(applyManualMuseums(applyMuseumEnrichment(rows))), idioma);
  const virtuales = [
    ...virtualRows(idioma),
    ...manualVirtualRows(idioma),
  ].filter((row) => virtualCollectionId === null || row.coleccion_id === virtualCollectionId);
  const catalog = [...enriched, ...applyCorrections(applyLocations(virtuales), idioma)];
  return applyDuplicates(catalog, idioma);
}

function buildCatalogQuery(coleccionId = null) {
  const hasCollectionId = coleccionId !== null && coleccionId !== undefined;
  const idiomaPlaceholder = hasCollectionId ? '$2' : '$1';
  const where = hasCollectionId ? 'WHERE o.coleccion_id = $1' : '';
  const params = hasCollectionId ? [coleccionId] : [];
  const query = `
      SELECT o.id, o.coleccion_id, o.url_objeto, o.titulo, o.autor, o.lugar_origen, o.estilo_cultura, o.fecha,
             o.tipo_objeto, o.material_tecnica, o.numero_inventario, o.dimensiones, o.creditos,
             o.otras_denominaciones, o.imagen_url, o.imagen_local, o.thumbnail_local, o.thumb_url, o.lat, o.lon,
             o.descripcion, o.commons_title,
             COALESCE(ct.nombre, c.nombre) AS coleccion_nombre, c.slug AS coleccion_slug,
             t.campos AS translated_fields
      FROM objetos o
      LEFT JOIN colecciones c ON c.id = o.coleccion_id
      LEFT JOIN coleccion_traducciones ct
        ON ct.coleccion_id = c.id AND ct.idioma = ${idiomaPlaceholder}
      LEFT JOIN objeto_traducciones t
        ON t.objeto_id = o.id AND t.idioma = ${idiomaPlaceholder}
      ${where}
    `;
  return { query, params };
}

function catalogCacheKey(idioma, coleccionId) {
  return `${idioma}:${coleccionId === null || coleccionId === undefined ? 'all' : coleccionId}`;
}

function createCatalogService({
  db = pool,
  ttlMs = getCatalogCacheTtlMs(),
  now = Date.now,
} = {}) {
  const cache = createTtlCache({ ttlMs, now });
  const inFlight = new Map();

  async function loadCatalog({ idioma, coleccionId }) {
    const { query, params } = buildCatalogQuery(coleccionId);
    const { rows } = await db.query(query, [...params, idioma]);
    const catalog = enrichCatalog(rows, idioma, coleccionId);
    cache.set(catalogCacheKey(idioma, coleccionId), catalog);
    return catalog;
  }

  async function getCatalog({ idioma = 'es', coleccionId = null } = {}) {
    const key = catalogCacheKey(idioma, coleccionId);
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    if (inFlight.has(key)) return inFlight.get(key);

    const promise = loadCatalog({ idioma, coleccionId });
    inFlight.set(key, promise);
    try {
      return await promise;
    } finally {
      inFlight.delete(key);
    }
  }

  return { getCatalog, cache, enrichCatalog, buildCatalogQuery, ttlMs };
}

const catalogService = createCatalogService();

module.exports = {
  DEFAULT_CATALOG_CACHE_TTL_MS,
  getCatalogCacheTtlMs,
  enrichCatalog,
  buildCatalogQuery,
  createCatalogService,
  catalogService,
};
