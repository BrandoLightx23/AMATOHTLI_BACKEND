#!/usr/bin/env node
/** Aplica scripts/migrate-correcciones-2026-12-14.sql (idempotente).
 *  Uso: node scripts/migrate-correcciones-2026-12-14.js */
'use strict';
const fs = require('fs');
const path = require('path');
const db = require('../config/db');
(async () => {
  const sql = fs.readFileSync(path.join(__dirname, 'migrate-correcciones-2026-12-14.sql'), 'utf8');
  await db.query(sql);
  const { rows } = await db.query(
    "SELECT count(*)::int AS total, count(*) FILTER (WHERE excluido)::int AS excluidos FROM objetos"
  );
  console.log('Correcciones aplicadas. Objetos en BD:', rows[0].total, '| excluidos:', rows[0].excluidos);
  await db.end();
})().catch(async (e) => { console.error(e.message); await db.end(); process.exit(1); });
