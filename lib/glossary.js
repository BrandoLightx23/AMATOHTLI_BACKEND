'use strict';

// Glosario de dominio AMATOHTLI (2026-12-24).
// Fuente única: lib/glosario-museo.tsv (EN, ES, categoría, tipo).
// - Vocabulario controlado (material/tipo/cultura/fecha/créditos) se
//   resuelve con este diccionario, nunca con MT.
// - La prosa va a MT con los términos como diccionario dinámico (Azure)
//   o glosario (DeepL); ver scripts/translate-prose.js.
// - tipo=no-traducir: nombre propio/cultura que se conserva tal cual.

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_TSV = path.join(__dirname, 'glosario-museo.tsv');

// Artefactos conocidos de MT literal: si aparecen en una traducción ES,
// la corrida los marca y no guarda esa ficha (lista negra de regresión).
const ARTIFACT_BLACKLIST_ES = [
  'deslizamiento',
  'arcilla de fuego',
  'arcilla, quema',
  'oro martillo',
  'figura fija',
  'remolques',
  'cuchara de limón',
  'forma gratuita',
  'rojo quemado',
  'hueso de olor',
  'encarnado',
];

function parseGlossaryTsv(text) {
  const entries = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [en, es, categoria, tipo] = line.split('\t').map(s => (s || '').trim());
    if (!en || !es || en === 'en') continue; // encabezado
    entries.push({ en, es, categoria: categoria || 'general', tipo: tipo || 'termino' });
  }
  return entries;
}

let cached = null;
function loadGlossary(tsvPath = DEFAULT_TSV) {
  if (cached && tsvPath === DEFAULT_TSV) return cached;
  const entries = parseGlossaryTsv(fs.readFileSync(tsvPath, 'utf8'));
  if (tsvPath === DEFAULT_TSV) cached = entries;
  return entries;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Pares [buscar, reemplazar] en la dirección pedida, frase completa,
// de la más larga a la más corta, conservando mayúscula inicial.
function glossaryPairs(entries, direction = 'en-es') {
  return entries
    .filter(e => e.tipo !== 'no-traducir')
    .map(e => (direction === 'es-en' ? [e.es, e.en] : [e.en, e.es]))
    .sort((a, b) => b[0].length - a[0].length);
}

function applyGlossary(text, entries, direction = 'en-es') {
  if (typeof text !== 'string' || !text) return text;
  let out = text;
  for (const [from, to] of glossaryPairs(entries, direction)) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(from)}(?![\\p{L}\\p{N}])`, 'giu');
    out = out.replace(re, (match) => {
      if (match[0] === match[0].toUpperCase() && match[0] !== match[0].toLowerCase()
        && to[0] === to[0].toLowerCase()) {
        return to[0].toUpperCase() + to.slice(1);
      }
      return to;
    });
  }
  return out;
}

// Azure dynamic dictionary: envuelve cada término presente en el texto con
// <mstrans:dictionary translation="engobe">slip</mstrans:dictionary> y la
// petición va con textType=html. Los no-traducir se fuerzan a sí mismos.
function azureDictionaryMarkup(text, entries, direction = 'en-es') {
  if (typeof text !== 'string' || !text) return text;
  let out = text;
  const pairs = entries
    .map(e => (direction === 'es-en' ? [e.es, e.en] : [e.en, e.es]))
    .sort((a, b) => b[0].length - a[0].length);
  for (const [from, to] of pairs) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(from)}(?![\\p{L}\\p{N}])`, 'giu');
    out = out.replace(re, match => `<mstrans:dictionary translation="${to}">${match}</mstrans:dictionary>`);
  }
  return out;
}

// TSV de dos columnas para subir como glosario a DeepL.
function deeplGlossaryTsv(entries, direction = 'en-es') {
  return entries
    .map(e => (direction === 'es-en' ? `${e.es}\t${e.en}` : `${e.en}\t${e.es}`))
    .join('\n');
}

function checkArtifacts(text, idioma = 'es') {
  if (typeof text !== 'string' || idioma !== 'es') return [];
  const lower = text.toLowerCase();
  return ARTIFACT_BLACKLIST_ES.filter(a => lower.includes(a));
}

module.exports = {
  ARTIFACT_BLACKLIST_ES,
  parseGlossaryTsv,
  loadGlossary,
  glossaryPairs,
  applyGlossary,
  azureDictionaryMarkup,
  deeplGlossaryTsv,
  checkArtifacts,
};
