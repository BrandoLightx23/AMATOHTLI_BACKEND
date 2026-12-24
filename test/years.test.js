'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { parseFechaInterval, deriveYear } = require('../lib/years');

// Tabla construida con fechas reales del catálogo (QA-01).
const CASES = [
  ['600 a. C. – 200 a. C.', [-600, -200], -400],
  ['1000–400 a. C.', [-1000, -400], -700],
  ['2300 a. C. – 2000 a. C.', [-2300, -2000], -2150],
  ['2000–1800 a. C.', [-2000, -1800], -1900],
  ['alrededor de 3000 a. C.', [-3000, -3000], -3000],
  ['700 a. C. – 100 d. C.', [-700, 100], -300],
  ['99 a. C. – 1 d. C.', [-99, 1], -49],
  ['350 a. C.–60 d. C.', [-350, 60], -145],
  ['500 a. C.–500 d. C.', [-500, 500], 0],
  ['1 d. C. – 800 d. C.', [1, 800], 401],
  ['siglos 1–8 d. C.', [0, 800], 400],
  ['siglos 12–9 a. C.', [-1200, -800], -1000],
  ['siglo 3 a. C.–siglo 4 d. C.', [-300, 400], 50],
  ['siglo XIV d. C.', [1300, 1400], 1350],
  ['13th–14th century', [1200, 1400], 1300],
  ['5th century CE, Middle Nazca Period', [400, 500], 450],
  ['1st millennium a. C.', [-1000, 0], -500],
  ['alrededor de 700 – 200 a. C. / 100 – 800 d. C.', [-700, 800], 50],
  ['hacia 600–1100 (fecha por termoluminiscencia, 995–1395)', [600, 1100], 850],
  ['1300s-1400s', [1300, 1500], 1400],
  ['600–800', [600, 800], 700],
  ['AD 300 – 700', [300, 700], 500],
  ['Horizonte Medio, ca. 500 d. C. – 1000 d. C.', [500, 1000], 750],
];

test('parser de fechas reales: intervalos y año firmado', () => {
  for (const [fecha, interval, year] of CASES) {
    assert.deepEqual(parseFechaInterval(fecha), interval, fecha);
    assert.equal(deriveYear({ fecha }), year, fecha);
  }
});

test('fechas abiertas o vacías sin respaldo son desconocidas', () => {
  for (const fecha of ['', null, 'sin fecha', 's/f', 'Desde 1400 d. C.',
    'Periodo Intermedio Temprano, primera mitad del primer milenio']) {
    assert.equal(deriveYear({ fecha }), null, String(fecha));
  }
});

test('estructurado de museo respalda y manda en dataciones cualificadas', () => {
  const row = (fecha, inicio, fin) => ({
    fecha, museum_enrichment: { fecha_inicio: inicio, fecha_fin: fin },
  });
  assert.equal(deriveYear(row('antes de siglo 16 d. C.', 1200, 1600)), 1400);
  assert.equal(deriveYear(row('12th–early siglo 16 d. C.', 1075, 1550)), 1313);
  assert.equal(deriveYear(row('', -900, -700)), -800);
  // Estructurado inválido se ignora y manda el texto.
  assert.equal(deriveYear(row('200 a. C.–500 d. C.', -200, -500)), 150);
  // Texto corregido manda sobre estructurado en datación cerrada.
  assert.equal(deriveYear(row('2300 a. C. – 2000 a. C.', 2000, 2000)), -2150);
});
