// views/api-view.js
const pool = require('../config/db');
const { getCountryFromRegion, getCoordinatesForRegion } = require('../lib/geography');
const { normalizeCulture } = require('../lib/cultures');
const { EXCLUDED_INVENTORIES } = require('../lib/corrections');
const { virtualRows, VIRTUAL_COLLECTION } = require('../lib/museum-enrichment');
const {
  manualVirtualRows,
  VIRTUAL_COLLECTION: MANUAL_VIRTUAL_COLLECTION,
} = require('../lib/manual-museums');
const { pickDescription } = require('../lib/descriptions');
const { COLLECTION_COUNT_DELTAS } = require('../lib/duplicates');
const { catalogService, getCatalogCacheTtlMs } = require('../lib/catalog-service');
const { createTtlCache } = require('../lib/ttl-cache');
const {
  normalizeSearchText, searchValues, matchesSearchQuery, matchesSearchText,
} = require('../lib/search');
const {
  ParamValidationError, YEAR_MIN, YEAR_MAX,
  getQuery, getPathParams, readString, readEnum, readBoolean, readInt, readPathInt, sendParamError,
} = require('../lib/params');

// Ruta base de prueba
exports.inicio = (req, res) => {
  res.json({ mensaje: 'API funcionando con Base de Datos SQL Real' });
};

function matchesTextFilters(f, { cultura, material, region, q } = {}, idioma = 'es') {
  if (cultura
    && normalizeSearchText(normalizeCulture(f.estilo_cultura)) !== normalizeSearchText(normalizeCulture(cultura))) {
    return false;
  }
  if (material
    && !matchesSearchText(f.material_tecnica, material)
    && !matchesSearchText(f.material_original, material)
    && !matchesSearchText(f.museum_enrichment?.material_original, material)) {
    return false;
  }
  if (region && !matchesSearchText(f.lugar_origen, region)) return false;
  if (q) {
    // Índice sobre el objeto ya mapeado (metadatos directos + descripción
    // sustantiva), no sobre la descripción plantilla suprimida; la fila
    // cruda aporta el título/material/tipo sin traducir y el material
    // original del museo cuando existe. Ver lib/search.js.
    const museo = f.museum_enrichment || {};
    const values = searchValues(mapRowToObject(f, idioma), [
      f.titulo,
      f.titulo_en,
      f.estilo_cultura,
      f.material_tecnica,
      f.material_original,
      museo.material_original,
      f.tipo_objeto,
      f.otras_denominaciones,
      museo.cultura_museo,
      museo.lugar_hallazgo,
      museo.fecha_museo,
      museo.clave_museo,
      museo.numero_inventario,
    ]);
    if (!matchesSearchQuery(values, q)) return false;
  }
  return true;
}

