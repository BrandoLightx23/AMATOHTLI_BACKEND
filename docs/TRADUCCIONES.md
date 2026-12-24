# Traducciones AMATOHTLI: glosario y pipeline

## Decisión vigente (2026-12-24)

Sin Azure por ahora. La ruta principal es **LibreTranslate local** en la PC
de quien corre el pipeline, con el glosario de dominio aplicado. Azure y
DeepL quedan como proveedores **opcionales** ya soportados por el script,
sin registro como requisito; se activan solo si algún día el volumen o la
calidad lo piden.

## Cómo funciona

Tres capas, en este orden:

1. **Vocabulario controlado, nunca MT.** `tipo_objeto` y
   `material_tecnica` se resuelven con `lib/glosario-museo.tsv` (EN↔ES,
   cerámica, metalurgia, lítica, textiles, iconografía, joyería, uso,
   museo, geografía y culturas; los nombres de cultura marcados
   `no-traducir` se conservan). Así *slip* es siempre **engobe** y
   *fired clay* **arcilla cocida**, sin depender del motor.
2. **Prosa con MT + glosario.** Solo `titulo`, `descripcion` y
   `otras_denominaciones` van al proveedor. Con LibreTranslate el glosario
   se aplica como post-corrección terminológica; con Azure como
   diccionario dinámico por petición; con DeepL como glosario subido.
3. **QA.** Lista negra de artefactos (`deslizamiento`, `arcilla de fuego`,
   `arcilla, quema`, `oro martillo`, `figura fija`, `remolques`…): una
   ficha que los contenga **no se guarda** y se reporta. `--qa-sample N`
   retraduce N descripciones en sentido inverso para comparar contra el
   original; divergencias de término = entrada nueva al glosario.

El resto de metadatos (cultura, lugar, fecha, créditos, dimensiones) ya lo
localiza `lib/localize.js` al leer; este pipeline no los toca.

## Uso en la PC (por colección, una pasada)

Requisitos: LibreTranslate local escuchando en `http://127.0.0.1:5000`
(o `LIBRETRANSLATE_URL` en el `.env` local) y las credenciales de BD que ya
usa el backend. Ninguna clave va al repo ni a Render.

```powershell
# 1. Estimar sin gastar ni guardar: caracteres de prosa de la colección
node scripts/translate-prose.js --target es --coleccion cleveland-museum-of-art --dry-run

# 2. Traducir la colección con QA de muestra
node scripts/translate-prose.js --target es --coleccion cleveland-museum-of-art --qa-sample 30
```

- `--coleccion SLUG` (alias `--collection`): una pasada por colección.
- `--target es|en`, `--limit N`, `--dry-run` (solo estima caracteres).
- **Idempotente:** salta `estado='revisada'` y fichas cuyo `source_hash`
  no cambió. Re-correr una colección ya traducida cuesta 0 caracteres;
  solo se retraduce lo que cambió en la fuente.
- Lo aprobado a mano se marca `estado='revisada'` en
  `objeto_traducciones` y el pipeline nunca lo pisa.

El script anterior de Isaac, `scripts/translate-objects.js`, queda como
legado; el flujo nuevo es `scripts/translate-prose.js`.

### Prosa de museo de los overlays (descripcion_museo)

La prosa sustantiva de Cleveland no vive en `objetos`: está en
`lib/museum-enrichment-data.json` (filas de BD enriquecidas y filas
virtuales de la colección `cleveland-museum-of-art`). El pipeline la
recoge del catálogo enriquecido, deduplica textos repetidos por
sha256 y guarda el resultado en `lib/prose-translations.json`, que la
capa de lectura sirve en ES solo si el hash coincide con el texto
actual. Tras la corrida hay que **commitear y pushear ese archivo**
para que Render lo despliegue. `--coleccion` acepta los slugs de la
API, incluido `cleveland-museum-of-art`. Lo revisado a mano se marca
`estado: "revisada"` en ese archivo y el pipeline no lo pisa.

## Proveedores opcionales (no requeridos)

Si en el futuro se quiere MT en la nube, el mismo script acepta:

