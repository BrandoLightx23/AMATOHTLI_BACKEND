'use strict';

// Limpieza de duplicados y fotos repetidas (2026-12-14).
//
// Auditoría del catálogo vivo (1,097 piezas): 18 grupos con el mismo
// museo + número de inventario (23 filas extra: segundas fotos de la misma
// pieza, reveladas al identificarlas contra las APIs de Cleveland/Met),
// 2 fotos de sala del Met que no son piezas, y 1 foto con dos figurines
// Cleveland (id 2830 = 1955.374 llama + 1945.31 figurín masculino).
//
// Resolución reversible al leer, como el resto de capas: ninguna fila se
// borra de la BD. Las filas duplicadas se fusionan en la principal (su foto
// pasa a imagenesAlternas), las fotos de sala se excluyen y la foto doble
// se divide en dos piezas virtuales con datos de la API de Cleveland
// (lib/duplicates-data.json). El sync de Commons respeta los
// commons_title excluidos/fusionados para no resucitarlos ni chocar con el
// inventario ya asociado. Quitar esta capa restaura el catálogo anterior.

const DATA = require('./duplicates-data.json');

// Museo dueño por colección: Cleveland tiene tres colecciones del mismo
// museo; el inventario es único por museo, no por colección.
const MUSEUM_BY_COLLECTION = {
  1: 'rietberg', 12: 'birmingham', 13: 'cleveland', 23: 'cleveland',
  24: 'lacma', 25: 'met', 43: 'bern', 44: 'cleveland', 45: 'mchap',
};

// Fotos de sala/galería, no piezas (verificado en Commons 2026-12-14):
// 3058 sala de oros precolombianos, 3060 vista general del Met.
const EXCLUDED_ROWS = {
  3058: 'Foto de sala del Met, no una pieza (Commons: File:Met, sala degli ori precolombiani.JPG)',
  3060: 'Foto general del Met, no una pieza (Commons: File:Metropolitan Museum of Art (New York)-2 (44331804115).jpg)',
};

// Fila foto-doble dividida en dos piezas (lib/duplicates-data.json).
const SPLIT_SOURCE_ID = String(DATA.source_row_id);

// Ajuste de conteos por colección para /colecciones (la SQL cuenta filas
// de BD; la fusión/exclusión/división ocurre al leer):
// Maya 47-18=29, Metalurgia 27-3+1=25, Met 255-2-2=251. Total 1,097->1,073.
const COLLECTION_COUNT_DELTAS = { 13: -18, 23: -2, 25: -4 };

function inventoryKey(row) {
  const inv = row && row.numero_inventario != null
    ? String(row.numero_inventario).trim().toLowerCase() : '';
  if (!inv || inv === 'n/a') return null;
  const museum = MUSEUM_BY_COLLECTION[row.coleccion_id];
  if (!museum) return null;
  return `${museum}:${inv}`;
}

// La fila principal es la de mejor título/metadatos; las fotos genéricas
// «Clevelandart» nunca ganan si hay una fila descriptiva del mismo objeto.
function primaryScore(row) {
  let score = 0;
  const titulo = String(row.titulo || '').trim();
  if (/^clevelandart$/i.test(titulo)) score -= 100;
  if (titulo.length > 12) score += 3;
  for (const f of ['fecha', 'estilo_cultura', 'dimensiones', 'material_tecnica', 'creditos', 'lugar_origen']) {
    if (row[f] && row[f] !== 'N/A') score += 2;
  }
  if (row.museum_enrichment) score += 5;
  if (row.imagen_url) score += 1;
  return score;
}

function splitRows(idioma = 'es') {
  return (DATA.pieces || []).map((row) => ({
    ...row,
    museum_enrichment: row,
    coleccion_nombre: idioma === 'en' ? row.coleccion_nombre : row.coleccion_nombre_es,
    translated_fields: idioma === 'en'
      ? { titulo: row.titulo_en, descripcion: row.descripcion_en }
      : { titulo: row.titulo, descripcion: row.descripcion },
  }));
}

// Fusiona duplicados museo+inventario, excluye fotos de sala y la fila
// dividida, y añade las piezas resultantes de la división. No muta las
// filas originales; la principal fusionada es una copia con las fotos de
// las filas absorbidas en imagenesAlternas.
function applyDuplicates(rows, idioma = 'es') {
  const groups = new Map();
  const singles = [];
  for (const row of rows) {
    const id = String(row.id);
    if (EXCLUDED_ROWS[id] || id === SPLIT_SOURCE_ID) continue;
    const key = inventoryKey(row);
    if (!key) { singles.push(row); continue; }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const out = [...singles];
  for (const group of groups.values()) {
    if (group.length === 1) { out.push(group[0]); continue; }
    const ranked = [...group].sort((a, b) => primaryScore(b) - primaryScore(a)
      || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
    const [primary, ...absorbed] = ranked;
    const museo = { ...(primary.museum_enrichment || {}) };
    const alternas = [...(museo.imagenes_alternas || [])];
    for (const dup of absorbed) {
      for (const img of [dup.imagen_url, dup.thumb_url]) {
        if (img && !alternas.includes(img) && img !== primary.imagen_url) alternas.push(img);
      }
      for (const img of (dup.museum_enrichment?.imagenes_alternas || [])) {
        if (img && !alternas.includes(img)) alternas.push(img);
      }
    }
    museo.imagenes_alternas = alternas;
    out.push({
      ...primary,
      museum_enrichment: museo,
      duplicados_fusionados: absorbed.map((r) => String(r.id)),
    });
  }

  // La división solo se añade si la fila fuente venía en el conjunto
  // (evita duplicar en endpoints parciales sin esa fila).
  if (rows.some((r) => String(r.id) === SPLIT_SOURCE_ID)) {
    out.push(...splitRows(idioma));
  }
  return out;
}

// Commons titles que el sync no debe reinsertar ni usar para pisar la fila
// principal: fotos de sala excluidas y la foto doble ya dividida. Las
// segundas fotos fusionadas sí pueden actualizar su fila en BD (la fusión
// al leer las sigue absorbiendo), pero su inventario ya está asociado a
// otra fila: el sync las salta para no chocar (ver sync-commons.js).
const EXCLUDED_COMMONS_TITLES = new Set([
  'File:Met, sala degli ori precolombiani.JPG',
  'File:Metropolitan Museum of Art (New York)-2 (44331804115).jpg',
  DATA.source_commons_title,
]);

function isExcludedCommonsTitle(title) {
  return Boolean(title) && EXCLUDED_COMMONS_TITLES.has(String(title).trim());
}

const SPLIT_ACCESSIONS = new Set((DATA.pieces || []).map((r) => r.numero_inventario));

function isSplitAccession(accession) {
  return Boolean(accession) && SPLIT_ACCESSIONS.has(String(accession).trim());
}

module.exports = {
  applyDuplicates,
  splitRows,
  inventoryKey,
  primaryScore,
  isExcludedCommonsTitle,
  isSplitAccession,
  EXCLUDED_ROWS,
  EXCLUDED_COMMONS_TITLES,
  SPLIT_SOURCE_ID,
  COLLECTION_COUNT_DELTAS,
};
