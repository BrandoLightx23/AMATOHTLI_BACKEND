'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { normalizeMaterial, unknownMaterialTerms } = require('../lib/materials');

test('materiales: compuestos se clasifican en material y técnica canónicos', () => {
  const r = normalizeMaterial('arcilla, cocción, pintura', 'es');
  assert.equal(r.display, 'Arcilla, cocción, pintura');
  assert.deepEqual(r.materiales, ['Cerámica']);
  assert.deepEqual(r.tecnicas, ['Cocción', 'Pintura']);
  const en = normalizeMaterial('clay, firing, painting', 'en');
  assert.deepEqual(en.materiales, ['Ceramic']);
  assert.deepEqual(en.tecnicas, ['Firing', 'Painting']);
});

test('materiales: sinónimos y mayúsculas se unifican', () => {
  assert.deepEqual(normalizeMaterial('roca, lijado, pulido', 'es').materiales, ['Piedra']);
  assert.equal(normalizeMaterial('piedra', 'es').display, 'Piedra');
  assert.equal(normalizeMaterial('Piedra', 'en').display, 'Stone');
  assert.deepEqual(normalizeMaterial('AuCu, dorado', 'es').materiales,
    ['Aleación de oro y cobre']);
  assert.deepEqual(normalizeMaterial('AuCu, dorado', 'es').tecnicas, ['Dorado']);
  assert.equal(normalizeMaterial('Serpentinas', 'es').display, 'Serpentina');
  assert.deepEqual(normalizeMaterial('concha de gasterópodo, concha', 'es').materiales,
    ['Concha']);
  assert.deepEqual(normalizeMaterial('oro fundido', 'es').materiales, ['Oro']);
  assert.deepEqual(normalizeMaterial('oro fundido', 'es').tecnicas, ['Fundido']);
});

test('materiales: engobe pegado a la cerámica (Jaina)', () => {
  const r = normalizeMaterial('Arcilla cocida con engobe', 'es');
  assert.equal(r.display, 'Arcilla cocida con engobe');
  assert.deepEqual(r.materiales, ['Cerámica', 'Engobe']);
  assert.equal(normalizeMaterial('Fired clay and slip', 'en').display,
    'Fired clay with slip');
});

test('materiales: desconocido pasa tal cual y queda reportable', () => {
  const r = normalizeMaterial('unobtainium, cocción', 'es');
  assert.equal(r.display, 'Unobtainium, cocción');
  assert.deepEqual(r.desconocidos, ['unobtainium']);
  assert.ok(unknownMaterialTerms().includes('unobtainium'));
});

test('materiales: N/A y vacío no inventan', () => {
  assert.deepEqual(normalizeMaterial('N/A', 'es').materiales, []);
  assert.deepEqual(normalizeMaterial('', 'en').materiales, []);
  assert.deepEqual(normalizeMaterial(null, 'es').materiales, []);
});
