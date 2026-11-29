'use strict';

// Normalización de `estilo_cultura`.
//
// La base acumula variantes del mismo valor que ensucian el filtro de
// culturas del front: "Colima" / "Colima (?)", "Cultura chancay" /
// "Cultura Chancay", "Cocle" / "Coclé", y valores combinados
// "Cultura chancay, Cultura chimú". Esta función produce una forma
// canónica para que el filtro agrupe correctamente.

const ALIASES = new Map([
  ['cocle', 'Coclé'],
]);

function normalizeSegment(segment) {
  let s = String(segment).trim().replace(/\s+/g, ' ');
  // Quitar marcadores de incertidumbre al final: "Colima (?)" -> "Colima".
  s = s.replace(/\s*\(\?\)\s*$/, '').replace(/\s*\?$/, '').trim();
  if (!s) return '';
  const key = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (ALIASES.has(key)) return ALIASES.get(key);
  // Title case por palabra, conservando acentos.
  return s
    .toLowerCase()
    .replace(/(^|[\s\-'])([a-záéíóúñü])/g, (m, prefix, ch) => prefix + ch.toUpperCase());
}

function normalizeCulture(value) {
  if (value == null) return null;
  const str = String(value).trim();
  if (!str) return null;
  const parts = str.split(',').map(normalizeSegment).filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

module.exports = { normalizeCulture };