// Helper para mapear una fila a objeto JSON consistente
function mapRowToObject(f, idioma = 'es') {
  const cultura = normalizeCulture(f.estilo_cultura) || 'Desconocida';
  const culturaRaw = typeof f.estilo_cultura === 'string' ? f.estilo_cultura.trim() : null;
  const country = f.pais_override || getCountryFromRegion(f.lugar_origen, cultura);
  const parsedYear = f.fecha ? CAST_YEAR_NATIVO(f.fecha) : null;
  const hasOwnCoordinates = f.lat != null && f.lon != null;
  const coordinates = hasOwnCoordinates
    ? [Number(f.lon), Number(f.lat)]
    : getCoordinatesForRegion(f.lugar_origen, cultura);
  const ubicacionPrecision = f.ubicacion_precision
    || (hasOwnCoordinates ? 'registrada' : (coordinates ? 'pais' : null));
  const museo = f.museum_enrichment || {};
  const translatedFields = ['en', 'es'].includes(idioma) ? f.translated_fields || {} : {};
  const localized = (field, source) =>
    typeof translatedFields[field] === 'string' ? translatedFields[field] : source;
  const titulo = localized('titulo', f.titulo);
  const material = localized('material_tecnica', f.material_tecnica);
  const tipoObjeto = localized('tipo_objeto', f.tipo_objeto);
  const dimensiones = localized('dimensiones', f.dimensiones);
  // Solo prosa que aporta información adicional; las descripciones
  // redundantes con la tabla de metadatos se sirven como null.
  const descripcionCompleta = pickDescription({
    descripcionCompleta: localized('descripcion', f.descripcion),
    descripcionMuseo: museo.descripcion_museo,
  });
  return {
    id: f.id,
    coleccion_id: f.coleccion_id,
    titulo: titulo || (idioma === 'en' ? 'Untitled' : 'Sin título'),
    wikiTitle: f.numero_inventario || '',
    url: f.imagen_url,                  // URL Wikimedia original (respaldo)
    localImage: f.imagen_local || null, // Ruta local: /images/2025.385.jpg
    thumbnail: f.thumbnail_local || f.thumb_url || null, // Thumbnail local o de Commons (800px)
    year: parsedYear,
    yearRaw: f.fecha,
    region: f.lugar_origen ? (country && country !== 'Desconocido' ? `${f.lugar_origen}, ${country}` : f.lugar_origen) : (country || 'Desconocido'),
    descripcion: descripcionCompleta,
    coordinates,
    
    // Metadatos individuales unificados
    autor: f.autor || 'Desconocido',
    lugar_origen: f.lugar_origen || '',
    pais: country,
    estilo_cultura: cultura,
    // Valor tal como viene de BD/museo cuando la canonicalización lo cambió
    // (p. ej. «Cultura Maya» -> «Maya», «Aztec» -> «Mexica»); null si igual.
    culturaOriginal: culturaRaw && culturaRaw !== cultura ? culturaRaw : null,
    fecha: f.fecha || '',
    tipo_objeto: tipoObjeto || '',
    material_tecnica: material || 'N/A',
    numero_inventario: f.numero_inventario || 'N/A',
    dimensiones: dimensiones || 'N/A',
    creditos: f.creditos || '',
    otras_denominaciones: localized('otras_denominaciones', f.otras_denominaciones) || '',
    // Ficha completa (nuevos campos, compatibles hacia atrás)
    descripcionCompleta,
    url_objeto: f.url_objeto || null,
    urlMuseo: f.url_objeto || null,
    commonsTitle: f.commons_title || null,
    commonsPageUrl: f.commons_title
      ? 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(f.commons_title.replace(/^File:/i, 'File:'))
      : null,
    coleccion_id: f.coleccion_id ?? null,
    coleccion_nombre: f.coleccion_nombre || null,
    coleccion_slug: f.coleccion_slug || null,
    imagenAltaRes: f.imagen_url || null,
    // Enriquecimiento de API del museo (CC0), campos aditivos
    fechaInicio: museo.fecha_inicio ?? null,
    fechaFin: museo.fecha_fin ?? null,
    fechaMuseo: museo.fecha_museo || null,
    culturaMuseo: museo.cultura_museo || null,
    lugarHallazgo: museo.lugar_hallazgo || null,
    descripcionMuseo: museo.descripcion_museo || null,
    procedencia: museo.procedencia || [],
    citas: museo.citas || [],
    wikidataQid: museo.wikidata_qid || null,
    imagenMuseo: museo.imagen_museo || null,
    imagenesAlternas: museo.imagenes_alternas || [],
    licenciaMuseo: museo.licencia_museo || null,
    fuenteMetadatos: museo.fuente_metadatos || null,
    claveMuseo: museo.clave_museo || museo.numero_inventario || null,
    // Fuente de la geocodificación a región / corrección de país, si la hay
    // (lib/locations-data.json); null para coordenadas heredadas de BD.
    ubicacionFuente: f.ubicacion_fuente || null,
    ubicacionPrecision
  };
}

// ------------------------------------------------------------
// 1. OBTENER TODOS
// ------------------------------------------------------------
// Caché TTL (misma ventana que el catálogo) para el conteo por colección:
// evita consultar la BD en cada petición sin servir totales viejos más
// allá del TTL configurado.
const coleccionesCache = createTtlCache({ ttlMs: getCatalogCacheTtlMs() });
const coleccionesInFlight = new Map();
exports._coleccionesCache = coleccionesCache;

