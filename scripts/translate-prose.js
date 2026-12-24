#!/usr/bin/env node
'use strict';

// Pipeline de traducción AMATOHTLI con glosario (2026-12-24).
//
// Estrategia (ver docs/TRADUCCIONES.md): el vocabulario controlado
// (tipo_objeto, material_tecnica) se resuelve con lib/glosario-museo.tsv
// y NUNCA pasa por MT; solo la prosa (titulo, descripcion,
// otras_denominaciones) va al proveedor, con los términos del glosario
// como diccionario dinámico (Azure) o glosario (DeepL).
//
// Proveedores: --provider libretranslate|azure|deepl (def. libretranslate).
// Decisión de Brando (2026-12-24): sin Azure por ahora; la ruta principal es
// LibreTranslate local con glosario aplicado. Azure/DeepL quedan como
// proveedores opcionales documentados, sin registro como requisito.
// Claves SOLO por entorno, nunca en el repo ni en logs:
//   AZURE_TRANSLATOR_KEY, AZURE_TRANSLATOR_REGION
//   DEEPL_API_KEY, DEEPL_GLOSSARY_ID (opcional)
//   LIBRETRANSLATE_URL, LIBRETRANSLATE_API_KEY (opcional)
// Uso en la PC de Brando, por colección (LibreTranslate local en :5000):
//   node scripts/translate-prose.js --target es \
//     --coleccion cleveland-museum-of-art --dry-run
//   node scripts/translate-prose.js --target es \
//     --coleccion cleveland-museum-of-art --qa-sample 30
//
// Idempotente: salta estado='revisada' y fichas cuyo source_hash no cambió;
// una colección ya traducida cuesta 0 caracteres en la siguiente pasada.

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('../config/db');
const { buildCatalogQuery, enrichCatalog } = require('../lib/catalog-service');
const { proseHash, looksEnglish } = require('../lib/prose-translations');
const {
  loadGlossary,
  applyGlossary,
  azureDictionaryMarkup,
  checkArtifacts,
} = require('../lib/glossary');

const CONTROLLED_FIELDS = ['tipo_objeto', 'material_tecnica'];
const PROSE_FIELDS = ['titulo', 'descripcion', 'otras_denominaciones'];
const PROVIDERS = ['azure', 'deepl', 'libretranslate'];
const BATCH = 20;

function parseArgs(argv) {
  const args = {
    provider: 'libretranslate', target: 'es', collection: null,
    dryRun: false, limit: null, qaSample: 0, help: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--provider') {
      args.provider = argv[++i];
      if (!PROVIDERS.includes(args.provider)) {
        throw new Error(`--provider debe ser uno de: ${PROVIDERS.join(', ')}`);
      }
    } else if (a === '--target') {
      args.target = argv[++i];
      if (!['es', 'en'].includes(args.target)) throw new Error('--target debe ser es o en');
    } else if (a === '--coleccion' || a === '--collection') {
      args.collection = argv[++i];
      if (!args.collection) throw new Error('--coleccion requiere un slug');
    } else if (a === '--limit') {
      args.limit = Number(argv[++i]);
      if (!Number.isSafeInteger(args.limit) || args.limit < 1) {
        throw new Error('--limit debe ser un entero positivo');
      }
    } else if (a === '--qa-sample') {
      args.qaSample = Number(argv[++i]);
      if (!Number.isSafeInteger(args.qaSample) || args.qaSample < 0) {
        throw new Error('--qa-sample debe ser un entero >= 0');
      }
    } else throw new Error(`Argumento desconocido: ${a}`);
  }
  return args;
}

function directionFor(target) {
  return target === 'es' ? 'en-es' : 'es-en';
}

function sourceFields(row) {
  const out = {};
  for (const f of [...PROSE_FIELDS, ...CONTROLLED_FIELDS]) {
    if (typeof row[f] === 'string' && row[f].trim()) out[f] = row[f].trim();
  }
  return out;
}

function hashFields(fields) {
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

// --- Construcción de peticiones (probable con mocks, sin clave real) ---

function buildAzureRequest(texts, { target, entries, key, region }) {
  const direction = directionFor(target);
  return {
    url: `https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=${target}&textType=html`,
    options: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Ocp-Apim-Subscription-Key': key,
        'Ocp-Apim-Subscription-Region': region,
      },
      body: JSON.stringify(texts.map(t => ({ Text: azureDictionaryMarkup(t, entries, direction) }))),
    },
  };
}

