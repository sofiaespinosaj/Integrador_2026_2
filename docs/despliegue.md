# Despliegue y operación

> Para quien reciba el proyecto y deba ponerlo en un servidor. Parte de lo que hay **en el repositorio** (Dockerfiles, `docker-compose.yml`, `vercel.json`, código). **No existe una guía de despliegue previa** en `docs/` ni configuración de producción (proxy, HTTPS, CI/CD): `infra/README.md` e `infra/docker-compose.yml` son marcadores vacíos y `.github/workflows/` solo contiene un README. Lo que se propone aquí es una recomendación; lo que no se puede confirmar lleva **(por confirmar)**.
> Los requisitos de cómputo son **estimados** (no se midieron).

## 1. Qué se despliega y dónde

| Componente | Cómo se ejecuta | Qué trae el repo para desplegarlo | Estado |
|---|---|---|---|
| Base de datos, Auth, Storage, Realtime | **Supabase gestionado** (no en Docker) | 61 migraciones (con la salvedad de que el esquema base **no** está versionado; ver [modelo-de-datos.md](modelo-de-datos.md)) | Proyecto Supabase de producción: **(por confirmar)** si existe o se usa el mismo de desarrollo |
| Backend NestJS | Contenedor Docker | `backend/Dockerfile` (multi-etapa, Node 22 alpine, `node dist/main.js`) | Apto para producción con las correcciones de §3 |
| `ocr_service` | Contenedor Docker | `ocr_service/Dockerfile` (Python 3.11, uvicorn 1 worker, `HEALTHCHECK`) | Apto, **sin autenticación** (no exponerlo) |
| `runt_service` | Contenedor Docker | `runt_service/Dockerfile` (Python 3.11 + Chromium + Xvfb, `HEALTHCHECK`) | Apto con clave interna propia |
| Redis | Contenedor Docker | servicio `redis` del Compose (volumen `redis_data`, `healthcheck`) | Apto |
| Panel admin | Sitio estático (Vite) | **Sin Dockerfile ni configuración de hosting**: `npm run build` genera `dashboard/dist` | Dónde se publica: **(por confirmar)** |
| Sitio legal | Estático en **Vercel** | `vercel.json` (instala y construye `legal/site`, publica `legal/site/dist`) | Dominio documentado: `https://lavado-legal.vercel.app` (`legal/README.md`) |
| App móvil | Binario (Android/iOS) o Expo Go | `frontend/app.json` (paquete `com.sofiaespinosa.lavacarti`). **No hay `eas.json`** | Publicación en tiendas: **(por confirmar)**. Hoy se prueba con Expo Go |
| Chatbot | n8n externo | Solo el diseño (`docs/03-arquitectura/flujo-n8n-chatbot-rag.md`); **los flujos no están en el repo** | Instancia y flujos: **(por confirmar)** |

## 2. Lo que es solo de desarrollo (no usar así en producción)

| Elemento | Por qué |
|---|---|
| `frontend/Dockerfile` (`CMD ["npx","expo","start"]`) | Levanta el servidor de desarrollo de Expo (Metro) para Expo Go. No genera una app ni sirve en producción. La app de producción se compila con EAS o con `expo run:*` / `expo export` **(por confirmar el método elegido)** |
| `docker-compose.yml`, servicio `backend`: `volumes: ./backend/dist:/app/dist` | Monta el `dist` **del equipo anfitrión** sobre el del contenedor: el contenedor ejecuta lo último que se compiló en el anfitrión (`npm run build`), no lo que construyó el Dockerfile. Hay que quitar el volumen en producción |
| Servicios `runt-service` y `ocr-service`: `volumes: ./runt_service:/app`, `./ocr_service:/app` | Montan el código fuente del anfitrión sobre la imagen (hot reload manual). Quitar en producción |
| `ports: "8000:8000"` y `"8001:8001"` | Publican OCR y RUNT en todas las interfaces del anfitrión; el OCR no tiene autenticación y acepta CORS `*`. Solo el backend debe alcanzarlos (red interna de Compose) |
| `ports: "3000:3000"` | Debe quedar detrás de un proxy HTTPS; no publicar `3000` a internet |
| `HEADLESS=false` + Xvfb en `runt_service` | Es intencional (los portales detectan navegadores sin ventana), pero consume más memoria |
| `container_name` fijo | Impide escalar con `--scale` |
| `infra/docker-compose.yml` | Marcador vacío ("placeholder", sin servicios) |

## 3. Cambios mínimos antes de producción (lista de verdad del código actual)

