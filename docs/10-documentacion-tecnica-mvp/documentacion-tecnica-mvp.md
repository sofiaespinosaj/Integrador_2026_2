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
| **Pila Tecnológica Principal** | NestJS 12 (Node 22), Expo SDK 58 / React Native 0.88, React 19 / Vite, Supabase PostgreSQL, Redis 7, FastAPI Python (PaddleOCR, Playwright) |

---

## 1. Arquitectura General y Componentes

LavaCarTi opera bajo una arquitectura desacoplada y orientada a microservicios/módulos de dominio, diseñada para garantizar escalabilidad, seguridad e independencia operativa.

```mermaid
flowchart TD
    subgraph Clientes ["Canales de Usuario"]
        APP["App Móvil (Expo / React Native)<br/>Clientes · Conductores · Lavaderos"]
        DASH["Panel Administrativo (React + Vite)<br/>Supervisión en Tiempo Real"]
    end

    subgraph BackendGateway ["Capa de Negocio"]
        API["Backend NestJS (Node 22)<br/>Puerto 3000 · 189 Endpoints"]
        REDIS[("Redis 7<br/>Caché · Ofertas efímeras")]
    end

    subgraph MicroserviciosIA ["Microservicios Especializados (Python)"]
        OCR["ocr_service (FastAPI :8000)<br/>PaddleOCR 2.9 (Cédulas y Licencias)"]
        RUNT["runt_service (FastAPI :8001)<br/>Playwright + EasyOCR (Consultas RUNT/SIMIT)"]
    end

    subgraph PersistenciaExterna ["Persistencia y Servicios Externos"]
        SB[("Supabase Gestionado<br/>PostgreSQL 15 · Auth · Storage · Realtime")]
        MEGAPAGOS["Megapagos (Pasarela PSE / Bre-B)"]
        DIDIT["Didit (Identidad Biometría Facial)"]
        MAPBOX["Mapbox GL (Cartografía)"]
    end

    APP -->|REST / HTTPS| API
    DASH -->|REST / HTTPS| API
    API --> SB
    API --> REDIS
    API --> OCR
    API --> RUNT
    RUNT --> REDIS
    API --> MEGAPAGOS
    API --> DIDIT
    DASH --> MAPBOX
```

*Detalle arquitectónico completo en:* [`docs/arquitectura.md`](../arquitectura.md).

---

## 2. Modelo de Datos y Diccionario de Datos

La persistencia del MVP se encuentra implementada sobre **PostgreSQL en Supabase**, organizada a través de **61 migraciones estructuradas** con estricta separación de privilegios mediante **Row Level Security (RLS)**.

*Documentación exhaustiva con diccionario de columnas y tipos:* [`docs/modelo-de-datos.md`](../modelo-de-datos.md).

### 2.1 Entidades Nucleares del Negocio

```mermaid
erDiagram
    USUARIOS ||--o| PERFILES_CONDUCTOR : tiene
    USUARIOS ||--o| LAVADEROS : administra
    USUARIOS ||--o{ VEHICULOS : registra
    USUARIOS ||--o{ SERVICIOS : solicita
    PERFILES_CONDUCTOR ||--o{ SERVICIOS : atiende
    LAVADEROS ||--o{ SERVICIOS : lava
    SERVICIOS ||--|| INSPECCIONES : registra_inicial
    SERVICIOS ||--|| INSPECCIONES_FINALES : registra_entrega
    SERVICIOS ||--o{ PAGOS : procesa
```

### 2.2 Diccionario Resumido de Tablas Principales

