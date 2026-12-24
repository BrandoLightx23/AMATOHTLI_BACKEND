'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {
  localizeCulture, localizeMuseumCulture, localizeOriginalCulture,
  localizePlace, localizeMaterial, localizeType, localizeTitle,
  localizeDateText, localizeCredits, localizeDimensions, localizeSource,
  localizeCollectionName, localizeAuthor, localizeFindSpot, localizeDescription,
} = require('../lib/localize');

test('material: segmentos sin traducir de LibreTranslate en ambos idiomas', () => {
  assert.equal(localizeMaterial('arcilla, burning, pintura', 'es'), 'arcilla, cocción, pintura');
  assert.equal(localizeMaterial('arcilla, burning', 'en'), 'clay, firing');
  assert.equal(localizeMaterial('gastropod shell, concha de molusco', 'es'), 'concha de gasterópodo');
  assert.equal(localizeMaterial('gastropod shell, concha de molusco', 'en'), 'gastropod shell');
  assert.equal(localizeMaterial('Stone', 'es'), 'Piedra');
  assert.equal(localizeMaterial('Cerámica', 'en'), 'Ceramic');
  assert.equal(localizeMaterial('hammered and cut gold', 'es'), 'oro martillado y recortado');
  assert.equal(localizeMaterial('AuCu, dorado', 'en'), 'AuCu, gilded');
  assert.equal(localizeMaterial('Mármol Onyx (tecalli)', 'en'), 'Onyx marble (tecalli)');
  assert.equal(localizeMaterial('Jade', 'es'), 'Jade');
  assert.equal(localizeMaterial('N/A', 'es'), 'N/A');
});

test('tipo: vocabulario de museo en inglés y artefactos', () => {
  assert.equal(localizeType('Metalwork', 'es'), 'Trabajo en metal');
  assert.equal(localizeType('Cerámica', 'en'), 'Ceramic');
  assert.equal(localizeType('Gráfico', 'es'), 'Figura');
  assert.equal(localizeType('Aha', 'en'), 'Axe');
  assert.equal(localizeType('Ornamental', 'en'), 'Ornament');
  assert.equal(localizeType('celtas', 'es'), 'hachas pulidas');
  assert.equal(localizeType('Palma', 'es'), 'Palma');
});

test('cultura, cultura de museo y original: solo genéricos', () => {
  assert.equal(localizeCulture('Desconocida', 'en'), 'Unknown');
  assert.equal(localizeCulture('Atlantic Watershed', 'es'), 'Vertiente Atlántica');
  assert.equal(localizeCulture('Olmeca', 'en'), 'Olmec');
  assert.equal(localizeCulture('Maya', 'en'), 'Maya');
  assert.equal(localizeMuseumCulture('Sicán culture', 'es'), 'Cultura sicán');
  assert.equal(localizeMuseumCulture('Mexico or Central America, Maya', 'es'),
    'México o América Central, Maya');
  assert.equal(localizeOriginalCulture('Cultura de Mezcala', 'en'), 'Mezcala culture');
  assert.equal(localizeOriginalCulture('Provincia de Michoacán', 'en'), 'Province of Michoacán');
  assert.equal(localizeOriginalCulture('Aztec', 'es'), 'Aztec');
});

test('lugar y hallazgo', () => {
  assert.equal(localizePlace('Mexico or Central America', 'es'), 'México o América Central');
  assert.equal(localizePlace('Michoacán, México', 'en'), 'Michoacán, Mexico');
  assert.equal(localizePlace('Peru, North Coast', 'es'), 'Perú, Costa norte');
  assert.equal(localizeFindSpot('The Sacred Well of Chichinitza', 'es'),
    'El Cenote Sagrado de Chichinitza');
});

test('fecha: eras, siglos y periodos en ambos sentidos', () => {
  assert.equal(localizeDateText('700 a. C. – 100 d. C.', 'en'), '700 BCE – 100 CE');
  assert.equal(localizeDateText('siglos 1–8 d. C.', 'en'), '1st–8th centuries CE');
  assert.equal(localizeDateText('siglo XIV d. C.', 'en'), '14th century CE');
  assert.equal(localizeDateText('antes de siglo 16 d. C.', 'en'), 'before 16th century CE');
  assert.equal(localizeDateText('10th–15th century', 'es'), 'siglos X–XV');
  assert.equal(localizeDateText('250–550 CE', 'es'), '250–550 d. C.');
  assert.equal(localizeDateText('c. 500–200 BCE', 'es'), 'hacia 500–200 a. C.');
  assert.equal(localizeDateText('before 16th century', 'es'), 'antes del siglo XVI');
  assert.equal(localizeDateText('Agroalfarero Tardío. Fase II 1300-1500 d.C.', 'en'),
    'Late Agroalfarero. Phase II 1300-1500 CE');
  assert.equal(localizeDateText('600–800', 'es'), '600–800');
});

test('créditos: genéricos traducidos, nombres intactos', () => {
  assert.equal(
    localizeCredits('The Michael C. Rockefeller Memorial Collection, Bequest of Nelson A. Rockefeller, 1979', 'es'),
    'Colección conmemorativa Michael C. Rockefeller, Legado de Nelson A. Rockefeller, 1979');
  assert.equal(localizeCredits('Gift of Mr. and Mrs. James C. Gruener', 'es'),
    'Donación de Sr. y Sra. James C. Gruener');
  assert.equal(localizeCredits('Severance and Greta Millikin Purchase Fund', 'es'),
    'Fondo de compra Severance y Greta Millikin');
  assert.match(localizeCredits('MCHAP 1640 · Fotografía: Warko', 'en'), /Photograph: Warko/);
});

