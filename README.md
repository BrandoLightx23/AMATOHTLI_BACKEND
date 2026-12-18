# Museo_Rietberg
Proyecto de difusión de piezas del museo.

## Docker

La imagen usa Node.js LTS (por defecto `node:24-alpine`), instala solo dependencias de producción con `npm ci --omit=dev` y ejecuta la API como usuario no root (`node`). El puerto se configura con `PORT` (por defecto `3000`).

El archivo `.env` no se incluye en la imagen; debe existir en el host con las variables de conexión y servicios que ya usa el proyecto. No subas secretos al repositorio.

### Build y ejecución local

```bash
docker build -t amatohtli-backend .
docker run --rm --name amatohtli-api --env-file .env -p 3000:3000 amatohtli-backend
curl -i http://localhost:3000/api
```

Para cambiar el puerto:

```bash
docker run --rm --env-file .env -e PORT=3100 -p 3100:3100 amatohtli-backend
```

El `HEALTHCHECK` consulta `GET /api` dentro del contenedor. Para revisarlo:

```bash
docker inspect --format='{{json .State.Health}}' amatohtli-api
```

### Docker Compose (desarrollo/QA)

```bash
docker compose up --build -d api
docker compose ps
curl -i http://localhost:3000/api
docker compose logs -f api
docker compose down
```

El servicio `api` carga las variables desde `.env`. Si necesitas PostgreSQL 16 local, el servicio `db` está bajo el perfil `local-db` y usa el volumen persistente `db_data`:

```bash
docker compose --profile local-db up -d db
docker compose --profile local-db ps
docker compose --profile local-db down
```

Para usar esa base local desde Compose, configura en `.env` `DB_HOST=db`, `DB_PORT=5432`, `DB_SSL=false` y las mismas credenciales `DB_NAME`, `DB_USER` y `DB_PASSWORD` del servicio `db`. En el flujo principal `.env` apunta a Supabase/Aiven.

### Scripts CLI

Los scripts de sincronización, migración y traducción siguen incluidos en la imagen y se ejecutan de forma puntual, sin arrancar el servidor HTTP:

```bash
docker compose run --rm api node scripts/sync-commons.js --category "Category:..." --dry-run
docker compose run --rm api node scripts/translate-objects.js --help
```

También puedes usar `npm run <script>` dentro de `docker compose run --rm api ...` para los scripts definidos en `package.json`.
