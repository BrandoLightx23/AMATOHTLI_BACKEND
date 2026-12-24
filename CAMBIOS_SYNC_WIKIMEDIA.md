# Cambios de sincronización Wikimedia Commons + Wikidata (PostgreSQL)

Documentación del proceso realizado para pasar de la base anterior a una nueva base de datos PostgreSQL (Supabase) que funciona como caché persistente alimentada desde la API de Wikimedia Commons y Wikidata.

---

## 1. Nueva base de datos en Supabase (PostgreSQL) como caché de Wikimedia
- Se creó un **nuevo proyecto limpio en Supabase (PostgreSQL)** para pruebas e ingesta, separado de la base de datos de producción existente (y reemplazando el flujo anterior basado en MySQL/MariaDB y MySQL Workbench).
- La estructura base de `objetos` se puede crear desde `museo_rietberg_pg.sql`; el volcado estático solo se inserta cuando `objetos` está vacía, sin reemplazar filas existentes.
- El esquema funciona como **caché persistente**: los scripts ingieren y actualizan las piezas bajo demanda, mientras que la API de Express y el frontend leen exclusivamente desde PostgreSQL sin consultar a Wikimedia en vivo durante la navegación.

---

## 2. Creación de los scripts de migración y sincronización
- **`backend/scripts/migrate-colecciones.sql` y `backend/scripts/migrate-colecciones.js`**:
  - Crean la tabla `colecciones` (`nombre`, `categoria_commons`, `slug`, `created_at`, `updated_at`) para soportar múltiples colecciones.
  - Agregan a `objetos` las columnas de Wikimedia/Wikidata (`coleccion_id`, `commons_title`, `commons_pageid`, `thumb_url`, `image_width`, `image_height`, `mime`, `lat`, `lon`).
  - Ejecutan cambios aditivos dentro de una transacción, validan duplicados antes de crear índices y cambian la unicidad global de inventario por unicidad `(coleccion_id, numero_inventario)`, para permitir el mismo número en colecciones distintas sin borrar filas.
- **`backend/scripts/sync-commons.js`**:
  - Nuevo script CLI que lista archivos de una categoría de Wikimedia Commons (`list=categorymembers`, `cmlimit=max`), consulta detalles en lotes de 50 (`prop=imageinfo|revisions`, `iiurlwidth=800`), respeta límites de la API (`User-Agent`, `maxlag=5`, pausas y reintentos ante `429`) e inserta o actualiza cada pieza de forma transaccional.
  - Antes de insertar, reutiliza una fila heredada con el mismo inventario dentro de la colección; si el título Commons y el inventario señalan filas distintas, informa el conflicto sin fusionarlas ni borrarlas.
  - Informa conteos separados de insertadas, actualizadas, sin cambios y fallidas; cualquier fallo por pieza da código de salida distinto de cero.
  - El `UPDATE` usa parámetros contiguos e independientes de los del `INSERT`; el `commons_pageid` nullable (`$4`) lleva cast explícito a `integer` para que PostgreSQL resuelva su tipo. Una prueba de regresión cubre el caso `pageid: null` y verifica la correspondencia de los parámetros.
  - La sincronización en vivo contra Supabase no se ejecutó; la validación del arreglo se hizo con pruebas locales.
  - Los nuevos registros marcan `estilo_cultura_source` y `lugar_origen_source` como `wikidata`. Los valores preexistentes se clasifican como `legacy` mediante las columnas aditivas de la migración y el sync no los sobrescribe. Si una fila está marcada `wikidata`, sus valores se refrescan desde la fuente y pueden limpiarse cuando Wikidata ya no aporta ese dato.
  - Incluye soporte de `--dry-run` y `--limit N` para pruebas antes de escribir en la base.

---

## 3. Carga automática de `.env` y soporte SSL configurable
**Archivo:** `backend/config/db.js`

- **Problema:** `require('dotenv').config()` solo estaba en `backend/app.js`, por lo que al ejecutar scripts directamente (`node scripts/migrate-colecciones.js`, `node scripts/sync-commons.js`), `process.env.DB_HOST` quedaba `undefined` y `pg` fallaba intentando conectarse a `localhost:5432`.
- **Cambio:**
  - Se carga `backend/.env` explícitamente con `path.resolve(__dirname, '../.env')`.
  - Se respeta `process.env.DB_SSL === 'true'` para activar/desactivar SSL según el entorno (Supabase vs. PostgreSQL local).

---

## 4. Soporte de coordenadas (`lat`, `lon`) en el esquema
**Archivos:** `backend/scripts/migrate-colecciones.js`, `backend/scripts/migrate-colecciones.sql`

- Se añadieron las columnas `lat` y `lon` (`DOUBLE PRECISION`) a la tabla `objetos` mediante `ALTER TABLE objetos ADD COLUMN IF NOT EXISTS`:
  - `lat DOUBLE PRECISION`
  - `lon DOUBLE PRECISION`
- Estas columnas permiten ubicar piezas de cualquier colección directamente en el mapa sin depender exclusivamente de diccionarios de países.

---

## 5. Corrección de subnúmeros de inventario y enriquecimiento desde Wikidata
**Archivo:** `backend/scripts/sync-commons.js`

### 5.1 Parseo completo de `numero_inventario`
- **Problema:** `parseInventory(title)` usaba `/Inv\.Nr\.?-(\d{4}\.\d+)/i`, recortando el tercer segmento (`.1`, `.2`) y provocando colisiones en `uk_inventario` para piezas como `2025.1209.2`, `2025.352.2` y `2025.353.2` (678 guardadas, 3 fallidas).
- **Cambio:** Se actualizó la expresión regular a `/Inv\.Nr\.?-(\d{4}\.\d+(?:\.\d+)*)/i`. Los registros heredados coincidentes se actualizan en su fila actual en vez de intentar insertar una fila duplicada.
- **Resultado:** `681 guardadas/actualizadas, 0 fallidas`.

### 5.2 Enriquecimiento de metadatos en español y coordenadas desde Wikidata
- En `enrichBatch(titles)`, la consulta a Wikimedia Commons solicita `prop=imageinfo|revisions` (`rvprop=content`, `rvslots=main`) para extraer el identificador de Wikidata (`wikidata=Q...`) del wikitext de cada archivo en la misma llamada.
- Se añadió `enrichWithWikidata(items)` usando `https://www.wikidata.org/w/api.php` (`action=wbgetentities`, en lotes de 50, con `languages: 'es|en|de'` y prioridad `es → en → de` en `getLabel`):
  - **`lugar_origen`**: etiquetas de `P1071` (*lugar de creación*).
  - **`lat`, `lon`**: coordenadas `P625` del lugar más específico en `P1071` (prefiriendo entidades que no sean país `Q6256`, con fallback al país si es el único con coordenadas).
  - **`estilo_cultura`**: etiquetas de `P2596` (*cultura*).
  - **`tipo_objeto`**: etiqueta de `P31` (*instancia de*).
  - **`material_tecnica`**: etiquetas de `P186` (*material*) y `P2079` (*método de fabricación*).
  - **`fecha`**: año o rango (`P571` y calificadores `P1319` / `P1326`), formateado con `a. C.` / `d. C.`.
  - **`dimensiones`**: medidas físicas reales del objeto extraídas con `extractDimensions(entity)` desde Wikidata (`P2048` Alto, `P2049` Ancho, `P2043` Largo, `P2386` Diámetro, `P2610` Grosor), en lugar de las dimensiones en píxeles de la fotografía (`image_width × image_height`). Se conservan las unidades conocidas (`cm`, `m`, `mm`) y se omiten las desconocidas; no se etiquetan como centímetros sin conversión.
  - **`url_objeto`**: ficha en el museo (`P973`).
