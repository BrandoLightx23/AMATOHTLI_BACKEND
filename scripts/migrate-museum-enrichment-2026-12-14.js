#!/usr/bin/env node
/**
 * Materializa en BD el enriquecimiento Cleveland/Met y las 38 piezas
 * Cleveland net-new (scripts/migrate-museum-enrichment-2026-12-14.sql,
 * idempotente, con respaldo).
 *
 * Uso: node scripts/migrate-museum-enrichment-2026-12-14.js
 *
 * IMPORTANTE: después de correrlo, poner MUSEUM_IMPORTS_IN_DB=1 en el
 * entorno del backend (Render) para que la API deje de servir las filas
 * virtuales y no duplique las 38 piezas. El overlay de enriquecimiento
 * puede quedarse: sigue ganando frente a resincronizaciones Commons.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const db = require('../config/db');
(async () => {
  const sql = fs.readFileSync(
    path.join(__dirname, 'migrate-museum-enrichment-2026-12-14.sql'),
    'utf8'
  );
  await db.query(sql);
  const { rows } = await db.query(
    `SELECT c.slug, count(o.id)::int AS total
       FROM colecciones c LEFT JOIN objetos o ON o.coleccion_id = c.id
      GROUP BY c.slug ORDER BY c.slug`
  );
  console.log('Migración aplicada. Colecciones en BD:');
  for (const row of rows) console.log(' -', row.slug, row.total);
  console.log('Recuerda poner MUSEUM_IMPORTS_IN_DB=1 en Render.');
  await db.end();
})().catch(async (e) => {
  console.error(e.message);
  await db.end();
  process.exit(1);
});
