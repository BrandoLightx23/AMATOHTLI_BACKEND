# Enriquecimiento con APIs de museos — Cleveland y Met (2026-12-14)

## Qué se hizo

- **Cleveland Museum of Art Open Access API (CC0)** y **Metropolitan Museum
  of Art Collection API (CC0)** se consultan offline, nunca desde el front
  ni en cada request.
- `scripts/enrich-museum-apis.js` descarga/cachea y verifica respuestas en
  `data/museum-api-cache/` para las claves curadas en
  `lib/museum-enrichment-data.json` (matches manuales confirmados con
  evidencia; el script nunca inventa un match).
- `lib/museum-enrichment.js` aplica el overlay al leer. Ranking de fuentes:
  **correcciones curadas (`lib/corrections.js`) > API del museo dueño >
  Wikidata/Commons en BD**. Una resincronización Commons no revierte el
  enriquecimiento y `sync-commons.js` no duplica las piezas importadas.
- De las 38 piezas Cleveland de la auditoría Byte, **4 ya existían sin número de inventario** (1944.319, 1965.550, 2012.33, 2015.12) y se enriquecen en su fila; las **34 net-new reales** se sirven
  como colección amplia `cleveland-museum-of-art`
  («Arte precolombino en el Museo de Arte de Cleveland»), sin forzarlas en
  Cleveland Maya ni Metalurgia. Metadatos desde la API del museo; título y
  descripción en español son traducción curada, no fuente de metadatos.
- Coordenadas: ninguna API da lat/lon. Las importadas llevan centroide de
  región con `ubicacionPrecision: "region"`; las derivadas de país llevan
  `"pais"`. Nunca se finge un sitio exacto. `lugarHallazgo` solo viene de
  `find_spot` de Cleveland cuando existe.

## Campos nuevos en la API (aditivos)

`fechaInicio`, `fechaFin`, `fechaMuseo`, `culturaMuseo`, `lugarHallazgo`,
`descripcionMuseo`, `procedencia`, `citas`, `wikidataQid`, `imagenMuseo`,
`imagenesAlternas`, `licenciaMuseo`, `fuenteMetadatos`, `claveMuseo`,
`ubicacionPrecision`. Los campos existentes (`fecha`, `estilo_cultura`,
`lugar_origen`, `material_tecnica`, `dimensiones`, `creditos`,
`numero_inventario`, `url_objeto`) se fortalecen con el valor del museo.

## Regenerar

```bash
node scripts/enrich-museum-apis.js            # usa caché si existe
node scripts/enrich-museum-apis.js --refresh  # vuelve a consultar APIs
```

Respeta límites: Cleveland ~4 req/s con User-Agent descriptivo; Met muy por
debajo de 80 req/s. Búsqueda Met solo en `/v1.1/search`.

## Materializar en BD (opcional)

```bash
node scripts/migrate-museum-enrichment-2026-12-14.js
```

Idempotente, con respaldo en `objetos_respaldo_museum_enrichment_20261214`.
Después hay que poner `MUSEUM_IMPORTS_IN_DB=1` en Render para que las 34
piezas dejen de servirse como filas virtuales y no se dupliquen. Las
traducciones ES/EN de las importadas quedan en `objeto_traducciones`; el
resto del catálogo sigue el pipeline `scripts/translate-objects.js`
(LibreTranslate local) cuando cambien textos fuente.
