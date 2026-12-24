'use strict';
const {isSentinel,cleanDisplayText,trimDateFromTitle}=require('./text-clean');

// Localización por diccionario de vocabulario controlado (2026-12-24,
// auditoría de traducciones ES/EN).
//
// El pipeline de traducciones (scripts/translate-objects.js -> objeto_traducciones
// .campos JSONB) solo cubre titulo/descripcion/tipo_objeto/material_tecnica/
// otras_denominaciones, y solo para filas de BD. Todo lo demás (autor,
// cultura, lugar, fecha, créditos, dimensiones y los campos de museo de los
// overlays Cleveland/Met/LACMA/Birmingham/MCHAP) se servía tal cual en ambos
// idiomas: metadatos de museo en inglés en modo ES y textos en español en
// modo EN. Además, las propias traducciones automáticas traen segmentos sin
// traducir («arcilla, burning, pintura» en ES; «arcilla, burning» en EN).
//
// Esta capa se aplica al leer, después de objeto_traducciones y de los
// overlays, y traduce SOLO vocabulario controlado con diccionario ES<->EN:
// términos genéricos de material/tipo/cultura/lugar/fecha/créditos/
// dimensiones y artefactos conocidos de LibreTranslate. No inventa
// metadatos: nombres propios, culturas, museos e inventarios se conservan.
// La prosa (descripcion/descripcionMuseo) no se toca salvo artefactos
// puntuales verificados; su retraducción queda en el plan de la auditoría.
//
// `pais` NO se localiza aquí: es la clave interna en inglés que el frontend
// traduce con sus claves country.* y con la que agrupa regiones.

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Aplica pares [buscar, reemplazar] como frases completas (bordes de
// palabra Unicode), de la más larga a la más corta, conservando la
// mayúscula inicial del texto encontrado.
function applyPairs(text, pairs) {
  if (typeof text !== 'string' || !text) return text;
  let out = text;
  const sorted = [...pairs].sort((a, b) => b[0].length - a[0].length);
  for (const [from, to] of sorted) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(from)}(?![\\p{L}\\p{N}])`, 'giu');
    out = out.replace(re, (match) => {
      if (match[0] === match[0].toUpperCase() && match[0] !== match[0].toLowerCase()
        && to[0] === to[0].toLowerCase()) {
        return to[0].toUpperCase() + to.slice(1);
      }
      return to;
    });
  }
  return out;
}


// Incertidumbre del museo «(?)» (auditoría 2026-12-24): 47 objetos, casi
// todo duda real literal de la ficha (Met/Cleveland/LACMA), no artefacto.
// Se expresa en palabras sin perder la duda ni inventar certeza:
// cultura -> «(atribución incierta)», lugar -> «posiblemente X»,
// fecha -> «(fecha incierta)», material/tipo/título ->
// «(identificación incierta)». La cadena literal queda en BD/enrichment
// como procedencia; commonsTitle no se toca (identificador/enlace).
function normalizeUncertainty(value, idioma, kind) {
  if (typeof value !== 'string' || !value.includes('?')) return value;
  const es = idioma !== 'en';
  const label = {
    culture: es ? 'atribución incierta' : 'uncertain attribution',
    date: es ? 'fecha incierta' : 'uncertain date',
    identification: es ? 'identificación incierta' : 'uncertain identification',
  }[kind] || (es ? 'identificación incierta' : 'uncertain identification');
  let out = value;
  // «(Sitio Conte?)» / «(… Crest?)»: duda dentro del paréntesis.
  out = out.replace(/\(([^()]*?)\?\)/g, (m, inner) => (inner.trim()
    ? `(${inner.trim()}, ${label})` : m));
  if (kind === 'place') {
    const possibly = es ? 'posiblemente' : 'possibly';
    out = out
      .replace(/(^|[,;]\s*)([^,;()]+?)\s*\(\?\)/g,
        (m, prefix, segment) => `${prefix}${possibly} ${segment.trim()}`)
      .replace(/(^|[,;]\s*)([^,;()]+?)\?(?=$|[,;])/g,
        (m, prefix, segment) => `${prefix}${possibly} ${segment.trim()}`);
  } else {
    out = out
      .replace(/\s*\(\?\)/g, ` (${label})`)
      .replace(/\?(?=$|[,;)])/g, ` (${label})`);
  }
  // Artefacto suelto restante: se limpia sin tocar el resto del texto.
  return out.replace(/\s*\(\?\)/g, '').replace(/\s{2,}/g, ' ');
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'];
const ROMAN_TO_NUM = Object.fromEntries(ROMAN.map((r, i) => [r, i]).filter(([r]) => r));

function ordinalEn(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
}

// ---------------------------------------------------------------- cultura
// Solo términos genéricos/demonímicos; los nombres de cultura se conservan.
const CULTURE_TO_ES = [
  ['Atlantic Watershed', 'Vertiente Atlántica'],
  ['Central Region', 'Región Central'],
  ['North Coast', 'Costa Norte'],
  ['South Highlands', 'Tierras Altas del Sur'],
  ['International Style', 'Estilo Internacional'],
  ['Initial Style', 'Estilo Inicial'],
  ['Openwork Style', 'Estilo Calado'],
  ['Greater Nicoya', 'Gran Nicoya'],
  ['Eastern Nahua', 'Nahua oriental'],
  ['Old Bering Sea', 'Mar de Bering antiguo'],
  ['Classic Veracruz', 'Veracruz clásico'],
  ['Mexican', 'Mexicano'],
  ['Colombian', 'Colombiano'],
  ['Peruvian', 'Peruano'],
  ['Ecuador o Peru', 'Ecuador o Perú'],
  ['or', 'o'],
];
const CULTURE_TO_EN = [
  ['Desconocida', 'Unknown'],
  ['Veracruz clásico', 'Classic Veracruz'],
  ['Vertiente Atlántica', 'Atlantic Watershed'],
  ['Región Central', 'Central Region'],
  ['Costa Norte', 'North Coast'],
  ['Tierras Altas del Sur', 'South Highlands'],
  ['Estilo Internacional', 'International Style'],
  ['Estilo Inicial', 'Initial Style'],
  ['Estilo Calado', 'Openwork Style'],
  ['Gran Nicoya', 'Greater Nicoya'],
  ['Nahua oriental', 'Eastern Nahua'],
  ['Mar de Bering antiguo', 'Old Bering Sea'],
  ['Mexicano', 'Mexican'],
  ['Colombiano', 'Colombian'],
  ['Peruano', 'Peruvian'],
  ['Ecuador o Perú', 'Ecuador or Peru'],
  ['o', 'or'],
  // Formas inglesas asentadas de culturas (tabla de alias de lib/cultures.js).
  ['Olmeca', 'Olmec'],
  ['Mixteca', 'Mixtec'],
  ['Zapoteco', 'Zapotec'],
  ['Tolteca', 'Toltec'],
  ['Huasteco', 'Huastec'],
];

function localizeCulture(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  return normalizeUncertainty(applyPairs(value, idioma === 'en' ? CULTURE_TO_EN : CULTURE_TO_ES), idioma, 'culture');
}

// Cultura tal como la atribuye el museo: se traducen los descriptores
// genéricos (culture/people/style/century/coast...) y se conserva el nombre.
const MUSEUM_CULTURE_TO_ES = [
  ['Central America', 'América Central'],
  ['North Central Coast', 'Costa centro-norte'],
  ['North Coast', 'Costa norte'],
  ['South Coast', 'Costa sur'],
  ['Central Andes', 'Andes centrales'],
  ['Gulf Coast', 'Costa del Golfo'],
  ['Isthmian Region', 'Región ístmica'],
  ['Central Region', 'Región Central'],
  ['Atlantic Watershed', 'Vertiente Atlántica'],
  ['Classic Veracruz', 'Veracruz clásico'],
  ['Jaina Island region', 'región de la isla de Jaina'],
  ['Petén region', 'región del Petén'],
  ['Calima region', 'región Calima'],
  ['Mexican', 'Mexicano'],
  ['Mixtec', 'Mixteca'],
  ['Olmec', 'Olmeca'],
  ['Toltec', 'Tolteca'],
  ['Zapotec', 'Zapoteco'],
  ['Mexico', 'México'],
  ['Peru', 'Perú'],
  ['Panama', 'Panamá'],
  ['culture', 'cultura'],
  ['Culture', 'cultura'],
  ['people', 'pueblo'],
  ['style', 'estilo'],
  ['Style', 'estilo'],
  ['period', 'periodo'],
  ['region', 'región'],
  ['Region', 'Región'],
  ['or', 'o'],
];
const MUSEUM_CULTURE_TO_EN = [
  ['América Central', 'Central America'],
  ['Costa norte', 'North Coast'],
  ['Costa sur', 'South Coast'],
  ['Andes centrales', 'Central Andes'],
  ['Costa del Golfo', 'Gulf Coast'],
  ['Región ístmica', 'Isthmian Region'],
  ['Región Central', 'Central Region'],
  ['Vertiente Atlántica', 'Atlantic Watershed'],
  ['Veracruz clásico', 'Classic Veracruz'],
  ['cultura', 'culture'],
  ['pueblo', 'people'],
  ['estilo', 'style'],
  ['periodo', 'period'],
  ['región', 'region'],
  ['o', 'or'],
];

function localizeMuseumCulture(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  let out = value;
  if (idioma === 'es') {
    // «Sicán culture» -> «Cultura sicán»; «Lambayeque (Sicán) people» ->
    // «pueblo lambayeque (sicán)» solo si el descriptor cierra el segmento.
    out = out.replace(/^(.+?)\s+culture$/i, (m, name) => `Cultura ${name.toLowerCase()}`);
    // Antes de localizeDateText: si no, su normalizador convierte el
    // «(?)» de atribución en «(fecha incierta)».
    out = normalizeUncertainty(out, idioma, 'culture');
    out = localizeDateText(out, 'es');
  }
  return normalizeUncertainty(applyPairs(out, idioma === 'en' ? MUSEUM_CULTURE_TO_EN : MUSEUM_CULTURE_TO_ES), idioma, 'culture');
}

// Valor original previo a la canonicalización: solo genéricos, para no
// borrar la atribución tal como venía (Aztec/Olmec/Mixtec se conservan).
const ORIGINAL_TO_ES = [
  ['Classic Veracruz', 'Veracruz clásico'],
  ['Chontal people', 'pueblo chontal'],
  ['people', 'pueblo'],
  ['or', 'o'],
];
const ORIGINAL_TO_EN = [
  ['Regiones del Estado de Jalisco', 'Regions of the State of Jalisco'],
  ['Provincia de Michoacán', 'Province of Michoacán'],
  ['departamento de Ica', 'Department of Ica'],
  ['Cultura del centro de Veracruz', 'Central Veracruz culture'],
  ['civilización incaica', 'Inca civilization'],
  ['pueblo mixteco', 'Mixtec people'],
  ['Los purépechas', 'the Purépecha'],
  ['aztecas', 'Aztecs'],
  ['Cultura', 'culture'],
  ['cultura', 'culture'],
  ['Provincia de', 'Province of'],
  ['Estado de', 'State of'],
  ['o', 'or'],
];

function localizeOriginalCulture(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  let out = value;
  if (idioma === 'en') {
    out = out.replace(/Cultura de\s+([^,]+)/gi, '$1 culture')
      .replace(/cultura de\s+([^,]+)/gi, '$1 culture');
  }
  out = applyPairs(out, idioma === 'en' ? ORIGINAL_TO_EN : ORIGINAL_TO_ES);
  if (idioma === 'en') {
    // «culture chancay» -> «Chancay culture» cuando abre el segmento.
    out = out.replace(/(^|,\s*)culture\s+([^\s,]+)/gi,
      (m, prefix, name) => `${prefix}${name[0].toUpperCase()}${name.slice(1)} culture`);
  }
  return normalizeUncertainty(out, idioma, 'culture');
}

// ------------------------------------------------------------------ lugar
const PLACE_TO_ES = [
  ['Mexico or Central America', 'México o América Central'],
  ['Central America', 'América Central'],
  ['Dominican Republic', 'República Dominicana'],
  ['United States', 'Estados Unidos'],
  ['North Central Coast', 'Costa centro-norte'],
  ['North Coast', 'Costa norte'],
  ['South Coast', 'Costa sur'],
  ['Pacific Coast', 'Costa del Pacífico'],
  ['Central Andes', 'Andes centrales'],
  ['Gulf Coast', 'Costa del Golfo'],
  ['Isthmian Region', 'Región ístmica'],
  ['Central Region', 'Región Central'],
  ['Sacred Well', 'Cenote Sagrado'],
  ['present-day', 'actual'],
  ['Jaina Island', 'isla de Jaina'],
  ['Venado Beach', 'playa Venado'],
  ['Williams Island reportedly', 'isla Williams, según informes'],
  ['San Pedro de Atacama desert', 'desierto de San Pedro de Atacama'],
  ['Petén region', 'región del Petén'],
  ['Western Oaxaca', 'Oaxaca occidental'],
  ['Southern Veracruz', 'sur de Veracruz'],
  ['late Chimú Culture', 'cultura chimú tardía'],
  ['Jalisco culture of Mexico', 'cultura Jalisco de México'],
  ['Eccentric flint', 'pedernal excéntrico'],
  ['Mesoamerica', 'Mesoamérica'],
  ['Caribbean', 'Caribe'],
  ['Mexican', 'Mexicano'],
  ['Mixtec', 'Mixteca'],
  ['Olmec', 'Olmeca'],
  ['Toltec', 'Tolteca'],
  ['Zapotec', 'Zapoteco'],
  ['Mexico', 'México'],
  ['Peru', 'Perú'],
  ['Panama', 'Panamá'],
  ['Brazil', 'Brasil'],
  ['Belize', 'Belice'],
  ['desert', 'desierto'],
  ['Island', 'isla'],
  ['region', 'región'],
  ['Region', 'Región'],
  ['Zone', 'zona'],
  ['reportedly', 'según informes'],
  ['and', 'y'],
  ['or', 'o'],
];
const PLACE_TO_EN = [
  ['México o América Central', 'Mexico or Central America'],
  ['América Central', 'Central America'],
  ['República Dominicana', 'Dominican Republic'],
  ['Estados Unidos', 'United States'],
  ['Costa centro-norte', 'North Central Coast'],
  ['Costa norte', 'North Coast'],
  ['Costa sur', 'South Coast'],
  ['Costa del Pacífico', 'Pacific Coast'],
  ['Andes centrales', 'Central Andes'],
  ['Costa del Golfo', 'Gulf Coast'],
  ['Región ístmica', 'Isthmian Region'],
  ['Región Central', 'Central Region'],
  ['Cenote Sagrado', 'Sacred Well'],
  ['isla de Jaina', 'Jaina Island'],
  ['playa Venado', 'Venado Beach'],
  ['desierto de San Pedro de Atacama', 'San Pedro de Atacama desert'],
  ['región del Petén', 'Petén region'],
  ['Oaxaca occidental', 'Western Oaxaca'],
  ['sur de Veracruz', 'southern Veracruz'],
  ['Provincia de', 'Province of'],
  ['Estado de', 'State of'],
  ['Municipio de', 'Municipality of'],
  ['Mesoamérica', 'Mesoamerica'],
  ['Caribe', 'Caribbean'],
  ['México', 'Mexico'],
  ['Perú', 'Peru'],
  ['Panamá', 'Panama'],
  ['Brasil', 'Brazil'],
  ['Belice', 'Belize'],
  ['desierto', 'desert'],
  ['isla', 'Island'],
  ['región', 'region'],
  ['Región', 'Region'],
  ['zona', 'Zone'],
  ['según informes', 'reportedly'],
  ['y', 'and'],
  ['o', 'or'],
];

function localizePlace(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  const pairs = idioma === 'en'
    ? [...PLACE_TO_EN, ['probablemente', 'probably']]
    : [...PLACE_TO_ES, ['probably', 'probablemente']];
  return normalizeUncertainty(applyPairs(value, pairs), idioma, 'place');
}

// ------------------------------------------------------- material y tipo
const MATERIAL_TO_ES = [
  ['hammered and cut gold', 'oro martillado y recortado'],
  ['gold-silver-copper alloy (cast)', 'aleación de oro, plata y cobre (fundida)'],
  ['earthenware with colored slips, black burial deposits',
    'cerámica con engobes de colores, depósitos negros de entierro'],
  ['earthenware with colored slips', 'cerámica con engobes de colores'],
  ['earthenware with slip', 'cerámica con engobe'],
  // Artefactos literales ya guardados en ES por LibreTranslate y términos
  // cerámicos EN que faltaban: slip es engobe (no deslizamiento) y
  // fired clay es arcilla cocida (no «de fuego»). Revisión editorial, 2026-12-24.
  ['fired clay and slip', 'arcilla cocida con engobe'],
  ['Fired clay and slip', 'Arcilla cocida con engobe'],
  ['fired clay', 'arcilla cocida'],
  ['Fired clay', 'Arcilla cocida'],
  ['burnished red-slipped ceramic', 'cerámica con engobe rojo bruñido'],
  ['red-slipped', 'con engobe rojo'],
  ['Arcilla de fuego y deslizamiento', 'Arcilla cocida con engobe'],
  ['Arcilla de fuego', 'Arcilla cocida'],
  ['Cerámica, deslizamiento, pigmento', 'Cerámica con engobe y pigmento'],
  ['Cerámica de color rojo quemado', 'Cerámica con engobe rojo bruñido'],
  ['deslizamientos de colores', 'engobes de colores'],
  ['deslizamiento', 'engobe'],
  ['slips', 'engobes'],
  ['slip', 'engobe'],
  ['Aleación de oro martillo', 'Aleación de oro martillada'],
  ['Oro martillo', 'Oro martillado'],
  ['martillo', 'martillado'],
  ['encarnado', 'repujado'],
  ['encarnada', 'repujada'],
  ['arcilla, quema', 'arcilla, cocción'],
  ['quema', 'cocción'],
  ['Alimentadores', 'Plumas'],
  ['Vacunas', 'Cuentas de concha'],
  ['Hueso de olor', 'Hueso de cóndor'],
  ['Earthenware y deslizarse', 'Cerámica con engobe'],
  ['Earthenware con deslizamientos de colores', 'Cerámica con engobes de colores'],
  ['gastropod shell', 'concha de gasterópodo'],
  ['concha de gastropo', 'concha de gasterópodo'],
  ['mollusc shell', 'concha de molusco'],
  ['conch shell', 'concha de caracol'],
  ['manatee bone', 'hueso de manatí'],
  ['fresco on wall fragment', 'fresco sobre fragmento de muro'],
  ['modern greenstone', 'piedra verde moderna'],
  ['chipped flint', 'pedernal tallado'],
  ['cast gold', 'oro fundido'],
  ['gold, cast', 'oro fundido'],
  ['hammered gold', 'oro martillado'],
  ['gold alloy', 'aleación de oro'],
  ['copper alloy', 'aleación de cobre'],
  ['metal alloy', 'aleación de metal'],
  ['Gold and malachite', 'Oro y malaquita'],
  ['Cotton, shell beads', 'Algodón, cuentas de concha'],
  ['Cotton, shell', 'Algodón, concha'],
  ['Shell, algodón', 'Concha, algodón'],
  ['Shell, encrustation', 'Concha, incrustación'],
  ['Stone, shell', 'Piedra, concha'],
  ['stone, pigment', 'piedra, pigmento'],
  ['ceramic, slip', 'cerámica, engobe'],
  ['ceramic, post-fire paint', 'cerámica, pintura poscocción'],
  ['lime plaster', 'estuco de cal'],
  ['green schist', 'esquisto verde'],
  ['kaolinitic pipestone', 'pipestone caolinítica'],
  ['Birchbark', 'corteza de abedul'],
  ['chell', 'púa'],
  ['Earthenware', 'Cerámica'],
  ['earthenware', 'cerámica'],
  ['Greenstone', 'Piedra verde'],
  ['greenstone', 'piedra verde'],
  ['Jadeite', 'Jadeíta'],
  ['jadeite', 'jadeíta'],
  ['Stone', 'Piedra'],
  ['stone', 'piedra'],
  ['Shell', 'Concha'],
  ['shell', 'concha'],
  ['Ceramic', 'Cerámica'],
  ['ceramic', 'cerámica'],
  ['Textile', 'Textil'],
  ['textile', 'textil'],
  ['Marble', 'Mármol'],
  ['marble', 'mármol'],
  ['Onyx', 'ónix'],
  ['onyx', 'ónix'],
  ['Serpentines', 'Serpentinas'],
  ['Serpentine', 'Serpentina'],
  ['serpentine', 'serpentina'],
  ['Basalt', 'Basalto'],
  ['basalt', 'basalto'],
  ['Andesite', 'Andesita'],
  ['andesite', 'andesita'],
  ['dacite', 'dacita'],
  ['Diorite', 'Diorita'],
  ['diorite', 'diorita'],
  ['Obsidian', 'Obsidiana'],
  ['Red obsidian', 'Obsidiana roja'],
  ['Slate', 'Pizarra'],
  ['slate', 'pizarra'],
  ['Limestone', 'Caliza'],
  ['limestone', 'caliza'],
  ['Sandstone', 'Arenisca'],
  ['sandstone', 'arenisca'],
  ['Soapstone', 'Esteatita'],
  ['Claystone', 'Arcillita'],
  ['Diabase', 'Diabasa'],
  ['Quartz', 'Cuarzo'],
  ['quartz', 'cuarzo'],
  ['feldspar', 'feldespato'],
  ['diopside', 'diópsido'],
  ['chrysoprase', 'crisoprasa'],
  ['crisoprase', 'crisoprasa'],
  ['Turquoise', 'Turquesa'],
  ['turquoise', 'turquesa'],
  ['Copper', 'Cobre'],
  ['copper', 'cobre'],
  ['Bronze', 'Bronce'],
  ['bronze', 'bronce'],
  ['Ivory', 'Marfil'],
  ['ivory', 'marfil'],
  ['walrus', 'morsa'],
  ['baleen lashing', 'amarre de barbas de ballena'],
  ['Cotton', 'Algodón'],
  ['cotton', 'algodón'],
  ['Gourd', 'Calabaza'],
  ['gourd', 'calabaza'],
  ['Wood', 'Madera'],
  ['wood', 'madera'],
  ['Bone', 'Hueso'],
  ['bone', 'hueso'],
  ['Gold', 'Oro'],
  ['gold', 'oro'],
  ['Silver', 'Plata'],
  ['silver', 'plata'],
  ['burning', 'cocción'],
  ['hammered', 'martillado'],
  ['and', 'y'],
  ['Tricot', 'punto'],
  ['Knüpfen', 'anudado'],
  ['Tongut', 'arcilla'],
  ['probablemente', 'probablemente'],
];
const MATERIAL_TO_EN = [
  ['aleación de oro, cobre y plata (tumbaga) y turquesa',
    'gold, copper and silver alloy (tumbaga) and turquoise'],
  ['concha de gasterópodo', 'gastropod shell'],
  ['concha de gastropo', 'gastropod shell'],
  ['concha de molusco', 'mollusk shell'],
  ['cuentas de concha', 'shell beads'],
  ['cuentas de piedra negra', 'black stone beads'],
  ['concha de espondilus', 'spondylus shell'],
  ['chapa de oro', 'sheet gold'],
  ['incrustaciones azules', 'blue inlays'],
  ['Mármol Onyx (tecalli)', 'Onyx marble (tecalli)'],
  ['Mármol Onyx (tecali)', 'Onyx marble (tecali)'],
  ['Mármol de onyx (calls)', 'Onyx marble (tecalli)'],
  ['Mármol de onyx', 'Onyx marble'],
  ['Oro martillado y encarnado', 'Hammered and embossed gold'],
  ['Aleación de oro martillada y encarnada', 'Hammered and embossed gold alloy'],
  ['Aleación de oro martillo', 'Hammered gold alloy'],
  ['Oro martillo', 'Hammered gold'],
  ['Oro fundido', 'Cast gold'],
  ['Arcilla de fuego y deslizamiento', 'Fired clay and slip'],
  ['Arcilla de fuego', 'Fired clay'],
  ['Cerámica de color rojo quemado', 'Burnished red-slipped ceramic'],
  ['Earthenware y deslizarse', 'Earthenware with slip'],
  ['deslizamientos de colores', 'colored slips'],
  ['deslizamiento', 'slip'],
  ['secado de sólidos', 'drying of solids'],
  ['Alimentadores', 'Feathers'],
  ['paradise Tanager', 'Paradise Tanager'],
  ['orillene, malacite', 'orillene, malachite'],
  ['Hueso de olor', 'Condor bone'],
  ['Vacunas', 'Shell beads'],
  ['Calcio', 'Calcium'],
  ['Calcita de piedra calcita', 'Limestone calcite'],
  ['Cuarzo metamorfo', 'Metamorphized quartz'],
  ['Piedra de cuarzo', 'Quartz sandstone'],
  ['Piedra volcánica tallada', 'Carved volcanic stone'],
  ['Cristal de roca', 'Rock crystal'],
  ['Horn (antler de ciervos blancos)', 'Horn (antler of white-tailed deer)'],
  ['Dior', 'Diorite'],
  ['arcilla', 'clay'],
  ['roca', 'rock'],
  ['quema', 'firing'],
  ['burning', 'firing'],
  ['pintura', 'paint'],
  ['concha', 'shell'],
  ['gastropod shell', 'gastropod shell'],
  ['fibra natural', 'natural fiber'],
  ['fibra vegetal', 'plant fiber'],
  ['material vegetal', 'plant material'],
  ['tejeduría', 'weaving'],
  ['bordado', 'embroidery'],
  ['costura', 'sewing'],
  ['trenzado', 'braiding'],
  ['punto', 'knitting'],
  ['Tricot', 'knitting'],
  ['Knüpfen', 'knotting'],
  ['Tongut', 'clay'],
  ['lijado', 'sanding'],
  ['Perforación', 'perforation'],
  ['perforación', 'perforation'],
  ['Pushing', 'perforation'],
  ['pulido', 'polishing'],
  ['sanded', 'sanding'],
  ['polished', 'polishing'],
  ['dorado', 'gilded'],
  ['golden', 'gilded'],
  ['fibre', 'fiber'],
  ['seam', 'sewing'],
  ['point', 'knitting'],
  ['aleación de cobre', 'copper alloy'],
  ['aleación de metal', 'metal alloy'],
  ['aleación', 'alloy'],
  ['Pelo camélido', 'Camelid hair'],
  ['Cabello camélido', 'Camelid hair'],
  ['pelo de camello', 'camel hair'],
  ['pelo', 'hair'],
  ['lana', 'wool'],
  ['Lana', 'Wool'],
  ['algodón', 'cotton'],
  ['Algodón', 'Cotton'],
  ['plumas', 'feathers'],
  ['pluma', 'feather'],
  ['hilo', 'thread'],
  ['tela', 'cloth'],
  ['madera', 'wood'],
  ['Madera', 'Wood'],
  ['talla', 'carving'],
  ['tallando', 'carving'],
  ['resina adhesiva', 'resin adhesive'],
  ['materia orgánica', 'organic matter'],
  ['hierro', 'iron'],
  ['Bronce', 'Bronze'],
  ['Cobre', 'Copper'],
  ['cobre', 'copper'],
  ['Plata', 'Silver'],
  ['plata', 'silver'],
  ['Oro', 'Gold'],
  ['oro', 'gold'],
  ['Hueso', 'Bone'],
  ['hueso', 'bone'],
  ['Marfil', 'Ivory'],
  ['obsidiana', 'obsidian'],
  ['Cerámica', 'Ceramic'],
  ['cerámica', 'ceramic'],
  ['Textil', 'Textile'],
  ['textil', 'textile'],
  ['Piedra verde', 'Greenstone'],
  ['piedra verde', 'greenstone'],
  ['Piedra', 'Stone'],
  ['piedra', 'stone'],
  ['pigmento', 'pigment'],
  ['verde', 'green'],
  ['Jadeíta', 'Jadeite'],
  ['Diorita o granodiorita', 'Diorite or granodiorite'],
  ['Diorita', 'Diorite'],
  ['Pizarra', 'Slate'],
  ['tar', 'tar'],
  ['laca', 'lacquer'],
  ['piel', 'skin'],
  ['caña', 'cane'],
  ['dientes de ballena', 'whale teeth'],
  ['probablemente', 'probably'],
  ['y', 'and'],
];

function localizeMaterial(value, idioma) {
  if (typeof value !== 'string' || !value || value === 'N/A') return value;
  let out = applyPairs(value, idioma === 'en' ? MATERIAL_TO_EN : MATERIAL_TO_ES);
  if (idioma === 'es') {
    out = out.replace(/\(calls\)/g, '(tecalli)').replace(/\s*♪/g, '');
    // «gastropod shell, concha de molusco» quedaba duplicado tras traducir.
    out = out.replace('concha de gasterópodo, concha de molusco', 'concha de gasterópodo')
      .replace(/, Perforación/g, ', perforación');
  } else {
    out = out.replace(/\(calls\)/g, '(tecalli)').replace(/\s*♪/g, '')
      .replace('gastropod shell, mollusk shell', 'gastropod shell')
      .replace(/, Perforation/g, ', perforation');
  }
  return normalizeUncertainty(out, idioma, 'identification');
}

const TYPE_TO_ES = [
  ['Tools and Equipment', 'Herramientas y equipo'],
  ['Nose ornament', 'Ornamento nasal'],
  ['Nose Ornament', 'Ornamento nasal'],
  ['Anife ornament', 'Ornamento de cuchillo'],
  ['Earflare frontals', 'Frontales de orejera'],
  ['Cradle frame pieces', 'Piezas de armazón de cuna'],
  ['South Highlands', 'Tierras Altas del Sur'],
  ['Male figure', 'Figura masculina'],
  ['Metalwork', 'Trabajo en metal'],
  ['Sculpture', 'Escultura'],
  ['Ceramic', 'Cerámica'],
  ['Jewelry', 'Joyería'],
  ['Ornament', 'Ornamento'],
  ['Ornamental', 'Ornamento'],
  ['Vessel', 'Vasija'],
  ['Bowl', 'Cuenco'],
  ['Stamp', 'Sello'],
  ['Head', 'Cabeza'],
  ['Yoke', 'Yugo'],
  ['Axe', 'Hacha'],
  ['Blade', 'Hoja'],
  ['Finial', 'Remate'],
  ['Pipe', 'Pipa'],
  ['Hat', 'Sombrero'],
  ['Stone', 'Piedra'],
  ['Bead', 'Cuenta'],
  ['Pillow', 'Almohadilla'],
  ['Beaker', 'Vaso'],
  ['Plaque', 'Placa'],
  ['Handle', 'Mango'],
  ['Club', 'Maza'],
  ['Sphere', 'Esfera'],
  ['Censer', 'Incensario'],
  ['Disk', 'Disco'],
  ['Plummet', 'Plomada'],
  ['Scepter', 'Cetro'],
  ['Spatula', 'Espátula'],
  ['Stela', 'Estela'],
  ['Stick', 'Palo'],
  ['Painting', 'Pintura'],
  ['Wood', 'Madera'],
  ['Pestle', 'Mano de mortero'],
  ['Whistle', 'Silbato'],
  ['Loincloth', 'Taparrabos'],
  ['Tunic', 'Túnica'],
  ['Maskette', 'Mascarilla'],
  ['Dart socket', 'Encaje de dardo'],
  ['Lime container', 'Recipiente para cal'],
  ['Harpoon head', 'Cabeza de arpón'],
  ['Cabeza de Mace', 'Cabeza de maza'],
  ['Cabeza de Harpoon', 'Cabeza de arpón'],
  ['Contenedor de limón', 'Recipiente para cal'],
  ['Toma de Dart', 'Encaje de dardo'],
  ['celtas', 'hachas pulidas'],
  ['Celta', 'Hacha pulida'],
  ['Gráfico', 'Figura'],
  ['Agarre delgado', 'Agarre para dedos'],
  ['Armaduras y armadura', 'Armas y armadura'],
  ['obra de arte en metal', 'trabajo en metal'],
  ['costa norte', 'costa norte'],
];
const TYPE_TO_EN = [
  ['los detalles fueron trabajados de forma gratuita mientras la hoja descansaba en una superficie suave.',
    'details were worked freehand while the sheet rested on a soft surface.'],
  ['elemento de una colección o exposición', 'element of a collection or exhibition'],
  ['Herramientas y equipos', 'Tools and Equipment'],
  ['Joyas y Adornos', 'Jewelry and Adornments'],
  ['Armaduras y armadura', 'Arms and Armor'],
  ['obra de arte en metal', 'work of art in metal'],
  ['instrumento musical', 'musical instrument'],
  ['Figura masculina', 'Male figure'],
  ['Figura humana', 'Human figure'],
  ['Figura mono', 'Monkey figure'],
  ['Hoja de hacha', 'Axe blade'],
  ['Cabeza de Mace', 'Mace head'],
  ['Cabeza de Harpoon', 'Harpoon head'],
  ['Contenedor de limón', 'Lime container'],
  ['Toma de Dart', 'Dart socket'],
  ['Trompeta ósea', 'Bone trumpet'],
  ['Perforación de arco', 'Bow drill'],
  ['Asiento de silla', 'Chair seat'],
  ['Modelo del templo', 'Temple model'],
  ['Piedra ritual', 'Ritual stone'],
  ['Agarre delgado', 'Finger grip'],
  ['costa norte', 'north coast'],
  ['Tierras Altas del Sur', 'South Highlands'],
  ['figura', 'figure'],
  ['joyería', 'jewelry'],
  ['textil', 'textile'],
  ['vasija', 'vessel'],
  ['aparato', 'apparatus'],
  ['Colgante', 'Pendant'],
  ['Máscara', 'Mask'],
  ['máscara', 'mask'],
  ['Gráfico', 'Figure'],
  ['arma', 'weapon'],
  ['celtas', 'celts'],
  ['Celta', 'Celt'],
  ['Hacha', 'Axe'],
  ['hacha', 'axe'],
  ['Aha', 'Axe'],
  ['Cerámica', 'Ceramic'],
  ['Escultura', 'Sculpture'],
  ['escultura', 'sculpture'],
  ['Bolsa', 'Bag'],
  ['cuchillos', 'knives'],
  ['cuchillas', 'blades'],
  ['joya', 'jewel'],
  ['Accesorios', 'Accessories'],
  ['Cesta', 'Basket'],
  ['Pulsera', 'Bracelet'],
  ['Molde', 'Mold'],
  ['morteros', 'mortars'],
  ['tuberías', 'pipes'],
  ['cetros', 'scepters'],
  ['Corona', 'Crown'],
  ['Cargas', 'Beads'],
  ['Socorro', 'Relief'],
  ['Árbol', 'Tree'],
  ['Copa', 'Cup'],
  ['Fresco', 'Fresco'],
  ['Piedra', 'Stone'],
  ['Textil', 'Textile'],
  ['Ornamental', 'Ornament'],
];

function localizeType(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  return normalizeUncertainty(applyPairs(value, idioma === 'en' ? TYPE_TO_EN : TYPE_TO_ES), idioma, 'identification');
}

// ----------------------------------------------------------------- título
// Solo vocabulario genérico de título; nombres e inventarios intactos.
// «Clevelandart»/«FIG,» son marcadores de Commons, no títulos: se sirven
// como sin título en el idioma pedido.
const TITLE_TO_ES = [
  // Artefactos literales en títulos ES (vessel->nave, figure->gráfico,
  // seated->fija, trailers/pendants->remolques, standing->permanente).
  ['Nave de tres pies', 'Vasija de tres pies'],
  ['Nave de tres patas', 'Vasija de tres patas'],
  ['Nave de batidor', 'Vasija silbadora'],
  ['Nave de estribo', 'Vasija de estribo'],
  ['Gráfico finalizado', 'Figura modelada'],
  ['Gráfico reptil', 'Figura de reptil'],
  ['Gráfico Rana', 'Figura de rana'],
  ['Gráfico permanente', 'Figura de pie'],
  ['Gráfico', 'Figura'],
  ['Figura fija', 'Figura sentada'],
  ['Remolques de botellas', 'Colgantes de sonaja'],
  ['Remolques de aves', 'Colgantes de aves'],
  ['Remolques', 'Colgantes'],
  ['Estampación de rodillos', 'Sello de rodillo'],
  ['cerámica permanente', 'cerámica de pie'],
  ['masculina permanente', 'masculina de pie'],
  ['Celtas Olmec de Met', 'Hachas pulidas olmecas del Met'],
  ['cuchara de limón', 'cucharilla para cal'],
  ['Harpy Eagle', 'águila arpía'],
  ['Royal Flycatcher Crest', 'cresta de mosquero real'],
  ['Head of Old God', 'Cabeza del Dios Viejo'],
  ['Ceremonial Knife', 'Cuchillo ceremonial'],
  ['Animal-Headed Figure Pendant', 'Colgante con figura de cabeza animal'],
  ['Unknown artist', 'Artista desconocido'],
  ['Cleveland Museum of Art', 'Museo de Arte de Cleveland'],
  ['Late Classic', 'Clásico tardío'],
  ['Eccentric Flint', 'Pedernal excéntrico'],
  ['Ear Rod', 'Barra auricular'],
  ['Lime Dipper', 'Cucharilla para cal'],
  ['Head of club', 'Cabeza de maza'],
  ['Headscarf', 'Pañuelo para la cabeza'],
  ['StandingFigureLord', 'Figura de señor de pie'],
  ['FemaleFigure', 'Figura femenina'],
  ['MaskTeotihuacan', 'Máscara teotihuacana'],
  ['BowlNazca', 'Cuenco nazca'],
  ['VesselPiartal', 'Vasija piartal'],
  ['Cylinder Vessel', 'Vasija cilíndrica'],
  ['CilindroVessel', 'Vasija cilíndrica'],
  ['Double Crocodile Vessel', 'Vasija de doble cocodrilo'],
  ['Ring Base Vessel', 'Vasija de base anular'],
  ['Head Ornament', 'Ornamento de cabeza'],
  ['Bloodletter handle', 'Mango de sangrador'],
  ['Coca bag', 'Bolsa para coca'],
  ['Chuspa pocket', 'Bolsa chuspa'],
  ['Mouthdresses', 'Adornos bucales'],
  ['Eardresses', 'Orejeras'],
  ['Earlock', 'Orejeras'],
  ['Grindstone', 'Piedra de moler'],
  ['Birdstone head', 'Cabeza de piedra de ave'],
  ['Squid Stamp', 'Sello de calamar'],
  ['Mezcala figure', 'Figura mezcala'],
  ['Mississippian Figures', 'Figuras misisipianas'],
  ['Axle figure trailer', 'Colgante con figura de eje'],
  ['Trailers of bird heads', 'Colgantes de cabezas de ave'],
  ['Trailer face', 'Rostro de colgante'],
  ['Tissue of bird sample', 'Tejido con muestra de ave'],
  ['Tissues con muestras de animales', 'Tejidos con muestras de animales'],
  ['Behang Bells', 'Campanas colgantes'],
  ['Chuquibamba Zeremonial Tasche', 'Bolsa ceremonial chuquibamba'],
  ['Proto Nazca Schmuckborte mit Muñecas', 'Galón ornamental protonazca con muñecas'],
  ['Chupicuaro Figur', 'Figura de Chupícuaro'],
  ['Head', 'Cabeza'],
  ['Vessel', 'Vasija'],
  ['Shell', 'Concha'],
  ['Stone', 'Piedra'],
  ['Needle', 'Aguja'],
  ['Axle', 'Eje'],
  ['Stamp', 'Sello'],
  ['Doll', 'Muñeca'],
  ['Frog', 'Rana'],
  ['Vase', 'Jarrón'],
  ['Urns', 'Urnas'],
  ['Containers', 'Recipientes'],
  ['Shield', 'Escudo'],
  ['Staff', 'Báculo'],
  ['Celt', 'Hacha pulida'],
  ['Piercer', 'Perforador'],
  ['Rattle', 'Sonaja'],
  ['Mask', 'Máscara'],
  ['Bowl', 'Cuenco'],
  ['Axe', 'Hacha'],
  ['Knife', 'Cuchillo'],
  ['Figure', 'Figura'],
  ['Century', 'siglo'],
  ['Style', 'estilo'],
  ['Central Panama', 'Panamá central'],
  ['Sitio Conte', 'Sitio Conte'],
  ['1 of 2', '1 de 2'],
  ['Nose Ornament', 'Ornamento nasal'],
  ['Earflare Frontals', 'Frontales de orejera'],
  ['in Flower Ornament', 'con ornamento floral'],
  ['Small Plaque', 'Placa pequeña'],
  ['Long-Beaked Bird', 'Ave de pico largo'],
  ['Two Deer', 'Dos ciervos'],
  ['Pin with Owl', 'Alfiler con búho'],
  ['Par of', 'Par de'],
  ['from a', 'de una'],
  ['Ornament', 'Ornamento'],
  ['Pendant', 'Colgante'],
  ['Blade', 'Hoja'],
  ['Pipe', 'Pipa'],
  ['Bird', 'Ave'],
  ['Wrist', 'Muñeca'],
  ['Box', 'Caja'],
  ['Canine', 'Canino'],
  ['Beaded', 'de cuentas'],
  ['Flower', 'Flor'],
  ['Warrior', 'guerrero'],
  ['Lidded', 'con tapa'],
  ['Figural', 'Figurativo'],
  ['Feline', 'Felino'],
  ['Finial', 'Remate'],
  ['Snakes', 'Serpientes'],
  ['Pointed', 'Puntiaguda'],
  ['with', 'con'],
  ['from', 'de'],
  ['or', 'o'],
  ['Owl', 'Búho'],
  ['of a', 'de un'],
  ['dc aprox.', 'd. C., aprox.'],
  ['ac aprox.', 'a. C., aprox.'],
  ['dc ca', 'd. C., hacia'],
];
const TITLE_TO_EN = [
  ['Cabeza del Dios Viejo', 'Head of Old God'],
  ['Cuchillo ceremonial', 'Ceremonial Knife'],
  ['Museo de Arte de Cleveland', 'Cleveland Museum of Art'],
  ['Clásico tardío', 'Late Classic'],
  ['Pedernal excéntrico', 'Eccentric Flint'],
  ['Figura de señor de pie', 'Standing Lord Figure'],
  ['Figura femenina', 'Female Figure'],
  ['Máscara teotihuacana', 'Teotihuacan Mask'],
  ['Cuenco nazca', 'Nazca Bowl'],
  ['Vasija piartal', 'Piartal Vessel'],
  ['Vasija cilíndrica', 'Cylinder Vessel'],
  ['CilindroVessel', 'Cylinder Vessel'],
  ['con muestras de animales', 'with animal samples'],
  ['Tissues', 'Textiles'],
  ['Fish Hacha', 'Fish Axe'],
  ['Hacha', 'Axe'],
  ['Celtas', 'Celts'],
  ['Collar', 'Necklace'],
  ['Cabeza', 'Head'],
  ['Vasija', 'Vessel'],
  ['Concha', 'Shell'],
  ['Piedra', 'Stone'],
  ['Aguja', 'Needle'],
  ['Sello', 'Stamp'],
  ['Muñeca', 'Doll'],
  ['Rana', 'Frog'],
  ['Jarrón', 'Vase'],
  ['Urnas', 'Urns'],
  ['Escudo', 'Shield'],
  ['Báculo', 'Staff'],
  ['Sonaja', 'Rattle'],
  ['Máscara', 'Mask'],
  ['Cuenco', 'Bowl'],
  ['Cuchillo', 'Knife'],
  ['Figura', 'Figure'],
  ['siglo', 'century'],
  ['estilo', 'style'],
  ['dc ca', 'CE, c.'],
  ['dc aprox.', 'CE, approx.'],
  ['ac aprox.', 'BCE, approx.'],
];

// Títulos que son nombre de archivo (2026-12-24): «WLA lacma 300 ceramic
// flute», «Celt LACMA AC1996.146.3», «Vasija cilíndrica BMA», «Hacha MET
// vs1979 206 1210». Se retira solo el artefacto (prefijo WLA/museo,
// código de inventario/foto al final, extensión, guiones bajos); el
// resto del título no se reordena ni se inventa. Aplica en capa de
// lectura, así colecciones futuras sincronizadas igual ya salen limpias;
// lo no reconocido pasa tal cual y queda reportable en auditoría.
function cleanFilenameTitle(value) {
  if (typeof value !== 'string') return value;
  let out = value.replace(/_/g, ' ').replace(/\.(jpe?g|png|tiff?)$/i, '').trim();
  out = out.replace(/^WLA\s+lacma\s+(?:\d+\s+)?/i, '');
  out = out.replace(/\s+LACMA\s+(?:AC|M\.)[\d.]+(?:\s+\d+\s+(?:de|of)\s+\d+)?$/i, '');
  out = out.replace(/\s+MET\s+(?:vs|hz|DP|DT|AOA)[\w.\s]*$/i, '');
  out = out.replace(/\s+MET\s+TR\.[\d.]+(?:\s+(?:[a-z]|Front|Frontal))?$/i, '');
  out = out.replace(/\s+DP\s+\d+(?:\s+\d+)?$/i, '');
  out = out.replace(/\s+(?:LACMA|BMA|MET)$/i, '');
  out = out.replace(/\s+/g, ' ').trim();
  return out ? out[0].toUpperCase() + out.slice(1) : out;
}

function localizeTitle(value, idioma) {
  if (typeof value !== 'string' || !value || isSentinel(value)) return idioma === 'en' ? 'Untitled' : 'Sin título';
  value = cleanDisplayText(value);
  const clean = cleanFilenameTitle(value.replace(/\s*♪/g, '').trim());
  if (/^(Clevelandart|FIG,?)$/i.test(clean)) {
    return idioma === 'en' ? 'Untitled' : 'Sin título';
  }
  return normalizeUncertainty(applyPairs(clean, idioma === 'en' ? TITLE_TO_EN : TITLE_TO_ES), idioma, 'identification');
}

// ------------------------------------------------------------------ fecha
// Normalización de presentación de fechas (2026-12-24): un solo estilo
// visible sin tocar la fecha original del museo (fechaMuseo no pasa por
// aquí). ES: «circa 750 d. C.», «100 a. C. – 700 d. C.»,
// «siglos I–VIII d. C.». EN: «circa 750 CE», «100 BCE – 700 CE»,
// «1st–8th centuries CE». Las dataciones duales («... / ...») y la
// incertidumbre («(fecha incierta)») se conservan: son honestas.
function normalizeDateDisplay(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  const es = idioma !== 'en';
  const BCE = es ? 'a. C.' : 'BCE';
  const CE = es ? 'd. C.' : 'CE';
  let out = value.trim().replace(/\s+/g, ' ');
  if (es) {
    // Fugas en inglés dentro de siglos («12th–early siglo XVI d. C.»).
    out = out
      .replace(/(\d+)(?:st|nd|rd|th)\s*[–-]\s*early\s+siglo\s+([IVX]+)/gi,
        (m, a, b) => `siglos ${ROMAN[+a] || a}–principios del ${b.toUpperCase()}`)
      .replace(/(\d+)(?:st|nd|rd|th)\s*[–-]\s*mid-siglo\s+([IVX]+)/gi,
        (m, a, b) => `siglos ${ROMAN[+a] || a}–mediados del ${b.toUpperCase()}`)
      .replace(/\bmid-siglo\s+([IVX]+)/gi, (m, a) => `mediados del siglo ${a.toUpperCase()}`)
      .replace(/\bearly\s+siglo\s+([IVX]+)/gi, (m, a) => `principios del siglo ${a.toUpperCase()}`)
      .replace(/\blate\s+siglo\s+([IVX]+)/gi, (m, a) => `finales del siglo ${a.toUpperCase()}`);
  } else {
    // Fuga en español: nota de termoluminiscencia de Cleveland.
    out = out
      .replace(/después de (\d+) \(fecha por termoluminiscencia del núcleo de fundición,/gi,
        'after $1 (thermoluminescence date of casting core,')
      .replace(/\bAD\s+(\d+)\s*[–-]\s*(\d+)\b/g, `$1 ${CE} – $2 ${CE}`)
      .replace(/\bAD\s+(\d+)\b/g, `$1 ${CE}`);
  }
  // «1300s-1400s» -> siglos.
  out = out.replace(/\b(\d+)00s\s*[–-]\s*(\d+)00s\b/g, (m, a, b) => es
    ? `siglos ${ROMAN[+a + 1] || a}–${ROMAN[+b + 1] || b} ${CE}`
    : `${ordinalEn(+a + 1)}–${ordinalEn(+b + 1)} centuries ${CE}`);
  // Circa: hacia/alrededor de/ca./c. -> circa en ambos idiomas.
  out = out.replace(/\b(?:hacia|alrededor de|ca\.|c\.|circa)\s+(?=\d)/gi, 'circa ');
  out = out.replace(/^(?:Desde|From)\s+(?=\d)/, es ? 'desde ' : 'from ');
  // Era con espaciado canónico.
  out = out.replace(/\ba\.\s*C\./g, 'a. C.').replace(/\bd\.\s*C\./g, 'd. C.');
  // Rangos numéricos: guion -> raya espaciada y era en ambos extremos.
  const era = `(?:${es ? 'a\\. C\\.|d\\. C\\.' : 'BCE|CE'})`;
  out = out
    .replace(new RegExp(`(\\d+)\\s*(${era})\\s*[–-]\\s*(\\d+)\\s*(${era})`, 'g'),
      (m, a, ea, b, eb) => `${a} ${ea} – ${b} ${eb}`)
    .replace(new RegExp(`(\\d+)\\s*[–-]\\s*(\\d+)\\s+(${era})`, 'g'),
      (m, a, b, e) => `${a} ${e} – ${b} ${e}`)
    // Rango sin era al inicio o tras circa/coma (no dentro de paréntesis):
    // en el catálogo son años d. C. (verificado contra fechaInicio).
    .replace(/(^|circa |, )(\d+)\s*[–-]\s*(\d+)(?=$| \/| \()/g,
      (m, pre, a, b) => `${pre}${a} ${CE} – ${b} ${CE}`);
  // Siglos sin era -> d. C./CE; «10th–13th CE» -> centuries.
  if (es) {
    out = out
      .replace(/\b(siglos [IVX]+–[IVX]+|siglo [IVX]+)(?=$| \()/g, `$1 ${CE}`)
      .replace(/\b(antes de|después de|desde) (\d+)$/g, `$1 $2 ${CE}`);
  } else {
    out = out
      .replace(/(\d+(?:st|nd|rd|th))–(\d+(?:st|nd|rd|th)) (?:CE|century)$/g,
        `$1–$2 centuries ${CE}`)
      .replace(/(\d+(?:st|nd|rd|th) century)(?=$| \()/g, `$1 ${CE}`)
      .replace(/\b(before|after|from) (\d+)$/g, `$1 $2 ${CE}`);
  }
  // Siglo contra siglo con era en ambos lados: raya espaciada.
  out = out.replace(/(siglo [IVX]+ (?:a|d)\. C\.)\s*[–-]\s*(siglo [IVX]+ (?:a|d)\. C\.)/g, '$1 – $2')
    .replace(/(\d+(?:st|nd|rd|th) century (?:BCE|CE))\s*[–-]\s*(\d+(?:st|nd|rd|th) century (?:BCE|CE))/g, '$1 – $2')
    .replace(/\s*\/\s*/g, ' / ');
  return out;
}

function localizeDateText(value, idioma, opciones = {}) {
  if (typeof value !== 'string' || !value || isSentinel(value)) return '';
  value = cleanDisplayText(value);
  let out = value;
  if (idioma === 'en') {
    out = applyPairs(out, [
      ['Periodo Intermedio Temprano', 'Early Intermediate Period'],
      ['Periodo Intermedio Tardío', 'Late Intermediate Period'],
      ['Horizonte Temprano', 'Early Horizon'],
      ['Horizonte Medio', 'Middle Horizon'],
      ['Horizonte Tardío', 'Late Horizon'],
      ['primera mitad del primer milenio', 'first half of the first millennium'],
      ['Clásico Tardío', 'Late Classic'],
      ['Formativo Tardío', 'Late Formative'],
      ['Agroalfarero Tardío', 'Late Agroalfarero'],
      ['ficha Colección', 'collection record'],
      ['Fase', 'Phase'],
      ['Horizonte', 'Horizon'],
      ['Periodo', 'Period'],
      ['alrededor de', 'c.'],
      ['hacia', 'c.'],
      ['Desde', 'From'],
      ['antes de', 'before'],
      ['circa', 'c.'],
    ]);
    out = out
      .replace(/siglos\s+(\d+)\s*[–-]\s*(\d+)/gi,
        (m, a, b) => `${ordinalEn(+a)}–${ordinalEn(+b)} centuries`)
      .replace(/siglo\s+(\d+)/gi, (m, a) => `${ordinalEn(+a)} century`)
      .replace(/siglos\s+([IVX]+)\s*[–-]\s*([IVX]+)/gi,
        (m, a, b) => `${ordinalEn(ROMAN_TO_NUM[a.toUpperCase()] || a)}–${ordinalEn(ROMAN_TO_NUM[b.toUpperCase()] || b)} centuries`)
      .replace(/siglo\s+([IVX]+)/gi,
        (m, a) => `${ordinalEn(ROMAN_TO_NUM[a.toUpperCase()] || a)} century`)
      .replace(/\ba\.\s*C\./g, 'BCE')
      .replace(/\bd\.\s*C\./g, 'CE')
      .replace(/\ba\.C\./g, 'BCE')
      .replace(/\bd\.C\./g, 'CE');
    if (opciones.normalizar) out = normalizeDateDisplay(out, idioma);
    return normalizeUncertainty(out, idioma, 'date');
  }
  // ES: fechas de museo en inglés (BCE/CE/century/before/about...).
  out = out
    .replace(/before\s+(?:the\s+)?(\d+)(?:st|nd|rd|th)\s+century/gi,
      (m, a) => `antes del siglo ${ROMAN[+a] || a}`)
    .replace(/early\s+(\d+)(?:st|nd|rd|th)\s+century/gi,
      (m, a) => `principios del siglo ${ROMAN[+a] || a}`)
    .replace(/late\s+(\d+)(?:st|nd|rd|th)\s+century/gi,
      (m, a) => `finales del siglo ${ROMAN[+a] || a}`)
    .replace(/mid-(\d+)(?:st|nd|rd|th)\s+century/gi,
      (m, a) => `mediados del siglo ${ROMAN[+a] || a}`)
    .replace(/(\d+)(?:st|nd|rd|th)\s+century\s*[–-]\s*(\d+)(?:st|nd|rd|th)\s+century/gi,
      (m, a, b) => `siglos ${ROMAN[+a] || a}–${ROMAN[+b] || b}`)
    .replace(/(\d+)(?:st|nd|rd|th)\s*[–-]\s*(\d+)(?:st|nd|rd|th)\s+centuries/gi,
      (m, a, b) => `siglos ${ROMAN[+a] || a}–${ROMAN[+b] || b}`)
    .replace(/(\d+)(?:st|nd|rd|th)\s*[–-]\s*(\d+)(?:st|nd|rd|th)\s+century/gi,
      (m, a, b) => `siglos ${ROMAN[+a] || a}–${ROMAN[+b] || b}`)
    .replace(/(\d+)(?:st|nd|rd|th)\s+century/gi,
      (m, a) => `siglo ${ROMAN[+a] || a}`)
    .replace(/late\s+(\d+)(?:st|nd|rd|th)\s+millennium/gi,
      (m, a) => `finales del ${ROMAN[+a] || a} milenio`)
    .replace(/(\d+)(?:st|nd|rd|th)\s+millennium/gi,
      (m, a) => `${ROMAN[+a] || a} milenio`)
    .replace(/\bAD\s+(\d+)/g, '$1 d. C.')
    .replace(/(\d+)\s+AD\b/g, '$1 d. C.')
    .replace(/\bBCE\b/g, 'a. C.')
    .replace(/\bBC\b/g, 'a. C.')
    .replace(/\bCE\b/g, 'd. C.');
  out = applyPairs(out, [
    ['Middle Nazca Period', 'Periodo Nazca Medio'],
    ['about', 'hacia'],
    ['before', 'antes de'],
    ['Period', 'Periodo'],
    ['century', 'siglo'],
    ['centuries', 'siglos'],
    ['millennium', 'milenio'],
  ]);
  out = out.replace(/^c\.\s*/i, 'hacia ')
    .replace(/antes de siglo\s+(\d+)/gi, (m, a) => `antes del siglo ${ROMAN[+a] || a}`)
    .replace(/siglos\s+(\d+)\s*[–-]\s*(\d+)/gi,
      (m, a, b) => `siglos ${ROMAN[+a] || a}–${ROMAN[+b] || b}`)
    .replace(/siglo\s+(\d+)/gi, (m, a) => `siglo ${ROMAN[+a] || a}`);
  if (opciones.normalizar) out = normalizeDateDisplay(out, idioma);
  return normalizeUncertainty(out, idioma, 'date');
}

// --------------------------------------------------------------- créditos
function localizeCredits(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  let out = value;
  if (idioma === 'en') {
    return applyPairs(out, [
      ['Museo Chileno de Arte Precolombino', 'Chilean Museum of Pre-Columbian Art'],
      ['Fotografía', 'Photograph'],
      ['Donación de', 'Gift of'],
      ['Legado de', 'Bequest of'],
      ['Compra del museo', 'Museum Purchase'],
      ['Colección', 'Collection'],
      ['Fondo', 'Fund'],
      ['Fundación', 'Foundation'],
      ['en memoria de', 'in memory of'],
      ['en honor de', 'in honor of'],
      ['por intercambio', 'by exchange'],
      ['donación anónima', 'anonymous gift'],
    ]);
  }
  out = out
    .replace(/(.+?)\s+Purchase Fund(?=[,;]|$)/g, 'Fondo de compra $1')
    .replace(/(.+?)\s+Foundation for the Arts/g, 'Fundación $1 para las Artes')
    .replace(/Joint Revocable Trust/g, 'Fideicomiso revocable conjunto')
    .replace(/The\s+(.+?)\s+Memorial Collection/g, 'Colección conmemorativa $1')
    .replace(/Purchase from the\s+(.+?)\s+Fund/g, 'Compra con el Fondo $1')
    .replace(/Purchased with funds provided by/g, 'Comprado con fondos aportados por')
    .replace(/Gift of the\s+(.+?)\s+Fund/g, 'Donación del Fondo $1')
    .replace(/The\s+(.+?)\s+Collection(?=[,;]|$)/g, 'Colección $1')
    .replace(/([A-ZÁÉÍÓÚ][^,;]*?)\s+Collection(?=[,;]|$)/g, 'Colección $1')
    .replace(/([A-ZÁÉÍÓÚ][^,;]*?)\s+Fund(?=[,;]|$)/g, 'Fondo $1')
    .replace(/([A-ZÁÉÍÓÚ][^,;]*?)\s+Foundation(?=[,;]|$)/g, 'Fundación $1')
    .replace(/([A-ZÁÉÍÓÚ][^,;]*?)\s+Trust(?=[,;]|$)/g, 'Fideicomiso $1');
  out = applyPairs(out, [
    ['Austen-Stokes Ancient Americas', 'Austen-Stokes de las Américas Antiguas'],
    ['Ancient Americas', 'Américas Antiguas'],
    ['Art Museum Council', 'Consejo del Museo de Arte'],
    ['Museum Purchase', 'Compra del museo'],
    ['Museum purchase', 'Compra del museo'],
    ['Bequest of', 'Legado de'],
    ['Gift of', 'Donación de'],
    ['Gifts', 'Donaciones'],
    ['Gift', 'Donación'],
    ['Purchase', 'Compra'],
    ['Bequest', 'Legado'],
    ['Memorial', 'conmemorativo'],
    ['Collection', 'Colección'],
    ['Fund', 'Fondo'],
    ['Foundation', 'Fundación'],
    ['Trust', 'Fideicomiso'],
    ['by exchange', 'por intercambio'],
    ['in memory of her late husband, the honorable',
      'en memoria de su difunto esposo, el honorable'],
    ['in memory of', 'en memoria de'],
    ['in honor of', 'en honor de'],
    ['in memory', 'en memoria'],
    ['anonymous gift', 'donación anónima'],
    ['their daughter', 'su hija'],
    ['twenty-fifth anniversary', 'vigésimo quinto aniversario'],
    ["museum's", 'del museo'],
    ['Mr. and Mrs.', 'Sr. y Sra.'],
    ['Mrs.', 'Sra.'],
    ['Mr.', 'Sr.'],
    ['Sons', 'Hijos'],
    ['Estate of', 'Sucesión de'],
    ['from the Collection of', 'de la colección de'],
    ['from the', 'del'],
    ['and an', 'y una'],
    ['and', 'y'],
    ['The', 'La'],
  ]);
  return out;
}

// ------------------------------------------------------------ dimensiones
function localizeDimensions(value, idioma) {
  if (typeof value !== 'string' || !value || value === 'N/A') return value;
  if (idioma === 'en') {
    return applyPairs(value, [
      ['de alto', 'high'],
      ['de largo', 'long'],
      ['de ancho', 'wide'],
      ['Alto', 'Height'],
      ['Ancho', 'Width'],
      ['Largo', 'Length'],
      ['Diámetro', 'Diameter'],
      ['transcrito tal cual de la ficha oficial; el',
        'transcribed as in the official record; the'],
      ['parece errata de la fuente', 'appears to be a typo in the source'],
    ]);
  }
  return applyPairs(value
    .replace(/\bH\.\s/g, 'Alto ')
    .replace(/\bW\.\s/g, 'Ancho ')
    .replace(/\bD\.\s/g, 'Prof. ')
    .replace(/\bL\.\s/g, 'Largo '), [
    ['Overall', 'Total'],
    ['Diameter', 'Diámetro'],
    ['Height', 'Alto'],
    ['Width', 'Ancho'],
    ['Length', 'Largo'],
    ['Circum.', 'Circunf.'],
    ['Diam.', 'Diám.'],
  ]);
}

// ----------------------------------------------------------------- fuente
function localizeSource(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  if (idioma === 'en') {
    return applyPairs(value, [
      ['Museo Chileno de Arte Precolombino', 'Chilean Museum of Pre-Columbian Art'],
      ['colección oficial', 'official collection'],
      ['ficha oficial', 'official record'],
      ['curaduría manual', 'manual curation'],
      ['cotejo visual', 'visual check'],
      ['crédito MCHAP + código según términos del museo',
        'MCHAP credit + code per museum terms'],
    ]);
  }
  return applyPairs(value, [
    ['Metropolitan Museum of Art Collection API (CC0)',
      'API de la colección del Museo Metropolitano de Arte (CC0)'],
    ['Cleveland Museum of Art Open Access API (CC0)',
      'API de acceso abierto del Museo de Arte de Cleveland (CC0)'],
    ['LACMA Collections Online (ficha oficial, curaduría manual 2026-12-14)',
      'LACMA Collections Online (ficha oficial, curaduría manual 2026-12-14)'],
    ['Birmingham Museum of Art', 'Museo de Arte de Birmingham'],
    ['Open Access API', 'API de acceso abierto'],
    ['Collection API', 'API de la colección'],
  ]);
}

// ------------------------------------------------------------- colección
const COLLECTION_NAMES = {
  'Pre-Columbian metalwork in the Cleveland Museum of Art':
    'Metalurgia precolombina en el Museo de Arte de Cleveland',
  'Pre-Columbian art in the Cleveland Museum of Art':
    'Arte precolombino en el Museo de Arte de Cleveland',
  'Pre-Columbian art in the Metropolitan Museum of Art':
    'Arte precolombino en el Museo Metropolitano de Arte',
  'Pre-Columbian art in the Chilean Museum of Pre-Columbian Art':
    'Arte precolombino en el Museo Chileno de Arte Precolombino',
};

function localizeCollectionName(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  if (idioma === 'es' && COLLECTION_NAMES[value]) return COLLECTION_NAMES[value];
  if (idioma === 'en') {
    const en = Object.entries(COLLECTION_NAMES).find(([, es]) => es === value);
    if (en) return en[0];
  }
  return value;
}

function localizeAuthor(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  if (idioma === 'en' && value === 'Desconocido') return 'Unknown';
  if (idioma === 'es' && value === 'Unknown') return 'Desconocido';
  return value;
}

function localizeFindSpot(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  if (idioma === 'es') {
    return normalizeUncertainty(applyPairs(value, [
      ['The Sacred Well of', 'El Cenote Sagrado de'],
      ['Sacred Well', 'Cenote Sagrado'],
      ['Panama', 'Panamá'],
      ['Mexico', 'México'],
      ['Peru', 'Perú'],
    ]), idioma, 'place');
  }
  return normalizeUncertainty(applyPairs(value, [
    ['El Cenote Sagrado de', 'The Sacred Well of'],
    ['Sitio Conte', 'Conte Site'],
    ['Panamá', 'Panama'],
    ['México', 'Mexico'],
    ['Perú', 'Peru'],
  ]), idioma, 'place');
}

// Prosa: solo artefactos puntuales verificados de LibreTranslate, sin
// retraducir el texto (eso queda para el pipeline, ver auditoría).
const DESCRIPTION_FIXES_ES = [
  ['Pinta excéntrica', 'Pedernal excéntrico'],
  ['Un metato, una piedra de rectificación ceremonial',
    'Un metate, una piedra de molienda ceremonial'],
  ['Urn representando al dios Zapotec Cocijo (Cosijo), el Dios de la lluvia',
    'Urna que representa al dios zapoteco Cocijo (Cosijo), dios de la lluvia'],
  ['Este lado de la nave representa', 'Este lado de la vasija representa'],
  ['Los patrones de la nave se asemejan', 'Los motivos de la vasija se asemejan'],
  ['este buque maya', 'esta vasija maya'],
  ['ciudades mayas y pueblos setas en número',
    'ciudades y pueblos mayas crecieron en número'],
  ['Máscara de estilo Jadeite Olmec', 'Máscara de jadeíta de estilo olmeca'],
  ['Tres celtas.', 'Tres hachas pulidas.'],
  ['Un Olmec "spoon"', 'Una «cuchara» olmeca'],
  ['de la colección del Metropolitan Museum of Art, Nueva York',
    'de la colección del Museo Metropolitano de Arte, Nueva York'],
  ['Altura:', 'Alto:'],
  ['Foto de Madman', 'Fotografía de Madman'],
];
const DESCRIPTION_FIXES_EN = [
  ['CilindroVessel', 'Cylinder Vessel'],
];

function localizeDescription(value, idioma) {
  if (typeof value !== 'string' || !value) return value;
  const pairs = idioma === 'en' ? DESCRIPTION_FIXES_EN : DESCRIPTION_FIXES_ES;
  let out = value;
  for (const [from, to] of pairs) out = out.split(from).join(to);
  return out.replace(/\s*♪/g, '');
}

module.exports = {
  applyPairs,
  normalizeUncertainty,
  localizeCulture,
  localizeMuseumCulture,
  localizeOriginalCulture,
  localizePlace,
  localizeMaterial,
  localizeType,
  localizeTitle,
  cleanFilenameTitle,
  trimDateFromTitle,
  localizeDateText,
  normalizeDateDisplay,
  localizeCredits,
  localizeDimensions,
  localizeSource,
  localizeCollectionName,
  localizeAuthor,
  localizeFindSpot,
  localizeDescription,
};
