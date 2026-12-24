'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {
  normalizeUncertainty, localizeCulture, localizeMuseumCulture,
  localizePlace, localizeDateText, localizeMaterial, localizeType, localizeTitle,
} = require('../lib/localize');

test('cultura dudosa se expresa como atribución incierta', () => {
  assert.equal(localizeMuseumCulture('Colima (?)', 'es'), 'Colima (atribución incierta)');
  assert.equal(localizeMuseumCulture('Colima (?)', 'en'), 'Colima (uncertain attribution)');
  assert.equal(localizeCulture('Arica(?)', 'es'), 'Arica (atribución incierta)');
});

test('lugar dudoso se expresa como posiblemente, sin perder la duda', () => {
  assert.equal(localizePlace('Bolivia (?)', 'es'), 'posiblemente Bolivia');
  assert.equal(localizePlace('Bolivia (?)', 'en'), 'possibly Bolivia');
  assert.equal(localizePlace('Caribe, República Dominicana (?)', 'es'),
    'Caribe, posiblemente República Dominicana');
});

test('fecha, material, tipo y título dudosos en palabras', () => {
  assert.equal(localizeDateText('siglos V–IV a. C. (?)', 'es'),
    'siglos V–IV a. C. (fecha incierta)');
  assert.equal(localizeMaterial('Jade (?)', 'en'), 'Jade (uncertain identification)');
  assert.equal(localizeType('Cuenco (?)', 'es'), 'Cuenco (identificación incierta)');
  assert.equal(normalizeUncertainty('sin duda', 'es', 'culture'), 'sin duda');
});

test('duda dentro de paréntesis conserva el segmento', () => {
  assert.equal(
    localizeTitle('Finial with Bird (Harpy Eagle with Royal Flycatcher Crest?)', 'en'),
    'Finial with Bird (Harpy Eagle with Royal Flycatcher Crest, uncertain identification)');
});
