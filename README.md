# LavaCarTi — Plataforma de lavado de vehículos a domicilio

Servicio de lavado de vehículos a domicilio que conecta a **clientes** (piden y siguen el servicio), **conductores** (recogen, inspeccionan y entregan el vehículo), **lavaderos** (aliados que lavan) y un **administrador** (opera y supervisa desde un panel web). Incluye verificación de identidad, pagos (PSE y Bre-B), reportes de estado del vehículo con evidencia fotográfica y componentes de IA (OCR, visión) que están sujetos a revisión humana y apagados por defecto.

- **Proyecto:** Proyecto Integrador II — Universidad de Caldas · Equipo 5 · Empresa aliada: Credilondon
- Toda la documentación técnica está en [`docs/`](docs/README.md) y se generó leyendo el código (no las especificaciones iniciales).

## Arquitectura

```mermaid
flowchart LR
  APP["App móvil<br/>Expo / React Native"] -->|REST| API["Backend NestJS :3000"]
  DASH["Panel admin<br/>React + Vite"] -->|REST| API
  API --> SB[("Supabase<br/>Postgres · Auth · Storage · Realtime")]
  API --> REDIS[("Redis")]
  API --> OCR["ocr_service :8000"]
  API --> RUNT["runt_service :8001"]
  RUNT --> REDIS
  API --> EXT["Didit · Megapagos · correo · clima"]
  APP -.-> LEGAL["Sitio legal (Vercel)"]
```

Detalle, máquina de estados y secuencias: [`docs/arquitectura.md`](docs/arquitectura.md).

### Componentes y versiones

| Componente | Carpeta | Tecnología (según `package.json` / Dockerfile) |
|---|---|---|
| App móvil (cliente, conductor, lavadero) | [`frontend/`](frontend) | Expo `~58.0`, React Native `0.88`, React `19.3`, Expo Router, TypeScript `~6.0`, Vitest |
| Panel de administración | [`dashboard/`](dashboard) | React `^19.3`, Vite `^8.3`, TypeScript `~6.0`, React Query, Recharts, Mapbox GL, Vitest |
| Backend API | [`backend/`](backend) | NestJS `^12`, TypeScript `^6`, Node 22 (imagen `node:22-alpine`), ESM, Vitest, oxlint |
| Servicio OCR | [`ocr_service/`](ocr_service) | Python 3.11, FastAPI, PaddleOCR `2.9.1` / PaddlePaddle `2.6.2` |
| Servicio RUNT/SIMIT/Policía | [`runt_service/`](runt_service) | Python 3.11, FastAPI, Playwright (Chromium), EasyOCR, Redis |
| Redis | (servicio del Compose) | `redis:7-alpine` |
| Base de datos, Auth, Storage, Realtime | [`supabase/migrations/`](supabase/migrations) | Supabase (PostgreSQL gestionado) |
| Sitio legal | [`legal/`](legal) | Generador estático (`marked 18`) desplegado en Vercel |

## Requisitos previos

| Herramienta | Versión | De dónde sale |
|---|---|---|
| Node.js | **22 o superior** (el Dockerfile usa 22; `backend/scripts/legal-sync.ts` se ejecuta con `node` directamente, lo que exige Node ≥ 22.6, y los scripts de prueba usan `process.loadEnvFile`) | `backend/Dockerfile`, `backend/package.json`. No hay `.nvmrc` ni `engines` en los `package.json` **(por confirmar)** la versión mínima exacta |
| npm | El que trae Node 22 | — |
| Docker y Docker Compose | Compose v2 (`docker compose`) | `docker-compose.yml` (no declara versión) |
| Python | 3.11, **solo si se corre un servicio Python sin Docker** | Dockerfiles de `ocr_service` y `runt_service` |
| Proyecto Supabase | Uno propio, con las migraciones aplicadas | Ver [`docs/modelo-de-datos.md`](docs/modelo-de-datos.md): el esquema base **no** está en el repositorio |
| Expo Go (celular) | SDK 58 | `frontend/package.json`. El equipo documenta que el iPhone no puede usar Expo Go con SDK 58 **(por confirmar)** si sigue vigente |
| Cuentas de terceros | Didit, Megapagos, Mapbox; correo (SendGrid, Resend o SMTP); OpenWeatherMap (opcional) | [`docs/variables-entorno.md`](docs/variables-entorno.md) |

