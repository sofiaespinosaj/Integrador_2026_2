# Documentación Técnica del MVP
## Proyecto Integrador — Universidad de Caldas

---

### Metadatos del Documento

| Campo | Valor |
|---|---|
| **Proyecto** | LavaCarTi — Plataforma de lavado de vehículos a domicilio |
| **Organización Aliada** | Credilondon |
| **Equipo de Desarrollo** | Equipo 5: Natalia Ceballos, Sofía Espinosa, Melody Ceballos, Santiago García |
| **Versión del MVP** | 3.0 (Cierre de Semanas 11–12) |
| **Fecha de Publicación** | 20 de Noviembre de 2026 |
| **Repositorio Oficial** | `https://github.com/sofiaespinosaj/Integrador_2026_2` |
| **Pila Tecnológica Principal** | NestJS 12, Expo SDK 58 / React Native 0.88, React 19 / Vite (panel), Supabase PostgreSQL, Redis 7, FastAPI Python (PaddleOCR 2.9.1, Playwright + EasyOCR) |

> **Fuente de verdad.** Este documento es un resumen. Los datos detallados se generaron leyendo el código y viven en [`arquitectura.md`](../arquitectura.md), [`modelo-de-datos.md`](../modelo-de-datos.md), [`api.md`](../api.md), [`variables-entorno.md`](../variables-entorno.md), [`despliegue.md`](../despliegue.md) y [`pruebas-y-calidad.md`](../pruebas-y-calidad.md). Si algo difiere, mandan esos documentos. Lo que no se pudo confirmar en el repositorio está marcado **(por confirmar)**.

---

## 1. Arquitectura General y Componentes

```mermaid
flowchart TD
    subgraph Clientes ["Canales de Usuario"]
        APP["App Móvil (Expo / React Native)<br/>Clientes · Conductores · Lavaderos"]
        DASH["Panel Administrativo (React + Vite)"]
    end

    subgraph Negocio ["Capa de Negocio"]
        API["Backend NestJS<br/>Puerto 3000 · 189 endpoints"]
        REDIS[("Redis 7<br/>Ofertas efímeras · lock de asignación")]
    end

    subgraph Python ["Microservicios Python"]
        OCR["ocr-service (FastAPI :8000)<br/>PaddleOCR 2.9.1"]
        RUNT["runt-service (FastAPI :8001)<br/>Playwright + EasyOCR (RUNT / SIMIT)"]
    end

    subgraph Externos ["Persistencia y Servicios Externos"]
        SB[("Supabase<br/>PostgreSQL · Auth · Storage · Realtime")]
        MEGAPAGOS["Megapagos (PSE / Bre-B)"]
        DIDIT["Didit (verificación de identidad)"]
        MAPBOX["Mapbox"]
        N8N["n8n (chatbot)"]
    end

    APP -->|REST / HTTPS| API
    APP -->|Realtime| SB
    DASH -->|REST / HTTPS| API
    API --> SB
    API --> REDIS
    API --> OCR
    API --> RUNT
    RUNT --> REDIS
    API --> MEGAPAGOS
    API --> DIDIT
    APP --> N8N
```

Detalle completo (máquina de estados, secuencias, roles): [`arquitectura.md`](../arquitectura.md).

---

## 2. Modelo de Datos

La persistencia está en **PostgreSQL de Supabase**, con **61 migraciones** en `supabase/migrations/` y **Row Level Security (RLS)**. El esquema base previo a la primera migración (`hu32_politicas`) **no está en el repositorio**. Diccionario completo de columnas, restricciones y funciones: [`modelo-de-datos.md`](../modelo-de-datos.md).

### 2.1 Tablas principales (nombres reales)

| Tabla | Propósito |
|---|---|
| `clientes` | Perfil del cliente (preferencias, recordatorios de lavado). |
| `conductores` | Datos operativos y verificación del conductor (`estado_verificacion`, `estado_disponibilidad`, licencia). |
| `vehiculos` | Vehículos del cliente (placa, marca, línea, modelo, datos de la tarjeta de propiedad). |
| `lavaderos` | Lavaderos aliados (`visible_en_catalogo`, ubicación, `nit`). |
| `servicios` | Núcleo del ciclo de vida del servicio (`estado`, `estado_pago`, `monto_cobro_desplazamiento`, notas). |
| `historial_estados` y `transiciones_estado` | Registro de cambios de estado y matriz de transiciones permitidas. |
| `tipos_lavado` | Catálogo de tipos de lavado. |
| `inspecciones`, `inspeccion_fotos`, `inspeccion_excepciones` | Inspección fotográfica inicial y final. |
| `reportes_estado_inicial`, `reportes_comparativos`, `comparativo_angulos`, `comparativo_diferencias`, `reporte_hallazgos` | Reportes con detección de daños y comparación inicial vs. final. |
| `pagos`, `pagos_intentos`, `liquidaciones_servicio` | Cobros con Megapagos y liquidación. |
| `parametros_cancelacion`, `solicitudes_devolucion` | Política de cancelación (umbral en minutos y tarifa de desplazamiento) y devoluciones. |
| `datos_bancarios`, `nominas_conductores` | Cuentas (número cifrado con AES-256-GCM) y nómina mensual. |
| `documentos_legales`, `aceptaciones_politica`, `solicitudes_eliminacion` | Documentos legales versionados, aceptaciones y eliminación de cuenta. |
| `mensajes`, `notificaciones`, `ubicaciones_conductor`, `recordatorios_lavado` | Chat, notificaciones, ubicación en tiempo real y recordatorios. |

