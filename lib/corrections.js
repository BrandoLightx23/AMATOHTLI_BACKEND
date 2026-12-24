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
// Clave: numero_inventario; las entradas con `id` además exigen ese id de
// fila (inventarios Cleveland/Rietberg recuperados 2026-12-24).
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

// Títulos recuperados (2026-12-24): 7 piezas se servían «Sin título» /
// «Untitled» en ES y EN, pero el museo sí da título; era artefacto de
// ingesta/traducción. Título ES = traducción curada con vocabulario ya
// presente en el catálogo; EN = título del museo (Rietberg: «Figur» DE).
// Auditoría: hidden_files/sin-titulo-2026-12-24/audit.json.
const RECOVERED_TITLES = {
  '2025.309': { id: '163', titulo_es: 'Figura', titulo_en: 'Figure', fuente: 'Museum Rietberg ficha oficial: Figur (https://rietberg.ch/sammlungen/2025-309)' },
  '1990.9': { id: '2785', titulo_es: 'Vasija de piedra tallada', titulo_en: 'Carved Stone Vessel', fuente: 'Cleveland Museum of Art ficha oficial (https://clevelandart.org/art/1990.9)' },
  '1940.509': { id: '2832', titulo_es: 'Adorno de frente', titulo_en: 'Forehead Ornament', fuente: 'Cleveland Museum of Art ficha oficial (https://clevelandart.org/art/1940.509)' },
  '1943.288': { id: '2833', titulo_es: 'Colgante de animal de cola rizada', titulo_en: 'Curly-Tailed Animal Pendant', fuente: 'Cleveland Museum of Art ficha oficial (https://clevelandart.org/art/1943.288)' },
  '1954.588': { id: '2834', titulo_es: 'Ornamento nasal', titulo_en: 'Nose Ornament', fuente: 'Cleveland Museum of Art ficha oficial (https://clevelandart.org/art/1954.588)' },
  '1954.589': { id: '2835', titulo_es: 'Ornamento nasal', titulo_en: 'Nose Ornament', fuente: 'Cleveland Museum of Art ficha oficial (https://clevelandart.org/art/1954.589)' },
  '1958.191': { id: '2836', titulo_es: 'Orejera', titulo_en: 'Ear Spool', fuente: 'Cleveland Museum of Art ficha oficial (https://clevelandart.org/art/1958.191)' },
};

for (const [inventario, titulo] of Object.entries(RECOVERED_TITLES)) {
  CORRECTIONS[inventario] = { ...(CORRECTIONS[inventario] || {}), ...titulo };
}

// Artefactos «(?)» sueltos (auditoría 2026-12-24): tipo_objeto servía el
// valor de cultura dudosa porque translated_fields tapaba el tipo del
// museo (enrichment); la duda ya vive en culturaOriginal/culturaMuseo.
// 3129: material truncado por traducción, sin marcador en la fuente Met.
const ARTIFACT_FIXES = {
  '1940.509': { id: '2832', tipo_es: 'Joyería', tipo_en: 'Jewelry', fuente: 'Cleveland enrichment tipo_objeto Jewelry; translated_fields tapaba con fragmento de descripción' },
  // Imagen/metadatos recuperados de Cleveland Open Access API CC0
  // (2026-12-24): la fila virtual importada quedó sin imagen ni ficha.
  '1952.233': { estilo_cultura: 'Chimú', lugar_origen: 'Costa norte, Andes centrales', fecha: '1185 d. C. – 1275 d. C.', dimensiones: '60.4 × 95 cm', material_es: 'Madera, aleación de oro, pigmento, incrustación de concha', material_en: 'Wood, gold alloy, pigment, shell inlay', tipo_es: 'Escultura', tipo_en: 'Sculpture', creditos_es: 'Fondo John L. Severance', creditos_en: 'John L. Severance Fund', imagen_url: 'https://openaccess-cdn.clevelandart.org/1952.233/1952.233_web.jpg', thumb_url: 'https://openaccess-cdn.clevelandart.org/1952.233/1952.233_web.jpg', url_objeto: 'https://clevelandart.org/art/1952.233', titulo_es: 'Respaldo ceremonial de litera Chimú', titulo_en: 'Backrest of a Litter', fuente: 'Cleveland Museum of Art Open Access API 1952.233 (CC0)' },
  '1979.206.887': { id: '2942', tipo_es: 'Metate', tipo_en: 'Metate', fuente: 'Met enrichment tipo_objeto; tipo servido era «Maya (?)»' },
  '64.228.743': { id: '3032', tipo_es: 'Espátula', tipo_en: 'Spatula', fuente: 'Met enrichment tipo_objeto; tipo servido era «costa norte (?)»' },
  '64.228.727': { id: '3068', tipo_es: 'Cuentas', tipo_en: 'Beads', fuente: 'Met enrichment tipo_objeto; tipo servido era «costa norte (?)»' },
  '1979.206.763': { id: '3100', tipo_es: 'Placa', tipo_en: 'Plate', fuente: 'Met enrichment tipo_objeto; tipo servido era «Tierras Altas del Sur (?)»' },
  '1979.206.427': { id: '3129', material_es: 'Mármol de ónix (tecalli) o travertino', material_en: 'Onyx marble (tecalli) or travertine', fuente: 'Met medium: Onyx marble (tecalli) or travertine, sin marcador' },
};

