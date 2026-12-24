'use strict';

// Normalización de materiales en capa de lectura (2026-12-24).
//
// El material llega de BD/overlays como frase libre («arcilla, cocción,
// pintura», «roca, lijado, pulido», «AuCu, dorado», «Piedra»/«piedra»):
// 195 valores distintos en ES para 1.080 piezas, inservibles como filtro.
// Aquí se resuelve contra vocabulario controlado ES/EN (mismo criterio que
// lib/glosario-museo.tsv): cada segmento se clasifica como material o
// técnica canónicos, la frase de exhibición se reconstruye con separadores
// y mayúsculas consistentes, y el original se conserva en materialOriginal
// cuando cambia. Como es capa de lectura, una colección futura que entre
// por sincronización queda normalizada sin re-sync ni migración: basta que
// sus términos estén en el diccionario; los desconocidos pasan tal cual
// (no se inventa) y quedan reportables en unknownMaterialTerms() y en
// /api/filters (materialesDesconocidos) para añadirlos al glosario.

// Términos canónicos: id -> [es, en, tipo]
const TERMS = {
  ceramica: ['Cerámica', 'Ceramic', 'material'],
  arcilla: ['Arcilla', 'Clay', 'material'],
  arcilla_cocida: ['Arcilla cocida', 'Fired clay', 'material'],
  piedra: ['Piedra', 'Stone', 'material'],
  concha: ['Concha', 'Shell', 'material'],
  aleacion_cobre: ['Aleación de cobre', 'Copper alloy', 'material'],
  aleacion_oro_cobre: ['Aleación de oro y cobre', 'Gold-copper alloy', 'material'],
  aleacion_oro: ['Aleación de oro', 'Gold alloy', 'material'],
  aleacion_metal: ['Aleación de metal', 'Metal alloy', 'material'],
  tumbaga: ['Aleación de oro, plata y cobre (tumbaga)',
    'Gold, silver and copper alloy (tumbaga)', 'material'],
  oro: ['Oro', 'Gold', 'material'],
  plata: ['Plata', 'Silver', 'material'],
  cobre: ['Cobre', 'Copper', 'material'],
  bronce: ['Bronce', 'Bronze', 'material'],
  metal: ['Metal', 'Metal', 'material'],
  hierro: ['Hierro', 'Iron', 'material'],
  fibra_natural: ['Fibra natural', 'Natural fiber', 'material'],
  pelo_camelido: ['Pelo camélido', 'Camelid hair', 'material'],
  jade: ['Jade', 'Jade', 'material'],
  jadeita: ['Jadeíta', 'Jadeite', 'material'],
  jade_cuarzo: ['Jade cuarzo (crisoprasa o prase)',
    'Jade quartz (chrysoprase or prase)', 'material'],
  hueso: ['Hueso', 'Bone', 'material'],
  textil: ['Textil', 'Textile', 'material'],
  piedra_verde: ['Piedra verde', 'Greenstone', 'material'],
  marmol_onix: ['Mármol de ónix (tecalli)', 'Onyx marble (tecalli)', 'material'],
  marmol: ['Mármol', 'Marble', 'material'],
  madera: ['Madera', 'Wood', 'material'],
  algodon: ['Algodón', 'Cotton', 'material'],
  lana: ['Lana', 'Wool', 'material'],
  plumas: ['Plumas', 'Feathers', 'material'],
  marfil: ['Marfil', 'Ivory', 'material'],
  obsidiana: ['Obsidiana', 'Obsidian', 'material'],
  pigmento: ['Pigmento', 'Pigment', 'material'],
  engobe: ['Engobe', 'Slip', 'material'],
  engobes_colores: ['Engobes de colores', 'Colored slips', 'material'],
  turquesa: ['Turquesa', 'Turquoise', 'material'],
  malaquita: ['Malaquita', 'Malachite', 'material'],
  coral: ['Coral', 'Coral', 'material'],
  pirita: ['Pirita', 'Pyrite', 'material'],
  cuarzo: ['Cuarzo', 'Quartz', 'material'],
  feldespato: ['Feldespato', 'Feldspar', 'material'],
  basalto: ['Basalto', 'Basalt', 'material'],
  andesita: ['Andesita', 'Andesite', 'material'],
  andesita_dacita: ['Andesita/dacita', 'Andesite/dacite', 'material'],
  diorita: ['Diorita', 'Diorite', 'material'],
  diorita_granodiorita: ['Diorita o granodiorita', 'Diorite or granodiorite', 'material'],
  serpentina: ['Serpentina', 'Serpentine', 'material'],
  pizarra: ['Pizarra', 'Slate', 'material'],
  caliza: ['Caliza', 'Limestone', 'material'],
  arenisca: ['Arenisca', 'Sandstone', 'material'],
  esteatita: ['Esteatita', 'Soapstone', 'material'],
  diabasa: ['Diabasa', 'Diabase', 'material'],
  esquisto_verde: ['Esquisto verde', 'Green schist', 'material'],
  arcillita: ['Arcillita', 'Claystone', 'material'],
  pedernal: ['Pedernal', 'Flint', 'material'],
  cristal_roca: ['Cristal de roca', 'Rock crystal', 'material'],
  calcita: ['Calcita', 'Calcite', 'material'],
  calcio: ['Calcio', 'Calcium', 'material'],
  estuco_cal: ['Estuco de cal', 'Lime plaster', 'material'],
  fresco: ['Fresco', 'Fresco', 'material'],
  pipestone: ['Pipestone caolinítica', 'Kaolinitic pipestone', 'material'],
  antracita: ['Antracita', 'Anthracite', 'material'],
  azabache: ['Azabache', 'Jet', 'material'],
  cinabrio: ['Cinabrio', 'Cinnabar', 'material'],
  betun: ['Betún', 'Tar', 'material'],
  laca: ['Laca', 'Lacquer', 'material'],
  piel: ['Piel', 'Hide', 'material'],
  cana: ['Caña', 'Cane', 'material'],
  corteza_abedul: ['Corteza de abedul', 'Birchbark', 'material'],
  pua: ['Púa', 'Quill', 'material'],
  calabaza: ['Calabaza', 'Gourd', 'material'],
  resina: ['Resina adhesiva', 'Resin adhesive', 'material'],
  materia_organica: ['Materia orgánica', 'Organic matter', 'material'],
  hilo: ['Hilo', 'Thread', 'material'],
  dientes_ballena: ['Dientes de ballena', 'Whale teeth', 'material'],
  asta: ['Asta', 'Antler', 'material'],
  lapislazuli: ['Lapislázuli', 'Lapis lazuli', 'material'],
  depositos_entierro: ['Depósitos negros de entierro', 'Black burial deposits', 'material'],
  // Técnicas
  coccion: ['Cocción', 'Firing', 'tecnica'],
  pintura: ['Pintura', 'Painting', 'tecnica'],
  pintura_poscoccion: ['Pintura poscocción', 'Post-fire painting', 'tecnica'],
  lijado: ['Lijado', 'Sanding', 'tecnica'],
  pulido: ['Pulido', 'Polishing', 'tecnica'],
  perforacion: ['Perforación', 'Perforation', 'tecnica'],
  tejeduria: ['Tejeduría', 'Weaving', 'tecnica'],
  punto: ['Punto', 'Knitting', 'tecnica'],
  costura: ['Costura', 'Sewing', 'tecnica'],
  bordado: ['Bordado', 'Embroidery', 'tecnica'],
  trenzado: ['Trenzado', 'Braiding', 'tecnica'],
  anudado: ['Anudado', 'Knotting', 'tecnica'],
  dorado: ['Dorado', 'Gilding', 'tecnica'],
  fundido: ['Fundido', 'Casting', 'tecnica'],
  martillado: ['Martillado', 'Hammering', 'tecnica'],
  repujado: ['Repujado', 'Embossing', 'tecnica'],
  tallado: ['Tallado', 'Carving', 'tecnica'],
  recortado: ['Recortado', 'Cutting', 'tecnica'],
  incrustacion: ['Incrustación', 'Inlay', 'tecnica'],
  brunyido: ['Bruñido', 'Burnishing', 'tecnica'],
};