La tabla de usuarios de autenticación es `auth.users` de Supabase; el rol no se guarda en una tabla `usuarios`. Cómo se resuelve el rol (administradores, `app_metadata`): [`arquitectura.md`](../arquitectura.md).

### 2.2 Estados del servicio

Enum `estado_servicio`, en este orden: `solicitado`, `conductor_asignado`, `en_camino_recogida`, `inspeccion_inicial`, `en_camino_lavadero`, `en_lavadero`, `lavado_en_proceso`, `lavado_terminado`, `en_camino_regreso`, `vehiculo_entregado` (los 10 hitos), más `servicio_finalizado` y `cancelado`.

### 2.3 Relaciones principales

```mermaid
erDiagram
    CLIENTES ||--o{ VEHICULOS : registra
    CLIENTES ||--o{ SERVICIOS : solicita
    CONDUCTORES ||--o{ SERVICIOS : atiende
    LAVADEROS ||--o{ SERVICIOS : lava
    SERVICIOS ||--o{ HISTORIAL_ESTADOS : registra
    SERVICIOS ||--o{ INSPECCIONES : tiene
    SERVICIOS ||--o{ PAGOS : cobra
    PAGOS ||--o{ PAGOS_INTENTOS : intenta
    SERVICIOS ||--o{ REPORTES_COMPARATIVOS : genera
```

Las cardinalidades exactas están en los diagramas por dominio de [`modelo-de-datos.md`](../modelo-de-datos.md).

---

## 3. Guía de Instalación y Despliegue

Guía completa, con riesgos y lista previa a producción: [`despliegue.md`](../despliegue.md). Variables: [`variables-entorno.md`](../variables-entorno.md).

### 3.1 Prerrequisitos
* Docker y Docker Compose v2.
* Node.js y npm (para compilar backend y panel; el backend usa NestJS 12).
* Proyecto Supabase con las 61 migraciones aplicadas **en orden**, sobre el esquema base previo, y el bucket `identidad` creado a mano.

### 3.2 Pasos

1. **Clonar y preparar variables**
   ```bash
   git clone https://github.com/sofiaespinosaj/Integrador_2026_2.git
   cd Integrador_2026_2/backend
   cp .env.example .env
   ```
   Variables obligatorias para arrancar (si falta una, el backend falla indicando cuál):
   * `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
   * `BANCARIO_ENCRYPTION_KEY` (clave AES-256-GCM de 64 caracteres hex).
   * `MEGAPAGOS_API_URL` (debe empezar por `https://`), `MEGAPAGOS_USER`, `MEGAPAGOS_PASS`, `MEGAPAGOS_RETURN_URL`.
   * Para producción además: `NODE_ENV=production`, `DIDIT_WEBHOOK_SECRET`, `RUNT_SERVICE_API_KEY` propia, `DASHBOARD_ORIGIN`.

2. **Compilar el backend** (el Compose monta `backend/dist` del anfitrión):
   ```bash
   npm install
   npm run build
   ```

3. **Levantar servicios con Docker Compose** (desde la raíz):
   ```bash
   docker compose up -d --build
   docker compose ps
   ```
   Levanta `redis`, `ocr-service` (arranque lento, hasta ~90 s), `runt-service` y `backend` (puerto 3000). Compose fija `OCR_SERVICE_URL` y `RUNT_SERVICE_URL`; **no** pasa `REDIS_URL` al backend: hay que añadirla (`redis://redis:6379`) o el backend usará el respaldo en memoria.

4. **Panel administrativo**
   ```bash
   cd dashboard
   npm ci
   npm run build
   ```
   Los estáticos quedan en `dashboard/dist` para publicarlos con cualquier hosting estático.

5. **Antes de producción** (ver `despliegue.md` §2–3): quitar los volúmenes de código del Compose, no publicar los puertos 8000/8001, poner un proxy con HTTPS y registrar la URL del webhook de Didit.

---

## 4. Documentación de la API

El backend expone **189 endpoints** REST. La referencia (rutas, roles, errores estables, límites de tasa, DTO, tareas programadas) está en [`api.md`](../api.md).

> **No hay Swagger / OpenAPI.** `@nestjs/swagger` no está instalado y `main.ts` no monta ninguna ruta de documentación. `api.md` §4 recomienda añadirlo (estimado 1 a 2 días) y dejarlo apagado o protegido en producción.

