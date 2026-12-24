// views/api-view.js
const pool = require('../config/db');
const { getCountryFromRegion, getCoordinatesForRegion } = require('../lib/geography');
const { normalizeCulture } = require('../lib/cultures');
const { virtualRows, VIRTUAL_COLLECTION } = require('../lib/museum-enrichment');
const {
  manualVirtualRows,
  VIRTUAL_COLLECTION: MANUAL_VIRTUAL_COLLECTION,
} = require('../lib/manual-museums');
const { pickDescription } = require('../lib/descriptions');
const { translatedMuseumProse } = require('../lib/prose-translations');
const {
  localizeCulture, localizeMuseumCulture, localizeOriginalCulture,
  localizePlace, localizeMaterial, localizeType, localizeTitle,
  localizeDateText, localizeCredits, localizeDimensions, localizeSource,
  localizeCollectionName, localizeAuthor, localizeFindSpot, localizeDescription,
} = require('../lib/localize');
const { deriveYear } = require('../lib/years');
const { isSentinel, cleanDisplayText, cleanTextList, trimDateFromTitle, isPhraseType } = require('../lib/text-clean');
const { normalizeMaterial, unknownMaterialTerms } = require('../lib/materials');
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
    && normalizeSearchText(normalizeCulture(f.estilo_cultura)) !== normalizeSearchText(normalizeCulture(cultura))
    && normalizeSearchText(localizeCulture(normalizeCulture(f.estilo_cultura), idioma))
      !== normalizeSearchText(cultura)) {
    return false;
  }
  const materialLocalizado = localizeMaterial(
    (f.translated_fields && f.translated_fields.material_tecnica) || f.material_tecnica, idioma);
  const materialCanonico = normalizeMaterial(materialLocalizado, idioma);
  if (material
    && !matchesSearchText(f.material_tecnica, material)
    && !matchesSearchText(materialLocalizado, material)
    && !matchesSearchText(materialCanonico.display, material)
    && !materialCanonico.materiales.some((m) => matchesSearchText(m, material))
    && !materialCanonico.tecnicas.some((m) => matchesSearchText(m, material))
    && !matchesSearchText(f.material_original, material)
    && !matchesSearchText(f.museum_enrichment?.material_original, material)) {
    return false;
  }
  if (region
    && !matchesSearchText(f.lugar_origen, region)
    && !matchesSearchText(localizePlace(f.lugar_origen, idioma), region)) return false;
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
  const parsedYear = deriveYear(f);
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
  // objeto_traducciones (pipeline de traducciones) solo cubre titulo/descripcion/
  // tipo/material/otras_denominaciones y solo filas de BD; los overlays de
  // museo pisan material/tipo/lugar/fecha/creditos con texto del museo.
  // lib/localize.js traduce el vocabulario controlado restante al leer.
  const titulo = trimDateFromTitle(localizeTitle(localized('titulo', f.titulo), idioma), Boolean(f.fecha || parsedYear !== null));
  const materialLocalizado = localizeMaterial(localized('material_tecnica', f.material_tecnica), idioma);
  const materialCanonico = normalizeMaterial(materialLocalizado, idioma);
  const material = materialCanonico.display;
  const tipoCrudo = localized('tipo_objeto', f.tipo_objeto);
  const tipoObjeto = localizeType(isPhraseType(tipoCrudo) && f.tipo_objeto && !isPhraseType(f.tipo_objeto) ? f.tipo_objeto : tipoCrudo, idioma);
  const tipoDerivado = tipoObjeto || (() => {
    const t = titulo.toLowerCase();
    const reglas = [[/cuchillo|tumi/,'Cuchillo','Knife'],[/vasija|cuenco|copa|qero/,'Vasija','Vessel'],[/máscara|mascara/,'Máscara','Mask'],[/fragmentos textiles|textil/,'Textil','Textile'],[/metate/,'Metate','Metate'],[/pipa/,'Pipa','Pipe'],[/escudo/,'Escudo','Shield'],[/báculo|baculo/,'Báculo','Staff'],[/mortero|mortar/,'Mortero','Mortar'],[/pedernal|flint/,'Pedernal','Flint'],[/celta|celt/,'Celta','Celt'],[/vessel|bowl/,'Vasija','Vessel'],[/mask/,'Máscara','Mask'],[/pipe/,'Pipa','Pipe'],[/figura|figure|cabeza|head|quetzalcoatl|cocijo|lord/,'Figura','Figure']];
    const r = reglas.find(([re]) => re.test(t));
    return r ? (idioma === 'en' ? r[2] : r[1]) : '';
  })();
  const dimensiones = localizeDimensions(localized('dimensiones', f.dimensiones), idioma);
  const lugarOrigen = localizePlace(f.lugar_origen, idioma);
  const fechaLocalizada = localizeDateText(f.fecha, idioma, { normalizar: true });
  // Solo prosa que aporta información adicional; las descripciones
  // redundantes con la tabla de metadatos se sirven como null.
  // Prosa de museo de los overlays: traducción del pipeline manual
  // (lib/prose-translations.json) si existe para este texto exacto.
  const prosaMuseo = translatedMuseumProse(museo.descripcion_museo, idioma);
  const descripcionCompleta = localizeDescription(pickDescription({
    descripcionCompleta: localized('descripcion', f.descripcion),
    descripcionMuseo: prosaMuseo,
  }), idioma);
  return {
    id: f.id,
    titulo: titulo || (idioma === 'en' ? 'Untitled' : 'Sin título'),
    wikiTitle: f.numero_inventario || '',
    url: f.imagen_url || null,                  // URL Wikimedia original (respaldo)
    localImage: f.imagen_local || null, // Ruta local: /images/2025.385.jpg
    thumbnail: f.thumbnail_local || f.thumb_url || museo.imagen_museo || f.imagen_url || null,
    year: parsedYear,
    yearRaw: fechaLocalizada || null,
    region: (() => {
      const paisLocalizado = country ? localizePlace(country, idioma) : null;
      if (!lugarOrigen) return paisLocalizado || (idioma === 'en' ? 'Unknown' : 'Desconocido');
      // «posiblemente Bolivia» ya nombra el país dudoso: no añadir el
      // país cierto detrás («posiblemente Bolivia, Bolivia»).
      const lugarBase = lugarOrigen.replace(/^(posiblemente|possibly)\s+/i, '');
      if (!country || country === 'Desconocido'
        || lugarBase === paisLocalizado
        || lugarBase.startsWith(`${paisLocalizado}, `)
        || lugarBase.endsWith(`, ${paisLocalizado}`)
        || lugarBase.includes(`, ${paisLocalizado}, `)) return lugarOrigen;
      return `${lugarOrigen}, ${paisLocalizado}`;
    })(),
    descripcion: descripcionCompleta,
    coordinates,
    
    // Metadatos individuales unificados
    autor: localizeAuthor(f.autor || 'Desconocido', idioma),
    lugar_origen: lugarOrigen || '',
    pais: country,
    estilo_cultura: localizeCulture(cultura, idioma),
    // Valor tal como viene de BD/museo cuando la canonicalización lo cambió
    // (p. ej. «Cultura Maya» -> «Maya», «Aztec» -> «Mexica»); null si igual.
    culturaOriginal: culturaRaw && culturaRaw !== cultura
      ? localizeOriginalCulture(culturaRaw, idioma) : null,
    fecha: fechaLocalizada || '',
    tipo_objeto: tipoDerivado || '',
    material_tecnica: isSentinel(material) ? null : material,
    // Vocabulario canónico para filtros (lib/materials.js, capa de
    // lectura: aplica también a colecciones futuras sin re-sync).
    materiales: materialCanonico.materiales,
    tecnicas: materialCanonico.tecnicas,
    materialOriginal: materialLocalizado && materialLocalizado !== material
      ? materialLocalizado : null,
    numero_inventario: isSentinel(f.numero_inventario) ? null : f.numero_inventario,
    dimensiones: isSentinel(dimensiones) ? null : dimensiones,
    creditos: localizeCredits(f.creditos || '', idioma),
    otras_denominaciones: cleanDisplayText(localized('otras_denominaciones', f.otras_denominaciones) || ''),
    // Ficha completa (nuevos campos, compatibles hacia atrás)
    descripcionCompleta,
    url_objeto: f.url_objeto || null,
    urlMuseo: f.url_objeto || null,
    commonsTitle: f.commons_title || null,
    commonsPageUrl: f.commons_title
      ? 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(f.commons_title.replace(/^File:/i, 'File:'))
      : null,
    coleccion_id: f.coleccion_id ?? null,
    coleccion_nombre: localizeCollectionName(f.coleccion_nombre, idioma) || null,
    coleccion_slug: f.coleccion_slug || null,
    imagenAltaRes: f.imagen_url || null,
    // Enriquecimiento de API del museo (CC0), campos aditivos
    fechaInicio: museo.fecha_inicio ?? null,
    fechaFin: museo.fecha_fin ?? null,
    fechaMuseo: localizeDateText(museo.fecha_museo, idioma) || null,
    culturaMuseo: localizeMuseumCulture(museo.cultura_museo, idioma) || null,
    lugarHallazgo: localizeFindSpot(museo.lugar_hallazgo, idioma) || null,
    descripcionMuseo: localizeDescription(prosaMuseo, idioma) || null,
    procedencia: cleanTextList(museo.procedencia || []),
    citas: cleanTextList(museo.citas || []),
    wikidataQid: museo.wikidata_qid || null,
    imagenMuseo: museo.imagen_museo || null,
    imagenesAlternas: museo.imagenes_alternas || [],
    licenciaMuseo: isSentinel(museo.licencia_museo) ? null : cleanDisplayText(museo.licencia_museo),
    fuenteMetadatos: localizeSource(museo.fuente_metadatos, idioma) || null,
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
    // Totales derivados del catálogo ya enriquecido/fusionado (misma caché
    // que /objects): sin deltas fijos que se desincronicen al resincronizar.
    const [meta, catalogo] = await Promise.all([
      pool.query(
        `SELECT c.id, COALESCE(t.nombre, c.nombre) AS nombre, c.slug
         FROM colecciones c
         LEFT JOIN coleccion_traducciones t
           ON t.coleccion_id = c.id AND t.idioma = $1
         ORDER BY c.id`, [idioma]),
      catalogService.getCatalog({ idioma }),
    ]);
    const conteos = new Map();
    for (const fila of catalogo) {
      conteos.set(fila.coleccion_id, (conteos.get(fila.coleccion_id) || 0) + 1);
    }
    const colecciones = meta.rows.map(({ id, nombre, slug }) => ({
      id, nombre, slug, total: conteos.get(id) || 0,
    }));
    // Colecciones virtuales sin fila en BD (importadas por API/manual).
    for (const coleccionVirtual of [VIRTUAL_COLLECTION, MANUAL_VIRTUAL_COLLECTION]) {
      if (colecciones.some((c) => c.slug === coleccionVirtual.slug)) continue;
      const total = conteos.get(coleccionVirtual.id) || 0;
      if (!total) continue;
      colecciones.push({
        id: coleccionVirtual.id,
        nombre: idioma === 'en' ? coleccionVirtual.nombre_en : coleccionVirtual.nombre_es,
        slug: coleccionVirtual.slug,
        total,
      });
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
    res.status(500).json({ error: 'Error al obtener las colecciones desde SQL', message: 'Error al obtener las colecciones desde SQL' });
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
        const y = deriveYear(f);
        if (y === null) return false;
        if (yearMin !== undefined && y < yearMin) return false;
        if (yearMax !== undefined && y > yearMax) return false;
        return true;
      });
    }
    if (sinFecha) {
      filtrados = filtrados.filter(f => deriveYear(f) === null);
    }

    const archivos = filtrados.map(f => mapRowToObject(f, idioma));

    res.json({
      total: archivos.length,
      archivos
    });
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error en la consulta SQL:', e);
    res.status(500).json({ error: 'Error al obtener los datos desde SQL', message: 'Error al obtener los datos desde SQL' });
  }
};

