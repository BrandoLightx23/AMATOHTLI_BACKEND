'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  getCoordinatesForRegion,
  getCountryFromRegion,
} = require('../lib/geography');

test('Calima maps to Colombia rather than Mexico', () => {
  assert.equal(getCountryFromRegion(null, 'Calima'), 'Colombia');
  assert.deepEqual(getCoordinatesForRegion(null, 'Cultura Calima'), [-74.2973, 4.5709]);
});

test('an explicit country in the origin takes precedence over culture labels', () => {
  assert.equal(getCountryFromRegion('Calima, Colombia', 'Azteca'), 'Colombia');
});

test('existing exact culture and place mappings remain available', () => {
  assert.equal(getCountryFromRegion(null, 'Cultura Inca'), 'Peru');
  assert.equal(getCountryFromRegion(null, 'Azteca'), 'Mexico');
  assert.equal(getCountryFromRegion(null, 'Valdivia'), 'Ecuador');
  assert.equal(getCountryFromRegion('Lima, Perú', null), 'Peru');
});

test('culture matching uses complete labels rather than incidental substrings', () => {
  assert.equal(getCountryFromRegion(null, 'Calimán'), 'Desconocido');
  assert.equal(getCountryFromRegion(null, 'Unknown'), 'Desconocido');
});

test('canonical culture names derive country like their variants', () => {
  assert.equal(getCountryFromRegion(null, 'Mexica'), 'Mexico');
  assert.equal(getCountryFromRegion(null, 'Aztec'), 'Mexico');
  assert.equal(getCountryFromRegion(null, 'Olmec'), 'Mexico');
  assert.equal(getCountryFromRegion(null, 'Mixtec'), 'Mexico');
  assert.equal(getCountryFromRegion(null, 'Zapotec'), 'Mexico');
  assert.equal(getCountryFromRegion(null, 'Wari'), 'Peru');
  assert.equal(getCountryFromRegion(null, 'Cultura Huari'), 'Peru');
  assert.equal(getCountryFromRegion(null, 'Nazca'), 'Peru');
  assert.equal(getCountryFromRegion(null, 'Lambayeque'), 'Peru');
  assert.equal(getCountryFromRegion(null, 'Tumaco-La Tolita'), 'Colombia');
  assert.equal(getCountryFromRegion(null, 'Tolita-Tumaco'), 'Colombia');
  assert.equal(getCountryFromRegion(null, 'Los Purépechas'), 'Mexico');
  assert.equal(getCountryFromRegion(null, 'Cultura De Mezcala'), 'Mexico');
});

test('El Perú-Waka is a Maya site in Petén, not the country Peru', () => {
  assert.equal(
    getCountryFromRegion("Guatemala, Department of the Petén, El Perú (also known as Waka')", 'Maya'),
    'Guatemala'
  );
  assert.equal(getCountryFromRegion('Lima, Perú', null), 'Peru');
});

test('named subregions derive their country', () => {
  assert.equal(getCountryFromRegion('The Sacred Well of Chichinitza', 'Maya'), 'Mexico');
  assert.equal(getCountryFromRegion('Mesoamerica, probably Jaina Island', 'Maya'), 'Mexico');
  assert.equal(getCountryFromRegion('Southern Nicoya region', 'Nicoya'), 'Costa Rica');
  assert.equal(getCountryFromRegion('Provincia de Carchi, Ecuador', null), 'Ecuador');
});
