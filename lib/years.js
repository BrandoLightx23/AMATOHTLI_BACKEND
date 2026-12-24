'use strict';

// Contrato de años (QA-01, 2026-12-24): entero con signo histórico,
// negativo para a. C. (600 a. C. -> -600), positivo para d. C., sin año
// cero astronómico; coherente con fechaInicio/fechaFin de museo.
// `year` es el punto medio redondeado del intervalo datado.

const ROMAN = { i:1, ii:2, iii:3, iv:4, v:5, vi:6, vii:7, viii:8, ix:9, x:10,
  xi:11, xii:12, xiii:13, xiv:14, xv:15, xvi:16, xvii:17, xviii:18, xix:19, xx:20, xxi:21 };

const ERA_RE = String.raw`(a\.\s*c\.|d\.\s*c\.|bce|ce|bc|ad)`;
function eraSign(era) {
  if (!era) return null;
  const e = era.toLowerCase().replace(/[\s.]/g, '');
  return (e === 'ac' || e === 'bce' || e === 'bc') ? -1 : 1;
}

function centuryInterval(n, sign) {
  return sign < 0 ? [-n * 100, -(n - 1) * 100 + 0] : [(n - 1) * 100, n * 100];
}

function parseSegment(seg) {
  let s = seg.toLowerCase().trim();
  if (!s) return null;
  // Prefijo de periodo antes de la coma («Horizonte Medio, ca. 500…»),
  // salvo que la coma siga a un siglo («5th century CE, Middle Nazca»).
  if (s.includes(',') && !/(siglo|century)/.test(s.split(',')[0])) {
    s = s.slice(s.indexOf(',') + 1).trim();
  } else if (s.includes(',')) {
    s = s.split(',')[0].trim();
  }
  // Ojo: no borrar el «c.» de «a. C.»/«d. C.»; circa solo al inicio o tras coma.
  s = s.replace(/(^|,)\s*(ca\.|c\.|circa|hacia|alrededor de|aprox\.?)\s*/g, '$1 ');
  s = s.replace(/\b(circa|hacia|alrededor de)\s*/g, '');
  s = s.replace(/\bad\s+(\d{1,4})/g, '$1 d. c.');

  // Milenios: «late 3rd millennium a. C.», «1st millennium a. C.»
  const mill = s.match(new RegExp(String.raw`(\d+)(?:st|nd|rd|th)?\s*(?:millennium|milenio)\s*${ERA_RE}?`));
  if (mill) {
    const n = Number(mill[1]);
    const sign = eraSign(mill[2]) ?? 1;
    return sign < 0 ? [-n * 1000, -(n - 1) * 1000 + 0] : [(n - 1) * 1000, n * 1000];
  }
  if (/primer milenio|primera mitad|segunda mitad/.test(s)) return null;

  // Siglos arábigos, romanos u ordinales ingleses.
  if (/siglos?|century|centuries|\d+(?:st|nd|rd|th)\b/.test(s)) {
    const re = new RegExp(
      String.raw`(?:siglos?\s+)?(\d{1,2}|[ivx]+)(?:st|nd|rd|th)?\s*${ERA_RE}?`, 'g');
    const ends = [];
    let m;
    while ((m = re.exec(s)) !== null) {
      const raw = m[1];
      const n = /^\d+$/.test(raw) ? Number(raw) : ROMAN[raw];
      if (!n || n < 1 || n > 21) continue;
      // Un número suelto sin «siglo»/ordinal solo cuenta si la era lo
      // acompaña o ya hubo un extremo de siglo (era compartida al final).
      const isCenturyToken = /siglos?/.test(m[0]) || /(?:st|nd|rd|th)/.test(m[0]);
      if (!isCenturyToken && ends.length === 0 && !m[2]) continue;
      ends.push({ n, sign: eraSign(m[2]) });
      if (ends.length === 2) break;
    }
    if (ends.length) {
      // Era compartida: la del último extremo aplica a los que no traen.
      const shared = ends[ends.length - 1].sign;
      const intervals = ends.map((e) => centuryInterval(e.n, e.sign ?? shared ?? 1));
      return [Math.min(...intervals.map((i) => i[0])), Math.max(...intervals.map((i) => i[1]))];
    }
  }

  // Años numéricos de 1 a 4 dígitos, era por extremo o compartida al final.
  const re = new RegExp(String.raw`(\d{1,4})(s)?\s*${ERA_RE}?`, 'g');
  const ends = [];
  let m;
  while ((m = re.exec(s)) !== null) {
    ends.push({ value: Number(m[1]), decade: Boolean(m[2]), sign: eraSign(m[3]) });
    if (ends.length === 2) break;
  }
  if (!ends.length) return null;
  const shared = ends.length > 1 ? ends[ends.length - 1].sign : null;
  const points = ends.map((e, i) => {
    const sign = e.sign ?? (i === 0 ? shared : null) ?? 1;
    const start = sign * e.value;
    // «1300s-1400s»: el extremo final con s cierra su siglo.
    const end = e.decade ? start + (sign < 0 ? -100 : 100) : start;
    return [Math.min(start, end), Math.max(start, end)];
  });
  return [Math.min(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];
}

// Intervalo [inicio, fin] de un texto de fecha, o null si no es
// interpretable (vacío, «sin fecha», abierto sin respaldo, etc.).
function parseFechaInterval(fecha) {
  if (!fecha || typeof fecha !== 'string') return null;
  const clean = fecha.trim().toLowerCase();
  if (!clean || clean === 'null' || clean === 'undefined'
    || clean.includes('sin fecha') || clean === 's/f' || clean === 's/n') return null;
  // Abiertos sin extremo cerrado: no inventar un punto.
  if (/^(antes de|después de|despues de|desde)\b/.test(clean)) return null;
  // Paréntesis: datación alternativa, no la principal.
  const primary = clean.replace(/\([^)]*\)/g, ' ').trim();
  const segments = primary.split('/').map((p) => p.trim()).filter(Boolean);
  const intervals = segments.map(parseSegment).filter(Boolean);
  if (!intervals.length) return null;
  const start = Math.min(...intervals.map((i) => i[0]));
  const end = Math.max(...intervals.map((i) => i[1]));
  if (start < -10000 || end > 2026) return null;
  return [start, end];
}

function structuredInterval(row) {
  const museo = (row && row.museum_enrichment) || {};
  const start = museo.fecha_inicio;
  const end = museo.fecha_fin;
  if (!Number.isInteger(start) || !Number.isInteger(end)) return null;
  if (start > end || start < -10000 || end > 2026) return null;
  return [start, end];
}

const QUALIFIED_RE = /\b(antes de|después de|despues de|desde|early|mid|late|principios|mediados|finales)\b/i;

// Año firmado de una fila: texto mostrado/corregido primero, estructurado
// de museo como respaldo; en dataciones abiertas o cualificadas manda el
// estructurado (trae el intervalo que el texto solo acota).
function deriveYear(row) {
  if (!row) return null;
  const structured = structuredInterval(row);
  const fecha = typeof row.fecha === 'string' ? row.fecha : '';
  if (structured && QUALIFIED_RE.test(fecha)) {
    return Math.round((structured[0] + structured[1]) / 2);
  }
  const parsed = parseFechaInterval(fecha);
  const interval = parsed || structured;
  if (!interval) return null;
  return Math.round((interval[0] + interval[1]) / 2);
}

module.exports = { parseFechaInterval, structuredInterval, deriveYear };
