'use strict';

// Normalización de `estilo_cultura` (2026-12-14, auditoría ubicaciones+culturas).
//
// La base acumula variantes del mismo valor que fragmentan el filtro de
// culturas: prefijo «Cultura …» (331 piezas), acentos («Chavin»/«Chavín»),
// plurales («Taironas»), orden invertido («Tolita-Tumaco») y formas en inglés
// de Met/Cleveland («Aztec», «Olmec», «Mixtec», «Zapotec»…) frente a las
// españolas de Rietberg. Esta función produce una forma canónica en español
// para que el filtro agrupe; el valor original se conserva en la API como
// `culturaOriginal` cuando difiere (views/api-view.js). ES y EN comparten el
// mismo valor canónico, como antes (la cultura nunca se traducía); los
// equivalentes EN quedan documentados en la tabla de alias.
//
// Reglas, en orden por segmento (los compuestos se parten por «,» y «;»):
// 1. Quitar marcadores de incertidumbre: «Colima (?)» -> «Colima».
// 2. Quitar prefijos genéricos: «Cultura (de|del) X» -> X, «Pueblo X» -> X.
// 3. Alias canónicos (tabla ALIASES, clave sin acentos ni mayúsculas).
// 4. Title case conservando acentos.
//
// Decisiones editoriales (ver reporte ubicaciones-culturas-2026-12-14.md):
// - Sicán y Lambayeque son la misma cultura históricamente, pero NO se fusionan
//   entre sí: el overlay curado (lib/corrections.js) eligió «Cultura Sicán»
//   para 2025.921/924 y culturaMuseo trae «Lambayeque (Sicán) people». Cada
//   familia se unifica por separado («Sicán», «Lambayeque»).
// - «Provincia De Michoacán» es geografía, no atribución cultural: se unifica
//   con «Michoacán» y NO se convierte en «Purépecha» (provincia ≠ cultura).
//   «Los Purépechas» sí es atribución -> «Purépecha», distinto de Michoacán.
// - Veracruz: «Cultura Del Centro De Veracruz» -> «Veracruz»; «Classic
//   Veracruz» es un estilo regional propio -> «Veracruz clásico», distinto.
// - «Teotihuacan, Michoacán» (cultura) -> «Teotihuacán»: Michoacán es un error
//   de estado (Teotihuacán está en el Estado de México), no una segunda
//   cultura. Igual «Honduras; Maya» -> «Maya» (Honduras es geografía).
// - Se conservan distintos, sin fusionar: Guanacaste-Nicoya vs Nicoya,
//   Coclé (Parita) vs Coclé vs Parita, Conte, International/Initial/Openwork
//   Style, Atlantic Watershed, Central Region, North Coast, South Highlands
//   y los demonímicos/geográficos Mexican, Colombian, Peruvian, Colombia,
//   Costa Rica, Ecuador, Colima, Guerrero, Nayarit, Arica, Jaina, Pachacámac.

