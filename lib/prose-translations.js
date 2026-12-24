'use strict';

// Traducciones de prosa de museo de los overlays (2026-12-24).
//
// La prosa sustantiva de Cleveland (descripcion_museo en
// lib/museum-enrichment-data.json, filas de BD enriquecidas y filas
// virtuales de la colección amplia) no vive en objetos ni en
// objeto_traducciones, así que el pipeline de prosa no la veía y se
// servía en inglés en modo ES (62 descripciones en la auditoría).
// scripts/translate-prose.js la traduce en un equipo local y guarda el
// resultado en lib/prose-translations.json, clave = sha256 del texto
// fuente: textos repetidos entre piezas se traducen una sola vez y si
// el museo cambia el texto, el hash deja de coincidir y se vuelve a
// servir el original hasta la siguiente pasada (nunca una traducción
// vieja de otro texto). estado='revisada' es intocable por el pipeline.

const { createHash } = require('node:crypto');
const DATA = require('./prose-translations.json');

function proseHash(text) {
  return createHash('sha256').update(String(text).trim()).digest('hex');
}

// Heurística conservadora: solo se manda a traducir prosa que parece
// inglés; la prosa ya en español (p. ej. fichas manuales) pasa tal cual.
const EN_WORDS = /\b(the|and|of|was|were|with|from|this|that|probably|which|its|their|figure|vessel|wearing|depicts)\b/gi;
const ES_WORDS = /\b(el|la|los|las|una|con|del|probablemente|figura|vasija|representa|muestra)\b/gi;

function looksEnglish(text) {
  if (!text || typeof text !== 'string') return false;
  const en = (text.match(EN_WORDS) || []).length;
  const es = (text.match(ES_WORDS) || []).length;
  return en >= 3 && en > es;
}

function translatedMuseumProse(text, idioma = 'es', entries = DATA.entries || {}) {
  if (!text || idioma !== 'es') return text || null;
  const entry = entries[proseHash(text)];
  return entry && typeof entry.es === 'string' && entry.es.trim() ? entry.es : text;
}

module.exports = { DATA, proseHash, looksEnglish, translatedMuseumProse };