// Segmento tal como llega (ES o EN, cualquier mayúscula) ->
// { display: [es, en] frase de exhibición, terms: [ids canónicos] }.
// Sin display, se usa el término canónico del primer id.
const SEGMENTS = {};
function seg(aliases, terms, display) {
  for (const alias of aliases) SEGMENTS[alias] = { terms, display };
}
seg(['ceramica', 'ceramic', 'earthenware'], ['ceramica']);
seg(['arcilla', 'clay'], ['arcilla']);
seg(['arcilla cocida', 'fired clay'], ['arcilla_cocida']);
seg(['piedra', 'stone', 'roca', 'rock'], ['piedra']);
seg(['piedra volcanica tallada', 'carved volcanic stone'], ['piedra', 'tallado'],
  ['Piedra volcánica tallada', 'Carved volcanic stone']);
seg(['piedra de cuarzo', 'quartz sandstone'], ['arenisca'],
  ['Arenisca cuarzosa', 'Quartz sandstone']);
seg(['cuarzo metamorfo', 'metamorphized quartz'], ['cuarzo'],
  ['Cuarzo metamórfico', 'Metamorphized quartz']);
seg(['concha', 'shell', 'concha de gasteropodo', 'gastropod shell',
  'concha de molusco', 'mollusc shell', 'mollusk shell', 'concha de caracol',
  'conch shell', 'concha de espondilus', 'spondylus shell', 'spondylus',
  'concha (spondylus)', 'shell (spondylus)', 'cuentas de concha', 'shell beads'],
['concha']);
seg(['cuentas de piedra negra', 'black stone beads'], ['piedra'],
  ['Cuentas de piedra negra', 'Black stone beads']);
