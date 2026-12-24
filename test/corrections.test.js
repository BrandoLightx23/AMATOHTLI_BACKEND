'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { applyCorrections, isExcluded, CORRECTIONS } = require('../lib/corrections');

test('excluye la copa Kuba 2025.336', () => {
  assert.equal(isExcluded('2025.336'), true);
  const rows = applyCorrections([{ numero_inventario: '2025.336' }, { numero_inventario: '2025.614', fecha: 'x' }]);
  assert.equal(rows.length, 1);
});
test('Valdivia queda 2300–2000 a. C.', () => {
  const [r] = applyCorrections([{ numero_inventario: '2025.614', fecha: '2300 a. C. – 2000 d. C.' }]);
  assert.equal(r.fecha, '2300 a. C. – 2000 a. C.');
});
test('fechas recuperadas y T-076 presentes', () => {
  assert.equal(CORRECTIONS['2025.618'].fecha, 'alrededor de 3000 a. C.');
  assert.equal(CORRECTIONS['2025.921'].estilo_cultura, 'Cultura Sicán');
  assert.equal(Object.keys(CORRECTIONS).length, 50);
});
test('filas sin corrección pasan intactas y sin mutar', () => {
  const row = { numero_inventario: '2025.999', fecha: '100 d. C.' };
  const [r] = applyCorrections([row]);
  assert.equal(r, row);
});

test('títulos recuperados pisan Sin título/Untitled en ES y EN', () => {
  const row = { id: 2832, numero_inventario: '1940.509', titulo: 'Sin título', translated_fields: { titulo: 'Sin título' } };
  const [es] = applyCorrections([row], 'es');
  assert.equal(es.titulo, 'Adorno de frente');
  assert.equal(es.translated_fields.titulo, 'Adorno de frente');
  const [en] = applyCorrections([{ ...row, translated_fields: { titulo: 'Untitled' } }], 'en');
  assert.equal(en.titulo, 'Forehead Ornament');
  assert.equal(en.translated_fields.titulo, 'Forehead Ornament');
  // No muta la fila original.
  assert.equal(row.titulo, 'Sin título');
});
test('título recuperado no aplica a otra fila con el mismo inventario', () => {
  const row = { id: 9999, numero_inventario: '1940.509', titulo: 'Otra pieza' };
  const [r] = applyCorrections([row], 'es');
  assert.equal(r, row);
});

test('artefacto tipo cultura se reemplaza por tipo del museo', () => {
  const row = { id: 2942, numero_inventario: '1979.206.887', tipo_objeto: 'Maya (?)', translated_fields: { tipo_objeto: 'Maya (?)' } };
  const [es] = applyCorrections([row], 'es');
  assert.equal(es.tipo_objeto, 'Metate');
  assert.equal(es.translated_fields.tipo_objeto, 'Metate');
});

test('flauta de Nopiloa: título-nombre de archivo y metadatos recuperados por id', () => {
  const row = { id: 2879, numero_inventario: 'N/A', titulo: 'WLA lacma 300 cerámica flauta', translated_fields: { titulo: 'WLA lacma 300 cerámica flauta' } };
  const [es] = applyCorrections([row], 'es');
  assert.equal(es.titulo, 'Flauta de Nopiloa');
  assert.equal(es.numero_inventario, 'M.90.168.46');
  assert.equal(es.fecha, '300 d. C. – 500 d. C.');
  assert.equal(es.dimensiones, '35.56 × 17.15 × 10.80 cm');
  assert.equal(es.material_tecnica, 'Cerámica pintada con engobe');
  assert.equal(es.translated_fields.material_tecnica, 'Cerámica pintada con engobe');
  const [en] = applyCorrections([row], 'en');
  assert.equal(en.titulo, 'Nopiloa Flute');
  assert.equal(en.material_tecnica, 'Slip-painted ceramic');
  assert.equal(row.titulo, 'WLA lacma 300 cerámica flauta');
});