- En filas existentes, Commons/Wikidata solo actualiza sus columnas de origen cuando recibe un valor distinto. No se modifican título curado, autor, créditos, denominaciones, imágenes locales ni la pertenencia a la colección existente. Cultura y lugar se actualizan o limpian solo cuando su procedencia es `wikidata`; la migración conserva el contenido preexistente y lo marca `legacy`.
- `P1319` y `P1326` se consultan antes de la fecha principal de `P571`, para conservar rangos de fecha como rangos. Si solo existe un límite se muestra como “Desde” o “Hasta”.

---

## 6. Auditoría de cultura y lugar de origen
**Archivo:** `backend/scripts/audit-cultures.js`

- Ejecuta una lectura de `objetos` dentro de `BEGIN READ ONLY`, obtiene los QID enlazados en el wikitext de Commons y compara `estilo_cultura`/`lugar_origen` con las etiquetas actuales de Wikidata (`P2596`/`P1071`).
- No actualiza la base ni requiere aplicar primero la migración de procedencia. Informa únicamente discrepancias o casos sin enlace/fuente; cada hallazgo incluye ID, inventario, título Commons, QID, valores guardados, valores fuente y estado.
- Reutiliza el tamaño de lote, los reintentos y el manejo de rate limits de las consultas Wikimedia/Wikidata existentes.
- Ejecutar con `npm run audit-cultures`; muestra hasta 20 ejemplos. Añade `-- --all` para imprimir todos los hallazgos. No se corrigen datos automáticamente.
- Para revisar solo una cultura guardada en la BD, usa `npm run audit-cultures -- --culture Calima`; esta opción añade un filtro al `SELECT` dentro de la misma transacción de solo lectura.
- También marca contradicciones cruzadas con reglas conservadoras de cultura exacta y país explícito. Por ahora incluye `Calima` → Colombia; solo compara cuando hay exactamente una cultura fuente conocida y un país fuente reconocido. No infiere conflictos en casos con varias culturas o regiones ambiguas.

La migración aditiva añade `estilo_cultura_source` y `lugar_origen_source`, con valor `legacy` para las filas existentes. Las nuevas filas importadas quedan bajo gestión de Wikidata (`wikidata`). Revisar los hallazgos de la auditoría antes de aplicar migraciones o correcciones.

**Snapshots de solo lectura (2026-11-26):** la comparación inicial por campo revisó 681 objetos; 134 tenían al menos un campo sin fuente Wikidata (`culture_source_absent`: 116; `origin_source_absent`: 38; hay solapamiento). No detectó discrepancias por campo ni faltantes de vínculo/QID. La auditoría focalizada `--culture Calima` revisó 9 objetos y encontró 4 contradicciones cruzadas: cultura fuente `Cultura Calima` con `P1071` México (3 objetos) o Perú (1). Ejemplo: objeto `277`, inventario `2025.418`, QID `Q140161434`, valores guardado/fuente `Cultura Calima` + `México`. No se aplicaron migraciones ni se modificaron filas.

---

## 7. Títulos legibles y asignación geográfica
**Archivos:** `backend/scripts/sync-commons.js`, `backend/lib/geography.js`, `backend/views/api-view.js`

- `cleanTitle` elimina los prefijos repetidos de Museum Rietberg, números de inventario, extensión y separadores del nombre Commons; por ejemplo, `Museum-Rietberg-Zürich-Inv.Nr.-2025.292-Figürchen.jpg` se convierte en `Figürchen`.
- En filas existentes, el sync solo corrige el título si coincide exactamente con el resultado del limpiador de versiones anteriores. Los títulos curados permanecen intactos.
- La asignación de país usa nombres explícitos, alias regionales de palabras completas y etiquetas culturales exactas normalizadas; `Calima` se asigna a Colombia y una ubicación que ya nombra un país tiene prioridad sobre la cultura.

## 8. Uso de coordenadas y thumbnails en la API
**Archivo:** `backend/views/api-view.js`

- Las consultas de `objetos` ahora seleccionan también `thumb_url`, `lat` y `lon`.
- `mapRowToObject`:
  - Usa `[Number(f.lon), Number(f.lat)]` para `coordinates` cuando existen `lat` y `lon` en la BD, manteniendo `getCoordinatesForRegion` como respaldo.
  - Usa `f.thumbnail_local || f.thumb_url || null` para `thumbnail`.
- `getCountryFromRegion` y `getCoordinatesForRegion`:
  - Cuando una pieza no tiene `lugar_origen` ni `estilo_cultura` reconocibles, devuelve `"Desconocido"` y `coordinates: null` en lugar de asignarla por defecto a `"Peru"`.

---

## 9. Comandos útiles (desde `backend/`)

```powershell
# 1. Aplicar o verificar migración de esquema (colecciones + lat/lon)
node scripts/migrate-colecciones.js

# 2. Probar sincronización sin escribir en la BD
node scripts/sync-commons.js --category "Category:Anne-Marie und Caspar Reinhart Collection at Museum Rietberg, Zürich" --dry-run --limit 20

# 3. Sincronizar toda la colección hacia PostgreSQL
node scripts/sync-commons.js --category "Category:Anne-Marie und Caspar Reinhart Collection at Museum Rietberg, Zürich"

# Auditoría de cultura/lugar: solo lectura; no aplica migraciones ni corrige filas
npm run audit-cultures
npm run audit-cultures -- --culture Calima
```

---

## 10. Mejora de datos y búsqueda (2026-12-14)

> Nota para el equipo: esta sección documenta en detalle todo lo que
> cambió en el backend el 2026-12-14, por qué se hizo como capas de lectura
> (overlays) en vez de `UPDATE`s directos, y cómo trabajar con esas capas sin
> romperlas. Si solo necesitas el resumen: el catálogo pasó de 1,064 piezas /
> 7 colecciones a **1,080 / 9**, con datos de museo verificados, precisión de
> ubicación honesta, duplicados fusionados y búsqueda por metadatos. Ninguna
> fila se borró de la base de datos.

### 10.1 Contexto: punto de partida, auditoría Byte y estado final