seg(['aleacion de cobre', 'copper alloy'], ['aleacion_cobre']);
seg(['aucu'], ['aleacion_oro_cobre']);
seg(['aleacion de oro', 'gold alloy'], ['aleacion_oro']);
seg(['aleacion de oro martillada', 'hammered gold alloy'], ['aleacion_oro', 'martillado'],
  ['Aleación de oro martillada', 'Hammered gold alloy']);
seg(['aleacion de oro martillada y repujada', 'hammered and embossed gold alloy'],
  ['aleacion_oro', 'martillado', 'repujado'],
  ['Aleación de oro martillada y repujada', 'Hammered and embossed gold alloy']);
seg(['aleacion de oro, plata y cobre (tumbaga)', 'aleacion de oro, cobre y plata (tumbaga)',
  'gold, silver and copper alloy (tumbaga)', 'gold, copper and silver alloy (tumbaga)',
  'plata (tumbaga)', 'silver alloy (tumbaga)'], ['tumbaga']);
seg(['aleacion de oro, plata y cobre (fundida)', 'gold-silver-copper alloy (cast)'],
  ['tumbaga', 'fundido'],
  ['Aleación de oro, plata y cobre (fundida)', 'Gold-silver-copper alloy (cast)']);
seg(['aleacion de metal', 'metal alloy'], ['aleacion_metal']);
seg(['oro', 'gold', 'chapa de oro', 'sheet gold'], ['oro']);
seg(['oro fundido', 'cast gold', 'oro, fundido', 'gold, cast'], ['oro', 'fundido'],
  ['Oro fundido', 'Cast gold']);
seg(['oro fundido y martillado', 'cast and hammered gold'], ['oro', 'fundido', 'martillado'],
  ['Oro fundido y martillado', 'Cast and hammered gold']);
seg(['oro martillado', 'hammered gold'], ['oro', 'martillado'],
  ['Oro martillado', 'Hammered gold']);
seg(['oro martillado y repujado', 'hammered and embossed gold'],
  ['oro', 'martillado', 'repujado'],
  ['Oro martillado y repujado', 'Hammered and embossed gold']);
seg(['oro martillado y recortado', 'hammered and cut gold'],
  ['oro', 'martillado', 'recortado'],
  ['Oro martillado y recortado', 'Hammered and cut gold']);
seg(['plata', 'silver'], ['plata']);
seg(['cobre', 'copper'], ['cobre']);
seg(['cobre (martillado)', 'copper (hammered)'], ['cobre', 'martillado'],
  ['Cobre (martillado)', 'Copper (hammered)']);
seg(['cobre (fundida)'], ['cobre', 'fundido'], ['Cobre (fundido)', 'Copper (cast)']);
seg(['bronce', 'bronze'], ['bronce']);
seg(['metal'], ['metal']);
seg(['hierro', 'iron'], ['hierro']);
seg(['fibra natural', 'natural fiber', 'fibra vegetal', 'plant fiber',
  'vegetable fiber', 'material vegetal', 'vegetal material'], ['fibra_natural']);
seg(['pelo camelido', 'camelid hair', 'cabello camelido', 'pelo de camello',
  'camel hair'], ['pelo_camelido']);
seg(['jade'], ['jade']);
seg(['jadeita', 'jadeite', 'jadeita verde', 'green jadeite', 'jade (jadeita)',
  'jade (jadeite)'], ['jadeita']);
seg(['jade cuarzo (crisoprasa o prase)', 'jade quartz (chrysoprase or prase)'],
  ['jade_cuarzo']);