async function loadColecciones(idioma) {
  const cached = coleccionesCache.get(idioma);
  if (cached !== undefined) return cached;
  if (coleccionesInFlight.has(idioma)) return coleccionesInFlight.get(idioma);
  const promise = (async () => {
    const colecciones = await queryColecciones(idioma);
    coleccionesCache.set(idioma, colecciones);
    return colecciones;
  })();
  coleccionesInFlight.set(idioma, promise);
  try {
    return await promise;
  } finally {
    coleccionesInFlight.delete(idioma);
  }
}

async function queryColecciones(idioma) {
    const query = `
      SELECT c.id, COALESCE(t.nombre, c.nombre) AS nombre, c.slug, COUNT(o.id)::int AS total
      FROM colecciones c
      LEFT JOIN objetos o ON o.coleccion_id = c.id
        AND (o.numero_inventario IS NULL OR NOT (o.numero_inventario = ANY($2::varchar[])))
      LEFT JOIN coleccion_traducciones t
        ON t.coleccion_id = c.id AND t.idioma = $1
      GROUP BY c.id, c.nombre, c.slug, t.nombre
      ORDER BY c.id
    `;
    const { rows } = await pool.query(query, [idioma, EXCLUDED_INVENTORIES]);
    const colecciones = rows.map(({ id, nombre, slug, total }) => ({ id, nombre, slug, total }));
    for (const [virtual, coleccionVirtual] of [
      [virtualRows(idioma), VIRTUAL_COLLECTION],
      [manualVirtualRows(idioma), MANUAL_VIRTUAL_COLLECTION],
    ]) {
      if (!virtual.length) continue;
      const existing = colecciones.find((c) => c.slug === coleccionVirtual.slug);
      if (existing) existing.total += virtual.length;
      else colecciones.push({
        id: coleccionVirtual.id,
        nombre: idioma === 'en' ? coleccionVirtual.nombre_en : coleccionVirtual.nombre_es,
        slug: coleccionVirtual.slug,
        total: virtual.length,
      });
    }
    // La SQL cuenta filas de BD; la fusión/exclusión/división de
    // lib/duplicates.js ocurre al leer, así que el total publicado se
    // ajusta con los deltas auditados (1,097 -> 1,073).
    for (const c of colecciones) {
      if (COLLECTION_COUNT_DELTAS[c.id]) c.total += COLLECTION_COUNT_DELTAS[c.id];
    }
    return colecciones;
}

exports.obtenerColecciones = async (req, res) => {
  try {
    const idioma = readEnum(getQuery(req), 'idioma', ['es', 'en'], { defaultValue: 'es' });
    res.json(await loadColecciones(idioma));
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error al obtener las colecciones:', e);
    res.status(500).json({ message: 'Error al obtener las colecciones desde SQL' });
  }
};

exports.obtenerTodos = async (req, res) => {
  try {
    const queryParams = getQuery(req);
    const collectionId = readInt(queryParams, 'coleccion_id', { min: 1 });
    const hasCollectionId = collectionId !== undefined;
    const cultura = readString(queryParams, 'cultura');
    const material = readString(queryParams, 'material');
    const region = readString(queryParams, 'region');
    const q = readString(queryParams, 'q');
    const idioma = readEnum(queryParams, 'idioma', ['es', 'en'], { defaultValue: 'es' });
    const yearMin = readInt(queryParams, 'year_min', { min: YEAR_MIN, max: YEAR_MAX });
    const yearMax = readInt(queryParams, 'year_max', { min: YEAR_MIN, max: YEAR_MAX });
    if (yearMin !== undefined && yearMax !== undefined && yearMin > yearMax) {
      throw new ParamValidationError('year_min no puede ser mayor que year_max');
    }
    const sinFecha = readBoolean(queryParams, 'sin_fecha');
    const filas = await catalogService.getCatalog({
      idioma,
      coleccionId: hasCollectionId ? collectionId : null,
    });
    const filtradas = filas.filter((f) => matchesTextFilters(f, { cultura, material, region, q }, idioma));

    let filtrados = filtradas;
    if (yearMin !== undefined || yearMax !== undefined) {
      filtrados = filtrados.filter(f => {
        const y = CAST_YEAR_NATIVO(f.fecha);
        if (y === null) return false;
        if (yearMin !== undefined && y < yearMin) return false;
        if (yearMax !== undefined && y > yearMax) return false;
        return true;
      });
    }
    if (sinFecha) {
      filtrados = filtrados.filter(f => CAST_YEAR_NATIVO(f.fecha) === null);
    }

    const archivos = filtrados.map(f => mapRowToObject(f, idioma));

    res.json({
      total: archivos.length,
      archivos
    });
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error en la consulta SQL:', e);
    res.status(500).json({ message: 'Error al obtener los datos desde SQL' });
  }
};

