'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { collectOverlayJobs } = require('../scripts/translate-prose');
const { proseHash, looksEnglish, translatedMuseumProse } = require('../lib/prose-translations');

const EN = 'This vessel depicts a Maya lord wearing a jaguar pelt, probably used as a drinking cup.';
const row = (id, slug, text) => ({
  id, coleccion_slug: slug, museum_enrichment: { descripcion_museo: text },
});

test('overlay: recoge prosa de museo, deduplica por hash y filtra por slug API', () => {
  const catalog = [
    row('cma-1', 'cleveland-museum-of-art', EN),
    row('cma-2', 'cleveland-museum-of-art', EN),
    row(42, 'mayan-art-in-the-cleveland-museum-of-art', EN.replace('vessel', 'figure')),
    row(43, 'mayan-art-in-the-cleveland-museum-of-art', 'Figura de barro de un señor maya.'),
    row(44, 'mayan-art-in-the-cleveland-museum-of-art', null),
  ];
  const all = collectOverlayJobs(catalog, {});
  assert.equal(all.pieces, 3);
  assert.equal(all.jobs.length, 2);
  assert.deepEqual(all.jobs[0].pieces, ['cma-1', 'cma-2']);
  const cma = collectOverlayJobs(catalog, { collection: 'cleveland-museum-of-art' });
  assert.equal(cma.pieces, 2);
  assert.equal(cma.jobs.length, 1);
  assert.equal(collectOverlayJobs(catalog, { target: 'en' }).jobs.length, 0);
});

test('overlay: revisada intocable y ya traducida sin cambios', () => {
  const catalog = [row('cma-1', 'cleveland-museum-of-art', EN)];
  const revisada = { [proseHash(EN)]: { es: 'X', estado: 'revisada' } };
  assert.equal(collectOverlayJobs(catalog, { entries: revisada }).reviewed, 1);
  const hecha = { [proseHash(EN)]: { es: 'X', estado: 'automatica' } };
  const out = collectOverlayJobs(catalog, { entries: hecha });
  assert.equal(out.unchanged, 1);
  assert.equal(out.jobs.length, 0);
});

test('read layer: sirve traducción solo en ES y solo si el hash coincide', () => {
  const entries = { [proseHash(EN)]: { es: 'Esta vasija representa a un señor maya.' } };
  assert.equal(translatedMuseumProse(EN, 'es', entries), 'Esta vasija representa a un señor maya.');
  assert.equal(translatedMuseumProse(EN, 'en', entries), EN);
  assert.equal(translatedMuseumProse(`${EN} Changed.`, 'es', entries), `${EN} Changed.`);
  assert.equal(looksEnglish(EN), true);
  assert.equal(looksEnglish('Figura de barro de un señor de la cultura maya.'), false);
});
