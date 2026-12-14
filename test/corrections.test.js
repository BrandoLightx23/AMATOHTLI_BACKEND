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
  assert.equal(Object.keys(CORRECTIONS).length, 37);
});
test('filas sin corrección pasan intactas y sin mutar', () => {
  const row = { numero_inventario: '2025.999', fecha: '100 d. C.' };
  const [r] = applyCorrections([row]);
  assert.equal(r, row);
});
