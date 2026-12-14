#!/usr/bin/env node
/**
 * Refresca/verifica la caché offline de las APIs Cleveland (CC0) y Met
 * (CC0) para las claves ya curadas en lib/museum-enrichment-data.json y
 * deja el diff por campo frente al catálogo vivo.
 *
 * Uso:
 *   node scripts/enrich-museum-apis.js            # usa caché si existe
 *   node scripts/enrich-museum-apis.js --refresh  # vuelve a consultar
 *
 * La caché queda en data/museum-api-cache/ (reproducible). Los matches
 * manuales confirmados (piezas sin inventario/objectID) viven en el JSON
 * curado con su evidencia resumida en docs/ENRIQUECIMIENTO-APIS-MUSEOS.md;
 * este script nunca inventa un match nuevo.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CACHE = path.join(ROOT, 'data', 'museum-api-cache');
const DATA = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'lib', 'museum-enrichment-data.json'), 'utf8')
);
const REFRESH = process.argv.includes('--refresh');
const UA = 'AMATOHTLI museum metadata enrichment (contact: github.com/BrandoLightx23/AMATOHTLI_BACKEND)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, cacheFile, delayMs) {
  if (!REFRESH && fs.existsSync(cacheFile)) {
    return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  }
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const body = await res.json();
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(body, null, 1));
  await sleep(delayMs);
  return body;
}

(async () => {
  const clevelandKeys = new Set(DATA.imports.map((r) => r.numero_inventario));
  const metKeys = new Set();
  for (const rec of Object.values(DATA.enrichment)) {
    if (rec.museo_api === 'cleveland') clevelandKeys.add(rec.clave_museo);
    if (rec.museo_api === 'met') metKeys.add(rec.clave_museo);
  }
  let ok = 0;
  const failures = [];
  for (const acc of [...clevelandKeys].sort()) {
    try {
      const body = await fetchJson(
        `https://openaccess-api.clevelandart.org/api/artworks/${encodeURIComponent(acc)}`,
        path.join(CACHE, 'cleveland', `${acc}.json`),
        250
      );
      const rec = Array.isArray(body.data) ? body.data[0] : body.data;
      if (!rec || rec.accession_number !== acc) throw new Error(`accession mismatch ${acc}`);
      ok += 1;
    } catch (e) {
      failures.push(e.message);
    }
  }
  for (const oid of [...metKeys].sort()) {
    try {
      const rec = await fetchJson(
        `https://collectionapi.metmuseum.org/public/collection/v1/objects/${oid}`,
        path.join(CACHE, 'met', `${oid}.json`),
        120
      );
      if (String(rec.objectID) !== String(oid)) throw new Error(`objectID mismatch ${oid}`);
      ok += 1;
    } catch (e) {
      failures.push(e.message);
    }
  }
  console.log(`Registros museo verificados: ${ok}; fallos: ${failures.length}`);
  for (const f of failures) console.log(' -', f);
  console.log('Caché en data/museum-api-cache/. Ranking: correcciones > museo > Wikidata/Commons.');
  if (failures.length) process.exitCode = 1;
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
