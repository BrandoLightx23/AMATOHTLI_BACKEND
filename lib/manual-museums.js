'use strict';

// Curaduría manual desde fichas oficiales (2026-12-14): LACMA y
// Birmingham Museum of Art (sin API pública) + importación Museo Chileno
// de Arte Precolombino (MCHAP). Cada entrada de
// lib/manual-museums-data.json viene de la página oficial del museo
// (collections.lacma.org, artsbma.org, precolombino.cl), verificada por
// número de acceso/código; lo no confirmado no se incluyó, sin inventar.
//
// Ranking: overlay curado (lib/corrections.js, se aplica después) > ficha
// oficial del museo > Wikidata/Commons en BD. Al leer, como el resto de
// capas: una resincronización Commons no revierte la curaduría.
//
// Las piezas MCHAP importadas viven como filas virtuales de su colección
// (crédito «MCHAP + código» según términos del museo; fotos Commons con
// licencia CC BY-SA ya existente). Solo entraron las 5 identificadas con
// confianza alta; grupos, fotos de conjunto y candidatos sin código
// quedaron fuera (ver reporte museos-manual-2026-12-14.md).

const DATA = require('./manual-museums-data.json');

const VIRTUAL_COLLECTION = DATA.virtual_collection;
const ENRICHMENT = DATA.enrichment || {};
const IMPORTS = DATA.imports || [];
const IMPORTED_ACCESSIONS = new Set(IMPORTS.map((row) => row.numero_inventario));
const IMPORTED_COMMONS_TITLES = new Set(IMPORTS.map((row) => row.commons_title).filter(Boolean));

const ROW_FIELDS = [
  'numero_inventario', 'fecha', 'estilo_cultura', 'lugar_origen',
  'tipo_objeto', 'material_tecnica', 'dimensiones', 'creditos', 'url_objeto',
];

function applyManualMuseums(rows) {
  return rows.map((row) => {
    const rec = ENRICHMENT[String(row.id)];
    if (!rec) return row;
    const copy = { ...row, museum_enrichment: { ...(row.museum_enrichment || {}), ...rec } };
    for (const field of ROW_FIELDS) {
      if (rec[field]) copy[field] = rec[field];
    }
    return copy;
  });
}

function manualVirtualRows(idioma = 'es') {
  if (process.env.MANUAL_IMPORTS_IN_DB === '1') return [];
  return IMPORTS.map((row) => ({
    ...row,
    museum_enrichment: row,
    coleccion_nombre: idioma === 'en' ? row.coleccion_nombre : row.coleccion_nombre_es,
    translated_fields: idioma === 'en'
      ? { titulo: row.titulo_en, descripcion: row.descripcion_en }
      : { titulo: row.titulo, descripcion: row.descripcion },
  }));
}

function isManualImportedAccession(accession) {
  return Boolean(accession) && IMPORTED_ACCESSIONS.has(String(accession).trim());
}

function isManualImportedCommonsTitle(title) {
  return Boolean(title) && IMPORTED_COMMONS_TITLES.has(String(title).trim());
}

module.exports = {
  DATA,
  VIRTUAL_COLLECTION,
  ENRICHMENT,
  IMPORTS,
  applyManualMuseums,
  manualVirtualRows,
  isManualImportedAccession,
  isManualImportedCommonsTitle,
};