const ALIASES = new Map(Object.entries({
  // Acentos y variantes gráficas (EN entre paréntesis cuando difiere).
  cocle: 'Coclé',
  'cocle (parita)': 'Coclé (Parita)',
  chavin: 'Chavín',
  chimu: 'Chimú',
  sican: 'Sicán',
  vicus: 'Vicús',
  teotihuacan: 'Teotihuacán',
  michoacan: 'Michoacán',
  taino: 'Taíno',
  sinu: 'Sinú',
  narino: 'Nariño',
  bahia: 'Bahía',
  tuncahuan: 'Tuncahuán',
  ulua: 'Ulúa',
  diquis: 'Diquís',
  capuli: 'Capulí',
  panuco: 'Pánuco',
  pachacamac: 'Pachacámac',
  chupicuaro: 'Chupícuaro',
  "mi'kmaq": "Mi'kmaq",
  mikmaq: "Mi'kmaq",

  // Prefijo «Cultura de/del …» ya retirado; resto con forma propia.
  'centro de veracruz': 'Veracruz',
  'classic veracruz': 'Veracruz clásico', // EN: Classic Veracruz

  // Plurales y artículos.
  taironas: 'Tairona',
  'los purepechas': 'Purépecha',
  purepechas: 'Purépecha',
  purepecha: 'Purépecha',

  // Geografía como «cultura»: se unifica con el topónimo, no con la cultura.
  'provincia de michoacan': 'Michoacán',
  'departamento de ica': 'Ica',
  'regiones del estado de jalisco': 'Jalisco',
  'estado de jalisco': 'Jalisco',

  // Sinónimos históricos / orden invertido.
  huari: 'Wari', // Huari = Wari (grafía moderna Wari)
  nasca: 'Nazca', // Nasca = Nazca (grafía con z, como el topónimo actual)
  'tolita-tumaco': 'Tumaco-La Tolita',
  'tumaco-la tolita': 'Tumaco-La Tolita',
  'civilizacion incaica': 'Inca',
  incaica: 'Inca',

  // Formas en inglés (Met/Cleveland/Birmingham) -> canónico ES.
  aztec: 'Mexica', // EN: Aztec
  aztecas: 'Mexica',
  azteca: 'Mexica',
  'mexica (aztec)': 'Mexica',
  mexica: 'Mexica',
  olmec: 'Olmeca', // EN: Olmec
  mixtec: 'Mixteca', // EN: Mixtec
  mixteco: 'Mixteca', // «Pueblo Mixteco» tras retirar «Pueblo»
  zapotec: 'Zapoteco', // EN: Zapotec
  zapoteca: 'Zapoteco',
  toltec: 'Tolteca', // EN: Toltec
  huastec: 'Huasteco', // EN: Huastec
  'chontal people': 'Chontal', // EN: Chontal People
  chontal: 'Chontal',
}));

// Valores completos (antes de partir) que son una sola atribución con un
// componente geográfico erróneo o redundante.
const WHOLE_VALUE_ALIASES = new Map(Object.entries({
  'teotihuacan, michoacan': 'Teotihuacán',
  'honduras; maya': 'Maya',
  'peru; north coast': 'North Coast',
  'peru or ecuador': 'Ecuador o Peru',
  'ecuador or peru': 'Ecuador o Peru',
}));

function fold(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCase(s) {
  return s
    .toLowerCase()
    .replace(/(^|[\s\-])([a-záéíóúñü])/g, (m, prefix, ch) => prefix + ch.toUpperCase());
}

function normalizeSegment(segment) {
  let s = String(segment).trim().replace(/\s+/g, ' ');
  // Quitar marcadores de incertidumbre al final: "Colima (?)" -> "Colima".
  s = s.replace(/\s*\(\?\)\s*$/, '').replace(/\s*\?$/, '').trim();
  if (!s) return '';
  // Alternativas «X Or Y» / «X O Y»: canónico por lado, conjunción «o».
  const orParts = s.split(/\s+(?:or|o)\s+/i);
  if (orParts.length > 1) {
    const sides = orParts.map(normalizeSegment).filter(Boolean);
    return [...new Set(sides)].join(' o ');
  }
  // Prefijos genéricos: «Cultura (de|del) X», «Pueblo X».
  s = s
    .replace(/^cultura\s+(?:de\s+la\s+|del\s+|de\s+)?/i, '')
    .replace(/^pueblo\s+/i, '')
    .trim();
  if (!s) return '';
  const key = fold(s);
  if (ALIASES.has(key)) return ALIASES.get(key);
  return titleCase(s);
}

function normalizeCulture(value) {
  if (value == null) return null;
  const str = String(value).trim();
  if (!str) return null;
  const whole = WHOLE_VALUE_ALIASES.get(fold(str).replace(/\s*\(\?\)/g, '').replace(/\?/g, '').trim());
  if (whole) return whole;
  const parts = str.split(/[,;]/).map(normalizeSegment).filter(Boolean);
  const unique = [...new Set(parts)];
  return unique.length ? unique.join(', ') : null;
}

module.exports = { normalizeCulture, ALIASES };