for (const [inventario, fix] of Object.entries(ARTIFACT_FIXES)) {
  CORRECTIONS[inventario] = { ...(CORRECTIONS[inventario] || {}), ...fix };
}

// Títulos-nombre de archivo WLA/LACMA recuperados (2026-12-24, hallazgo
// de revisión: «WLA lacma 300 cerámica flauta»). Las 6 piezas WLA del
// catálogo traían el nombre del archivo de Commons como título y, en 4
// casos, sin inventario/cultura/fecha/dimensiones. La descripción del
// archivo en Commons reproduce la etiqueta LACMA (Wikipedia Loves Art);
// de ahí se recuperan título y metadatos, sin inventar. Clave: id de
// fila, porque el inventario en BD era «N/A» en 4 de ellas.
const FILENAME_RECOVERED = {
  '2879': { titulo_es: 'Flauta de Nopiloa', titulo_en: 'Nopiloa Flute', numero_inventario: 'M.90.168.46', estilo_cultura: 'Nopiloa', lugar_origen: 'Nopiloa, sur de Veracruz', fecha: '300 d. C. – 500 d. C.', dimensiones: '35.56 × 17.15 × 10.80 cm', material_es: 'Cerámica pintada con engobe', material_en: 'Slip-painted ceramic', tipo_es: 'Instrumento musical', tipo_en: 'Musical instrument', creditos_es: 'Donación del Consejo del Museo de Arte en honor al vigésimo quinto aniversario del museo', creditos_en: 'Gift of the Art Museum Council in honor of the museum’s twenty-fifth anniversary', fuente: 'Commons File:WLA lacma 300 ceramic flute.jpg, descripción/etiqueta LACMA M.90.168.46' },
  '2880': { titulo_es: 'Mango de sangrador olmeca', titulo_en: 'Olmec Bloodletter Handle', numero_inventario: 'AC1993.217.1', estilo_cultura: 'Olmeca', lugar_origen: 'Probablemente Guerrero', fecha: '1000 a. C. – 600 a. C.', material_es: 'Jadeíta', material_en: 'Jadeite', creditos_es: 'Donación de Constance McCormick Fearing', creditos_en: 'Gift of Constance McCormick Fearing', fuente: 'Commons File:WLA lacma Bloodletter handle.jpg, etiqueta LACMA AC1993.217.1' },
  '2877': { titulo_es: 'Pipa con pájaro azul, estilo Mixteca-Puebla', titulo_en: 'Mixtec-Puebla Style Pipe with Bluebird', numero_inventario: 'M.90.168.30', estilo_cultura: 'Mixteca-Puebla', lugar_origen: 'Oaxaca occidental o Puebla', fecha: '1100 d. C. – 1400 d. C.', dimensiones: 'Alto: 21.59 cm', material_es: 'Cerámica con pigmento azul', material_en: 'Ceramic with blue pigment', tipo_es: 'Pipa', tipo_en: 'Pipe', creditos_es: 'Donación del Consejo del Museo de Arte en honor al vigésimo quinto aniversario del museo', creditos_en: 'Gift of the Art Museum Council in honor of the museum’s twenty-fifth anniversary', fuente: 'Commons File:WLA lacma 1100 ceramic pipe.jpg, etiqueta LACMA M.90.168.30' },
  '2882': { titulo_es: 'Cuchara olmeca', titulo_en: 'Olmec Spoon', numero_inventario: 'AC1998.209.59', estilo_cultura: 'Olmeca', lugar_origen: 'México', fecha: '1200 a. C. – 400 a. C.', dimensiones: '15.24 × 3.81 cm', material_es: 'Jadeíta', material_en: 'Jadeite', tipo_es: 'Objeto utilitario', tipo_en: 'Utilitarian object', creditos_es: 'Donación de Constance McCormick Fearing', creditos_en: 'Gift of Constance McCormick Fearing', fuente: 'Commons File:WLA lacma Olmec jadeite spoon.jpg, etiqueta LACMA AC1998.209.59' },
  '2878': { titulo_es: 'Cucharilla para cal inca con colibrí fundido', titulo_en: 'Inca Lime Spoon with Cast Picaflor', fuente: 'Commons File:WLA lacma 1250 lime spoon.jpg, etiqueta LACMA M.2003.77 (metadatos ya presentes)' },
  '2881': { titulo_es: 'Paleta tallada', titulo_en: 'Carved Palette', fuente: 'Commons File:WLA lacma Carved Palette, Mexico, Guerrero, 300-100 B.C.jpg, LACMA AC1992.134.7 (metadatos ya presentes)' },
};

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
function applyCorrections(rows, idioma = 'es') {
  const out = [];
  for (const row of rows) {
    const byInventory = correctionFor(row.numero_inventario);
    // Entradas por id (títulos-nombre de archivo WLA: inventario «N/A» en
    // BD) aplican solo a esa fila; el resto, por inventario como antes.
    const c = FILENAME_RECOVERED[String(row.id)] || byInventory;
    if (c && c.excluido) continue;
    if (!c || (c.id && String(row.id) !== c.id)) { out.push(row); continue; }
    const copy = { ...row };
    if (c.fecha) copy.fecha = c.fecha;
    if (c.estilo_cultura) copy.estilo_cultura = c.estilo_cultura;
    if (c.numero_inventario) copy.numero_inventario = c.numero_inventario;
    if (c.dimensiones) copy.dimensiones = c.dimensiones;
    if (c.lugar_origen) copy.lugar_origen = c.lugar_origen;
    if (c.imagen_url) copy.imagen_url = c.imagen_url;
    if (c.thumb_url) copy.thumb_url = c.thumb_url;
    if (c.url_objeto) copy.url_objeto = c.url_objeto;
    if (c.creditos_es || c.creditos_en) {
      copy.creditos = idioma === 'en' ? (c.creditos_en || c.creditos_es) : (c.creditos_es || c.creditos_en);
    }
    if (c.tipo_es || c.tipo_en) {
      const tipo = idioma === 'en' ? (c.tipo_en || c.tipo_es) : (c.tipo_es || c.tipo_en);
      copy.tipo_objeto = tipo;
      copy.translated_fields = { ...(copy.translated_fields || row.translated_fields || {}), tipo_objeto: tipo };
    }
    if (c.material_es || c.material_en) {
      const material = idioma === 'en' ? (c.material_en || c.material_es) : (c.material_es || c.material_en);
      copy.material_tecnica = material;
      copy.translated_fields = { ...(copy.translated_fields || row.translated_fields || {}), material_tecnica: material };
    }
    if (c.titulo_es || c.titulo_en) {
      const titulo = idioma === 'en' ? (c.titulo_en || c.titulo_es) : (c.titulo_es || c.titulo_en);
      copy.titulo = titulo;
      copy.titulo_en = c.titulo_en || titulo;
      // objeto_traducciones guardaba «Sin título»/«Untitled» y api-view lo
      // prefiere sobre la fila: pisarlo también, o la corrección no se ve.
      copy.translated_fields = { ...(copy.translated_fields || row.translated_fields || {}), titulo };
    }
    out.push(copy);
  }
  return out;
}

module.exports = { CORRECTIONS, RECOVERED_TITLES, FILENAME_RECOVERED, ARTIFACT_FIXES, EXCLUDED_INVENTORIES, correctionFor, isExcluded, applyCorrections };