// ------------------------------------------------------------
// 1b. FILTROS DISPONIBLES (culturas, materiales, regiones, rango de fechas)
// ------------------------------------------------------------
exports.obtenerFiltros = async (req, res) => {
  try {
    const collectionId = readInt(getQuery(req), 'coleccion_id', { min: 1 });
    const hasCollectionId = collectionId !== undefined;
    // Catálogo enriquecido con caché TTL compartida: sin consulta extra a BD.
    const filas = await catalogService.getCatalog({
      idioma: 'es',
      coleccionId: hasCollectionId ? collectionId : null,
    });
    const countBy = (key, transform = (x) => x) => {
      const map = new Map();
      for (const f of filas) {
        const v = transform((f[key] || '').trim());
        if (!v) continue;
        map.set(v, (map.get(v) || 0) + 1);
      }
      return [...map.entries()].map(([valor, total]) => ({ valor, total })).sort((a, b) => b.total - a.total);
    };
    const years = filas.map(f => CAST_YEAR_NATIVO(f.fecha)).filter(y => y !== null);
    const sinFecha = filas.filter(f => CAST_YEAR_NATIVO(f.fecha) === null).length;
    res.json({
      total: filas.length,
      culturas: countBy('estilo_cultura', normalizeCulture),
      materiales: countBy('material_tecnica'),
      regiones: countBy('lugar_origen'),
      tipos: countBy('tipo_objeto'),
      fechaMin: years.length ? Math.min(...years) : null,
      fechaMax: years.length ? Math.max(...years) : null,
      sinFecha,
    });
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error al obtener los filtros:', e);
    res.status(500).json({ message: 'Error al obtener los filtros desde SQL' });
  }
};

// ------------------------------------------------------------
// 2. FILTRAR POR AÑO
// ------------------------------------------------------------
exports.obtenerPorAnio = async (req, res) => {
  try {
    const year = readPathInt(getPathParams(req), 'year', { min: YEAR_MIN, max: YEAR_MAX });
    const idioma = readEnum(getQuery(req), 'idioma', ['es', 'en'], { defaultValue: 'es' });
    const sigloFin = year + 99;

    const filas = await catalogService.getCatalog({ idioma });

    const filtrados = filas.filter(f => {
      const parsedYear = CAST_YEAR_NATIVO(f.fecha);
      return parsedYear !== null && parsedYear >= year && parsedYear <= sigloFin;
    });

    const archivos = filtrados.map(f => mapRowToObject(f, idioma));

    res.json({ year, total: archivos.length, archivos });
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error en la consulta SQL:', e);
    res.status(500).json({ message: 'Error al filtrar por año en SQL' });
  }
};

// ------------------------------------------------------------
// 3. OBTENER DESCONOCIDOS
// ------------------------------------------------------------
exports.obtenerDesconocidos = async (req, res) => {
  try {
    const idioma = readEnum(getQuery(req), 'idioma', ['es', 'en'], { defaultValue: 'es' });
    const filas = await catalogService.getCatalog({ idioma });

    const filtrados = filas.filter(f => {
      return CAST_YEAR_NATIVO(f.fecha) === null;
    });

    const archivos = filtrados.map(f => mapRowToObject(f, idioma));

    res.json({ total: archivos.length, archivos });
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error en la consulta SQL:', e);
    res.status(500).json({ message: 'Error al obtener desconocidos desde SQL' });
  }
};