El día empezó con una pregunta: el equipo Byte (Byters) había construido su
propia versión de AMATOHTLI sobre nuestro prototipo, con datos corregidos en
algunos puntos. ¿Convenía importar sus colecciones? Antes de importar nada se
auditó el traslape entre ambos catálogos (solo lectura):

| Catálogo | Fuente | Piezas |
|---|---|---:|
| Nuestro | API viva `GET /api/objects?idioma=es` | 1,064 |
| Byte | `catalog-snapshot.json` de su repo, commit `9b1572f` | 752 |

Cruce por museo + número de inventario normalizado (respaldo: título Commons):

| Resultado | Piezas |
|---|---:|
| Traslape exacto | 699 (Rietberg 681/681, Birmingham 12/12, Cleveland solo 6) |
| Solo Byte (neto nuevo) | 53 (38 Cleveland + 15 Museo Chileno) |
| Solo nosotros | 365 (Met 255, LACMA 33, Bern 9, Cleveland 68) |

La sorpresa fue Cleveland: Byte lo tomó de la API del museo (44 piezas,
selección amplia precolombina) y nosotros de dos categorías de Commons (Maya +
Metalurgia, 74); apenas coinciden 6. Es decir, importar «las colecciones de
Byte» en bloque habría duplicado 699 piezas. La decisión fue importar solo lo
neto nuevo y las correcciones verificadas, en este orden: correcciones →
APIs de museo → descripciones → ubicaciones/culturas → duplicados → museos
manuales → búsqueda. Cada paso se verificó en vivo contra Render antes de
seguir con el siguiente.

Evolución del conteo durante el día:

| Paso | Total | Colecciones |
|---|---:|---:|
| Inicio | 1,064 | 7 |
| Correcciones (Kuba excluida) | 1,063 | 7 |
| APIs Cleveland/Met (+34 Cleveland) | 1,097 | 8 |
| Descripciones, ubicaciones, culturas | 1,097 | 8 |
| Duplicados fusionados/excluidos/divididos | 1,073 | 8 |
| Museos manuales (+5 Chileno) | 1,078 | 9 |
| Cotejo visual Chileno (+2) | **1,080** | **9** |

Estado final por colección:

| Colección | Id | Piezas |
|---|---:|---:|
| Museum Rietberg | 1 | 680 |
| Metropolitan Museum of Art | 25 | 251 |
| Cleveland amplia (`cleveland-museum-of-art`) | 44 | 34 |
| LACMA | 24 | 33 |
| Cleveland Maya | 13 | 29 |
| Cleveland Metalurgia | 23 | 25 |
| Birmingham Museum of Art | 12 | 12 |
| Historisches Museum Bern | 43 | 9 |
| Museo Chileno de Arte Precolombino | 45 | 7 |
| **Total** | | **1,080** |

Las colecciones 44 y 45 son nuevas del 2026-12-14 y hoy viven como filas
virtuales en código (ver 10.2 y 10.4/10.8), no como filas en `objetos`.

### 10.2 Arquitectura: capas overlay al leer

#### Por qué no `UPDATE` directo en la BD

El catálogo se resincroniza desde Wikimedia Commons/Wikidata
(`scripts/sync-commons.js`) y el upsert pisa campos como `fecha` con el valor
de Wikidata. Un `UPDATE` directo se perdería en la siguiente sincronización.
Peor: algunos errores vienen de Wikidata mismo. Ejemplo real: las piezas
Valdivia 2025.614/616 decían «2300 a. C. – 2000 d. C.» porque Wikidata trae
`P1326=+2000` (error de era); corregir solo la BD no servía, la resincronización
lo revertía.

La solución: **capas de lectura (overlays) en `lib/`** que se aplican al servir
la API, en `withCatalog()` de `views/api-view.js`. La BD queda como caché
Commons/Wikidata; el conocimiento verificado vive en código, versionado y con
fuente citada por entrada. Ventajas: reversible (quitar la entrada restaura el
dato de BD), auditable en git, y el sync de Commons respeta las capas (no
reinserta excluidas ni pisa campos curados; ver 10.10).

#### Orden de aplicación y ranking de fuentes

En `withCatalog(rows, idioma, virtualCollectionId)` (`views/api-view.js`):

```js
const enriched = applyCorrections(
  applyLocations(
    applyManualMuseums(
      applyMuseumEnrichment(rows))));
const virtuales = [...virtualRows(idioma), ...manualVirtualRows(idioma)]
  .filter(/* por colección si se pidió */);
const catalog = [...enriched, ...applyCorrections(applyLocations(virtuales))];
return applyDuplicates(catalog, idioma);
```

Ranking de fuentes por campo factual (la última capa aplicada gana):

1. **Correcciones curadas** (`lib/corrections.js`) — máxima autoridad.
2. **Ficha oficial del museo dueño**: API de Cleveland/Met
   (`lib/museum-enrichment.js`) o curaduría manual desde la página oficial
   (`lib/manual-museums.js`, se aplica después de la API y gana sobre ella).
3. **Wikidata/Commons** en la BD — la base.

`lib/locations.js` ajusta coordenadas/precisión entre la fuente del museo y
las correcciones. `lib/duplicates.js` va al final porque fusiona filas ya
enriquecidas (las segundas fotos solo se revelaron tras identificarlas contra
las APIs). `lib/cultures.js` y `lib/descriptions.js` no son capas de filas:
normalizan al mapear la respuesta en `mapRowToObject()`.

#### Filas virtuales (importaciones sin fila en BD)

Las 34 piezas Cleveland importadas y las 7 del Museo Chileno no están en
`objetos`: viven en `lib/museum-enrichment-data.json` (`imports`) y
`lib/manual-museums-data.json` (`imports`), y `virtualRows()` /
`manualVirtualRows()` las inyectan al catálogo publicado con título y
descripción ES/EN. Por eso `/colecciones` suma las colecciones virtuales 44 y
45 aparte de la SQL, y aplica `COLLECTION_COUNT_DELTAS` de duplicados.

#### Materialización en BD (opcional, no corrida)

Existen scripts idempotentes con respaldo para bajar las capas a la BD, pero
**no se han corrido** y no hacen falta para que lo publicado sea correcto:

- `scripts/migrate-correcciones-2026-12-14.js` (+ `.sql`): crea tabla de
  respaldo `objetos_respaldo_correcciones_20261214` y columna `excluido`.
- `scripts/migrate-museum-enrichment-2026-12-14.js` (+ `.sql`): materializa
  el enriquecimiento y las 34 importadas. **Advertencia:** después de correrlo
  hay que poner `MUSEUM_IMPORTS_IN_DB=1` en Render, o las 34 piezas aparecerán
  duplicadas (fila en BD + fila virtual). Lo mismo aplica a
  `MANUAL_IMPORTS_IN_DB=1` para las importadas manuales si algún día se
  materializan.

Si corres alguno, coordínalo con el equipo y actualiza esta sección.

### 10.3 Correcciones verificadas — `lib/corrections.js` (`b1e5d3f`)