seg(['hueso', 'bone', 'hueso de condor', 'condor bone', 'hueso de manati',
  'manatee bone'], ['hueso']);
seg(['textil', 'textile', 'tela', 'cloth'], ['textil']);
seg(['piedra verde', 'greenstone', 'piedra verde moderna', 'modern greenstone'],
  ['piedra_verde']);
seg(['marmol de onix (tecalli)', 'marmol onix (tecalli)', 'marmol onix (tecali)',
  'onyx marble (tecalli)', 'onyx marble (tecali)', 'marmol de onix', 'onyx marble'],
['marmol_onix']);
seg(['marmol de onix (tecalli) o travertino', 'onyx marble (tecalli) or travertine'],
  ['marmol_onix'], ['Mármol de ónix (tecalli) o travertino',
    'Onyx marble (tecalli) or travertine']);
seg(['marmol', 'marble'], ['marmol']);
seg(['madera', 'wood', 'madera (algarroba)', 'wood (algarroba)',
  'madera (guaiacum sp.)', 'wood (guaiacum sp.)'], ['madera']);
seg(['algodon', 'cotton'], ['algodon']);
seg(['lana', 'wool'], ['lana']);
seg(['plumas', 'feathers', 'pluma', 'feather', 'pen'], ['plumas']);
seg(['marfil', 'ivory', 'marfil (morsa)', 'ivory (walrus)'], ['marfil']);
seg(['amarre de barbas de ballena', 'baleen lashing'], ['dientes_ballena'],
  ['Amarre de barbas de ballena', 'Baleen lashing']);
seg(['obsidiana', 'obsidian', 'obsidiana roja', 'red obsidian'], ['obsidiana']);
seg(['pigmento', 'pigment'], ['pigmento']);
seg(['engobe', 'slip', 'red-slipped'], ['engobe']);
seg(['engobe rojo brunido'], ['engobe', 'brunyido'],
  ['Engobe rojo bruñido', 'Burnished red slip']);
seg(['engobes de colores', 'colored slips'], ['engobes_colores']);
seg(['ceramica con engobe', 'earthenware with slip', 'ceramic, slip'],
  ['ceramica', 'engobe'], ['Cerámica con engobe', 'Ceramic with slip']);
seg(['ceramica con engobes de colores', 'earthenware with colored slips'],
  ['ceramica', 'engobes_colores'],
  ['Cerámica con engobes de colores', 'Ceramic with colored slips']);
seg(['ceramica con engobe rojo brunyido', 'burnished red-slipped ceramic'],
  ['ceramica', 'engobe', 'brunyido'],
  ['Cerámica con engobe rojo bruñido', 'Burnished red-slipped ceramic']);
seg(['turquesa', 'turquoise'], ['turquesa']);
seg(['malaquita', 'malachite', 'malacite'], ['malaquita']);
seg(['coral'], ['coral']);
seg(['pirita', 'pyrite'], ['pirita']);
seg(['cuarzo', 'quartz'], ['cuarzo']);
seg(['feldespato', 'feldspar'], ['feldespato']);
seg(['basalto', 'basalt', 'basalto (andesita)', 'basalt (andesite)'], ['basalto']);
seg(['andesita', 'andesite'], ['andesita']);
seg(['andesita/dacita', 'andesite / dacite', 'andesite/dacite'], ['andesita_dacita']);
seg(['diorita', 'diorite'], ['diorita']);
seg(['diorita o granodiorita', 'diorite or granodiorite'], ['diorita_granodiorita']);
seg(['serpentina', 'serpentine', 'serpentinas', 'serpentines',
  'serpentina probablemente', 'serpentine probably'], ['serpentina']);
seg(['pizarra', 'slate'], ['pizarra']);
seg(['caliza', 'limestone', 'caliza (fossiliferous)', 'limestone (fossiliferous)'],
  ['caliza']);
seg(['arenisca', 'sandstone'], ['arenisca']);
seg(['esteatita', 'soapstone'], ['esteatita']);
seg(['diabasa', 'diabase'], ['diabasa']);
seg(['esquisto verde', 'green schist'], ['esquisto_verde']);
seg(['arcillita', 'claystone'], ['arcillita']);
seg(['pedernal', 'flint', 'pedernal tallado', 'chipped flint'], ['pedernal', 'tallado'],
  ['Pedernal tallado', 'Chipped flint']);