| Tabla | Propósito | Columnas Clave | Políticas RLS Clave |
|---|---|---|---|
| `usuarios` | Almacena el perfil maestro vinculado a Supabase Auth. | `id` (UUID, PK), `email`, `rol` (enum: cliente, conductor, lavadero, admin), `nombres`, `apellidos`, `telefono`, `estado`. | Lectura pública restringida al propio usuario; actualización solo de sus propios campos. |
| `perfiles_conductor` | Datos operativos y verificación del conductor. | `id` (PK), `usuario_id` (FK), `licencia_conduccion`, `vigencia_licencia`, `estado_verificacion` (pendiente, aprobado, rechazado), `resumen_ia`. | Modificación exclusiva por administradores tras verificación de antecedentes. |
| `vehiculos` | Automotores asociados a clientes. | `id` (PK), `usuario_id` (FK), `placa`, `marca`, `modelo`, `color`, `tarjeta_propiedad_url`. | Clientes solo gestionan sus vehículos propios. |
| `lavaderos` | Centros de lavado aliados y su capacidad. | `id` (PK), `nombre`, `direccion`, `latitud`, `longitud`, `capacidad_simultanea`, `estado`. | Catálogo de lectura para clientes; edición para el aliado o administrador. |
| `servicios` | Núcleo del ciclo de vida del servicio a domicilio. | `id` (PK), `cliente_id` (FK), `conductor_id` (FK), `lavadero_id` (FK), `estado` (enum 10 estados), `tipo_lavado`, `precio_total`, `fecha_programada`. | Clientes y conductores solo leen y operan sobre servicios donde son parte activa. |
| `inspecciones` | Registro fotográfico y detección de daños de entrada. | `id` (PK), `servicio_id` (FK), `foto_frontal`, `foto_trasera`, `foto_lateral_izq`, `foto_lateral_der`, `daños_detectados` (JSON), `aprobado_cliente`. | No se permite la transición de recogida sin la aprobación explícita del cliente. |
| `pagos` | Auditoría de cobros con Megapagos. | `id` (PK), `servicio_id` (FK), `monto`, `metodo` (PSE, Bre-B), `estado` (pendiente, aprobado, rechazado), `referencia_pasarela`, `payload_webhook`. | Solo lectura para el cliente; escritura restringida al rol `service_role` del backend. |

---

## 3. Guía de Instalación y Despliegue del MVP

*Guía completa de producción y dimensionamiento:* [`docs/despliegue.md`](../despliegue.md) y [`docs/variables-entorno.md`](../variables-entorno.md).

### 3.1 Prerrequisitos de Software en el Servidor

* **Motor de Contenedores:** Docker 24+ y Docker Compose v2.
* **Entorno de Ejecución:** Node.js 22.x LTS y npm 10+.
* **Instancia Supabase:** Proyecto aprovisionado con las 61 migraciones aplicadas.

### 3.2 Despliegue Paso a Paso

#### Paso 1: Clonación y Preparación de Entornos
```bash
git clone https://github.com/sofiaespinosaj/Integrador_2026_2.git
cd Integrador_2026_2
```

#### Paso 2: Configuración de Variables de Entorno
Copiar el archivo de plantilla en el backend y completar los valores secretos:
```bash
cd backend
cp .env.example .env
```
*Variables críticas obligatorias para arrancar el backend:*
* `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` (Conexión de backend a Supabase).
* `SUPABASE_PUBLISHABLE_KEY` (Llave anónima para consultas con RLS).
* `BANCARIO_ENCRYPTION_KEY` (Cadena criptográfica de 32 bytes para cifrado AES-256).
* `MEGAPAGOS_API_KEY`, `MEGAPAGOS_SECRET` (Credenciales de la pasarela).
* `REDIS_URL=redis://redis:6379` (Host del contenedor Redis).

#### Paso 3: Orquestación de Microservicios con Docker Compose
Desde la raíz del repositorio, levantar Redis y los microservicios en segundo plano:
```bash
# Levantar Redis
docker compose up -d redis

# Levantar Servicio OCR de Cédulas (descarga pesos de PaddleOCR la primera vez)
docker compose up -d --build ocr-service

# Levantar Servicio de Consulta RUNT / SIMIT
docker compose up -d --build runt-service
```

#### Paso 4: Puesta en Marcha del Backend (NestJS)
```bash
cd backend
npm install
npm run build
npm run start:prod
# El API inicia en http://localhost:3000
```

#### Paso 5: Puesta en Marcha del Panel Administrativo (Dashboard)
```bash
cd dashboard
npm install
npm run build
# Los archivos estáticos quedan en dashboard/dist para servir con NGINX o hosting estático
```