1. **Quitar los volúmenes de código** del Compose (backend, `runt-service`, `ocr-service`) y no publicar `8000`/`8001`.
2. **Definir `NODE_ENV=production`** en el backend (ni el Dockerfile ni el Compose lo fijan; de ello depende que el webhook de Didit exija su secreto).
3. **Pasar `REDIS_URL=redis://redis:6379`** al backend. Hoy el servicio `backend` no la recibe y el valor por defecto del código es `redis://127.0.0.1:6379`, que dentro del contenedor no es el Redis: operaría con el respaldo en memoria **(por confirmar en el despliegue real)**.
4. **Cambiar `RUNT_SERVICE_API_KEY`** por un valor propio (hoy hay un valor por defecto en el código, tanto en el backend como en `runt_service`) y definir `DIDIT_WEBHOOK_SECRET`.
5. Definir `DASHBOARD_ORIGIN` con el dominio HTTPS del panel.
6. Añadir **proxy inverso con HTTPS** (no hay ninguno en el repo; ver §6).
7. Añadir `HEALTHCHECK`/`healthcheck` al backend, que **no tiene endpoint de salud** (ver §8).
8. Revisar todas las variables en [variables-entorno.md](variables-entorno.md), con los interruptores de IA apagados.

## 4. Requisitos de cómputo (estimados)

| Servicio | CPU | RAM | Disco | Notas (por qué) |
|---|---|---|---|---|
| Backend NestJS | 1 vCPU | 512 MB – 1 GB | < 1 GB | Node 22; procesa imágenes JPEG en memoria (inspección, `jpeg-js`) |
| `ocr_service` (PaddleOCR) | 2 vCPU | 2 – 3 GB | ~3 GB de imagen | Carga el modelo en memoria al arrancar; healthcheck con `start_period` de 90 s |
| `runt_service` | 2 – 4 vCPU | 4 – 6 GB | ~5 GB de imagen (PyTorch CPU + Chromium + EasyOCR) | Hasta 10 trabajadores (`NUM_WORKERS`) y varios Chromium (3 sesiones RUNT, 3 SIMIT, 3 licencia, 2 Policía); el Compose pide `shm_size: 2gb` |
| Redis | 0.1 vCPU | 128 – 256 MB | volumen pequeño | Solo ofertas efímeras y cola |
| **Total aproximado (un solo servidor)** | **4 – 8 vCPU** | **8 – 12 GB** | **~15 GB** | Si no se necesita el RUNT/OCR desde el primer día, se puede arrancar solo con backend + Redis |

Estas cifras salen de leer los Dockerfiles, el Compose y las dependencias, no de medir. Para dimensionar en serio hay que probar con carga real **(por confirmar)**.

## 5. Puertos

| Servicio | Puerto interno | Publicado hoy | Debe publicarse en producción |
|---|---|---|---|
| Backend | 3000 | `3000` (todas las interfaces) | Solo a través del proxy HTTPS (443) |
| `ocr_service` | 8000 | `8000` | No |
| `runt_service` | 8001 | `8001` | No |
| Redis | 6379 | `127.0.0.1:6379` | No |
| Expo (solo desarrollo) | 8081, 19000–19002 | — | No aplica |

## 6. Dominios, HTTPS y proxy

- **No hay configuración de proxy ni certificados en el repo.** Se necesita un proxy inverso (nginx, Caddy, Traefik o el del proveedor) que termine TLS y reenvíe a `backend:3000`.
- El backend **escucha en `0.0.0.0` y no configura `trust proxy`**: tras un proxy, el límite de tasa por IP vería la IP del proxy. Hay que activar `trust proxy` en la aplicación (cambio de código, fuera del alcance de este documento) o confirmar cómo lo resuelve la plataforma **(por confirmar)**.
- La app móvil y el panel deben apuntar a `https://<dominio-api>` (`EXPO_PUBLIC_API_URL`, `VITE_API_URL`).
- Dominios necesarios: API, panel, sitio legal (ya en Vercel). Los dominios reales **(por confirmar)**.

## 7. Webhooks y URLs públicas requeridas

| Quién llama | URL pública necesaria | Variable | Nota |
|---|---|---|---|
| Didit (webhook) | `https://<dominio-api>/didit/licencia/webhook` | `DIDIT_WEBHOOK_SECRET` | Configurar la URL y el secreto en el panel de Didit |
| Megapagos (retorno del usuario) | `https://<dominio-api>/pagos/megapagos/retorno` | `MEGAPAGOS_RETURN_URL` | Es **obligatoria** al arrancar y debe ser accesible desde el navegador del cliente. Megapagos **no** envía webhook; la confirmación se completa con el retorno y la conciliación cada 5 min |
| App → n8n | URL del webhook de n8n | `EXPO_PUBLIC_CHATBOT_WEBHOOK_URL` | n8n debe ser accesible desde los teléfonos |
| Supabase Auth (Google) | URL de redirección del esquema `lavacarti://` y de Supabase | — | Se configura en Supabase (Authentication → Providers → Google), según `frontend/.env.example`; los valores **(por confirmar)** |