Clave de emparejamiento: `numero_inventario` (todas son Rietberg `2025.*`).
Cada entrada del objeto `CORRECTIONS` cita su fuente en el campo `fuente`.
`applyCorrections(rows)` excluye las marcadas `excluido: true` y pisa `fecha`
y/o `estilo_cultura`. El sync consulta `correctionFor()` para no reinsertar
excluidas ni pisar campos curados.

Qué se corrigió (verificado contra ficha del museo/Wikidata, 37 QID):

- **Valdivia 2025.614/616**: «2300 a. C. – 2000 d. C.» → «2300 a. C. –
  2000 a. C.» (ficha Rietberg: *2300–2000 v. Chr.*). El `year` ya no es 2000.
- **Copa Kuba 2025.336 excluida**: es de RD Congo, no precolombina; era la
  única pieza no precolombina en ambos catálogos y aparecía en el mapa en
  África. La fila sigue en BD; solo sale del catálogo publicado y del mapa.
  Reversible quitando la entrada.
- **Casos T-076 de Byte**: 9 aplicados (p. ej. 2025.921/924 fecha 750–1532 y
  cultura Sicán — sinónimo de Lambayeque, se sigue al museo —; 2025.267
  Valdivia; 2025.728 Michoacán; 2025.926/927 1350–1521), 2 no aplicaban
  (Museo Chileno, aún no en catálogo) y 2 rechazados como fecha única
  (2025.1225/1402: el museo da dos dataciones según atribución Paracas/Moche;
  se sirve la etiqueta dual honesta «alrededor de 700 – 200 a. C. /
  100 – 800 d. C.»).
- **26 fechas recuperadas** (`RECOVERED_DATES`): piezas sin fecha en nuestra BD
  con fecha en la ficha del museo (`Datierung`). Se aplicó la etiqueta del
  museo tal cual; sin inventar rangos (2025.618 quedó «alrededor de 3000 a. C.»,
  sin fabricar un −3200/−2800). Piezas sin fecha: 99 → 72 en ese momento.
- **Chimú 2025.424 no se tocó**: ambos catálogos dicen 100–1470; el
  «900–1470» recordado no estaba en el snapshot de Byte. No aplicar a ciegas.

### 10.4 APIs de museos: Cleveland y Met — `lib/museum-enrichment.js` (`f4b75b7`, `1ca1c4c`)

Primero se investigó qué museos tienen API oficial. Dato clave: **Rietberg no
tiene API pública** y no la usamos; se alimenta de la categoría de Commons +
Wikidata, que es la vía máquina-legible sancionada también para ellos.

| Museo | API oficial | Licencia | Clave usada |
|---|---|---|---|
| Cleveland Museum of Art | `openaccess-api.clevelandart.org/api/artworks/{accession}` | CC0 | Número de acceso |
| Metropolitan Museum of Art | `collectionapi.metmuseum.org/public/collection/v1/objects/{objectID}` (búsqueda en `/v1.1/search`; `/v1/search` fue retirado) | CC0 | objectID en `url_objeto` (241/255) |
| LACMA, Birmingham, Museo Chileno | Sin API pública | Restrictiva | Manual (10.8) |
| Bern | Sin API ni buscador de objetos | — | Nada público (10.10) |

El enriquecimiento es **offline**: `scripts/enrich-museum-apis.js` descarga y
cachea respuestas, genera `lib/museum-enrichment-data.json` (321 entradas de
`enrichment` por `id` de fila + 34 `imports`) y un diff por campo. La API
nunca llama a los museos en vivo. `applyMuseumEnrichment(rows)` pisa los
campos de fila (`numero_inventario`, `fecha`, `estilo_cultura`, `lugar_origen`,
`tipo_objeto`, `material_tecnica`, `dimensiones`, `creditos`, `url_objeto`)
con los del museo dueño y adjunta el registro completo como
`museum_enrichment`, del que `mapRowToObject()` expone los campos aditivos.

Resultados:

- **Cleveland**: 73/74 existentes enriquecidas. Las 41 sin inventario se
  identificaron una a una contra la API (40 confirmadas visual/textualmente;
  id2830 era una foto con dos figurines, ver 10.7). De las 38 «neto nuevo» de
  Byte, 4 ya existían sin inventario (1944.319, 1965.550, 2012.33, 2015.12) y
  se enriquecieron en su fila; las **34 restantes** entraron como colección
  amplia nueva id 44, sin forzarlas en Maya/Metalurgia (hay taínas, chimúes,
  olmecas…). Faltantes en las 74 antes→después: fecha 7→0, cultura 9→1,
  dimensiones 45→1, créditos 74→1, inventario 41→1, lugar 21→0.
  Ejemplos: espátula ritual taína **1995.244** (900–1492 d. C., crédito
  Mahony, Q79978028, precisión `region`); estela maya de El Perú-Waka'
  **1967.29** (692 d. C., Wade Fund, Q60781036).
- **Met**: 248/255 enriquecidas (240 por objectID directo + 8 confirmadas por
  búsqueda exacta de accession). Sin enriquecer, honestamente: 6 sin match
  confirmado y 1 objectID inválido (312686, 404 del propio Met).
  Faltantes antes→después: fecha 10→5, cultura 5→2, dimensiones 12→6,
  créditos 255→7, inventario 211→7, lugar 252→5.
- Diff total: 1,884 cambios de campo; 369 conflictos de fecha/cultura se
  resolvieron a favor del museo dueño, con el overlay curado ganando encima
  (Valdivia y exclusión Kuba re-verificados en vivo).

Campos nuevos que expone la API (aditivos, compatibles hacia atrás; salen de
`museum_enrichment` en `mapRowToObject()`):

| Campo | Qué es |
|---|---|
| `fechaInicio` / `fechaFin` | Rango numérico de fecha del museo (negativo = a. C.) |
| `fechaMuseo` | Etiqueta de fecha tal como la publica el museo |
| `culturaMuseo` | Cultura según el museo, sin canonicalizar |
| `lugarHallazgo` | Solo si el museo publica `find_spot` real; nunca derivado |
| `descripcionMuseo` | Prosa del museo (solo Cleveland la da) |
| `procedencia` / `citas` | Provenance y bibliografía (Cleveland) |
| `wikidataQid` | QID cuando el museo lo enlaza |
| `imagenMuseo` / `imagenesAlternas` | Imagen del museo y fotos alternas |
| `licenciaMuseo` / `fuenteMetadatos` | Licencia y fuente de los metadatos |
| `claveMuseo` | Clave estable en el museo (acceso/código) |
| `ubicacionPrecision` | `registrada` / `region` / `pais` / `null` (10.6) |
| `culturaOriginal` | Cultura antes de canonicalizar, si cambió (10.6) |
| `commonsPageUrl` | URL real de la página en Commons, o `null` |