seg(['cristal de roca', 'rock crystal'], ['cristal_roca']);
seg(['calcita', 'calcite', 'calcita de piedra calcita', 'limestone calcite'], ['calcita']);
seg(['calcio', 'calcium'], ['calcio']);
seg(['estuco de cal', 'lime plaster'], ['estuco_cal']);
seg(['fresco', 'fresco sobre fragmento de muro', 'fresco on wall fragment'], ['fresco']);
seg(['pipestone caolinitica', 'kaolinitic pipestone'], ['pipestone']);
seg(['antracita', 'anthracite'], ['antracita']);
seg(['azabache', 'jet'], ['azabache']);
seg(['cinabrio', 'cinnabar'], ['cinabrio']);
seg(['betun', 'tar'], ['betun']);
seg(['laca', 'lacquer'], ['laca']);
seg(['piel', 'hide', 'skin'], ['piel']);
seg(['cana', 'cane'], ['cana']);
seg(['corteza de abedul', 'birchbark'], ['corteza_abedul']);
seg(['pua', 'quill'], ['pua']);
seg(['calabaza', 'gourd', 'calabaza pintado', 'gourd painted'], ['calabaza', 'pintura']);
seg(['resina adhesiva', 'resin adhesive'], ['resina']);
seg(['materia organica', 'organic matter'], ['materia_organica']);
seg(['hilo', 'thread', 'yarn'], ['hilo']);
seg(['dientes de ballena', 'whale teeth', 'whale tooth'], ['dientes_ballena']);
seg(['horn (antler de ciervos blancos)', 'horn (antler of white tailed deer)',
  'horn (antler of white-tailed deer)', 'asta', 'antler'], ['asta']);
seg(['piedra (lapis lazuli)', 'stone (lapis lazuli)'], ['lapislazuli']);
seg(['depositos negros de entierro', 'black burial deposits'], ['depositos_entierro']);
// Técnicas
seg(['coccion', 'firing'], ['coccion']);
seg(['pintura', 'painting', 'paint'], ['pintura']);
seg(['pintura poscoccion', 'post-fire paint', 'post-fire painting'],
  ['pintura_poscoccion']);
seg(['lijado', 'sanding'], ['lijado']);
seg(['pulido', 'polishing'], ['pulido']);
seg(['perforacion', 'perforation'], ['perforacion']);
seg(['tejeduria', 'weaving'], ['tejeduria']);
seg(['punto', 'knitting'], ['punto']);
seg(['costura', 'sewing'], ['costura']);
seg(['bordado', 'embroidery'], ['bordado']);
seg(['trenzado', 'braiding', 'braided'], ['trenzado']);
seg(['anudado', 'knotting'], ['anudado']);
seg(['dorado', 'gilded', 'gilding'], ['dorado']);
seg(['fundido', 'fundida', 'cast', 'casting'], ['fundido']);
seg(['martillado', 'martillada', 'hammered', 'hammering'], ['martillado']);
seg(['repujado', 'repujada', 'embossed', 'embossing'], ['repujado']);
seg(['tallado', 'talla', 'tallando', 'carving', 'carved', 'size'], ['tallado']);
seg(['recortado', 'cut'], ['recortado']);
seg(['incrustacion', 'incrustaciones azules', 'blue inlays', 'encrustation', 'inlay'],
  ['incrustacion']);
seg(['brunyido', 'burnished', 'burnishing'], ['brunyido']);
seg(['decorado', 'decorated'], ['pintura'], ['Decorado', 'Decorated']);
seg(['basalto (andesita, feldespato/diopsido (identificacion incierta))',
  'basalt (andesite, feldspar/diopside (uncertain identification))'],
['basalto', 'feldespato'],
['Basalto (andesita, feldespato/diópsido, identificación incierta)',
  'Basalt (andesite, feldspar/diopside, uncertain identification)']);
seg(['cuentas de concha (spondylus, coral, orillene, malacite, identificacion incierta)',
  'shell beads (spondylus, coral, orillene, malachite, uncertain identification)'],
['concha', 'coral', 'malaquita'],
['Cuentas de concha (espondilus, coral, orillene, malaquita, identificación incierta)',
  'Shell beads (spondylus, coral, orillene, malachite, uncertain identification)']);
seg(['plumas (paradise tanager, macaw)', 'feathers (paradise tanager, macaw)'],
  ['plumas'], ['Plumas (tangara paraíso, guacamaya)',
    'Feathers (Paradise Tanager, macaw)']);
seg(['jade (jadeita/omphacite)', 'jade (jadeite / omphagte)'], ['jadeita'],
  ['Jade (jadeíta/onfacita)', 'Jade (jadeite/omphacite)']);
