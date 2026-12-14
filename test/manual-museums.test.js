'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {
  ENRICHMENT, IMPORTS, VIRTUAL_COLLECTION,
  applyManualMuseums, manualVirtualRows,
  isManualImportedAccession, isManualImportedCommonsTitle,
} = require('../lib/manual-museums');

test('enriquecimiento manual: 26 filas LACMA/Birmingham con fuente oficial', () => {
  assert.equal(Object.keys(ENRICHMENT).length, 26);
  for (const rec of Object.values(ENRICHMENT)) {
    assert.match(rec.url_objeto, /^https:\/\/(collections\.lacma\.org|www\.artsbma\.org)\//);
    assert.ok(rec.fuente_metadatos);
  }
});

test('applyManualMuseums aplica campos sin mutar la fila original', () => {
  const row = { id: '2856', numero_inventario: 'N/A', creditos: '' };
  const [out] = applyManualMuseums([row]);
  assert.equal(out.numero_inventario, 'M.71.73.313');
  assert.equal(out.creditos, 'The Phil Berg Collection');
  assert.equal(row.numero_inventario, 'N/A');
});

test('importaciones MCHAP: 5 piezas con código y crédito MCHAP', () => {
  assert.equal(IMPORTS.length, 7);
  assert.equal(VIRTUAL_COLLECTION.id, 45);
  for (const row of IMPORTS) {
    assert.match(row.numero_inventario, /^MCHAP \d{4}$/);
    assert.ok(row.creditos.includes(row.numero_inventario));
    assert.match(row.url_objeto, /^https:\/\/precolombino\.cl\//);
    assert.ok(row.fecha && row.estilo_cultura && row.dimensiones);
  }
});

test('virtual rows ES/EN y guardas de sync', () => {
  const es = manualVirtualRows('es');
  const en = manualVirtualRows('en');
  assert.equal(es.length, 7);
  assert.equal(es[0].coleccion_nombre, es[0].coleccion_nombre_es);
  assert.notEqual(en[0].translated_fields.titulo, '');
  assert.ok(isManualImportedAccession('MCHAP 1640'));
  assert.ok(!isManualImportedAccession('MCHAP 9999'));
  assert.ok(isManualImportedCommonsTitle(es[0].commons_title));
});

test('precisión de ubicación honesta en importadas', () => {
  for (const row of IMPORTS) {
    if (row.lat == null) assert.equal(row.ubicacion_precision, null);
    else assert.equal(row.ubicacion_precision, 'region');
  }
});
