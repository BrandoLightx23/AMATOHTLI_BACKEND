'use strict';

// Enriquecimiento offline desde APIs oficiales de museos (2026-12-14).
//
// Cleveland Museum of Art y Metropolitan Museum of Art publican datos CC0.
// El script scripts/enrich-museum-apis.js descarga/cachea respuestas, genera
// lib/museum-enrichment-data.json y un diff por campo; la API nunca llama a
// los museos en vivo. Ranking de fuentes: overlay curado
// (lib/corrections.js, se aplica después) > API del museo dueño >
// Wikidata/Commons en BD. Así, una resincronización Commons no revierte el
// enriquecimiento.
//
// Las 38 piezas Cleveland net-new viven como filas virtuales de una colección
// amplia (no se fuerzan en Maya/Metalurgia) hasta materializarlas en BD con
// scripts/migrate-museum-enrichment-2026-12-14.js; tras correr esa migración
// hay que poner MUSEUM_IMPORTS_IN_DB=1 para no duplicarlas.

const DATA = require('./museum-enrichment-data.json');

const VIRTUAL_COLLECTION = DATA.virtual_collection;
const ENRICHMENT = DATA.enrichment || {};
const IMPORTS = DATA.imports || [];
const IMPORTED_ACCESSIONS = new Set(IMPORTS.map((row) => row.numero_inventario));

const ROW_FIELDS = [
  'numero_inventario', 'fecha', 'estilo_cultura', 'lugar_origen',
  'tipo_objeto', 'material_tecnica', 'dimensiones', 'creditos', 'url_objeto',
];

function applyMuseumEnrichment(rows) {
  return rows.map((row) => {
    const rec = ENRICHMENT[String(row.id)];
    if (!rec) return row;
    const copy = { ...row, museum_enrichment: rec };
    for (const field of ROW_FIELDS) {
      if (rec[field]) copy[field] = rec[field];
    }
    return copy;
  });
}

function virtualRows(idioma = 'es') {
  if (process.env.MUSEUM_IMPORTS_IN_DB === '1') return [];
  return IMPORTS.map((row) => ({
    ...row,
    museum_enrichment: row,
    coleccion_nombre: idioma === 'en' ? row.coleccion_nombre : row.coleccion_nombre_es,
    translated_fields: idioma === 'en'
      ? { titulo: row.titulo_en, descripcion: row.descripcion_en }
      : { titulo: row.titulo, descripcion: row.descripcion },
  }));
}

function isImportedAccession(accession) {
  return Boolean(accession) && IMPORTED_ACCESSIONS.has(String(accession).trim());
}

module.exports = {
  DATA,
  VIRTUAL_COLLECTION,
  ENRICHMENT,
  IMPORTS,
  IMPORTED_ACCESSIONS,
  applyMuseumEnrichment,
  virtualRows,
  isImportedAccession,
};