**Lo que ninguna API da: lat/lon.** Aportan mejor texto de lugar y QID para
geocodificar con precisión honesta, pero no sitios exactos. El Met tampoco da
descripción ni procedencia; no se inventaron.

### 10.5 Descripciones — `lib/descriptions.js` (`fe92dac`)

Problema (captura de revisión, Rietberg 2025.1172): la ficha mostraba un párrafo
«Cultura: … Material: … Dimensiones: … Inventario: …» y debajo la tabla de
metadatos repetía lo mismo. Causa raíz: la API **generaba** `descripcion`
concatenando campos en `views/api-view.js`, para las 1,097 piezas de entonces;
y `descripcionCompleta` (texto de Commons/cita del museo) también era en su
mayoría redundante: etiqueta de colección, lista «Cultura; Tipo; Material»,
ficha técnica de LACMA o cita tombstone de Cleveland/Met.

Regla aplicada (`normalizeDescription` + `pickDescription`): se sirve solo la
prosa que aporta información adicional. Lo redundante se sirve como `null`
para que la ficha muestre solo metadatos ordenados. En textos mixtos se recorta
el prefijo redundante (URL, etiqueta de colección) y se conserva la prosa.
`descripcion` y `descripcionCompleta` sirven el mismo texto sustantivo o
`null`; si el texto de Commons es redundante pero el museo da prosa
(`descripcionMuseo`, Cleveland), se sirve esa. Nunca dos descripciones a la vez.

Resultado ES (EN casi idéntico): **105 piezas con descripción sustantiva, 992
solo metadatos**. Por colección con descripción: Birmingham 12/12, Cleveland
Maya 41/47, Cleveland Metalurgia 17/27, Cleveland amplia 31/34, Met 4/255,
Rietberg 0/680, LACMA 0/33, Bern 0/9. Es al leer, sin tocar BD ni traducciones,
así que sobrevive a la resincronización. Ojo: el buscador ya no puede apoyarse
en ese texto plantilla; por eso se reescribió indexando metadatos (10.9).

### 10.6 Ubicaciones y culturas — `lib/locations.js`, `lib/cultures.js` (`2626325`, `f252a79`)

#### Culturas: 161 → 125 valores canónicos

El filtro de culturas estaba fragmentado por variantes del mismo valor:
prefijo «Cultura X» (331 piezas), acentos (Chavin/Chavín), plurales
(Taironas), orden invertido (Tolita-Tumaco) y formas en inglés de Met/Cleveland
(Aztec, Olmec, Mixtec) frente a las españolas de Rietberg.
`normalizeCulture()` en `lib/cultures.js` produce la forma canónica en español:
quita marcadores «(?)», retira prefijos «Cultura (de|del) X» / «Pueblo X»,
aplica la tabla `ALIASES` (clave sin acentos ni mayúsculas) y canonicaliza
compuestos por segmento («Cultura Chancay, Cultura Chimú» → «Chancay, Chimú»;
alternativas «X Or Y» → «X o Y»). ES y EN comparten el canónico ES, como antes
(la cultura nunca se tradujo); el valor original queda expuesto como
`culturaOriginal` cuando difiere. Facetas del filtro: 160 → 124.

Ejemplos de fusión: Maya 104, Michoacán 70, Teotihuacán 40, Mezcala 39,
Mexica 23 (absorbe Aztecas/Aztec), Chimú 22, Mixteca 21, Olmeca 19, Wari 9
(absorbe Huari), Chavín 8, Nazca 7 (absorbe Nasca).

Conservados distintos, con razón (no «arreglar» sin discutirlo):

- **Sicán ≠ Lambayeque**: misma cultura histórica, pero el overlay curado
  eligió «Cultura Sicán» para 2025.921/924 y `culturaMuseo` trae «Lambayeque
  (Sicán) people». Cada familia se unifica por separado; fusionarlas pisaría
  la curaduría.
- **Michoacán ≠ Purépecha**: «Provincia De Michoacán» es geografía, no
  atribución cultural; no se convierte en Purépecha. «Los Purépechas» sí es
  atribución → «Purépecha», distinto de Michoacán.
- **Veracruz clásico ≠ Veracruz**: estilo regional propio; «Centro de
  Veracruz» sí se fusiona en Veracruz.
- Guanacaste-Nicoya ≠ Nicoya; Coclé (Parita) ≠ Coclé ≠ Parita; estilos
  (International/Initial/Openwork Style) y geográficos/demonímicos (Mexican,
  Colombian, Colima, Guerrero…) se conservan tal cual.

#### Ubicaciones: precisión honesta

Hallazgo incómodo: las 642 piezas con `ubicacionPrecision=registrada` (solo
Rietberg) **no eran sitios precisos**: sus coordenadas son centroides del
`lugar_origen` (Perú ×186, México ×184 a centroide de país; Michoacán,
Guerrero… a centroide de estado). La etiqueta mentía.

`lib/locations.js` hace dos cosas al leer:

1. `classifyPrecision(row)` reclasifica honestamente las coordenadas ya
   registradas según su granularidad real: centroide de país → `pais`,
   de estado/región → `region`, sitio/localidad nombrada (Teotihuacán, Tikal,
   Ciudad de México) → `registrada`. Coordenada única sin texto que la
   respalde → `region`, nunca sitio exacto afirmado.
2. `lib/locations-data.json` (218 entradas por `id`, cada una con `fuente`,
   expuesta como `ubicacionFuente`): geocodifica a **centroide de región**
   piezas cuyo texto de `lugar_origen`/`culturaMuseo` ya nombraba región o
   sitio sin coordenadas finas. Precisión `region`: nunca sitio inventado.

| Precisión | Antes | Después |
|---|---:|---:|
| `registrada` (sitio nombrado real) | 642 | **10** |
| `region` | 34 | **347** |
| `pais` | 372 | **705** |
| Sin ubicación (`null`) | 49 | **35** |

La caída de `registrada` es honestidad, no regresión. Ganancias reales: 177
piezas subieron a centroide de región desde el texto de origen/cultura, y 7
sin ubicación ganaron centroide de país por derivación cultural. Quedan 35 sin
ubicación honestamente, sin texto que lo sustente; no se inventó ningún
hallazgo. Anomalías corregidas con fuente: la estela de El Perú-Waka' 1967.29
ya no figura en Perú sino en Petén, Guatemala («El Perú» es el sitio, no el
país); Chichén Itzá en Yucatán, México; «Teotihuacan, Michoacán» al Estado de
México. El front ya marcaba aproximadas por detectar centroides; ahora el
campo dice la verdad y ambos mapas lo leen (aproximada = `region` o `pais`).

### 10.7 Duplicados y fotos repetidas — `lib/duplicates.js` (`4bcee67`)

Auditoría sobre el catálogo de 1,097: 18 grupos con mismo museo + inventario
(23 filas extra), 0 Commons title repetidos, 0 URL de imagen repetidas, 0 QID
con inventario distinto. Los títulos repetidos («Figura» ×177) son genéricos
con inventarios distintos: piezas distintas, se quedan.

