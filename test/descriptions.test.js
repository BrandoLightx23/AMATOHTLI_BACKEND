'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeDescription, pickDescription } = require('../lib/descriptions');

test('etiqueta de colección sola se suprime (ES/EN)', () => {
  assert.equal(normalizeDescription('Arte precolombino en el Museo de Arte de Cleveland'), null);
  assert.equal(normalizeDescription('Pre-Columbian art in the Historisches Museum Bern'), null);
});

test('lista de metadatos del Met se suprime', () => {
  assert.equal(normalizeDescription('Taino; Axe; Piedra-Escultura'), null);
  assert.equal(normalizeDescription('Manteno; Sellos de cerámica'), null);
  assert.equal(normalizeDescription('Manteño'), null);
});

test('ficha técnica LACMA se suprime', () => {
  assert.equal(
    normalizeDescription('México, Olmec, 1000-400 B.C · celtas · Piedra · 8 3/4 x 2 3/4 x 1/2 in. (22.23 x 6.99 x 3.81 cm) · Regalo de Constance McCormick Fearing (AC1998.209.56)'),
    null
  );
  assert.equal(
    normalizeDescription(':Escultura :Jadeite :Altura: 6 3/4 in. (17.14 cm) :Gift of Constance McCormick Fearing (AC1996.146.3) :Art of the Ancient Americas :Actualmente en vista pública:'),
    null
  );
});

test('cita tombstone de Cleveland se suprime y gana la prosa del museo', () => {
  const tombstone =
    'Plaque, c. 500–200 BCE. Peru, North Coast, Chongoyape(?), Chavín style (900-200 BCE). Hammered and cut gold; overall: 12.5 x 13.8 cm (4 15/16 x 5 7/16 in.). The Cleveland Museum of Art, Dudley P. Allen Fund, 1938.431';
  const museo = 'These plaques showing a powerful Chavín deity may come from a group of gold objects found in a lavish tomb in the 1920s.';
  assert.equal(normalizeDescription(tombstone), null);
  assert.equal(pickDescription({ descripcionCompleta: tombstone, descripcionMuseo: museo }), museo);
});

test('prosa sustantiva se conserva intacta', () => {
  const prose = 'Un jarrón de cilindro de policromo originario de la cultura maya. Este lado de la nave representa un ser sobrenatural que parece un jaguar usando una bufanda roja.';
  assert.equal(normalizeDescription(prose), prose);
  assert.equal(normalizeDescription('Urn representando al dios Zapotec Cocijo (Cosijo), el Dios de la lluvia'),
    'Urn representando al dios Zapotec Cocijo (Cosijo), el Dios de la lluvia');
});

test('mixto: recorta etiqueta de colección y URL, conserva la prosa', () => {
  assert.equal(
    normalizeDescription('Arte precolombino en el Museo de Arte de Cleveland. Máscara de oro Nazca diseñada para colgar de la nariz.'),
    'Máscara de oro Nazca diseñada para colgar de la nariz.'
  );
  assert.equal(
    normalizeDescription('https://www.metmuseum.org/art/collection/search/310222 Este tazón representa el Ser Oculado, una criatura llamada por sus ojos circulares de gran tamaño.'),
    'Este tazón representa el Ser Oculado, una criatura llamada por sus ojos circulares de gran tamaño.'
  );
});

test('vacío o sin prosa devuelve null (solo metadatos)', () => {
  assert.equal(normalizeDescription(null), null);
  assert.equal(normalizeDescription(''), null);
  assert.equal(normalizeDescription('   '), null);
  assert.equal(pickDescription({ descripcionCompleta: null, descripcionMuseo: null }), null);
  assert.equal(pickDescription({}), null);
});

test('prosa localizada gana sobre la del museo (sin duplicar)', () => {
  const es = 'Los ornamentos de Greenstone formaban parte de la regalía de los nobles mayas.';
  const museo = 'Greenstone ornaments were part of Maya nobles’ regalia.';
  assert.equal(pickDescription({ descripcionCompleta: es, descripcionMuseo: museo }), es);
});