test('título, dimensiones, fuente, colección, autor', () => {
  assert.equal(localizeTitle('Head', 'es'), 'Cabeza');
  assert.equal(localizeTitle('Clevelandart', 'es'), 'Sin título');
  assert.equal(localizeTitle('Clevelandart', 'en'), 'Untitled');
  // Títulos-nombre de archivo: se retira el artefacto, no se inventa.
  assert.equal(localizeTitle('WLA lacma 1100 ceramic pipe', 'en'), 'Ceramic pipe');
  assert.equal(localizeTitle('Hacha pulida LACMA AC1996.146.3', 'es'), 'Hacha pulida');
  assert.equal(localizeTitle('Vasija cilíndrica BMA', 'es'), 'Vasija cilíndrica');
  assert.equal(localizeTitle('Hacha MET vs1979 206 1210', 'es'), 'Hacha');
  assert.equal(localizeTitle('Bag MET DP18716', 'en'), 'Bag');
  assert.equal(localizeTitle('Pachacamac, textile fragments, 600 800 ca. ♪', 'en'),
    'Pachacamac, textile fragments, 600 800 ca.');
  assert.equal(localizeDimensions('Overall: 4.6 x 7.2 cm', 'es'), 'Total: 4.6 x 7.2 cm');
  assert.equal(localizeDimensions('Ancho: 75 cm, Largo: 106 cm', 'en'),
    'Width: 75 cm, Length: 106 cm');
  assert.equal(localizeSource('Cleveland Museum of Art Open Access API (CC0)', 'es'),
    'API de acceso abierto del Museo de Arte de Cleveland (CC0)');
  assert.equal(localizeCollectionName(
    'Pre-Columbian metalwork in the Cleveland Museum of Art', 'es'),
    'Metalurgia precolombina en el Museo de Arte de Cleveland');
  assert.equal(localizeAuthor('Desconocido', 'en'), 'Unknown');
  assert.equal(localizeAuthor('Desconocido', 'es'), 'Desconocido');
});

test('descripción: solo artefactos puntuales, prosa intacta', () => {
  assert.equal(localizeDescription('Pinta excéntrica, Clásico tardío', 'es'),
    'Pedernal excéntrico, Clásico tardío');
  const prose = 'Greenstone ornaments were part of Maya nobles’ regalia.';
  assert.equal(localizeDescription(prose, 'es'), prose);
});

test('artefactos literales cerámicos: slip/fired no son deslizamiento/fuego', () => {
  assert.equal(localizeMaterial('Arcilla de fuego y deslizamiento', 'es'),
    'Arcilla cocida con engobe');
  assert.equal(localizeMaterial('Arcilla de fuego', 'es'), 'Arcilla cocida');
  assert.equal(localizeMaterial('Fired clay and slip', 'es'),
    'Arcilla cocida con engobe');
  assert.equal(localizeMaterial('Cerámica, deslizamiento, pigmento', 'es'),
    'Cerámica con engobe y pigmento');
  assert.equal(localizeMaterial('Oro martillo', 'es'), 'Oro martillado');
  assert.equal(localizeMaterial('arcilla, quema', 'es'), 'arcilla, cocción');
  assert.equal(localizeTitle('Nave de estribo con Jaguar', 'es'),
    'Vasija de estribo con Jaguar');
  assert.equal(localizeTitle('Gráfico permanente', 'es'), 'Figura de pie');
  assert.equal(localizeTitle('Figura fija', 'es'), 'Figura sentada');
  assert.equal(localizeTitle('Remolques de aves', 'es'), 'Colgantes de aves');
});

test('fecha: presentación normalizada a un solo estilo', () => {
  const n = { normalizar: true };
  assert.equal(localizeDateText('hacia 600–1000 d. C.', 'es', n), 'circa 600 d. C. – 1000 d. C.');
  assert.equal(localizeDateText('c. 750 CE', 'en', n), 'circa 750 CE');
  assert.equal(localizeDateText('1000–400 a. C.', 'es', n), '1000 a. C. – 400 a. C.');
  assert.equal(localizeDateText('900–1100', 'es', n), '900 d. C. – 1100 d. C.');
  assert.equal(localizeDateText('200 BCE–200 CE', 'en', n), '200 BCE – 200 CE');
  assert.equal(localizeDateText('600-900 d. C.', 'es', n), '600 d. C. – 900 d. C.');
  assert.equal(localizeDateText('1300s-1400s', 'es', n), 'siglos XIV–XV d. C.');
  assert.equal(localizeDateText('1300s-1400s', 'en', n), '14th–15th centuries CE');
  assert.equal(localizeDateText('12th–early siglo XVI d. C.', 'es', n),
    'siglos XII–principios del XVI d. C.');
  assert.equal(localizeDateText('AD 300 – 700', 'en', n), '300 CE – 700 CE');
  assert.equal(localizeDateText('antes de 1550', 'es', n), 'antes de 1550 d. C.');
  // Sin la opción, fechaMuseo conserva su presentación de origen.
  assert.equal(localizeDateText('600–800', 'es'), '600–800');
});