`applyDuplicates(rows, idioma)` resuelve al leer, sin borrar filas:

- **Fusión**: cada grupo museo+inventario queda en una fila principal (la de
  mejor título/metadatos según `primaryScore()`; las fotos genéricas
  «Clevelandart» nunca ganan si hay fila descriptiva). Las fotos de las filas
  absorbidas pasan a `imagenesAlternas` y los ids absorbidos a
  `duplicados_fusionados`. Ej.: 1962.32 única con 4 alternas; metate
  1979.206.482 único con 5. La clave es museo+inventario, no colección:
  Cleveland tiene tres colecciones del mismo museo (`MUSEUM_BY_COLLECTION`).
- **Exclusión**: 2 fotos de sala del Met que no son piezas (id3058 sala de
  oros, id3060 vista general), verificadas en Commons.
- **División**: id2830 era una foto con dos figurines; se dividió en
  1955.374 «Figurín de llama» y 1945.31 «Figurín masculino», con datos de la
  API de Cleveland en `lib/duplicates-data.json`, colección Metalurgia y la
  foto Commons compartida como alterna de ambas. Las piezas divididas solo se
  añaden si la fila fuente venía en el conjunto (evita duplicar en endpoints
  parciales).
- **Conteos**: la SQL de `/colecciones` cuenta filas de BD, así que
  `COLLECTION_COUNT_DELTAS = { 13: -18, 23: -2, 25: -4 }` ajusta Maya
  47→29, Metalurgia 27→25, Met 255→251. Total 1,097 → **1,073**.

Conservado con evidencia: Rietberg 2025.1225/1402 son fragmentos distintos
(foto e inventario distintos). Marcado para decisión: Met 3138 «Celtas Olmec»
es foto de tres celtas sin identificar (candidata a dividir/excluir); id3063
tiene objectID inválido pero pieza válida, se queda sin enriquecimiento.

### 10.8 Museos manuales y Museo Chileno — `lib/manual-museums.js` (`20aad18`, `8c24e45`)

LACMA, Birmingham y Museo Chileno no tienen API pública. Se completaron a mano
desde la **página oficial** de cada museo, emparejando por número de acceso /
código + foto, sin inventar: lo no confirmado quedó tal cual y listado.
`lib/manual-museums-data.json` trae 26 entradas de `enrichment` por `id` y 7
`imports` (Chileno); cada entrada cita `url_objeto` oficial y
`fuente_metadatos`. Ranking: curado > ficha oficial > Wikidata/Commons.

- **LACMA 15/33** emparejadas con ficha exacta en collections.lacma.org
  (acceso, cultura, lugar, fecha, medio, dimensiones, crédito). Inventario con
  dato 9→21, crédito 0→15, URL museo 0→15. Correcciones de fecha desde la
  ficha: espejo mexica 1325–1521, Mirror Back teotihuacano 250–450, pipa de
  Colima 200 a. C.–500 d. C. Sin emparejar 18: celts genéricos y piezas
  ambiguas (tumis, ear rods, shield, staff, tupu) sin acceso distinguible. No
  se usaron endpoints internos no documentados del sitio.
- **Birmingham 11/12** en artsbma.org. Acceso y crédito rescatados en 3:
  urna de **Cosijo** 1965.33 (grafía del museo; nuestro catálogo decía
  Cocijo), kero 1994.28, metate Nicoya 1971.41. Corrección: Cosijo es hacia
  450 d. C., Monte Albán, no 200 a. C. El kero es colonial, siglo XVIII, y
  quedó datado como tal. Sin emparejar: figura femenina de Jalisco.
- **Museo Chileno**: de las 15 candidatas de Byte entraron primero 5 con
  código oficial verificado, como colección nueva id 45, con crédito
  «MCHAP + código» según los términos del museo y fotos Commons CC BY-SA ya
  existentes (no se scrapearon imágenes del museo): jarro pato diaguita
  **MCHAP 1640** (1300–1500), botella chirimoya cupisnique 0007 (900–700 a. C.),
  vaso trípode 0414 cultura **Maya** — no Maya-Ulúa — (600–900), Xipe-Totec
  tolteca 0663 (900–1200) y espejo de antracita chavín 0563 (900–200 a. C.).
  Ubicación honesta: centroide de región donde la ficha da área, sin
  coordenadas donde no hay origen oficial. Ninguna procedencia arqueológica
  asumida (criterio de revisión editorial).
- **Cotejo visual** de las 3 en espera, foto Commons contra imagen oficial:
  quipu **MCHAP 0780** confirmado (mismo óvalo de cordón, abanicos radiales y
  manojo blanco central; Horizonte Inka, 1470–1532 según ficha Colección; la
  página Sala Textil dice 1400–1532 y la discrepancia quedó anotada) y coatí
  chorrera **MCHAP 2077** confirmado (el rótulo en sala de la foto Commons
  dice literalmente su código; grietas de restauración coincidentes).
  Contorsionista capulí «#2111» fuera: sin ficha oficial localizable y fechas
  oficiales capulí en tensión con Commons. Sin código verificable no se importa.
- Fuera con evidencia: chemamüll (foto en plural, candidato oficial s. XIX
  etnográfico), El Vergel y Gorbea (sin código verificable) y 4 fotos de grupo
  que no son objetos únicos.

### 10.9 Búsqueda por metadatos — `lib/search.js` (`617ac2c`)

Al suprimirse las descripciones plantilla (10.5), la búsqueda perdió los
términos que solo vivían en ese texto (cultura, material, inventario). Además
el endpoint `/buscar` solo miraba 5 campos, con la frase completa y sensible a
acentos («cosijo» daba 0; «Peru»/«Perú» devolvían totales distintos).

`lib/search.js` indexa directamente los metadatos del objeto ya mapeado
(`SEARCH_FIELDS`): título, cultura canónica/original/del museo, material,
inventario y `claveMuseo`, colección/museo, país, lugar de origen y hallazgo,
región, fecha y `fechaMuseo`, autor, tipo, otras denominaciones, descripción
sustantiva y del museo, créditos. La fila cruda aporta además título/material
sin traducir. Reglas: insensible a acentos y mayúsculas
(`normalizeSearchText`), consulta tokenizada con **AND** (cada token puede
estar en un campo distinto) y coincidencia por subcadena, para que un
inventario parcial («2025.117») también encuentre. Aplica a Colección, mapa 2D,
mapa 3D y `/buscar`.

Verificado contra el catálogo vivo de 1,080: `chancay` 39, `fibra natural` 72,
`2025.1172` 1, `cosijo` 1 (antes 0), `MCHAP 1640` 1, `teotihuacan` /
`Teotihuacán` 43/43, `Peru` / `Perú` 260/260.

### 10.10 Cómo trabajar con esto (guía para el equipo)

