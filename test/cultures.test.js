'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { normalizeCulture } = require('../lib/cultures');

test('quita el marcador de incertidumbre y agrupa variantes', () => {
  assert.equal(normalizeCulture('Colima (?)'), 'Colima');
  assert.equal(normalizeCulture('Colombia (?)'), 'Colombia');
  assert.equal(normalizeCulture('  Colima  '), 'Colima');
});

test('retira el prefijo Cultura/Pueblo y unifica capitalización', () => {
  assert.equal(normalizeCulture('Cultura chancay'), 'Chancay');
  assert.equal(normalizeCulture('Cultura Bahía'), 'Bahía');
  assert.equal(normalizeCulture('CULTURA CHAVÍN'), 'Chavín');
  assert.equal(normalizeCulture('Cultura De Mezcala'), 'Mezcala');
  assert.equal(normalizeCulture('Cultura De Tlatilco'), 'Tlatilco');
  assert.equal(normalizeCulture('Pueblo Mixteco'), 'Mixteca');
  assert.equal(normalizeCulture('Condorhuasi-Alamito'), 'Condorhuasi-Alamito');
});

test('restaura acentos conocidos', () => {
  assert.equal(normalizeCulture('Cocle'), 'Coclé');
  assert.equal(normalizeCulture('cocle'), 'Coclé');
  assert.equal(normalizeCulture('Chavin'), 'Chavín');
  assert.equal(normalizeCulture('Cultura Chavín'), 'Chavín');
  assert.equal(normalizeCulture('Chimu'), 'Chimú');
  assert.equal(normalizeCulture('Sican'), 'Sicán');
  assert.equal(normalizeCulture('Teotihuacan'), 'Teotihuacán');
  assert.equal(normalizeCulture('Michoacan'), 'Michoacán');
  assert.equal(normalizeCulture('Pachacamac'), 'Pachacámac');
  assert.equal(normalizeCulture("Mi'Kmaq"), "Mi'kmaq");
});

test('fusiona casi-duplicados de la auditoría 2026-12-14', () => {
  assert.equal(normalizeCulture('Cultura Maya'), 'Maya');
  assert.equal(normalizeCulture('Maya'), 'Maya');
  assert.equal(normalizeCulture('Taironas'), 'Tairona');
  assert.equal(normalizeCulture('Tolita-Tumaco'), 'Tumaco-La Tolita');
  assert.equal(normalizeCulture('Cultura Tumaco-La Tolita'), 'Tumaco-La Tolita');
  assert.equal(normalizeCulture('Cultura Huari'), 'Wari');
  assert.equal(normalizeCulture('Wari'), 'Wari');
  assert.equal(normalizeCulture('Nasca'), 'Nazca');
  assert.equal(normalizeCulture('Cultura Nazca'), 'Nazca');
  assert.equal(normalizeCulture('Departamento De Ica'), 'Ica');
  assert.equal(normalizeCulture('Regiones Del Estado De Jalisco'), 'Jalisco');
});

test('formas en inglés -> canónico ES', () => {
  assert.equal(normalizeCulture('Aztecas'), 'Mexica');
  assert.equal(normalizeCulture('Aztec'), 'Mexica');
  assert.equal(normalizeCulture('Mexica (aztec)'), 'Mexica');
  assert.equal(normalizeCulture('Olmec'), 'Olmeca');
  assert.equal(normalizeCulture('Mixtec'), 'Mixteca');
  assert.equal(normalizeCulture('Zapotec'), 'Zapoteco');
  assert.equal(normalizeCulture('Toltec'), 'Tolteca');
  assert.equal(normalizeCulture('Huastec'), 'Huasteco');
  assert.equal(normalizeCulture('Chontal People'), 'Chontal');
  assert.equal(normalizeCulture('Classic Veracruz'), 'Veracruz clásico');
});

test('decisiones editoriales: distintos que no se fusionan', () => {
  // Sicán y Lambayeque: misma cultura, canonicales separados (overlay curado).
  assert.equal(normalizeCulture('Cultura Sicán'), 'Sicán');
  assert.equal(normalizeCulture('Cultura Lambayeque'), 'Lambayeque');
  // Provincia (geografía) != Purépecha (atribución).
  assert.equal(normalizeCulture('Provincia De Michoacán'), 'Michoacán');
  assert.equal(normalizeCulture('Los Purépechas'), 'Purépecha');
  // Veracruz centro se fusiona; Veracruz clásico queda distinto.
  assert.equal(normalizeCulture('Cultura Del Centro De Veracruz'), 'Veracruz');
  assert.equal(normalizeCulture('Veracruz'), 'Veracruz');
  assert.equal(normalizeCulture('Guanacaste-Nicoya'), 'Guanacaste-Nicoya');
  assert.equal(normalizeCulture('Nicoya'), 'Nicoya');
  assert.equal(normalizeCulture('Coclé (parita)'), 'Coclé (Parita)');
});

test('valores completos con geografía errónea/redundante', () => {
  assert.equal(normalizeCulture('Teotihuacan, Michoacán'), 'Teotihuacán');
  assert.equal(normalizeCulture('Honduras; Maya'), 'Maya');
  assert.equal(normalizeCulture('Honduras; Maya (?)'), 'Maya');
  assert.equal(normalizeCulture('Peru; north coast (?)'), 'North Coast');
  assert.equal(normalizeCulture('Peru; North Coast'), 'North Coast');
  assert.equal(normalizeCulture('Peru Or Ecuador'), 'Ecuador o Peru');
  assert.equal(normalizeCulture('Ecuador Or Peru'), 'Ecuador o Peru');
});

test('normaliza valores combinados por segmento', () => {
  assert.equal(normalizeCulture('Cultura chancay, Cultura chimú'), 'Chancay, Chimú');
  assert.equal(
    normalizeCulture('Cultura chavín, Cultura cupisnique, Cultura Salinar'),
    'Chavín, Cupisnique, Salinar'
  );
  assert.equal(normalizeCulture('Chimú Or Chancay'), 'Chimú o Chancay');
  assert.equal(normalizeCulture('Cultura Chimú, Civilización Incaica'), 'Chimú, Inca');
});

test('valores vacíos o desconocidos', () => {
  assert.equal(normalizeCulture(null), null);
  assert.equal(normalizeCulture(''), null);
  assert.equal(normalizeCulture('   '), null);
  assert.equal(normalizeCulture('(?)'), null);
  assert.equal(normalizeCulture('Desconocida'), 'Desconocida');
});
