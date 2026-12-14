'use strict';

// Overlay de ubicaciones (2026-12-14, auditoría ubicaciones+culturas).
//
// Problema: `ubicacionPrecision=registrada` (642 piezas, solo Rietberg) no
// significaba sitio preciso: las coordenadas son centroides del
// `lugar_origen` (país: Perú [-76,-9.4] x186, México [-102,23] x184…;
// estado: Michoacán, Guerrero…). Y 421 piezas a precisión país/sin ubicación
// traían en el texto región o sitio nombrado sin geocodificar.
//
// Solución en dos capas, al leer (resync-proof, como corrections/museum):
// 1. lib/locations-data.json: entradas por id con centroide de región
//    (gazetteer) derivado del texto de lugar_origen/culturaMuseo, cada una
//    con `fuente`. Precisión «region»: nunca sitio exacto inventado.
// 2. classifyPrecision(): reclasifica honestamente las coordenadas ya
//    registradas según su granularidad real (centroide de país -> «pais»,
//    de estado/región -> «region», sitio/localidad nombrada -> «registrada»).
//    La caída de «registrada» es honestidad, no regresión: el mapa del front
//    ya marcaba estos puntos como aproximados por detectar centroides.
//
// Orden en withCatalog: museum -> locations -> corrections (corrections gana).

const DATA = require('./locations-data.json');
const ENTRADAS = DATA.entradas || {};

// Centroides de país conocidos (Rietberg/Wikidata y lib/geography.js).
const COUNTRY_CENTROIDS = [
  [-76, -9.4], [-102, 23], [-78, -1], [-73.25, 4], [-84, 10], [-53, -14],
  [-75.0152, -9.19], [-74.2973, 4.5709], [-78.1834, -1.8312],
  [-63.5887, -16.2902], [-51.9253, -14.235], [-83.7534, 9.7489],
  [-90.2308, 15.7835], [-88.4976, 17.1899], [-86.2419, 15.1999],
  [-88.8965, 13.7942], [-85.2072, 12.8654], [-80.7821, 8.538],
  [-102.5528, 23.6345], [-70.1627, 18.7357], [-71.543, -35.6751],
  [-63.6167, -38.4161], [-66.5897, 6.4238], [-66.5901, 18.2208],
  [-98.5795, 39.8283], [-106.3468, 56.1304],
];

// Centroides de estado/provincia/región ya presentes en el catálogo.
const REGION_CENTROIDS = [
  [-101.91, 19.21], [-99.95, 17.613055555556], [-101.26277777778, 21.018888888889],
  [-96.6538888888889, 17.055], [-96.055621, 19.839364], [-103.345833333333, 20.6763888888889],
  [-103.9, 19.1], [-99.630833333333, 19.354166666667], [-78.083333333333, 0.75],
  [-85.4, 10.433333333333], [-98.86666667, 19.66666667],
  [-96.1342, 19.1738], [-103.7241, 19.2452], [-75.8814, 8.748],
  [-69.9312, 18.4861], [-79.0094, -8.1331], [-79.0747, -8.1058],
  [-89.8988, 16.9256], [-98.8438, 19.6923], [-99.5058, 17.4392],
];

// Sitio/localidad nombrada con coordenadas propias: «registrada» de verdad.
const SITE_CENTROIDS = [
  [-98.843888888889, 19.6925], // Teotihuacan
  [-98.87, 19.68], // Municipio de Teotihuacán
  [-89.623613888889, 17.222094444444], // Tikal
  [-99.13589, 19.353773], // Ciudad de México
];

const SITE_TEXT = /\b(tikal|teotihuacan|ciudad de mexico|municipio de teotihuacan)\b/;
const REGION_TEXT = /\b(estado de|provincia de|valle de|peninsula|region|departamento de|michoacan|guerrero|guanajuato|oaxaca|veracruz|jalisco|colima|carchi|guanacaste|nicoya|peten|yucatan|campeche|coast|costa)\b/;
const COUNTRY_ONLY = new Set([
  'peru', 'mexico', 'ecuador', 'colombia', 'costa rica', 'brasil', 'brazil',
  'bolivia', 'guatemala', 'honduras', 'panama', 'chile', 'argentina', '',
]);

function fold(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function nearCentroid(lon, lat, centroids) {
  return centroids.some(([clon, clat]) => Math.abs(lon - clon) < 1e-6 && Math.abs(lat - clat) < 1e-6);
}

// Precisión honesta de una fila con coordenadas propias, según la
// granularidad real del centroide (no según la etiqueta heredada).
function classifyPrecision(row) {
  if (!row || row.lat == null || row.lon == null) return null;
  const lon = Number(row.lon);
  const lat = Number(row.lat);
  if (nearCentroid(lon, lat, SITE_CENTROIDS)) return 'registrada';
  if (nearCentroid(lon, lat, REGION_CENTROIDS)) return 'region';
  if (nearCentroid(lon, lat, COUNTRY_CENTROIDS)) return 'pais';
  const lugar = fold(row.lugar_origen);
  if (SITE_TEXT.test(lugar)) return 'registrada';
  if (REGION_TEXT.test(lugar)) return 'region';
  if (COUNTRY_ONLY.has(lugar)) return 'pais';
  // Coordenada única sin texto que la respalde: no afirmar sitio exacto.
  return 'region';
}

// Aplica el overlay sin mutar las filas originales. Las filas sin entrada
// pero con coordenadas propias reciben la precisión reclasificada; las sin
// coordenadas quedan intactas (mapRowToObject deriva país/sin ubicación).
function applyLocations(rows) {
  return rows.map((row) => {
    const entry = ENTRADAS[String(row.id)];
    if (entry) {
      const copy = {
        ...row,
        lat: entry.lat,
        lon: entry.lon,
        ubicacion_precision: entry.precision || 'region',
        ubicacion_fuente: entry.fuente || null,
      };
      if (entry.pais) copy.pais_override = entry.pais;
      if (entry.lugar_origen) copy.lugar_origen = entry.lugar_origen;
      return copy;
    }
    if (row.lat != null && row.lon != null) {
      const precision = classifyPrecision(row);
      if (precision && precision !== row.ubicacion_precision) {
        return { ...row, ubicacion_precision: precision };
      }
    }
    return row;
  });
}

module.exports = { DATA, ENTRADAS, applyLocations, classifyPrecision };