- `--provider azure` con `AZURE_TRANSLATOR_KEY` y
  `AZURE_TRANSLATOR_REGION` en el `.env` local. El nivel F0 da
  2.000.000 de caracteres/mes gratis; sería prudente si el catálogo
  crece a miles de objetos y se quiere una pasada rápida por colección
  sin depender de la PC. Hoy no hace falta registrarse.
- `--provider deepl` con `DEEPL_API_KEY` (y `DEEPL_GLOSSARY_ID` si se
  sube el glosario; `lib/glossary.js` exporta `deeplGlossaryTsv`).

## Escala: matemática de caracteres

Medido sobre el catálogo actual (1.080 piezas): todos los campos de texto
suman ≈141.000 caracteres en un sentido (≈131 por pieza) y la prosa
pendiente ≈37.000 (≈34 por pieza). Como el vocabulario controlado ya no
viaja al MT, el costo por pieza nueva es solo su prosa.

| Escala | Prosa aprox. | LibreTranslate local | Azure F0 (2M/mes, opcional) |
|---|---:|---|---|
| 1.080 piezas (hoy) | ≈37 mil pendiente | minutos en local | 2 % del mes |
| 5.000 piezas | ≈0,65 millones | una tarde por lotes | 1/3 del mes |
| 10.000 piezas | ≈1,3 millones | varias sesiones | cabe en un mes |
| 15.000 piezas | ≈2 millones | varias sesiones | justo un mes |

Con una pasada por colección y la idempotencia por `source_hash`, el
costo recurrente es solo el de las piezas nuevas o modificadas, no el
del catálogo completo.

## Colecciones futuras: qué es automático y qué requiere pipeline

La normalización vive en la **capa de lectura** (`lib/localize.js` +
`lib/materials.js`), no en la ingesta: una colección nueva que entre por
el archivo de sincronización queda correcta al servirse, sin re-sync ni
migración, siempre que sus términos estén en el diccionario.

**Automático por diccionario (sin pasada de pipeline):**

- `material_tecnica`: se clasifica en `materiales[]` y `tecnicas[]`
  canónicos ES/EN (arcilla + cocción = Cerámica; roca = Piedra;
  AuCu = aleación de oro y cobre), frase de exhibición con separadores
  consistentes y `materialOriginal` cuando cambia. Los filtros de
  `/api/filters` y del front usan el vocabulario canónico.
- `tipo_objeto`, cultura, lugar, fecha, créditos y dimensiones:
  vocabulario controlado localizado al leer.

**Requiere pasada del pipeline de prosa por colección**
(`scripts/translate-prose.js --coleccion SLUG`, ver arriba):

- `titulo`, `descripcion` y `otras_denominaciones`: es prosa, va a MT
  con glosario y QA. Sin la pasada, se sirven en el idioma de origen
  salvo vocabulario genérico de título que cubre el diccionario.

**Términos desconocidos:** un material fuera del diccionario pasa tal
cual (no se inventa equivalencia), se registra en log una vez por
término y aparece en `materialesDesconocidos` de `/api/filters`.
Al añadirlo a `lib/materials.js` y `lib/glosario-museo.tsv`, todas las
piezas con ese término quedan normalizadas en la siguiente lectura.

## Pendiente: prosa en inglés, a cargo de Isaac (2026-12-24)

Brando no tiene LibreTranslate en su PC y decidió dejar esta pasada a
Isaac, que hizo las traducciones la primera vez. Estado medido con
dry-run el 2026-12-24: **72 piezas, 69 textos únicos, 32,835 caracteres**
de prosa de museo (overlay `descripcion_museo`, sobre todo Cleveland)
servida en inglés en modo ES. El pipeline ya la recoge: antes solo veía
filas de BD y reportaba 0 por traducir.

Pasos para Isaac, con LibreTranslate local encendido:

```powershell
git pull
node scripts/translate-prose.js --target es --dry-run
node scripts/translate-prose.js --target es --qa-sample 10
git add lib/prose-translations.json
git commit -m "traducciones: prosa de museo en espanol"
git push
```

El commit/push de `lib/prose-translations.json` es necesario: sin eso las
traducciones quedan solo en la PC que corrió el pipeline y Render no las
despliega. La capa de lectura sirve la traducción solo si el hash coincide
con el texto actual; `estado: "revisada"` es intocable y la lista negra de
artefactos bloquea guardar fichas con errores conocidos.
