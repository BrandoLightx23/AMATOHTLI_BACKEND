'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseGlossaryTsv,
  loadGlossary,
  applyGlossary,
  azureDictionaryMarkup,
  deeplGlossaryTsv,
  checkArtifacts,
} = require('../lib/glossary');
const {
  parseArgs,
  buildAzureRequest,
  buildDeepLRequest,
  translateBatch,
  CONTROLLED_FIELDS,
  PROSE_FIELDS,
} = require('../scripts/translate-prose');

const entries = loadGlossary();

test('glosario carga y parsea TSV con comentarios y encabezado', () => {
  assert.ok(entries.length >= 200, `entradas: ${entries.length}`);
  const parsed = parseGlossaryTsv('# nota\nen\tes\tcategoria\ttipo\nslip\tengobe\tceramica\ttermino\n');
  assert.deepEqual(parsed, [{ en: 'slip', es: 'engobe', categoria: 'ceramica', tipo: 'termino' }]);
});

test('términos de revisión editorial y artefactos conocidos', () => {
  assert.equal(applyGlossary('fired clay and slip', entries), 'arcilla cocida and engobe');
  assert.equal(applyGlossary('hammered gold pendant', entries), 'martillado oro colgante');
  assert.equal(applyGlossary('seated figure', entries), 'figura sentada');
  assert.equal(applyGlossary('stirrup vessel', entries), 'vasija de estribo');
});

test('dirección ES->EN y no-traducir se conserva', () => {
  assert.equal(applyGlossary('arcilla cocida con engobe', entries, 'es-en'), 'fired clay con slip');
  assert.equal(applyGlossary('tumbaga pendant', entries), 'tumbaga colgante');
  assert.equal(applyGlossary('metate', entries), 'metate');
});

test('markup de diccionario dinámico Azure', () => {
  const out = azureDictionaryMarkup('clay with slip', entries);
  assert.match(out, /<mstrans:dictionary translation="engobe">slip<\/mstrans:dictionary>/);
});

test('TSV DeepL dos columnas', () => {
  const tsv = deeplGlossaryTsv(entries.slice(0, 2));
  assert.equal(tsv.split('\n').length, 2);
  assert.match(tsv, /\t/);
});

test('lista negra de artefactos', () => {
  assert.deepEqual(checkArtifacts('Arcilla de fuego y deslizamiento'), ['deslizamiento', 'arcilla de fuego']);
  assert.deepEqual(checkArtifacts('Arcilla cocida con engobe'), []);
  assert.deepEqual(checkArtifacts('sliding slip', 'en'), []);
});

test('parseArgs: LibreTranslate por defecto, --coleccion y dry-run', () => {
  const args = parseArgs(['node', 'x', '--coleccion', 'cleveland-museum-of-art', '--dry-run', '--qa-sample', '30']);
  assert.equal(args.provider, 'libretranslate');
  assert.equal(args.collection, 'cleveland-museum-of-art');
  assert.equal(args.dryRun, true);
  assert.equal(args.qaSample, 30);
  assert.throws(() => parseArgs(['node', 'x', '--provider', 'google']), /--provider/);
});

test('campos controlados fuera de MT, prosa dentro', () => {
  assert.deepEqual(CONTROLLED_FIELDS, ['tipo_objeto', 'material_tecnica']);
  assert.ok(PROSE_FIELDS.includes('descripcion'));
  assert.ok(!PROSE_FIELDS.includes('material_tecnica'));
});

test('petición Azure con mock: forma, headers sin filtrar clave en URL', async () => {
  const { url, options } = buildAzureRequest(['slip'], {
    target: 'es', entries, key: 'CLAVE', region: 'eastus',
  });
  assert.match(url, /to=es/);
  assert.ok(!url.includes('CLAVE'));
  assert.equal(options.headers['Ocp-Apim-Subscription-Key'], 'CLAVE');
  assert.match(options.body, /mstrans:dictionary/);
});

test('petición DeepL con mock y glosario opcional', () => {
  const { options } = buildDeepLRequest(['slip'], { target: 'es', key: 'K', glossaryId: 'g1' });
  const body = JSON.parse(options.body);
  assert.equal(body.target_lang, 'ES');
  assert.equal(body.glossary_id, 'g1');
});

test('translateBatch LibreTranslate aplica glosario como post-corrección', async () => {
  const fetchMock = async () => ({
    ok: true,
    json: async () => ({ translatedText: 'arcilla con slip y pendant' }),
  });
  const out = await translateBatch(['clay with slip and pendant'],
    { provider: 'libretranslate', target: 'es' }, entries, fetchMock);
  assert.equal(out[0], 'arcilla con engobe y colgante');
});

test('translateBatch Azure con mock devuelve textos', async () => {
  process.env.AZURE_TRANSLATOR_KEY = 'CLAVE';
  process.env.AZURE_TRANSLATOR_REGION = 'eastus';
  const fetchMock = async () => ({
    ok: true,
    json: async () => [{ translations: [{ text: 'engobe' }] }],
  });
  const out = await translateBatch(['slip'], { provider: 'azure', target: 'es' }, entries, fetchMock);
  assert.deepEqual(out, ['engobe']);
  delete process.env.AZURE_TRANSLATOR_KEY;
  delete process.env.AZURE_TRANSLATOR_REGION;
});
