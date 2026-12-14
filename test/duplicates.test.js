'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {
  applyDuplicates, isExcludedCommonsTitle, isSplitAccession,
  COLLECTION_COUNT_DELTAS,
} = require('../lib/duplicates');

test('fusiona segunda foto del mismo museo+inventario como alterna', () => {
  const rows = [
    { id: '1', coleccion_id: 13, numero_inventario: '1962.32', titulo: 'Panel con mujer real', imagen_url: 'a.jpg', museum_enrichment: { imagenes_alternas: ['m.jpg'] } },
    { id: '2', coleccion_id: 13, numero_inventario: '1962.32', titulo: 'Clevelandart', imagen_url: 'b.jpg', thumb_url: 'b-thumb.jpg' },
  ];
  const out = applyDuplicates(rows);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, '1');
  assert.deepEqual(out[0].duplicados_fusionados, ['2']);
  assert.ok(out[0].museum_enrichment.imagenes_alternas.includes('b.jpg'));
  assert.equal(rows[0].museum_enrichment.imagenes_alternas.length, 1); // sin mutar
});

test('mismo título genérico con inventario distinto no se fusiona', () => {
  const rows = [
    { id: '1', coleccion_id: 1, numero_inventario: '2025.1225', titulo: 'Fragmento' },
    { id: '2', coleccion_id: 1, numero_inventario: '2025.1402', titulo: 'Fragmento' },
  ];
  assert.equal(applyDuplicates(rows).length, 2);
});

test('excluye fotos de sala del Met', () => {
  const rows = [{ id: '3058', coleccion_id: 25, numero_inventario: 'N/A' },
    { id: '3060', coleccion_id: 25, numero_inventario: 'N/A' },
    { id: '1', coleccion_id: 25, numero_inventario: '1979.206.482' }];
  assert.deepEqual(applyDuplicates(rows).map((r) => r.id), ['1']);
});

test('divide id2830 en llama 1955.374 y figurín 1945.31', () => {
  const out = applyDuplicates([{ id: '2830', coleccion_id: 23, numero_inventario: 'N/A' }]);
  assert.deepEqual(out.map((r) => r.numero_inventario), ['1955.374', '1945.31']);
  assert.ok(out.every((r) => r.coleccion_id === 23 && Array.isArray(r.imagenes_alternas)));
  assert.ok(out[0].museum_enrichment.imagenes_alternas.length >= 3);
  const en = applyDuplicates([{ id: '2830', coleccion_id: 23 }], 'en');
  assert.equal(en[0].translated_fields.titulo, 'Llama Figurine');
});

test('sin la fila fuente no se añaden las piezas divididas', () => {
  assert.equal(applyDuplicates([{ id: '1', coleccion_id: 23 }]).length, 1);
});

test('sync: títulos excluidos e inventarios de la división', () => {
  assert.equal(isExcludedCommonsTitle('File:Met, sala degli ori precolombiani.JPG'), true);
  assert.equal(isSplitAccession('1955.374'), true);
  assert.equal(isSplitAccession('1962.32'), false);
});

test('deltas de conteo auditados suman -24 (1,097 -> 1,073)', () => {
  assert.equal(Object.values(COLLECTION_COUNT_DELTAS).reduce((a, b) => a + b, 0), -24);
});