**Añadir una corrección nueva.** Edita `lib/corrections.js`: entrada en
`CORRECTIONS` con clave `numero_inventario`, campos a pisar (`fecha`,
`estilo_cultura` o `excluido: true`) y `fuente` citada (ficha del museo o QID
verificado). Nada de `UPDATE` directo para corregir datos publicados: la
resincronización lo revierte. Si la corrección es de otro museo y el inventario
podría colisionar entre museos, avisa antes: hoy la clave asume inventarios
Rietberg `2025.*` únicos.

**Añadir datos de museo.** Si el museo tiene API (Cleveland/Met), el camino es
`scripts/enrich-museum-apis.js` → regenerar `lib/museum-enrichment-data.json`
revisando el diff por campo. Si es manual (LACMA/Birmingham/Chileno), entrada
en `lib/manual-museums-data.json` con `url_objeto` oficial y
`fuente_metadatos`; solo lo confirmado en la página oficial, con crédito según
términos del museo (MCHAP: «MCHAP + código», fotos Commons con licencia, nunca
scrapear imágenes restringidas).

**Correr el sync de Commons sin resucitar nada.** `scripts/sync-commons.js` ya
consulta las capas antes de insertar/actualizar: salta inventarios excluidos
en `corrections.js`, accesos importados de Cleveland/Chileno
(`isImportedAccession`, `isManualImportedAccession`), títulos Commons
excluidos/divididos (`isExcludedCommonsTitle`) e inventarios de la división
(`isSplitAccession`); una segunda foto del mismo museo (título e inventario en filas distintas
solo si ambas colecciones son del mismo museo y la fila del título no trae
otro inventario) actualiza su fila sin chocar con la principal fusionada;
cualquier otro conflicto título/inventario se rechaza con reversión. Si añades una exclusión/importación nueva a una
capa, verifica que el sync la respete (y añade el chequeo si es un mecanismo
nuevo). Prueba primero con `--dry-run --limit N`.

**Tests.** `npm test` (`node --test`). Cada capa tiene su archivo:
`test/corrections.test.js`, `museum-enrichment`, `descriptions`, `cultures`,
`locations`, `duplicates`, `manual-museums`, `search`. Al tocar una capa,
corre su test y añade caso para el comportamiento nuevo. Suite en verde al 2026-12-24 (120/120) tras cerrar 3.8 y 4.1–4.4 del plan
de seguridad; requiere `npm ci` previo.

**Qué no tocar sin discutirlo:**

- El ranking curado > museo > Wikidata/Commons y el orden en `withCatalog()`.
- Las decisiones editoriales de culturas (Sicán≠Lambayeque,
  Michoacán≠Purépecha, Veracruz clásico) y la precisión honesta: nunca
  afirmar sitio exacto sin fuente, nunca inventar coordenadas, fechas ni
  procedencia arqueológica.
- Los scripts de materialización y las variables `MUSEUM_IMPORTS_IN_DB` /
  `MANUAL_IMPORTS_IN_DB`: correrlos sin poner la variable duplica piezas.
- `COLLECTION_COUNT_DELTAS` en `duplicates.js`: si cambia la fusión, los
  conteos de `/colecciones` deben seguir cuadrando con `/objects`.

**Pendientes conocidos:**

- **Bern (9)**: sin vía pública de emparejamiento; solo correo a la curaduría
  de Américas pidiendo inventario y datos básicos. Sin redactar aún.
- **Fechas y traducciones faltantes**: quedan piezas sin fecha y textos ES/EN
  por completar con el pipeline existente; las descripciones sustantivas del
  museo (Cleveland, EN) merecen traducción ES revisada, sin pisar descripción
  curada.
- **Capulí «#2111»** y demás candidatas chilenas fuera: solo entran con código
  oficial verificable y cotejo.
- **Met 3138 «Celtas Olmec»**: foto de tres celtas sin identificar; decidir
  dividir o excluir. Y 18 LACMA + 1 Birmingham sin emparejar, a la espera de
  una vía de identificación confiable.
- **Materialización en BD** de las capas: opcional, con la advertencia de
  10.2. Lo publicado ya es correcto sin correrla.

### 10.11 Commits del día (backend `main`)

| Commit | Qué |
|---|---|
| `b1e5d3f` | Correcciones verificadas con overlay anti-resync |
| `f4b75b7` + `1ca1c4c` | Enriquecimiento Cleveland/Met + 34 importadas |
| `fe92dac` | Normalización de descripciones |
| `2626325` + `f252a79` | Culturas canónicas y ubicaciones con precisión honesta |
| `4bcee67` | Fusión de duplicados, exclusión de fotos de sala, división id2830 |
| `20aad18` | LACMA/Birmingham manual, Museo Chileno curado |
| `8c24e45` | Quipu y coatí MCHAP tras cotejo visual |
| `617ac2c` | Búsqueda por metadatos sin acentos, tokens AND |
| `982f893` | Registro breve de este día (expandido en esta sección) |


## 11. Cierre del plan de seguridad en código (2026-12-24)

- **Años con signo (QA-01):** `lib/years.js` deriva `year` como entero
  firmado (negativo a. C., punto medio del intervalo) desde el texto
  `fecha` corregido, con `fechaInicio/fechaFin` de museo como respaldo y
  mando en dataciones abiertas/cualificadas. `/desconocidos` queda solo
  con piezas sin fecha interpretable; `/anio/:year` acepta negativos.
- **Consistencia (3.8/4.3):** `coleccion_nombre` localizado en todos los
  endpoints, `idioma` respetado en `/filters` y `/regions`, totales de
  `/colecciones` derivados del catálogo fusionado (sin deltas fijos),
  errores con claves `error` y `message` en transición, puerto estricto.
- **Sync acotado (QA-03):** ver regla de segunda foto arriba; procedencia
  `wikidata`/`commons`/`legacy` coherente en cultura/lugar (refresco y
  limpieza solo de campos gestionados por Wikidata) y `descripcion` solo
  se rellena si está vacía.

### 11.1 Rama de seguridad, ajustes y fusión

- Rama `chore/eliminar-rutas-residuales` puntos **3.1–3.7** del
  plan de seguridad en código + dockerización, evaluada antes de fusionar.
  3.1–3.5 completos (rutas residuales `/api/proxy`, `/api/check-urls` y
  `/api/wiki` eliminadas con pruebas 404; estático y scripts locales fuera;
  validación estricta `lib/params.js` — los 500 conocidos ahora son 400;
  cabeceras/CORS; errores JSON genéricos sin trazas, independientes de
  `NODE_ENV`). 3.6/3.7 parciales al evaluar.
- Ajustes menores previos a la fusión: dependencias huérfanas `cloudinary`
  y `sharp` retiradas; caché TTL 30 s extendida a `/filters`,
  `/objects/anio/:year`, `/regions` y `/colecciones`; `scripts/` fuera de
  la imagen de producción; `engines: node >=24 <25`. `localImage` se
  conserva porque el front lo usa como fallback.
