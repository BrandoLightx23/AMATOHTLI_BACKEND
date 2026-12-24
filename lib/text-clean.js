'use strict';
// Limpieza genérica de texto en capa de lectura (2026-12-24): guardas
// generales para colecciones futuras sincronizadas, no parches por pieza.
// No aplicar a identificadores (commonsTitle, URLs, inventario real).
const SENTINELS = new Set(['','n/a','na','null','undefined','nan','none','-','—','s/n','s/f','unknown','desconocido','desconocida','sin título','sin titulo','untitled']);
function isSentinel(v){return v==null||(typeof v==='string'&&SENTINELS.has(v.trim().toLowerCase()));}
const MOJI=[['Ã¡','á'],['Ã©','é'],['Ã­','í'],['Ã³','ó'],['Ãº','ú'],['Ã±','ñ'],['Ã‘','Ñ'],['Ã¼','ü'],['â€™','’'],['â€œ','“'],['â€�','”'],['â€“','–'],['â€”','—']];
function fixMojibake(s){let o=s;for(const[a,b]of MOJI)o=o.split(a).join(b);return o;}
function decodeEntities(s){let o=s;for(let i=0;i<2;i++){o=o.replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0?39;|&apos;/gi,"'").replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&nbsp;/gi,' ').replace(/&#(\d+);/g,(m,n)=>String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi,(m,n)=>String.fromCodePoint(parseInt(n,16)));}return o;}
function cleanDisplayText(v){if(typeof v!=='string')return v;if(isSentinel(v))return '';return decodeEntities(fixMojibake(v)).replace(/\s+/g,' ').trim();}
function cleanTextList(v){if(!Array.isArray(v))return v;return v.map(x=>typeof x==='string'?cleanDisplayText(x):x).filter(x=>x!==''&&x!=null);}
// Recorta fecha descriptiva del final del título solo si la pieza ya
// tiene fecha (no se pierde información). General, no por pieza.
function trimDateFromTitle(title,hasDate){
 if(typeof title!=='string'||!hasDate)return title;
 let out=title.trim();
 out=out.replace(/\s+(?:A\.?D\.?|d\.?\s*C\.?|a\.?\s*C\.?|ac|dc|ca\.?|aprox\.?|hacia|por tiwanaku)\s*\.?\s*(?:\d{2})?\s*$/i,'');
 out=out.replace(/[,\s]+\d{3,4}\s+\d{3,4}(?:\s*(?:a\.?\s*C\.?|d\.?\s*C\.?|ac|dc|ca\.?|aprox\.?|hacia))?\s*\.?\s*(?:\d{2})?\s*$/i,'');
 out=out.replace(/[,\s]+\d{3,4}(?:\s*(?:a\.?\s*C\.?|d\.?\s*C\.?|ac|dc|ca\.?|aprox\.?|hacia))\s*\.?\s*(?:\d{2})?\s*$/i,'');
 out=out.replace(/\s+A\.?D\.?\s+\d{3,4}\s+\d{3,4}\b.*$/i,'');
 out=out.replace(/[,\s]+\d{3,4}\s+\d{3,4}\s*(?:a\.?\s*C\.?|d\.?\s*C\.?|ac|dc)?\s*$/i,'');
 out=out.replace(/[,\s]+\d{3,4}\s+\d{3,4}\s*$/,'');
 out=out.replace(/[,\s]+(?:aprox\.?|ca\.?|hacia)\s*\.?\s*(?:\d{2})?\s*$/i,'');
 out=out.replace(/\s+\d{2}$/,'').replace(/[,.\s]+$/,'').trim();
 return out||title;
}
function isPhraseType(v){return typeof v==='string'&&(v.length>60||(v.trim().endsWith('.')&&v.trim().split(/\s+/).length>6));}
module.exports={isSentinel,decodeEntities,fixMojibake,cleanDisplayText,cleanTextList,trimDateFromTitle,isPhraseType};