## 8. Tareas programadas y por qué solo una instancia del backend

El backend ejecuta 6 tareas dentro del proceso (`@nestjs/schedule`): asignación cada minuto, conciliación de pagos cada 5 minutos, barrido de comparativos cada 30 s, y tres diarias (08:00 recordatorios, 03:00 retención de biométricos, 03:30 mantenimiento de cuentas, zona `America/Bogota`). Detalle en [api.md](api.md#tareas-programadas-nestjsschedule).

**Debe haber una sola instancia del backend** porque:

- **No hay bloqueo distribuido para las tareas.** Solo tienen una guarda dentro del proceso (`enCurso`) las de conciliación de pagos y comparativos; la de asignación, recordatorios, retención y mantenimiento no tienen ninguna (la de asignación consulta en Redis si ya hay una oferta vigente para el servicio, lo que reduce duplicados pero no es un lock). Con dos instancias, cada cron corre dos veces.
- La asignación sí protege la **aceptación** con un lock en Redis (`SETNX`), pero la oferta (`broadcastOferta`) y los avisos se emitirían duplicados.
- Si Redis no responde, el backend usa un mapa **en memoria del proceso**: con varias instancias, cada una tendría su propio estado y el «primero en aceptar» dejaría de ser exclusivo (queda la segunda capa: `UPDATE … WHERE estado='solicitado'`).
- La conciliación de pagos y el envío de recordatorios podrían duplicar llamadas a Megapagos, correos y notificaciones.

Si hubiera que escalar, lo correcto es separar un proceso «worker» con los crons o añadir un lock (p. ej. en Redis) **(cambio de código, no hecho)**. No usar `docker compose up --scale backend=N`.

## 9. Orden de despliegue

1. **Supabase**: crear/validar el proyecto; ejecutar las migraciones **en orden** (con el esquema base previo, que no está en el repo) y crear a mano el bucket `identidad`; configurar Auth (Google) y el JWT con claves asimétricas.
2. **Secretos**: preparar `backend/.env` (ver [variables-entorno.md](variables-entorno.md)).
3. **Redis** (`docker compose up -d redis`) y esperar el `healthcheck`.
4. **`ocr-service`** (arranque lento: hasta ~90 s) y **`runt-service`** (depende de Redis en estado saludable; hasta ~40 s).
5. **Backend**: compilar/construir la imagen y levantarlo; comprobar el arranque (si falta una variable obligatoria falla con el nombre de la faltante).
6. **Proxy HTTPS** y DNS hacia el backend.
7. **Webhooks**: registrar la URL de Didit y verificar `MEGAPAGOS_RETURN_URL`.
8. **Panel admin**: `npm ci && npm run build` en `dashboard/` con las `VITE_*` de producción; publicar `dist/`. Crear al menos un administrador (tabla `administradores` o `app_metadata.role='admin'`) **(por confirmar el procedimiento)**.
9. **Sitio legal**: lo despliega Vercel desde `vercel.json`; tras cambiar documentos, `legal:sync` (script del backend) y revisar el conteo de documentos esperado por el sitio.
10. **App móvil**: compilar con `EXPO_PUBLIC_*` de producción y publicar.

Comandos reales del Compose (desde la raíz): `docker compose build`, `docker compose up -d`, `docker compose logs -f backend`, `docker compose ps`.

## 10. Healthchecks

| Servicio | Endpoint / mecanismo | Definido en |
|---|---|---|
| `ocr_service` | `GET /health` → `{"status":"healthy",...}` | `ocr_service/main.py:53`; `HEALTHCHECK` del Dockerfile y `healthcheck` del Compose (cada 10 s, 5 reintentos) |
| `runt_service` | `GET /health` | `runt_service/app/main.py:141`; Dockerfile y Compose (cada 15 s) |
| Redis | `redis-cli ping` | Compose (cada 5 s) |
| **Backend** | **No existe** (ningún controlador ni código con «health»; `docker-compose.yml` no define `healthcheck` para `backend`) | — |

Para el backend, hoy se puede usar `GET /legal` (público) como sonda mínima, pero depende de Supabase **(por confirmar)**; lo recomendable es añadir un `GET /health` público.

El Compose usa `depends_on: condition: service_started` para el backend (no espera a que OCR/RUNT estén sanos).

## 11. Backups

- **Supabase**: las copias de seguridad dependen del plan contratado (**(por confirmar)**: no hay política escrita en el repo).
- **Storage**: los buckets (`inspecciones-fotos`, `evidencias_lavado`, etc.) contienen evidencia de los servicios; su respaldo **(por confirmar)**.
- **Redis**: no requiere copia (datos efímeros: ofertas con TTL de 120 s y cola); el volumen `redis_data` existe por comodidad.
- **Claves**: respaldar `BANCARIO_ENCRYPTION_KEY` en un gestor de secretos; sin ella los números de cuenta guardados no se pueden descifrar.
- Retención: las fotos biométricas se borran a los 30 días (tarea `retencion-biometricos`); un respaldo no debería conservarlas más allá de ese plazo.

## 12. Rollback

| Qué | Cómo (según el repo) |
|---|---|
| Código del backend / servicios | No hay registro de imágenes ni versionado de etiquetas en el repo. Reversión = volver a una confirmación anterior de git y reconstruir (`docker compose build`) **(por confirmar** si se usará un registro de imágenes) |
| Migraciones | Cada historia trae scripts de comprobación y reversa en `specs/HU*/sql/` (por ejemplo `A-reversa.sql`, `B-reversa.sql` en HU45; `HU42…/sql/reversa.sql`) y `docs/migraciones/HU16-preflight-y-reversa.md`. **No todas las migraciones tienen reversa** (**por confirmar** la cobertura) y no hay herramienta de migraciones que las aplique y revierta |
| Interruptores | Los apagados por variable (IA, resumen regulatorio, foto del conductor) se revierten cambiando el `.env` y **recreando el contenedor** (no basta `restart`) |
| Reglas legales | Los documentos publicados son versiones; no se borran: se activa otra versión (`documentos_legales.activo`) |

## 13. Lista previa a producción

- [ ] Volúmenes de código quitados; `8000`/`8001` sin publicar.
- [ ] `NODE_ENV=production`; `REDIS_URL` definida; `DASHBOARD_ORIGIN` con el dominio real.
- [ ] `RUNT_SERVICE_API_KEY` y `DIDIT_WEBHOOK_SECRET` propios; ningún secreto en el repo (ver hallazgos en el informe).
- [ ] `BANCARIO_ENCRYPTION_KEY`, `MEGAPAGOS_*` (con `https://`) y `SUPABASE_*` de **producción**.
- [ ] Interruptores de IA apagados (`DANOS_IA_ACTIVA`, `COMPARATIVO_IA_ACTIVA`, `VISION_*` vacías, `RESUMEN_REGULATORIO_ACTIVO=false`, `FOTO_CONDUCTOR_OBLIGATORIA=false`).
- [ ] Migraciones aplicadas en orden y estado real contrastado (24 archivos aún dicen «NO EJECUTADA»); bucket `identidad` creado.
- [ ] HTTPS con certificado válido y `trust proxy` resuelto.
- [ ] Una sola instancia del backend.
- [ ] URL de Didit y retorno de Megapagos probadas en el entorno real.
- [ ] Al menos un administrador creado; login del panel probado.
- [ ] Healthcheck del backend (a definir) y monitoreo de los contenedores.
- [ ] Copias de seguridad de Supabase confirmadas.
- [ ] Documentos legales completos (los `[VERIFICAR]` y datos de empresa pendientes en `legal/README.md`) y revisados por la empresa aliada o un abogado.
- [ ] Correo transaccional real configurado (no una cuenta personal).

## Cómo se verificó

| Bloque | Cómo |
|---|---|
| Qué se despliega, solo-desarrollo, puertos, healthchecks | Leído en el código: `docker-compose.yml`, los cuatro `Dockerfile`, `infra/README.md`, `infra/docker-compose.yml`, `.github/workflows/README.md`, `vercel.json`, `frontend/app.json`, `ocr_service/main.py`, `runt_service/app/main.py` |
| Tareas programadas y motivo de instancia única | Leído en el código: los seis `@Cron`/`@Interval`, `redis.service.ts` (respaldo en memoria) y `asignacion.controller.ts` (lock). La afirmación «no hay bloqueo distribuido para los crons» sale de revisar los seis archivos de tareas: solo `conciliacion-pagos.cron.ts` y `barrido-comparativos.ts` tienen guarda en proceso (`enCurso`) |
| Requisitos de cómputo | **Estimados** a partir de Dockerfiles, dependencias y parámetros del Compose; no se midieron |
| Webhooks | Leído en el código: controladores de `didit` y `pagos`, `env.validation.ts` |
| Backups y rollback | Leído en el repo: scripts de `specs/HU*/sql/`, `docs/migraciones/`. Política de respaldo de Supabase: no está en el repo |
| Orden de despliegue y lista previa | Recomendación construida a partir de lo anterior; **no se ejecutó** ningún despliegue, contenedor ni migración |