seg(['jade (identificacion incierta)', 'jade (uncertain identification)'], ['jade'],
  ['Jade (identificación incierta)', 'Jade (uncertain identification)']);

function normKey(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

// Segmentos desconocidos vistos en lectura: pasan tal cual y quedan
// reportables para añadirlos al glosario (nunca se inventa equivalencia).
const unknownTerms = new Set();
function unknownMaterialTerms() {
  return [...unknownTerms].sort();
}

// Divide por comas de nivel superior (respeta paréntesis) y luego por
// «y/and/con/with» cuando separan segmentos.
function splitSegments(value) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of String(value)) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current);
  const segments = [];
  for (const part of parts) {
    const clean = part.trim().replace(/^(y|and|con|with)\s+/i, '');
    if (!clean) continue;
    // Solo se parte por conjunción si el todo no es un segmento conocido.
    if (SEGMENTS[normKey(clean)]) {
      segments.push(clean);
      continue;
    }
    for (const sub of clean.split(/\s+(?:y|and|con|with)\s+/i)) {
      if (sub.trim()) segments.push(sub.trim());
    }
  }
  return segments;
}

/**
 * Normaliza una frase material/técnica ya localizada.
 * Devuelve { display, materiales, tecnicas, desconocidos } con términos
 * canónicos en el idioma pedido. «N/A»/vacío -> display tal cual, listas [].
 */
function normalizeMaterial(value, idioma = 'es') {
  const en = idioma === 'en';
  if (typeof value !== 'string' || !value.trim() || value.trim() === 'N/A') {
    return { display: value, materiales: [], tecnicas: [], desconocidos: [] };
  }
  const materiales = [];
  const tecnicas = [];
  const desconocidos = [];
  const displayParts = [];
  const pushTerm = (id) => {
    const [es, enName, kind] = TERMS[id];
    const list = kind === 'tecnica' ? tecnicas : materiales;
    const name = en ? enName : es;
    if (!list.includes(name)) list.push(name);
  };
  for (const segment of splitSegments(value)) {
    const entry = SEGMENTS[normKey(segment)];
    if (!entry) {
      desconocidos.push(segment);
      if (!unknownTerms.has(segment)) {
        unknownTerms.add(segment);
        console.warn(`[materiales] término desconocido, pasa tal cual: «${segment}»`);
      }
      displayParts.push(segment);
      continue;
    }
    entry.terms.forEach(pushTerm);
    const display = entry.display
      ? entry.display[en ? 1 : 0]
      : TERMS[entry.terms[0]][en ? 1 : 0];
    // El engobe se exhibe pegado a la cerámica/arcilla: «Arcilla cocida
    // con engobe», no «Arcilla cocida, engobe».
    const prev = displayParts[displayParts.length - 1];
    if ((entry.terms[0] === 'engobe' || entry.terms[0] === 'engobes_colores')
      && prev && /cer[aá]mica|arcilla|ceramic|clay/i.test(prev)) {
      displayParts[displayParts.length - 1] =
        `${prev} ${en ? 'with' : 'con'} ${display.toLowerCase()}`;
    } else if (!displayParts.some((p) => normKey(p) === normKey(display))) {
      displayParts.push(display);
    }
  }
  // Arcilla + cocción = cerámica a efectos de filtro (la frase conserva
  // «Arcilla, cocción…» tal como la da la fuente).
  const clay = en ? 'Clay' : 'Arcilla';
  const fired = en ? 'Fired clay' : 'Arcilla cocida';
  const ceramic = en ? 'Ceramic' : 'Cerámica';
  const firing = en ? 'Firing' : 'Cocción';
  if (materiales.includes(clay) && tecnicas.includes(firing)) {
    materiales.splice(materiales.indexOf(clay), 1, ceramic);
  }
  if (materiales.includes(fired)) {
    materiales.splice(materiales.indexOf(fired), 1, ceramic);
  }
  const deduped = [...new Set(materiales)];
  let display = displayParts.join(', ');
  if (display) display = display[0].toUpperCase() + display.slice(1);
  // Técnicas en minúscula dentro de la frase, salvo al inicio.
  display = display.replace(/, ([A-ZÁÉÍÓÚÑ])/g, (m, ch) => `, ${ch.toLowerCase()}`);
  return { display, materiales: deduped, tecnicas, desconocidos };
}

module.exports = { normalizeMaterial, unknownMaterialTerms, TERMS };