// ------------------------------------------------------------
// 4. BUSCADOR
// ------------------------------------------------------------
exports.buscar = async (req, res) => {
  try {
    const queryParams = getQuery(req);
    const rawQ = readString(queryParams, 'q');
    const idioma = readEnum(queryParams, 'idioma', ['es', 'en'], { defaultValue: 'es' });
    const q = (rawQ || '').trim();
    if (!q) return res.json({ total: 0, archivos: [] });

    const filas = (await catalogService.getCatalog({ idioma }))
      .filter((f) => matchesTextFilters(f, { q }, idioma));

    const archivos = filas.map(f => mapRowToObject(f, idioma));

    res.json({ query: q, total: archivos.length, archivos });
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error en la consulta SQL:', e);
    res.status(500).json({ message: 'Error en el motor de búsqueda SQL' });
  }
};

// ------------------------------------------------------------
// 5. REGIONES
// ------------------------------------------------------------
exports.regions = async (req, res) => {
  try {
    const filas = await catalogService.getCatalog({ idioma: 'es' });
    const listaRegiones = [...new Set(
      filas.map((f) => f.lugar_origen).filter((v) => v && v !== 'NULL')
    )];
    
    res.json({ regions: listaRegiones });
  } catch (e) {
    console.error('Error en la consulta SQL:', e);
    res.status(500).json({ message: 'Error al obtener las regiones' });
  }
};

// Función auxiliar para parsear años
function CAST_YEAR_NATIVO(fechaStr) {
  if (!fechaStr) return null;
  const cleanStr = fechaStr.trim().toLowerCase();
  if (cleanStr === '' || cleanStr === 'null' || cleanStr === 'undefined' || cleanStr.includes('sin fecha') || cleanStr === 's/f' || cleanStr === 's/n') {
    return null;
  }

  const isBC = /a\.\s*c\.|a\.c\.|antes|b\.c\.|bc/i.test(fechaStr);
  const isAD = /d\.\s*c\.|d\.c\.|después|a\.d\.|ad/i.test(fechaStr);

  if (isBC && !isAD && !cleanStr.includes('0-') && !cleanStr.includes('0–')) {
    return null;
  }

  const romanMap = {
    'i': 1, 'ii': 2, 'iii': 3, 'iv': 4, 'v': 5, 'vi': 6, 'vii': 7, 'viii': 8, 'ix': 9, 'x': 10,
    'xi': 11, 'xii': 12, 'xiii': 13, 'xiv': 14, 'xv': 15, 'xvi': 16, 'xvii': 17, 'xviii': 18, 'xix': 19, 'xx': 20
  };
  
  const romanRegex = /siglos?\s+([ixv]+)(?:\s*(?:-|\/|al?|y)\s*([ixv]+))?/i;
  const romanMatch = fechaStr.match(romanRegex);
  if (romanMatch) {
    const startCentury = romanMap[romanMatch[1].toLowerCase()];
    const endCentury = romanMatch[2] ? romanMap[romanMatch[2].toLowerCase()] : startCentury;
    if (startCentury) {
      return Math.round((startCentury + endCentury) / 2) * 100 - 50; 
    }
  }

  const jhRegex = /(\d+)\.(?:-(\d+)\.)?\s*jh/i;
  const jhMatch = fechaStr.match(jhRegex);
  if (jhMatch) {
    const startCentury = parseInt(jhMatch[1]);
    const endCentury = jhMatch[2] ? parseInt(jhMatch[2]) : startCentury;
    return Math.round((startCentury + endCentury) / 2) * 100 - 50;
  }

  const matches = fechaStr.match(/\d{3,4}/g);
  if (matches && matches.length > 0) {
    let year;
    if (matches.length >= 2) {
      if (isBC && isAD) {
        year = parseInt(matches[matches.length - 1]);
      } else {
        year = Math.round((parseInt(matches[0]) + parseInt(matches[matches.length - 1])) / 2);
      }
    } else {
      year = parseInt(matches[0]);
    }

    if (year > 2026) return null;
    return year;
  }
  
  return null;
}

