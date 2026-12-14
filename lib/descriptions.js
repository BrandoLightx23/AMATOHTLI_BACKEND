'use strict';

// Normalización de descripciones (2026-12-14).
//
// La API generaba `descripcion` concatenando metadatos (Cultura/Material/
// Dimensiones/Inventario/Autor) y la ficha los repetía en la tabla ordenada.
// Además, `descripcionCompleta` (texto de Commons/Wikidata o de la cita del
// museo) muchas veces es solo una etiqueta de colección o una ficha técnica
// (tombstone) con los mismos campos. Aquí se conserva únicamente la prosa
// que aporta información adicional; lo demás se sirve como null para que
// las fichas muestren solo los metadatos ordenados.
//
// Ranking de fuentes intacto: correcciones curadas > API del museo >
// Wikidata/Commons. La descripción sustantiva del museo
// (descripcion_museo, Cleveland) se usa cuando el texto de Commons es
// redundante o vacío; nunca se sirven dos descripciones a la vez en
// `descripcion`/`descripcionCompleta`.

const COLLECTION_LABEL =
  /^(?:Arte precolombino (?:en|de) [^.]{3,70}|Pre-Columbian art (?:in|at|of) [^.]{3,70})\.?$/i;
const COLLECTION_LABEL_PREFIX =
  /^(?:Arte precolombino (?:en|de) [^.]{3,70}|Pre-Columbian art (?:in|at|of) [^.]{3,70})\.\s+(.+)$/is;

/**
 * Devuelve la prosa sustantiva de una descripción cruda, o null si es
 * vacía o puramente redundante con la tabla de metadatos.
 * En textos mixtos recorta el prefijo redundante (URL, etiqueta de
 * colección) y conserva la prosa.
 */
function normalizeDescription(raw) {
  if (typeof raw !== 'string') return null;
  let text = raw.trim();
  if (!text) return null;

  // Prefijo URL suelto antes de la prosa (p. ej. enlace al Met).
  text = text.replace(/^https?:\/\/\S+\s+/, '').trim();
  if (!text || /^https?:\/\/\S+$/.test(text)) return null;

  // Etiqueta de colección sola o como prefijo de prosa real.
  if (COLLECTION_LABEL.test(text)) return null;
  const prefixed = text.match(COLLECTION_LABEL_PREFIX);
  if (prefixed && prefixed[1].trim().length > 25) {
    text = prefixed[1].trim();
  }

  // Ficha técnica separada por puntos medios (LACMA: lugar · tipo ·
  // material · dimensiones · crédito).
  if ((text.match(/ · /g) || []).length >= 2) return null;

  // Ficha técnica LACMA con campos antepuestos por dos puntos o con
  // accession/ubicación explícitos.
  if (
    text.startsWith(':') ||
    text.includes(' :Art of the Ancient Americas') ||
    /\b(?:Accession|Adhesión) #/.test(text) ||
    (/\b(?:Ubicación|Location):/.test(text) && /LACMA/.test(text)) ||
    /^(?:AC|M\.)\d{2,4}\.\d/.test(text) ||
    (/\((?:M|AC)\.\d/.test(text) && /\b(?:in\.|cm|Gift|Regalo|Donación|Donation)\b/.test(text))
  ) {
    return null;
  }

  // Cita tombstone de Cleveland (título, fecha, cultura, técnica,
  // dimensiones, crédito y accession): todo ya está en la tabla.
  if (
    text.includes('The Cleveland Museum of Art,') &&
    (text.includes('overall:') || /\b\d{4}\.\d+(?:\.\d+)?\.?$/.test(text))
  ) {
    return null;
  }

  // Tombstone del Met con campos etiquetados.
  if (/Object Number:|Accession Number:/.test(text)) return null;

  // Crédito de foto / ubicación de la foto, sin información de la pieza.
  if (/^(?:Fotografía|Photographed|Photograph|Photo) (?:en|at|in) /i.test(text)) return null;

  // Lista de metadatos separada por punto y coma (Met: Cultura; Tipo;
  // Material-Categoría) y fragmentos de una o dos palabras (solo cultura).
  if (
    text.includes(';') &&
    text.length < 140 &&
    text.replace(/\.$/, '').split(';').every((seg) => seg.trim().length < 70)
  ) {
    return null;
  }
  if (text.split(/\s+/).length <= 2) return null;

  return text;
}

/**
 * Descripción final a servir: prosa sustantiva localizada si existe;
 * si no, la descripción sustantiva del museo; si no, null (solo
 * metadatos ordenados en la ficha).
 */
function pickDescription({ descripcionCompleta, descripcionMuseo } = {}) {
  return normalizeDescription(descripcionCompleta) || normalizeDescription(descripcionMuseo) || null;
}

module.exports = { normalizeDescription, pickDescription };
