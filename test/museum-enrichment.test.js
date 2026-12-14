'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {
  DATA,
  VIRTUAL_COLLECTION,
  IMPORTS,
  applyMuseumEnrichment,
  virtualRows,
  isImportedAccession,
} = require('../lib/museum-enrichment');

test('importaciones Cleveland net-new son 34 y únicas', () => {
  assert.equal(IMPORTS.length, 34);
  assert.equal(new Set(IMPORTS.map((r) => r.numero_inventario)).size, 34);
  assert.ok(IMPORTS.every((r) => r.coleccion_slug === VIRTUAL_COLLECTION.slug));
  assert.ok(isImportedAccession('1995.244'));
  assert.ok(isImportedAccession('1967.29'));
});

test('enriquecimiento Cleveland y Met presente', () => {
  const values = Object.values(DATA.enrichment);
  assert.ok(values.filter((r) => r.museo_api === 'cleveland').length >= 35);
  assert.ok(values.filter((r) => r.museo_api === 'met').length >= 240);
  const sample = values.find((r) => r.clave_museo === '1990.180');
  assert.ok(sample);
  assert.ok(sample.creditos);
});

test('applyMuseumEnrichment no muta la fila original', () => {
  const [id, rec] = Object.entries(DATA.enrichment)[0];
  const row = { id, fecha: 'antes', numero_inventario: 'N/A' };
  const [out] = applyMuseumEnrichment([row]);
  assert.equal(row.fecha, 'antes');
  assert.equal(out.fecha, rec.fecha);
  assert.equal(out.museum_enrichment, rec);
});

test('filas virtuales ES/EN con título localizado', () => {
  const es = virtualRows('es').find((r) => r.numero_inventario === '1995.244');
  const en = virtualRows('en').find((r) => r.numero_inventario === '1995.244');
  assert.ok(es && en);
  assert.equal(es.translated_fields.titulo, es.titulo);
  assert.equal(en.translated_fields.titulo, 'Spatula');
  assert.equal(es.ubicacion_precision, 'region');
});