// ------------------------------------------------------------
// 1b. FILTROS DISPONIBLES (culturas, materiales, regiones, rango de fechas)
// ------------------------------------------------------------
exports.obtenerFiltros = async (req, res) => {
  try {
    const collectionId = readInt(getQuery(req), 'coleccion_id', { min: 1 });
    const idioma = readEnum(getQuery(req), 'idioma', ['es', 'en'], { defaultValue: 'es' });
    const hasCollectionId = collectionId !== undefined;
    // Catálogo enriquecido con caché TTL compartida: sin consulta extra a BD.
    const filas = await catalogService.getCatalog({
      idioma,
      coleccionId: hasCollectionId ? collectionId : null,
    });
    const countBy = (key, transform = (x) => x) => {
      const map = new Map();
      const localizeByKey = {
        estilo_cultura: (v) => localizeCulture(normalizeCulture(v), idioma),
        material_tecnica: (v) => localizeMaterial(v, idioma),
        lugar_origen: (v) => localizePlace(v, idioma),
        tipo_objeto: (v) => localizeType(v, idioma),
      };
      for (const f of filas) {
        const localizada = f.translated_fields && typeof f.translated_fields[key] === 'string'
          ? f.translated_fields[key] : f[key];
        const v = transform(localizeByKey[key]
          ? (localizeByKey[key]((localizada || '').trim()) || '')
          : (localizada || '').trim());
        if (!v || isSentinel(v)) continue;
        map.set(v, (map.get(v) || 0) + 1);
      }
      return [...map.entries()].map(([valor, total]) => ({ valor, total })).sort((a, b) => b.total - a.total);
    };
    const countMateriales = (kind) => {
      const map = new Map();
      for (const f of filas) {
        const localizada = f.translated_fields
          && typeof f.translated_fields.material_tecnica === 'string'
          ? f.translated_fields.material_tecnica : f.material_tecnica;
        const canonico = normalizeMaterial(localizeMaterial(localizada, idioma), idioma);
        for (const valor of canonico[kind]) map.set(valor, (map.get(valor) || 0) + 1);
      }
      return [...map.entries()].map(([valor, total]) => ({ valor, total }))
        .sort((a, b) => b.total - a.total);
    };
    const years = filas.map(f => deriveYear(f)).filter(y => y !== null);
    const sinFecha = filas.filter(f => deriveYear(f) === null).length;
    res.json({
      total: filas.length,
      culturas: countBy('estilo_cultura'),
      materiales: countMateriales('materiales'),
      tecnicas: countMateriales('tecnicas'),
      // Términos fuera del diccionario: pasan tal cual, reportables para
      // añadirlos al glosario (lib/materials.js).
      materialesDesconocidos: unknownMaterialTerms(),
      regiones: countBy('lugar_origen'),
      tipos: countBy('tipo_objeto'),
      fechaMin: years.length ? Math.min(...years) : null,
      fechaMax: years.length ? Math.max(...years) : null,
      sinFecha,
    });
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error al obtener los filtros:', e);
    res.status(500).json({ error: 'Error al obtener los filtros desde SQL', message: 'Error al obtener los filtros desde SQL' });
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
      const parsedYear = deriveYear(f);
      return parsedYear !== null && parsedYear >= year && parsedYear <= sigloFin;
    });

    const archivos = filtrados.map(f => mapRowToObject(f, idioma));

    res.json({ year, total: archivos.length, archivos });
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error en la consulta SQL:', e);
    res.status(500).json({ error: 'Error al filtrar por año en SQL', message: 'Error al filtrar por año en SQL' });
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
      return deriveYear(f) === null;
    });

    const archivos = filtrados.map(f => mapRowToObject(f, idioma));

    res.json({ total: archivos.length, archivos });
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error en la consulta SQL:', e);
    res.status(500).json({ error: 'Error al obtener desconocidos desde SQL', message: 'Error al obtener desconocidos desde SQL' });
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
    res.status(500).json({ error: 'Error en el motor de búsqueda SQL', message: 'Error en el motor de búsqueda SQL' });
  }
};

// ------------------------------------------------------------
// 5. REGIONES
// ------------------------------------------------------------
exports.regions = async (req, res) => {
  try {
    const idioma = readEnum(getQuery(req), 'idioma', ['es', 'en'], { defaultValue: 'es' });
    const filas = await catalogService.getCatalog({ idioma });
    const listaRegiones = [...new Set(
      filas.map((f) => localizePlace(f.lugar_origen, idioma))
        .filter((v) => v && !isSentinel(v))
    )];
    
    res.json({ regions: listaRegiones });
  } catch (e) {
    if (sendParamError(res, e)) return;
    console.error('Error en la consulta SQL:', e);
    res.status(500).json({ error: 'Error al obtener las regiones', message: 'Error al obtener las regiones' });
  }
};