### 4.1 Seguridad
* **Autenticación:** `Authorization: Bearer <JWT>` emitido por Supabase Auth y validado por el guard global del backend. Las rutas `@Public()` son pocas (registro, login, refresh, documentos legales, retorno de Megapagos, webhook de Didit).
* **Roles:** decorador `@Roles(...)` por endpoint.
* **Webhook de Didit:** `POST /didit/licencia/webhook` compara la cabecera `x-didit-signature` o `x-webhook-secret` con `DIDIT_WEBHOOK_SECRET`. Si la variable no está definida y `NODE_ENV` no es `production`, **acepta el webhook sin verificar**.
* **Megapagos:** **no existe webhook hacia este backend**. El usuario vuelve por `GET /pagos/megapagos/retorno`; el backend consulta a Megapagos el estado real y una conciliación programada cubre los cierres perdidos.
* **Límites de tasa:** por categoría (login, registro, pagos, chat, etc.) con `@nestjs/throttler`.

---

## 5. Notas de Mantenimiento Básico (Runbook para terceros)

### 5.1 Control de servicios

```bash
docker compose ps                       # estado de los contenedores
docker compose logs -f backend          # logs del backend
docker compose logs -f ocr-service
docker compose logs -f runt-service
docker compose restart runt-service     # reiniciar un servicio
```

Contenedores: `lavacarti-redis`, `lavacarti-ocr-service`, `lavacarti-runt-service`, `lavacarti-backend`. El backend **no usa PM2** ni tiene endpoint `/health`; `ocr_service` y `runt_service` sí exponen `GET /health`.

Tras cambiar variables de entorno hay que **recrear** el contenedor (`docker compose up -d backend`); `restart` no relee el `.env`. Tras recompilar (`npm run build`) basta `docker restart lavacarti-backend`, porque `dist` está montado.

### 5.2 Secretos
1. **`BANCARIO_ENCRYPTION_KEY`:** cifra los números de cuenta. **Respaldarla en un gestor de secretos**; si se pierde, o se cambia sin re-cifrar, las cuentas guardadas quedan ilegibles. **No existe en el repositorio un script de re-encriptación**: antes de rotarla hay que escribir y probar uno.
2. **`SUPABASE_SERVICE_ROLE_KEY`:** se cambia en `backend/.env` (y en `runt_service`, que también la usa) y se recrea el contenedor. Rotarla si se filtra.

### 5.3 Respaldo y restauración
* Las copias de Supabase dependen del plan contratado; **no hay política escrita en el repositorio (por confirmar)**. Tampoco la del Storage.
* Redis no requiere respaldo (datos efímeros).
* Migraciones: las historias traen scripts de comprobación y reversa en `specs/HU*/sql/` y en [`docs/migraciones/`](../migraciones/HU16-preflight-y-reversa.md). **No todas tienen reversa** y no hay herramienta que las aplique o revierta.
* Las fotos biométricas se borran a los 30 días (tarea `retencion-biometricos`); un respaldo no debería conservarlas más tiempo.

### 5.4 Incidentes frecuentes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| El backend no arranca | Falta una variable obligatoria o `MEGAPAGOS_API_URL` no empieza por `https://` | Leer el log: nombra la variable faltante. Ver [`variables-entorno.md`](../variables-entorno.md). |
| Ofertas de asignación inconsistentes entre instancias | El backend usa el respaldo en memoria porque `REDIS_URL` apunta a `127.0.0.1` | Definir `REDIS_URL=redis://redis:6379` y recrear el contenedor. Solo debe correr **una** instancia por las tareas programadas (ver `despliegue.md` §8). |
| Consultas RUNT/SIMIT fallan siempre | El portal cambió su estructura o su anti-bot | Revisar `docker compose logs runt-service`; mientras tanto, verificación manual del conductor desde el panel **(por confirmar el procedimiento)**. |
| OCR lento o se reinicia | Poca memoria para PaddleOCR | Revisar la memoria del anfitrión (`despliegue.md` §4: requisitos estimados). |
| Pagos que quedan pendientes | El usuario no volvió desde Megapagos | La conciliación programada los resuelve; verificar que `MEGAPAGOS_RETURN_URL` sea pública. |
| El sitio legal no compila en Vercel | El número de documentos esperado no coincide con los de `legal/` | Actualizar `NUM_DOCUMENTOS` y volver a ejecutar `legal:sync` (ver receta en `legal/README.md`). |

---

## Cómo se verificó

| Bloque | Cómo |
|---|---|
| Versiones, puertos, servicios, 61 migraciones, 189 endpoints | Leído en el repositorio: `package.json`, `requirements.txt`, `docker-compose.yml`, `supabase/migrations/`, controladores |
| Tablas, estados, variables, webhooks, Swagger | Contrastado con `modelo-de-datos.md`, `variables-entorno.md` y `api.md`, y con `backend/.env.example` |
| Runbook y respaldo | Contrastado con `despliegue.md`; lo que no está en el repo se marcó (por confirmar) |
| Procedimientos de operación | **No ejecutados** en un servidor real |