- Puntos restantes **3.8 y 4.1–4.4** terminados y fusionados a `main` vía
  PR #4 (merge `d3fbc86`): consistencia entre endpoints, años negativos
  (4.1/QA-01), sync acotado (4.2/QA-03), menores (4.3) y suite en verde
  (4.4). Paginación obligatoria descartada: rompía el front, que filtra el
  catálogo completo en cliente; el escalado se resuelve con caché TTL,
  rate limit por IP, pooler de Supabase y, si el volumen lo pide,
  paginación opcional compatible + caché HTTP/ETag + compresión.
- Docker: multi-stage `node:24-alpine`, usuario no root, `.env` fuera de
  la imagen (`.dockerignore`), healthcheck a `/api`, compose con Postgres
  local opcional sin puerto expuesto y contraseña obligatoria por entorno.
  **Build no probado**: no hay Docker instalado en el equipo local ni
  daemon en el entorno de trabajo; verificación estática solamente.
- Verificación en equipo local (2026-12-24): `npm ci` limpio,
  **`npm audit`: 0 vulnerabilidades**, suite en verde (158/158 en ese
  momento; 161/161 tras el arreglo del pipeline de prosa).
- Credencial antigua de Cloudinary **desactivada** el 2026-12-24 por la
  persona propietaria de la cuenta (las variables ya habían salido de
  Render el 2026-12-16; el servicio ya no se usa). Correo a la curaduría de Berna **descartado**
  por decisión del equipo el 2026-12-24; las 9 piezas de Berna quedan como están.

### 11.2 Años negativos y fechas en un solo formato

- Contrato firmado: 271 piezas con año negativo, 17 en cero, 60 sin fecha
  interpretable (antes 345 nulas y 0 negativos). Valdivia 2025.614:
  `year=-2150`; `/desconocidos` = 60; `/anio/-400` responde piezas a. C.
- Presentación normalizada a un solo estilo en capa de lectura
  (`normalizeDateDisplay`): ES «circa 750 d. C.», «100 a. C. – 700 d. C.»,
  «siglos I–VIII d. C.»; EN «circa 750 CE», «100 BCE – 700 CE». Era en
  ambos extremos, raya espaciada, «circa» en vez de hacia/ca./c.
  `fechaMuseo` intacta: solo se normaliza la presentación.
- Automático para colecciones futuras: parser (`lib/years.js`) y formato
  viven en capa de lectura; un formato no reconocido queda sin fecha
  honesta y reportable en `/api/objects/desconocidos`, nunca inventado.

### 11.3 Traducciones: auditoría, capa de localización y glosario

- Mecanismo de traducciones localizado: el JSON es `objeto_traducciones.campos`
  (JSONB); su script con LibreTranslate cubría título, descripción, tipo,
  material y denominaciones. Cultura, lugar, fecha, créditos, dimensiones
  y campos de museo de los overlays quedaban fuera: de ahí el inglés en
  modo ES.
- Nueva capa `lib/localize.js` (vocabulario controlado al leer). Fugas
  antes → después: título 288 → 20, material 170 → 0, tipo 147 → 0,
  créditos 348 → 2, fecha de museo 280 → 1.
- Artefactos literales de MT corregidos en diccionario: *slip* = engobe
  (no «deslizamiento»), *fired clay* = arcilla cocida (no «de fuego»),
  *firing* = cocción (no «quema», 138 piezas), colgante (no «remolque»),
  vasija (no «nave»), figura sentada (no «fija»), martillado, repujado.
  La figura de Jaina lee «Arcilla cocida con engobe».
- Glosario de dominio `lib/glosario-museo.tsv` (~263 entradas EN↔ES:
  cerámica, metalurgia, lítica, textiles, iconografía; `no-traducir`
  para tumbaga, metate, quipu…) + `lib/glossary.js` y pipeline
  `scripts/translate-prose.js`. Decisión vigente: **sin Azure por ahora**,
  LibreTranslate local en PC, manual por colección; detalle completo en
  `docs/TRADUCCIONES.md`.
- **Prosa pendiente, a cargo de la persona responsable de traducciones**
  (con LibreTranslate local): 72 piezas, 69 textos
  únicos, 32,835 caracteres de prosa de museo en inglés servida en ES.
  Comandos exactos y paso de commit en `docs/TRADUCCIONES.md`.

### 11.4 Títulos, incertidumbre y calidad de datos

- «Sin título»/«Untitled»: 7 → 0. Las 7 tenían título real en su museo
  (1940.509 «Adorno de frente» / "Forehead Ornament", etc.), recuperadas
  vía overlay curado `RECOVERED_TITLES` en `lib/corrections.js`.
- Marcador «(?)»: 47 objetos, incertidumbre real de la ficha del museo.
  Se expresa en palabras sin perder la duda: «Colima (atribución
  incierta)», «posiblemente Bolivia», «(fecha incierta)»,
  «(identificación incierta)». En campos principales: 0.
- Títulos-nombre de archivo: 217 → 0 (WLA, códigos LACMA/BMA, códigos de
  foto Met). Las 6 WLA recuperaron título y metadatos desde la descripción
  de Commons / etiqueta LACMA (p. ej. «Flauta de Nopiloa», 300–500 d. C.,
  M.90.168.46). Una resultó duplicado de otra pieza y se fusionó como
  foto alterna: **el catálogo pasa de 1,080 a 1,079** (9 colecciones).
- Guardas generalizadas en capa de lectura (`lib/text-clean.js` +
  `cleanFilenameTitle`), válidas para colecciones futuras: códigos de
  foto en título 24 → 0, fecha dentro del título recortada solo si la
  pieza ya tiene fecha, centinelas `N/A`/`null`/`s/n` 36 → 0 (contrato
  `null`), entidades `&amp;`/mojibake decodificados 12 → 0, tipo-frase
  de traducción no tapa el tipo del museo.
- Cleveland 1952.233 recuperada desde su API CC0: imagen, cultura Chimú,
  fecha 1185–1275 d. C., material, dimensiones y créditos. Sin imagen: 0.
- Huecos honestos restantes: descripción vacía 989 (Rietberg no la
  publica), créditos faltantes 718, cultura desconocida 124, sin fecha
  54, prosa en inglés 72 piezas (pendiente de traducción, ver 11.3).

### 11.5 Materiales canónicos

- Normalización en backend (fuente de verdad; el front solo exhibe):
  filtro de material de 195 valores sueltos a **77 materiales canónicos
  y 20 técnicas** separadas (`lib/materials.js`): Cerámica 434, Piedra
  192, Fibra natural 76, Concha 70, Oro 59; «AuCu» = «Aleación de oro y
  cobre». Original conservado en `materialOriginal`; la búsqueda sigue
  encontrando variantes («roca», «AuCu»). Colección y mapas 2D/3D filtran
  por el vocabulario canónico.
- Automático para colecciones futuras (capa de lectura); término
  desconocido pasa tal cual y aparece en `materialesDesconocidos` de
  `/api/filters`.
