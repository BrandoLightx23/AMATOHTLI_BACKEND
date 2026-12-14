'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { ENTRADAS, applyLocations, classifyPrecision } = require('../lib/locations');
const { applyCorrections } = require('../lib/corrections');

test('classifyPrecision: centroide de país no es registrada', () => {
  assert.equal(classifyPrecision({ lat: -9.4, lon: -76, lugar_origen: 'Perú' }), 'pais');
  assert.equal(classifyPrecision({ lat: 23, lon: -102, lugar_origen: 'México' }), 'pais');
  assert.equal(classifyPrecision({ lat: -1, lon: -78, lugar_origen: 'Ecuador, Colombia' }), 'pais');
});

test('classifyPrecision: centroide de estado es region', () => {
  assert.equal(classifyPrecision({ lat: 19.21, lon: -101.91, lugar_origen: 'Michoacán, México' }), 'region');
  assert.equal(classifyPrecision({ lat: 17.613055555556, lon: -99.95, lugar_origen: 'Guerrero, México' }), 'region');
  assert.equal(classifyPrecision({ lat: 0.75, lon: -78.083333333333, lugar_origen: 'Provincia de Carchi, Ecuador' }), 'region');
});

test('classifyPrecision: sitio nombrado sí es registrada', () => {
  assert.equal(classifyPrecision({ lat: 19.6925, lon: -98.843888888889, lugar_origen: 'Teotihuacan' }), 'registrada');
  assert.equal(classifyPrecision({ lat: 17.222094444444, lon: -89.623613888889, lugar_origen: 'Tikal' }), 'registrada');
  assert.equal(classifyPrecision({ lat: null, lon: null, lugar_origen: 'Perú' }), null);
});

test('overlay geocodifica a región con fuente, sin mutar', () => {
  const row = { id: '2797', numero_inventario: '1947.176', lugar_origen: 'The Sacred Well of Chichinitza', lat: null, lon: null };
  const [out] = applyLocations([row]);
  assert.equal(row.lat, null);
  assert.equal(out.ubicacion_precision, 'region');
  assert.equal(out.pais_override, 'Mexico'); // Chichén Itzá, Yucatán
  assert.ok(Math.abs(out.lon - -88.57) < 0.01 && Math.abs(out.lat - 20.68) < 0.01);
  assert.match(out.ubicacion_fuente, /Chichén Itzá/);
});

test('Waka: pais Guatemala, coords de Petén sin cambio', () => {
  const row = {
    id: 'cma-1967.29', numero_inventario: '1967.29',
    lugar_origen: "Guatemala, Department of the Petén, El Perú (also known as Waka')",
    lat: 16.9256, lon: -89.8988, ubicacion_precision: 'region',
  };
  const [out] = applyLocations([row]);
  assert.equal(out.pais_override, 'Guatemala');
  assert.equal(out.lat, 16.9256);
  assert.equal(out.ubicacion_precision, 'region');
});

test('Teotihuacan, Michoacán: texto corregido a Estado de México', () => {
  const entries = Object.values(ENTRADAS).filter((e) => e.lugar_origen === 'Teotihuacan, Estado de México');
  assert.equal(entries.length, 3);
  assert.ok(entries.every((e) => e.precision === 'registrada'));
});

test('filas sin entrada ni coords quedan intactas (sin ubicación honesta)', () => {
  const row = { id: '89', numero_inventario: '2025.1273', lugar_origen: '', lat: null, lon: null };
  const [out] = applyLocations([row]);
  assert.equal(out, row);
});

test('reclasifica registrada heredada según granularidad', () => {
  const [pais] = applyLocations([{ id: 'x1', lugar_origen: 'Perú', lat: -9.4, lon: -76 }]);
  assert.equal(pais.ubicacion_precision, 'pais');
  const [region] = applyLocations([{ id: 'x2', lugar_origen: 'Michoacán, México', lat: 19.21, lon: -101.91 }]);
  assert.equal(region.ubicacion_precision, 'region');
});

test('corrections sigue ganando tras locations', () => {
  const rows = applyCorrections(applyLocations([
    { id: 'x3', numero_inventario: '2025.921', estilo_cultura: 'Desconocida', lugar_origen: 'Perú', lat: -9.4, lon: -76 },
    { id: 'x4', numero_inventario: '2025.336', lugar_origen: 'Perú', lat: -9.4, lon: -76 },
  ]));
  assert.equal(rows.length, 1); // copa Kuba excluida
  assert.equal(rows[0].estilo_cultura, 'Cultura Sicán');
  assert.equal(rows[0].ubicacion_precision, 'pais');
});

test('todas las entradas traen fuente y precisión válida', () => {
  const entries = Object.entries(ENTRADAS);
  assert.ok(entries.length >= 200);
  for (const [id, e] of entries) {
    assert.ok(e.fuente, `sin fuente: ${id}`);
    assert.ok(['region', 'pais', 'registrada'].includes(e.precision), `precisión inválida: ${id}`);
    assert.ok(Number.isFinite(e.lat) && Number.isFinite(e.lon), `coords inválidas: ${id}`);
    assert.ok(e.lat >= -60 && e.lat <= 75 && e.lon >= -180 && e.lon <= -30, `coords fuera de América: ${id}`);
  }
});