## Instalación y ejecución local

Clonar y entrar:

```bash
git clone <url-del-repositorio>
cd proyecto-lavado-app
```

> Los comandos marcados **[DESARROLLO]** no deben usarse en producción. Para producción ver [`docs/despliegue.md`](docs/despliegue.md).

### 1. Backend (NestJS)

```bash
cd backend
npm install
cp .env.example .env        # completar (ver docs/variables-entorno.md). En Windows: copy .env.example .env
npm run start:dev           # [DESARROLLO] recarga automática, http://localhost:3000
```

Otros scripts reales (`backend/package.json`): `npm run build` (compila a `dist/`), `npm run start:prod` (`node dist/main`, producción), `npm run start:debug`, `npm run format`, `npm run lint`.
El API **no arranca** si faltan `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `BANCARIO_ENCRYPTION_KEY` o las cuatro `MEGAPAGOS_*` (con `NODE_ENV=test` solo se exigen las de Supabase).

### 2. Redis y servicios Python (Docker Compose)

Desde la raíz:

```bash
docker compose up -d redis                 # Redis (puerto 6379, solo en 127.0.0.1)
docker compose up -d --build ocr-service   # OCR (puerto 8000); la primera vez descarga modelos y tarda
docker compose up -d --build runt-service  # RUNT/SIMIT/Policía (puerto 8001); necesita backend/.env
```

`docker compose up -d --build` levanta también el servicio `backend` en contenedor, pero **ese servicio monta `./backend/dist` del equipo** (hay que ejecutar antes `npm run build` en `backend/`) **[DESARROLLO]**. Los servicios Python también montan su código con volúmenes **[DESARROLLO]**. Si se corre el backend con `npm run start:dev`, no levantarlo en el Compose (ambos usarían el puerto 3000).

Sin Docker, el OCR se puede correr con Python (según `ocr_service/README.md`): crear un entorno virtual, `pip install -r requirements.txt` y `uvicorn main:app --host 0.0.0.0 --port 8000`. El `runt_service` necesita Playwright, Xvfb y Redis: usar Docker.

### 3. App móvil (Expo)

```bash
cd frontend
npm install
cp .env.example .env.local          # opcional en desarrollo; ver docs/variables-entorno.md
npx expo start                      # [DESARROLLO] (o npm start); abrir con Expo Go
```

Scripts reales: `npm start`, `npm run android` (`expo run:android`), `npm run ios`, `npm run web`, `npm run lint`, `npm test`. Si `EXPO_PUBLIC_API_URL` queda vacía, la app usa la IP del computador que Expo ya conoce (`http://<IP>:3000`): el celular y el computador deben estar en la misma red.
**`frontend/Dockerfile` (`expo start`) es solo de desarrollo y no genera una app instalable.**

### 4. Panel de administración

```bash
cd dashboard
npm install
cp .env.example .env     # VITE_API_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_MAPBOX_ACCESS_TOKEN
npm run dev              # [DESARROLLO] Vite
npm run build            # tsc -b && vite build -> dashboard/dist (estático, producción)
```

El backend debe tener `DASHBOARD_ORIGIN` con el origen del panel (p. ej. `http://localhost:5173`) para que CORS lo permita.

### 5. Sitio legal

```bash
npm ci --prefix legal/site
npm run build --prefix legal/site     # genera legal/site/dist (lo hace Vercel con vercel.json)
```

Para sincronizar los documentos de `legal/*.md` con la base: `npm run legal:sync` en `backend/` (usa la clave de servicio; ver [`legal/README.md`](legal/README.md); escribe en la base, no correrlo sin coordinar).

## Variables de entorno

