'use strict';

// Derivación de país/centroide desde texto de origen y cultura.
// Los nombres de cultura se canonicalizan con lib/cultures.js antes de
// buscar en CULTURE_COUNTRIES, para que las variantes («Cultura Huari»,
// «Aztec», «Tolita-Tumaco»…) deriven igual que su forma canónica
// («Wari», «Mexica», «Tumaco-La Tolita»). Sin esto, normalizar culturas
// rompería la derivación de país/centroide a precisión «pais».

const { normalizeCulture: canonicalCulture } = require('./cultures');

const COUNTRY_NAMES = [
  ['Peru', ['peru']],
  ['Colombia', ['colombia']],
  ['Ecuador', ['ecuador']],
  ['Bolivia', ['bolivia']],
  ['Brazil', ['brazil', 'brasil']],
  ['Costa Rica', ['costa rica']],
  ['Guatemala', ['guatemala']],
  ['Honduras', ['honduras']],
  ['Belize', ['belize', 'belice']],
  ['El Salvador', ['el salvador']],
  ['Nicaragua', ['nicaragua']],
  ['Panama', ['panama']],
  ['Mexico', ['mexico']],
  ['Dominican Republic', ['dominican republic', 'republica dominicana']],
  ['Chile', ['chile']],
  ['Argentina', ['argentina']],
  ['Venezuela', ['venezuela']],
  ['Puerto Rico', ['puerto rico']],
  ['United States', ['united states', 'estados unidos']],
  ['Canada', ['canada']],
];

const REGION_COUNTRIES = [
  ['Peru', ['chancay', 'ica', 'inca', 'chimu', 'moche', 'nazca', 'nasca', 'paracas', 'chavin', 'sican', 'lambayeque', 'vicus', 'cupisnique', 'huari', 'wari', 'tiwanaku']],
  ['Ecuador', ['valdivia', 'bahia', 'chorrera', 'guangala', 'jama coaque', 'machalilla', 'manteno', 'tuncahuan', 'carchi']],
  ['Colombia', ['calima', 'quimbaya', 'tairona', 'narino', 'tumaco', 'sinu', 'tolima']],
  ['Costa Rica', ['guanacaste', 'nicoya', 'vertiente atlantica', 'atlantic watershed']],
  ['Panama', ['cocle', 'conte', 'parita', 'veraguas', 'azuero']],
  ['Guatemala', ['maya', 'peten', 'nebaj', 'kixpek', 'waka']],
  ['Honduras', ['copan', 'quirigua', 'ulua']],
  ['Chile', ['atacama', 'arica']],
  ['Mexico', ['colima', 'guerrero', 'jalisco', 'michoacan', 'oaxaca', 'veracruz', 'guanajuato', 'tlatilco', 'chupicuaro', 'teotihuacan', 'olmeca', 'tarasca', 'purepecha', 'mexica', 'mixteca', 'zapoteco', 'yucatan', 'campeche', 'jaina', 'chichen itza', 'chichinitza']],
];

const CULTURE_COUNTRIES = new Map([
  ...['chancay', 'inca', 'chimu', 'moche', 'nazca', 'paracas', 'chavin', 'sican', 'lambayeque', 'vicus', 'cupisnique', 'huari', 'wari', 'tiwanaku', 'ica', 'chimu inca']
    .map(culture => [culture, 'Peru']),
  ...['valdivia', 'bahia', 'chorrera', 'guangala', 'jama coaque', 'machalilla', 'manteno', 'tuncahuan']
    .map(culture => [culture, 'Ecuador']),
  ...['calima', 'quimbaya', 'tairona', 'narino', 'tumaco', 'tumaco la tolita']
    .map(culture => [culture, 'Colombia']),
  ...['maya'].map(culture => [culture, 'Guatemala']),
  ...['azteca', 'mexica', 'mezcala', 'chontal', 'nayarit', 'olmeca', 'tarasca', 'purepecha', 'mixteca', 'zapoteco', 'tolteca', 'huasteco']
    .map(culture => [culture, 'Mexico']),
]);

function normalizeLabel(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasPhrase(text, phrase) {
  const normalizedPhrase = normalizeLabel(phrase);
  return Boolean(normalizedPhrase) && ` ${text} `.includes(` ${normalizedPhrase} `);
}

function normalizeCulture(value) {
  // Forma canónica (lib/cultures.js) y luego plegado sin acentos:
  // «Cultura De Mezcala» -> «mezcala», «Aztec» -> «mexica»,
  // «Tolita-Tumaco» -> «tumaco la tolita». Para texto de lugar que no es
  // cultura, la canonicalización es inocua (title case + prefijos).
  return normalizeLabel(canonicalCulture(value) || value)
    .replace(/^(?:cultura|culture)\s+/, '')
    .replace(/\s+(?:cultura|culture)$/, '')
    .trim();
}

function getCountryFromRegion(region, estiloCultura) {
  // «El Perú» es el sitio maya El Perú-Waka' (Petén, Guatemala), no el país
  // Perú: sin esto, la estela 1967.29 derivaba pais=Peru. El país se escribe
  // «Perú» sin artículo en los datos.
  const normalizedRegion = normalizeCulture(region).replace(/\bel peru\b/g, 'waka');
  if (!normalizedRegion && !estiloCultura) return 'Desconocido';

  for (const [country, labels] of COUNTRY_NAMES) {
    if (labels.some(label => hasPhrase(normalizedRegion, label))) return country;
  }

  for (const [country, labels] of REGION_COUNTRIES) {
    if (labels.some(label => hasPhrase(normalizedRegion, label))) return country;
  }

  const cultures = String(estiloCultura || '').split(/[,;|]/);
  for (const culture of cultures) {
    const country = CULTURE_COUNTRIES.get(normalizeCulture(culture));
    if (country) return country;
  }

  return 'Desconocido';
}

function getCoordinatesForRegion(region, estiloCultura) {
  const country = getCountryFromRegion(region, estiloCultura);
  switch (country) {
    case 'Peru': return [-75.0152, -9.1900];
    case 'Colombia': return [-74.2973, 4.5709];
    case 'Ecuador': return [-78.1834, -1.8312];
    case 'Bolivia': return [-63.5887, -16.2902];
    case 'Brazil': return [-51.9253, -14.2350];
    case 'Costa Rica': return [-83.7534, 9.7489];
    case 'Guatemala': return [-90.2308, 15.7835];
    case 'Belize': return [-88.4976, 17.1899];
    case 'Honduras': return [-86.2419, 15.1999];
    case 'El Salvador': return [-88.8965, 13.7942];
    case 'Nicaragua': return [-85.2072, 12.8654];
    case 'Panama': return [-80.7821, 8.5380];
    case 'Mexico': return [-102.5528, 23.6345];
    case 'Dominican Republic': return [-70.1627, 18.7357];
    case 'Chile': return [-71.5430, -35.6751];
    case 'Argentina': return [-63.6167, -38.4161];
    case 'Venezuela': return [-66.5897, 6.4238];
    case 'Puerto Rico': return [-66.5901, 18.2208];
    case 'United States': return [-98.5795, 39.8283];
    case 'Canada': return [-106.3468, 56.1304];
    default: return null;
  }
}

module.exports = { getCountryFromRegion, getCoordinatesForRegion };
