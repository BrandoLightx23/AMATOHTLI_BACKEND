'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeSearchText,
  tokenizeQuery,
  searchValues,
  matchesSearchQuery,
  matchesSearchText,
} = require('../lib/search');

// Pieza Birmingham 1965.33 tal como la sirve mapRowToObject: «Cosijo»
// solo vive en la descripción sustantiva, no en título ni metadatos.
const cocijo = {
  titulo: 'Cocijo',
  estilo_cultura: 'Zapoteco',
  culturaOriginal: null,
  culturaMuseo: 'Zapotec Culture',
  material_tecnica: 'Arcilla de fuego',
  numero_inventario: '1965.33',
  claveMuseo: '1965.33',
  coleccion_nombre: 'Pre-Columbian art in the Birmingham Museum of Art',
  pais: 'Mexico',
  lugar_origen: 'present-day Monte Albán, Oaxaca, Mexico',
  lugarHallazgo: null,
  region: 'present-day Monte Albán, Oaxaca, Mexico, Mexico',
  fecha: 'hacia 450 d. C.',
  fechaMuseo: 'about AD 450',
  yearRaw: 'hacia 450 d. C.',
  autor: 'Desconocido',
  tipo_objeto: '',
  otras_denominaciones: '',
  descripcion: 'Urn representando al dios Zapotec Cocijo (Cosijo), el Dios de la lluvia',
  descripcionCompleta: 'Urn representando al dios Zapotec Cocijo (Cosijo), el Dios de la lluvia',
  descripcionMuseo: null,
  creditos: 'Museum purchase, 1965.33',
};

test('normalización: acentos y mayúsculas no distinguen', () => {
  assert.equal(normalizeSearchText('Perú'), 'peru');
  assert.equal(normalizeSearchText('TEOTIHUACÁN'), 'teotihuacan');
  assert.equal(normalizeSearchText('Monte Albán'), 'monte alban');
  assert.equal(normalizeSearchText(null), '');
  assert.equal(normalizeSearchText(undefined), '');
});

test('tokenización: recorta puntuación externa, conserva la interna', () => {
  assert.deepEqual(tokenizeQuery('  (Cosijo)  '), ['cosijo']);
  assert.deepEqual(tokenizeQuery('2025.1172'), ['2025.1172']);
  assert.deepEqual(tokenizeQuery('MCHAP 1640'), ['mchap', '1640']);
  assert.deepEqual(tokenizeQuery('¡¿?!'), []);
  assert.deepEqual(tokenizeQuery(''), []);
});

test('«cosijo» encuentra la pieza por su descripción sustantiva', () => {
  assert.equal(matchesSearchQuery(searchValues(cocijo), 'cosijo'), true);
  assert.equal(matchesSearchQuery(searchValues(cocijo), 'COSIJO'), true);
});

test('AND entre campos: cada token puede vivir en un campo distinto', () => {
  const values = searchValues(cocijo);
  assert.equal(matchesSearchQuery(values, 'zapoteco lluvia'), true);
  assert.equal(matchesSearchQuery(values, 'birmingham 1965.33'), true);
  assert.equal(matchesSearchQuery(values, 'zapoteco chancay'), false);
});

test('acentos en la consulta y en los datos dan el mismo resultado', () => {
  const values = searchValues({ ...cocijo, pais: 'Perú', lugar_origen: 'Teotihuacán' });
  assert.equal(matchesSearchQuery(values, 'peru'), true);
  assert.equal(matchesSearchQuery(values, 'Perú'), true);
  assert.equal(matchesSearchQuery(values, 'teotihuacan'), true);
  assert.equal(matchesSearchQuery(values, 'Teotihuacán'), true);
});

test('inventario y clave de museo son buscables, también parciales', () => {
  const values = searchValues({ numero_inventario: '2025.1172', claveMuseo: 'MCHAP 1640' });
  assert.equal(matchesSearchQuery(values, '2025.1172'), true);
  assert.equal(matchesSearchQuery(values, '2025.117'), true);
  assert.equal(matchesSearchQuery(values, 'MCHAP 1640'), true);
  assert.equal(matchesSearchQuery(values, 'mchap 9999'), false);
});

test('material, cultura original/del museo y otras denominaciones indexan', () => {
  const values = searchValues({
    estilo_cultura: 'Chancay',
    culturaOriginal: 'Cultura Chancay',
    culturaMuseo: 'Chancay culture',
    material_tecnica: 'Fibra natural',
    material_original: 'Natural fiber',
    otras_denominaciones: 'Textil funerario',
    tipo_objeto: 'Poncho',
    autor: 'Anónimo',
    creditos: 'Donación de prueba',
  });
  assert.equal(matchesSearchQuery(values, 'chancay'), true);
  assert.equal(matchesSearchQuery(values, 'fibra natural'), true);
  assert.equal(matchesSearchQuery(values, 'natural fiber'), true);
  assert.equal(matchesSearchQuery(values, 'funerario'), true);
  assert.equal(matchesSearchQuery(values, 'anonimo donacion'), true);
});

test('valores extra de la fila cruda también indexan', () => {
  const values = searchValues({ titulo: 'Jarro pato' }, ['Duck jar', null, '']);
  assert.equal(matchesSearchQuery(values, 'duck'), true);
  assert.equal(matchesSearchQuery(values, 'jarro'), true);
});

test('consulta sin tokens no encuentra nada', () => {
  assert.equal(matchesSearchQuery(searchValues(cocijo), ''), false);
  assert.equal(matchesSearchQuery(searchValues(cocijo), '¡¿?!'), false);
  assert.equal(matchesSearchQuery([], 'cosijo'), false);
});

test('matchesSearchText: subcadena insensible a acentos para filtros', () => {
  assert.equal(matchesSearchText('Fibra natural', 'FIBRA'), true);
  assert.equal(matchesSearchText('Perú', 'peru'), true);
  assert.equal(matchesSearchText('Perú', 'chile'), false);
  assert.equal(matchesSearchText('Perú', ''), true);
});