Plantillas: [`backend/.env.example`](backend/.env.example), [`frontend/.env.example`](frontend/.env.example), [`dashboard/.env.example`](dashboard/.env.example). El `.env.example` de la raíz **está desactualizado** (habla de Mercado Pago y PayU, que el código no usa). Detalle completo, valores por defecto, secretos y valores seguros para producción en [`docs/variables-entorno.md`](docs/variables-entorno.md).

## Pruebas

| Qué | Dónde | Comando | ¿Servicios reales? |
|---|---|---|---|
| Unitarias del backend | `backend/` | `npm test` | No |
| E2E del backend (con mocks) | `backend/` | `npm run test:e2e` | No |
| Tipos | `backend/`, `frontend/`, `dashboard/` | `npx tsc --noEmit` (`tsc -b` en el panel) | No |
| Lint | las tres carpetas | `npm run lint` | No |
| App y panel | `frontend/`, `dashboard/` | `npm test` | No |
| Integración y RLS contra Supabase | `backend/` | `npm run test:rls`, `test:rls:hu40/44/45`, `test:hu09/13/15/18/19/28/29/33/44/45` | **Sí**: Supabase real (cuentas temporales) y, los `test:hu*`, el backend levantado. Escriben en la base: no correrlos sin coordinar |
| Python | `runt_service/` | `pytest` | **(por confirmar)** |

Líneas base medidas y detalle: [`docs/pruebas-y-calidad.md`](docs/pruebas-y-calidad.md).

## Estructura del repositorio

```
proyecto-lavado-app/
├── backend/         API NestJS (src/<modulo>/{domain,application,infrastructure,presentation}); scripts/ con pruebas de integración y legal:sync; test/ e2e
├── frontend/        App móvil Expo (src/app rutas, src/features por dominio, src/core transversal)
├── dashboard/       Panel de administración (React + Vite)
├── ocr_service/     Microservicio OCR de tarjeta de propiedad (FastAPI + PaddleOCR)
├── runt_service/    Microservicio de consultas RUNT / SIMIT / Policía (FastAPI + Playwright + Redis)
├── supabase/        migrations/: 61 migraciones SQL versionadas (sin el esquema base)
├── legal/           Documentos legales en Markdown (fuente única) y site/ (sitio estático)
├── specs/           Especificaciones y registro de cada historia de usuario (HU01 … HU45, HUM3, HUM4)
├── docs/            Documentación técnica, del curso y backlog (ver docs/README.md)
├── infra/           Marcador vacío (docker-compose.yml sin servicios) y una migración suelta
├── openspec/        Cambios y especificaciones del flujo OpenSpec
├── .github/         Solo un README: no hay workflows de CI/CD
├── docker-compose.yml   Redis, OCR, RUNT y backend para desarrollo
└── vercel.json      Despliegue del sitio legal
```

## Documentación

| Documento | Contenido |
|---|---|
| [`docs/README.md`](docs/README.md) | Índice de toda la documentación |
| [`docs/arquitectura.md`](docs/arquitectura.md) | Componentes, máquina de estados, secuencias, roles |
| [`docs/modelo-de-datos.md`](docs/modelo-de-datos.md) | Diccionario de datos, ER, migraciones, buckets |
| [`docs/api.md`](docs/api.md) | Referencia de los 189 endpoints, errores, webhooks, tareas programadas |
| [`docs/variables-entorno.md`](docs/variables-entorno.md) | Variables por componente |
| [`docs/despliegue.md`](docs/despliegue.md) | Despliegue, puertos, healthchecks, backups, lista previa a producción |
| [`docs/pruebas-y-calidad.md`](docs/pruebas-y-calidad.md) | Pruebas, líneas base, CI/CD |
| [`docs/09-onboarding-tecnico.md`](docs/09-onboarding-tecnico.md) | Guía de incorporación (parcialmente anterior; ver nota en `docs/README.md`) |
| [`docs/backlog/product-backlog.md`](docs/backlog/product-backlog.md) | Product Backlog (épicas, HU, MoSCoW) |
| [`legal/README.md`](legal/README.md) | Documentos legales y pendientes antes de publicar |

## Estado del proyecto

