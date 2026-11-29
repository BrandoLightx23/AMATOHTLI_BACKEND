'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { normalizeCulture } = require('../lib/cultures');

test('quita el marcador de incertidumbre y agrupa variantes', () => {
  assert.equal(normalizeCulture('Colima (?)'), 'Colima');
  assert.equal(normalizeCulture('Colombia (?)'), 'Colombia');
  assert.equal(normalizeCulture('  Colima  '), 'Colima');
});

test('unifica capitalización', () => {
  assert.equal(normalizeCulture('Cultura chancay'), 'Cultura Chancay');
  assert.equal(normalizeCulture('Cultura Bahía'), 'Cultura Bahía');
  assert.equal(normalizeCulture('CULTURA CHAVÍN'), 'Cultura Chavín');
  assert.equal(normalizeCulture('Condorhuasi-Alamito'), 'Condorhuasi-Alamito');
});

test('restaura acentos conocidos', () => {
  assert.equal(normalizeCulture('Cocle'), 'Coclé');
  assert.equal(normalizeCulture('cocle'), 'Coclé');
});

test('normaliza valores combinados por segmento', () => {
  assert.equal(
    normalizeCulture('Cultura chancay, Cultura chimú'),
    'Cultura Chancay, Cultura Chimú'
  );
  assert.equal(
    normalizeCulture('Cultura chavín, Cultura cupisnique, Cultura Salinar'),
    'Cultura Chavín, Cultura Cupisnique, Cultura Salinar'
  );
});

test('valores vacíos o desconocidos', () => {
  assert.equal(normalizeCulture(null), null);
  assert.equal(normalizeCulture(''), null);
  assert.equal(normalizeCulture('   '), null);
  assert.equal(normalizeCulture('(?)'), null);
});