---

## 4. Documentación de la API (OpenAPI / Swagger)

*Referencia de los 189 endpoints, códigos de error y DTOs:* [`docs/api.md`](../api.md).

### 4.1 Especificación Interactiva Swagger
El backend expone la especificación interactiva Swagger/OpenAPI en:
* **URL Local de Desarrollo:** `http://localhost:3000/api/docs`
* **Especificación JSON:** `http://localhost:3000/api/docs-json`

### 4.2 Esquema de Seguridad de la API
* **Autenticación:** Esquema `Bearer <JWT>` en la cabecera `Authorization`. El token es emitido por Supabase Auth y validado criptográficamente por el guardián de NestJS.
* **Control de Acceso (RBAC):** Protegido mediante decoradores `@Roles('cliente')`, `@Roles('conductor')`, `@Roles('admin')`.
* **Protección de Webhooks:** Firmas HMAC validadas para callbacks de Didit (`X-Didit-Signature`) y Megapagos.

---

## 5. Notas Técnicas de Mantenimiento Básico (Runbook para Operación por Terceros)

Esta sección contiene los procedimientos esenciales para que un administrador de sistemas o ingeniero tercero pueda mantener en operación el MVP de LavaCarTi sin asistencia del equipo de desarrollo.

### 5.1 Comandos de Control de Servicios

```bash
# Verificar el estado de salud de los contenedores
docker compose ps

# Ver logs en vivo de un microservicio específico
docker compose logs -f ocr-service
docker compose logs -f runt-service
docker compose logs -f redis

# Reiniciar un servicio que no responda
docker compose restart runt-service

# Reiniciar el backend de NestJS (en modo PM2 o Systemd)
pm2 restart lavacart-backend
```

### 5.2 Gestión y Rotación de Secretos
1. **Rotación de `BANCARIO_ENCRYPTION_KEY`:**
   > Nunca modifique esta variable directamente en `.env` sin antes ejecutar el script de re-encriptación de cuentas bancarias (`backend/scripts/reencrypt-banco.ts`), ya que los datos bancarios existentes se volverían ilegibles.
2. **Rotación de Llaves de Supabase:** Actualice `SUPABASE_SERVICE_ROLE_KEY` en `backend/.env` y reinicie el servicio. El backend reconectará automáticamente sin perder estado de sesiones activas.

### 5.3 Respaldo y Restauración de Base de Datos
* **Respaldos Automatizados:** Supabase gestiona snapshots diarios automáticos.
* **Extracción manual de respaldo vía CLI:**
  ```bash
  npx supabase db dump -f backup_lavacart_$(date +%Y%m%d).sql
  ```
* **Restauración en caso de contingencia:**
  ```bash
  npx supabase db push
  ```

### 5.4 Solución de Incidentes Frecuentes

| Síntoma | Causa Frecuente | Procedimiento de Solución Inmediata |
|---|---|---|
| **Error `ECONNREFUSED` hacia Redis** | El contenedor de Redis se detuvo o el backend busca `127.0.0.1` en lugar de `redis`. | Validar que `REDIS_URL=redis://redis:6379` en `.env` y ejecutar `docker compose up -d redis`. El backend degrada automáticamente a memoria sin caerse. |
| **OCR responde con lentitud (> 10s)** | Falta de memoria RAM en el servidor para el modelo PaddleOCR. | Asignar al menos 2 GB de RAM al contenedor en `docker-compose.yml` (`mem_limit: 2g`). |
| **Consultas RUNT fallan sistemáticamente** | El portal estatal cambió su estructura HTML o renovó su sistema anti-bot. | Activar el modo de verificación humana en el panel admin para aprobar conductores manualmente hasta actualizar el script scraper de `runt_service`. |
| **Inspección de imágenes arroja `413 Payload Too Large`** | El cliente intentó subir una foto sin comprimir (> 10 MB). | El middleware de NestJS limita el payload a 15 MB. Asegurarse de que la app móvil mantenga activa la compresión nativa JPEG antes de invocar el upload. |
