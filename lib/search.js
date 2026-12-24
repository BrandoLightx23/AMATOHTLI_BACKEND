'use strict';

// Búsqueda del catálogo (2026-12-14).
//
// Antes el buscador solo miraba título, lugar, cultura, material e
// inventario, con la frase completa y sensible a acentos: «cosijo» daba 0
// aunque la descripción sustantiva de la pieza 1965.33 dice «(Cosijo)», y
// «Peru»/«Perú» devolvían totales distintos. Al suprimirse las
// descripciones plantilla (lib/descriptions.js) la búsqueda ya no puede
// apoyarse en ese texto redundante: indexa directamente los metadatos.
//
// Reglas: insensible a acentos y mayúsculas, consulta tokenizada con AND
// (cada token puede estar en un campo distinto) y coincidencia por
// subcadena, para que un inventario parcial («2025.117») también encuentre.

// Campos del objeto ya mapeado (mapRowToObject) que entran al índice.
// descripcion/descripcionCompleta ya son solo prosa sustantiva
// (pickDescription); descripcionMuseo es la prosa del museo dueño.
const SEARCH_FIELDS = [
  'titulo',
  'estilo_cultura',
  'culturaOriginal',
  'culturaMuseo',
  'material_tecnica',
  'materiales',
  'tecnicas',
  'materialOriginal',
  'material_original',
  'numero_inventario',
  'claveMuseo',
  'coleccion_nombre',
  'pais',
  'lugar_origen',
  'lugarHallazgo',
  'region',
  'fecha',
  'fechaMuseo',
  'yearRaw',
  'autor',
  'tipo_objeto',
  'otras_denominaciones',
  'descripcion',
  'descripcionCompleta',
  'descripcionMuseo',
  'creditos',
];

/** Minúsculas sin diacríticos: «Perú» y «peru» normalizan igual. */
function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/đ/g, 'd')
    .replace(/ł/g, 'l')
    .toLowerCase();
}

/**
 * Tokens de la consulta ya normalizados. Se recorta la puntuación de los
 * extremos («(cosijo)» -> «cosijo») pero se conserva la interna, para que
 * inventarios como «2025.1172» sigan siendo un solo token.
 */
function tokenizeQuery(query) {
  return normalizeSearchText(query)
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
}

/**
 * Valores indexables de un objeto mapeado, más valores extra de la fila
 * cruda (título sin traducir, material original del museo, etc.).
 */
function searchValues(objeto, extraValues = []) {
  const values = [];
  const push = (value) => {
    if (Array.isArray(value)) value.forEach(push);
    else if (typeof value === 'string' && value.trim()) values.push(value);
    else if (typeof value === 'number' && Number.isFinite(value)) values.push(String(value));
  };
  if (objeto) for (const field of SEARCH_FIELDS) push(objeto[field]);
  for (const value of extraValues) push(value);
  return values;
}

/** AND de tokens: cada token debe aparecer en algún valor indexado. */
function matchesSearchQuery(values, query) {
  const tokens = tokenizeQuery(query);
  if (!tokens.length) return false;
  const haystack = values.map(normalizeSearchText).join(' ');
  return tokens.every((token) => haystack.includes(token));
}

/** Subcadena insensible a acentos, para filtros de un solo valor. */
function matchesSearchText(value, needle) {
  const normalizedNeedle = normalizeSearchText(needle).trim();
  if (!normalizedNeedle) return true;
  return normalizeSearchText(value).includes(normalizedNeedle);
}

module.exports = {
  SEARCH_FIELDS,
  normalizeSearchText,
  tokenizeQuery,
  searchValues,
  matchesSearchQuery,
  matchesSearchText,
};