function buildDeepLRequest(texts, { target, key, glossaryId }) {
  const body = {
    text: texts,
    target_lang: target === 'es' ? 'ES' : 'EN-US',
  };
  if (glossaryId) {
    body.glossary_id = glossaryId;
    body.source_lang = target === 'es' ? 'EN' : 'ES';
  }
  return {
    url: 'https://api-free.deepl.com/v2/translate',
    options: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `DeepL-Auth-Key ${key}`,
      },
      body: JSON.stringify(body),
    },
  };
}

async function translateBatch(texts, args, entries, fetchImpl = fetch) {
  if (!texts.length) return [];
  if (args.provider === 'azure') {
    const key = process.env.AZURE_TRANSLATOR_KEY;
    const region = process.env.AZURE_TRANSLATOR_REGION;
    if (!key || !region) {
      throw new Error('Faltan AZURE_TRANSLATOR_KEY / AZURE_TRANSLATOR_REGION en el entorno (.env local)');
    }
    const { url, options } = buildAzureRequest(texts, { target: args.target, entries, key, region });
    const res = await fetchImpl(url, options);
    if (!res.ok) throw new Error(`Azure Translator: HTTP ${res.status}`);
    const payload = await res.json();
    return payload.map(item => item.translations[0].text);
  }
  if (args.provider === 'deepl') {
    const key = process.env.DEEPL_API_KEY;
    if (!key) throw new Error('Falta DEEPL_API_KEY en el entorno (.env local)');
    const { url, options } = buildDeepLRequest(texts, {
      target: args.target, key, glossaryId: process.env.DEEPL_GLOSSARY_ID,
    });
    const res = await fetchImpl(url, options);
    if (!res.ok) throw new Error(`DeepL: HTTP ${res.status}`);
    const payload = await res.json();
    return payload.translations.map(t => t.text);
  }
  // LibreTranslate local: ruta principal (decisión 2026-12-24). El glosario
  // se aplica como post-corrección terminológica sobre la prosa traducida
  // (términos que el MT dejó en inglés o tradujo literal se fuerzan al
  // término curado); el vocabulario controlado ni siquiera llega aquí.
  const base = (process.env.LIBRETRANSLATE_URL || 'http://127.0.0.1:5000').replace(/\/?$/, '/');
  const out = [];
  for (const text of texts) {
    const body = { q: text, source: 'auto', target: args.target, format: 'text' };
    if (process.env.LIBRETRANSLATE_API_KEY) body.api_key = process.env.LIBRETRANSLATE_API_KEY;
    const res = await fetchImpl(`${base}translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`LibreTranslate: HTTP ${res.status}`);
    const translated = (await res.json()).translatedText;
    out.push(applyGlossary(translated, entries, directionFor(args.target)));
  }
  return out;
}

async function loadRows(collection, target) {
  const values = [target];
  let condition = '';
  if (collection) {
    values.push(collection);
    condition = 'WHERE c.slug = $2';
  }
  const { rows } = await db.query(`
    SELECT o.id, o.titulo, o.descripcion, o.tipo_objeto, o.material_tecnica,
           o.otras_denominaciones, c.slug AS collection_slug,
           t.source_hash AS translated_source_hash, t.estado AS translated_estado,
           t.campos AS translated_campos
    FROM objetos o
    LEFT JOIN colecciones c ON c.id = o.coleccion_id
    LEFT JOIN objeto_traducciones t ON t.objeto_id = o.id AND t.idioma = $1
    ${condition}
    ORDER BY o.id
  `, values);
  return rows;
}

async function saveJob(job, target, provider) {
  await db.query(`
    INSERT INTO objeto_traducciones
      (objeto_id, idioma, campos, source_hash, proveedor, estado, actualizado_en)
    VALUES ($1, $2, $3::jsonb, $4, $5, 'automatica', now())
    ON CONFLICT (objeto_id, idioma) DO UPDATE SET
      campos = EXCLUDED.campos,
      source_hash = EXCLUDED.source_hash,
      proveedor = EXCLUDED.proveedor,
      estado = 'automatica',
      actualizado_en = now()
    WHERE objeto_traducciones.estado <> 'revisada'
  `, [job.id, target, JSON.stringify(job.translatedFields), job.sourceHash, provider]);
}

// --- Prosa de museo de los overlays (descripcion_museo) ---
// No vive en objetos: enriquecimiento Cleveland/Met sobre filas de BD,
// filas virtuales de la colección amplia (slug cleveland-museum-of-art)
// y curaduría manual. Se recoge del catálogo ya enriquecido (lo que la
// API sirve, duplicados fusionados) y se guarda en
// lib/prose-translations.json por hash del texto fuente; al terminar la
// corrida hay que commitear y pushear ese archivo para que Render lo
// sirva. Solo destino es: la fuente ya está en inglés.
const PROSE_FILE = path.join(__dirname, '..', 'lib', 'prose-translations.json');

function loadProseEntries(file = PROSE_FILE) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data.entries || {};
  } catch { return {}; }
}

function collectOverlayJobs(catalog, { collection = null, target = 'es', entries = {} } = {}) {
  const byHash = new Map();
  let pieces = 0; let unchanged = 0; let reviewed = 0;
  if (target !== 'es') return { jobs: [], pieces, unchanged, reviewed };
  for (const row of catalog) {
    const text = row.museum_enrichment && row.museum_enrichment.descripcion_museo;
    if (!text || !looksEnglish(text)) continue;
    if (collection && row.coleccion_slug !== collection) continue;
    pieces += 1;
    const hash = proseHash(text);
    const existing = entries[hash];
    if (existing && existing.estado === 'revisada') { reviewed += 1; continue; }
    if (existing && existing.es) { unchanged += 1; continue; }
    if (!byHash.has(hash)) byHash.set(hash, { hash, text: text.trim(), pieces: [] });
    byHash.get(hash).pieces.push(row.id);
  }
  return { jobs: [...byHash.values()], pieces, unchanged, reviewed };
}

async function loadCatalog() {
  const { query, params } = buildCatalogQuery();
  const { rows } = await db.query(query, [...params, 'es']);
  return enrichCatalog(rows, 'es');
}

async function run(argv = process.argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log('Uso: node scripts/translate-prose.js [--provider azure|deepl|libretranslate] '
      + '[--target es|en] [--coleccion SLUG] [--dry-run] [--limit N] [--qa-sample N]');
    return;
  }
  const entries = loadGlossary();
  const direction = directionFor(args.target);
  const rows = await loadRows(args.collection, args.target);
  const proseEntries = loadProseEntries();
  const overlay = collectOverlayJobs(await loadCatalog(), {
    collection: args.collection, target: args.target, entries: proseEntries,
  });
  const overlaySelected = overlay.jobs.slice(0, args.limit || overlay.jobs.length);
  const overlayChars = overlaySelected.reduce((sum, j) => sum + j.text.length, 0);

  const jobs = [];
  let skippedReviewed = 0;
  let skippedUnchanged = 0;
  for (const row of rows) {
    const fields = sourceFields(row);
    if (!Object.keys(fields).length) continue;
    const sourceHash = hashFields(fields);
    if (row.translated_estado === 'revisada') { skippedReviewed += 1; continue; }
    if (sourceHash === row.translated_source_hash) { skippedUnchanged += 1; continue; }
    jobs.push({ id: row.id, title: row.titulo, fields, sourceHash, translatedFields: {} });
  }
  const selected = jobs.slice(0, args.limit || jobs.length);
  const proseChars = selected.reduce((sum, job) => sum
    + PROSE_FIELDS.reduce((s, f) => s + (job.fields[f]?.length || 0), 0), 0);

  console.log(`Proveedor: ${args.provider}; destino: ${args.target}`
    + (args.collection ? `; colección: ${args.collection}` : '; todas las colecciones'));
  console.log(`Obras consultadas: ${rows.length}; por traducir: ${selected.length}; `
    + `sin cambios: ${skippedUnchanged}; revisadas (intocables): ${skippedReviewed}`);
  console.log(`Caracteres de prosa a enviar a MT: ${proseChars} `
    + '(vocabulario controlado resuelto con glosario, 0 caracteres)');
  console.log(`Prosa de museo (overlay): ${overlay.pieces} piezas, `
    + `${overlaySelected.length} textos únicos por traducir (${overlayChars} caracteres), `
    + `sin cambios: ${overlay.unchanged}, revisadas: ${overlay.reviewed}`);
  if (args.dryRun || (!selected.length && !overlaySelected.length)) {
    if (args.dryRun) console.log('Dry-run: no se llamó al proveedor ni se modificó la base.');
    return;
  }

  let saved = 0;
  let flagged = 0;
  const qaPairs = [];
  for (let i = 0; i < selected.length; i += BATCH) {
    const batch = selected.slice(i, i + BATCH);
    // Controlado: diccionario, nunca MT.
    for (const job of batch) {
      for (const f of CONTROLLED_FIELDS) {
        if (job.fields[f]) job.translatedFields[f] = applyGlossary(job.fields[f], entries, direction);
      }
    }
    // Prosa: MT con glosario.
    const segments = batch.flatMap(job => PROSE_FIELDS
      .filter(f => job.fields[f])
      .map(f => ({ job, field: f, text: job.fields[f] })));
    const translations = await translateBatch(segments.map(s => s.text), args, entries);
    segments.forEach((segment, index) => {
      segment.job.translatedFields[segment.field] = translations[index];
      if (qaPairs.length < args.qaSample && segment.field === 'descripcion') {
        qaPairs.push({ id: segment.job.id, source: segment.text, translated: translations[index] });
      }
    });
    for (const job of batch) {
      const artifacts = Object.values(job.translatedFields)
        .flatMap(v => checkArtifacts(v, args.target));
      if (artifacts.length) {
        flagged += 1;
        console.log(`  ⚠ obra ${job.id} NO guardada, artefactos: ${[...new Set(artifacts)].join(', ')}`);
        continue;
      }
      await saveJob(job, args.target, args.provider);
      saved += 1;
    }
    console.log(`Guardadas: ${saved}; marcadas sin guardar: ${flagged}; avance ${Math.min(i + BATCH, selected.length)}/${selected.length}`);
  }

  if (overlaySelected.length) {
    let overlaySaved = 0; let overlayFlagged = 0;
    for (let i = 0; i < overlaySelected.length; i += BATCH) {
      const batch = overlaySelected.slice(i, i + BATCH);
      const translations = await translateBatch(batch.map(j => j.text), args, entries);
      batch.forEach((job, index) => {
        const artifacts = checkArtifacts(translations[index], args.target);
        if (artifacts.length) {
          overlayFlagged += 1;
          console.log(`  ⚠ prosa overlay ${job.hash.slice(0, 8)} NO guardada, artefactos: ${[...new Set(artifacts)].join(', ')}`);
          return;
        }
        proseEntries[job.hash] = {
          es: translations[index],
          estado: 'automatica',
          proveedor: args.provider,
          piezas: job.pieces,
          actualizado_en: new Date().toISOString(),
        };
        overlaySaved += 1;
        if (qaPairs.length < args.qaSample) {
          qaPairs.push({ id: job.pieces[0], source: job.text, translated: translations[index] });
        }
      });
    }
    const data = {
      version: 1,
      descripcion: 'Traducciones de prosa de museo (descripcion_museo de los overlays) '
        + 'generadas por scripts/translate-prose.js. Clave: sha256 del texto fuente.',
      entries: proseEntries,
    };
    fs.writeFileSync(PROSE_FILE, `${JSON.stringify(data, null, 1)}\n`);
    console.log(`Prosa overlay guardada en lib/prose-translations.json: ${overlaySaved} textos; `
      + `marcados sin guardar: ${overlayFlagged}. Commitea y pushea ese archivo para desplegar.`);
  }

  if (qaPairs.length) {
    console.log(`\nQA back-translation (${qaPairs.length} descripciones, ${args.target} -> inverso):`);
    const backArgs = { ...args, target: args.target === 'es' ? 'en' : 'es' };
    const backs = await translateBatch(qaPairs.map(p => p.translated), backArgs, entries);
    qaPairs.forEach((pair, index) => {
      console.log(`- obra ${pair.id}\n  original:  ${pair.source.slice(0, 160)}\n  retraduc.: ${backs[index].slice(0, 160)}`);
    });
    console.log('Divergencias de término = entrada nueva en lib/glosario-museo.tsv.');
  }
}

if (require.main === module) {
  run()
    .catch(error => {
      console.error(`\n💥 Error de traducción: ${error.message}`);
      process.exitCode = 1;
    })
    .finally(() => db.end());
}

module.exports = {
  collectOverlayJobs,
  loadProseEntries,
  CONTROLLED_FIELDS,
  PROSE_FIELDS,
  parseArgs,
  directionFor,
  sourceFields,
  hashFields,
  buildAzureRequest,
  buildDeepLRequest,
  translateBatch,
  run,
};
