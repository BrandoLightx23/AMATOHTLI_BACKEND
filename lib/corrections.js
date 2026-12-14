'use strict';

// Correcciones curadas verificadas (2026-12-14, auditoría traslape Byte).
//
// Por qué un overlay en código y no solo UPDATEs en la BD: el catálogo se
// resincroniza desde Wikimedia Commons/Wikidata (scripts/sync-commons.js),
// y el upsert pisa `fecha` con el valor de Wikidata. Un UPDATE directo se
// perdería en la siguiente sincronización. Este overlay se aplica al leer
// (views/api-view.js) y el sync lo respeta (no inserta excluidas ni pisa
// campos curados), así las correcciones sobreviven a la resincronización.
// Reversible: quitar la entrada restaura el dato de la BD. La migración
// scripts/migrate-correcciones-2026-12-14.sql deja además la BD consistente.
//
// Clave: numero_inventario (único por museo; todas son Rietberg 2025.*).
// Cada entrada cita su fuente. Solo se corrige lo verificado contra
// Wikidata/museo; nada inventado.

const CORRECTIONS = {
  // Valdivia: Wikidata P571 2300–2000 a. C. (Q140161654 / Q140161656).
  // La BD decía «2300 a. C. – 2000 d. C.» por error de parseo de era.
  '2025.614': { fecha: '2300 a. C. – 2000 a. C.', fuente: 'Museum Rietberg Datierung 2300–2000 v. Chr. (Wikidata Q140161654 trae P1326=+2000, error)' },
  '2025.616': { fecha: '2300 a. C. – 2000 a. C.', fuente: 'Museum Rietberg Datierung 2300–2000 v. Chr. (Wikidata Q140161656 trae P1326=+2000, error)' },

  // Copa Kuba (RD Congo, Q140161340): no precolombina. Excluida del
  // catálogo publicado y del mapa; la fila queda en BD (reversible).
  '2025.336': { excluido: true, fuente: 'Wikidata Q140161340; cultura Kuba, RD Congo' },

  // T-076 (Byte) verificadas contra Wikidata:
  '2025.921': { fecha: '750 d. C. – 1532 d. C.', estilo_cultura: 'Cultura Sicán', fuente: 'Wikidata Q140161901 P571/P2596' },
  '2025.924': { fecha: '750 d. C. – 1532 d. C.', estilo_cultura: 'Cultura Sicán', fuente: 'Wikidata Q140161904 P571/P2596' },
  '2025.267': { estilo_cultura: 'Cultura Valdivia', fuente: 'Wikidata Q140161264 P2596' },
  '2025.728': { estilo_cultura: 'Michoacán', fuente: 'Wikidata Q140161784 P2596' },
  '2025.926': { fecha: '1350 d. C. – 1521 d. C.', fuente: 'Wikidata Q140161907 P571 (1350–1521)' },
  '2025.927': { fecha: '1350 d. C. – 1521 d. C.', fuente: 'Wikidata Q140161908 P571 (1350–1521)' },
  '2025.1225': { fecha: 'alrededor de 700 – 200 a. C. / 100 – 800 d. C.', fuente: 'Museum Rietberg: dos dataciones según atribución Paracas/Moche (Q140161978)' },
  '2025.1402': { fecha: 'alrededor de 700 – 200 a. C. / 100 – 800 d. C.', fuente: 'Museum Rietberg: dos dataciones según atribución Paracas/Moche (Q140162026)' },
};

// Fechas recuperadas: piezas compartidas sin fecha en nuestra BD, con
// fecha en Wikidata (P571) verificada una a una. Se rellenan abajo.
const RECOVERED_DATES = {
  '2025.1191': '100 a. C. – 1 d. C.',
  '2025.1196': 'Periodo Intermedio Temprano, ca. 200 a. C. – 600 d. C. / Horizonte Medio, ca. 600 d. C. – 1000 d. C.',
  '2025.1197': 'Horizonte Medio, ca. 600 d. C. – 1000 d. C.',
  '2025.1208': 'Horizonte Tardío, ca. 1438 d. C. – 1533 d. C.',
  '2025.1210': 'Periodo Intermedio Temprano, primera mitad del primer milenio',
  '2025.1211': 'Periodo Intermedio Temprano, ca. 200 a. C. – 600 d. C.',
  '2025.1219': 'Periodo Intermedio Temprano, ca. 200 a. C. – 600 d. C.',
  '2025.1220': 'Periodo Intermedio Temprano, ca. 200 a. C. – 600 d. C.',
  '2025.1223': 'Horizonte Medio, ca. 500 d. C. – 1000 d. C.',
  '2025.1224': 'Horizonte Medio, ca. 500 d. C. – 1000 d. C.',
  '2025.1228': 'Periodo Intermedio Tardío, 1000 d. C. – 1470 d. C.',
  '2025.1231': 'Horizonte Tardío, ca. 1438 d. C. – 1533 d. C.',
  '2025.462': 'alrededor de 100 a. C. – 400 d. C.',
  '2025.618': 'alrededor de 3000 a. C.',
  '2025.622': 'siglo XIV d. C.',
  '2025.623': 'siglo XIV d. C.',
  '2025.624': 'siglo XIV d. C.',
  '2025.625': 'siglo XIV d. C.',
  '2025.627': 'siglo XIV d. C.',
  '2025.628': 'siglo XIV d. C.',
  '2025.631': 'siglo XIV d. C.',
  '2025.632': 'siglo XIV d. C.',
  '2025.633': 'siglo XIV d. C.',
  '2025.634': 'siglo XIV d. C.',
  '2025.635': 'siglo XIV d. C.',
  '2025.653': '3000 a. C.',
};

for (const [inventario, fecha] of Object.entries(RECOVERED_DATES)) {
  CORRECTIONS[inventario] = { ...(CORRECTIONS[inventario] || {}), fecha, fuente: 'Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)' };
}

const EXCLUDED_INVENTORIES = Object.keys(CORRECTIONS).filter(
  (inv) => CORRECTIONS[inv].excluido
);

function correctionFor(inventario) {
  if (!inventario) return null;
  return CORRECTIONS[String(inventario).trim()] || null;
}

function isExcluded(inventario) {
  const c = correctionFor(inventario);
  return Boolean(c && c.excluido);
}

// Aplica el overlay a filas de `objetos`: excluye las marcadas y pisa los
// campos curados. No muta las filas originales.
function applyCorrections(rows) {
  const out = [];
  for (const row of rows) {
    const c = correctionFor(row.numero_inventario);
    if (c && c.excluido) continue;
    if (!c) { out.push(row); continue; }
    const copy = { ...row };
    if (c.fecha) copy.fecha = c.fecha;
    if (c.estilo_cultura) copy.estilo_cultura = c.estilo_cultura;
    out.push(copy);
  }
  return out;
}

module.exports = { CORRECTIONS, EXCLUDED_INVENTORIES, correctionFor, isExcluded, applyCorrections };