**Funciona (hay código y pruebas unitarias en verde):** registro e inicio de sesión (correo y Google) con roles; aceptación versionada de políticas legales; verificación de identidad y licencia (Didit) y consultas RUNT/SIMIT/Policía; registro de vehículos con OCR de tarjeta; catálogo de lavaderos y tipos de lavado; solicitud, edición y cancelación de servicios con cobro de desplazamiento; pagos PSE y Bre-B con Megapagos y conciliación; asignación automática de conductores con ofertas en tiempo real; máquina de estados del servicio; inspección inicial y final con fotos guiadas; reportes de estado inicial y comparativo (modo manual); evidencias de lavado; finalización y liquidación; chat cliente–conductor con aviso legal; PQRS; datos bancarios y nómina; devoluciones; recordatorios predictivos; eliminación y desactivación de cuenta; foto de perfil; panel admin (métricas, servicios, conductores, clientes, lavaderos, PQRS, nómina, devoluciones, monitoreo en vivo).

**Apagado por interruptor (variable de entorno, apagado por defecto):** detector de daños con IA (`DANOS_IA_ACTIVA`), comparador con IA (`COMPARATIVO_IA_ACTIVA` + alcance por cliente), revisión de contenido de foto (`VISION_*`), resumen regulatorio del conductor al cliente (`RESUMEN_REGULATORIO_ACTIVO`, hoy simulado) y foto de perfil obligatoria del conductor (`FOTO_CONDUCTOR_OBLIGATORIA`).

**Falta o está a medias:**

- Sin CI/CD ni endpoint de salud del backend; HTTPS y proxy sin configurar en el repositorio.
- El **esquema base de la base de datos no está versionado** (13 tablas base sin `CREATE TABLE`) y el bucket `identidad` no tiene migración.
- 30 pruebas e2e del backend fallan (la suite unitaria y las de la app/panel pasan).
- Sin datos de prueba (seeders) ni flujos de n8n versionados; no hay Swagger/OpenAPI.
- El panel no compila sin instalar `mapbox-gl` en esta copia.
- Hay un valor por defecto de clave interna escrito en el código (ver `docs/variables-entorno.md`).
- Textos legales: son borradores con campos `[VERIFICAR]` pendientes de revisión de la empresa aliada o de un abogado (`legal/README.md`).
- Estado real de las migraciones marcadas «NO EJECUTADA» y publicación de la app en tiendas: **(por confirmar)**.

## Cómo contribuir

### Ramas

- `main`: rama protegida, solo se actualiza mediante Pull Request revisado.
- `develop`: rama de integración de las funcionalidades en curso.
- `feature/HUxx-nombre-corto`: una rama por historia de usuario del [Product Backlog](docs/backlog/product-backlog.md), por ejemplo `feature/HU45-aviso-chat`.
- `docs/…`: ramas de documentación.

Flujo: `feature/HUxx-*` → PR contra `develop` → `develop` → PR contra `main` cuando el incremento esté validado.

### Commits

[Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/), en español:

```
<tipo>(<alcance opcional>): <descripción breve>

[cuerpo opcional]
```

Tipos principales: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `style`, `ci`. Ejemplo: `feat(auth): agregar login con Google OAuth (HU01)`.

## Cómo se verificó

| Bloque | Cómo |
|---|---|
| Qué es, componentes y versiones | Leído en el código: `package.json` de `backend`, `frontend`, `dashboard`, `legal/site`, `requirements.txt` y Dockerfiles de los servicios Python, `docker-compose.yml` |
| Comandos de instalación y ejecución | Leído en el código: secciones `scripts` de los `package.json`, `docker-compose.yml`, `ocr_service/README.md`. **No se ejecutaron** `npm install`, Docker ni los servicios |
| Pruebas | **Ejecutado** (ver `docs/pruebas-y-calidad.md`): `tsc`, lint, `vitest` y `expo export`; los scripts de integración solo se leyeron |
| Estructura de carpetas | Leído en el repositorio (listado de carpetas y archivos versionados) |
| Estado del proyecto | Leído en el código (módulos, controladores, interruptores de entorno) y en las líneas base medidas; lo que depende de la base real o de decisiones del equipo está marcado **(por confirmar)** |
