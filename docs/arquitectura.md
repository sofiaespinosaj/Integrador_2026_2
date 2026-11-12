# Arquitectura del MVP

> Describe lo que el código **hace hoy** (rama `develop` al 2026-11-12), no lo que decían las especificaciones iniciales.
> El documento [03-arquitectura/documento-arquitectura.md](03-arquitectura/documento-arquitectura.md) es la versión 0.1 (2026-09-14, con secciones "pendiente de redacción") y queda superado por este.
> Todo lo que no se pudo confirmar en el código lleva la marca **(por confirmar)** y el motivo.

## 1. Componentes y flujos

```mermaid
flowchart LR
  subgraph Clientes
    APP["App móvil<br/>Expo / React Native<br/>(cliente, conductor, lavadero)"]
    DASH["Panel admin<br/>React + Vite"]
    LEGALSITE["Sitio legal estático<br/>Vercel (legal/site)"]
  end

  subgraph Backend_propio["Backend propio (Docker Compose)"]
    API["backend<br/>NestJS 12 :3000"]
    OCR["ocr_service<br/>FastAPI + PaddleOCR :8000"]
    RUNT["runt_service<br/>FastAPI + Playwright + EasyOCR :8001"]
    REDIS[("Redis 7<br/>:6379")]
  end

  subgraph Supabase["Supabase (gestionado)"]
    AUTH["Auth (JWT, JWKS)"]
    PG[("PostgreSQL + RLS<br/>funciones SECURITY DEFINER")]
    STO["Storage<br/>(5 buckets)"]
    RT["Realtime<br/>(broadcast / cambios)"]
  end

  subgraph Externos
    DIDIT["Didit<br/>(identidad / licencia)"]
    MEGA["Megapagos<br/>(PSE / Bre-B)"]
    VISION["Proveedor de visión<br/>compatible OpenAI<br/>(apagado por defecto)"]
    MAIL["Twilio SendGrid / Resend / SMTP"]
    WEATHER["OpenWeatherMap"]
    MAPBOX["Mapbox"]
    N8N["n8n (chatbot)"]
    GOV["RUNT / SIMIT / Policía"]
  end

  APP -->|REST + JWT| API
  DASH -->|REST + JWT, CORS| API
  APP -->|login Google, Realtime| AUTH
  APP <-->|canales| RT
  DASH <-->|conductores en vivo| RT
  APP --> MAPBOX
  DASH --> MAPBOX
  APP -->|webhook| N8N
  APP -.->|enlace «Ver en la web»| LEGALSITE

  API -->|service_role / token del usuario| PG
  API --> AUTH
  API --> STO
  API -->|broadcast ofertas y estados| RT
  API -->|lock SETNX + ofertas TTL| REDIS
  API -->|HTTP| OCR
  API -->|HTTP + X-API-Key| RUNT
  RUNT --> REDIS
  RUNT --> GOV
  API --> DIDIT
  DIDIT -->|webhook| API
  API --> MEGA
  MEGA -.->|redirige al usuario a /pagos/megapagos/retorno| API
  API --> VISION
  API --> MAIL
  API --> WEATHER
```

Notas verificadas en el código:

- **Un solo backend monolítico modular** (`backend/src/app.module.ts` importa 21 módulos de negocio (más Config, Throttler y Schedule)). Cada módulo usa capas `domain / application / infrastructure / presentation`.
- El backend habla con Supabase de dos maneras: con la clave de servicio (operaciones administrativas, cron, funciones `SECURITY DEFINER`) y con el token del propio usuario (donde se quiere que RLS aplique, p. ej. el módulo `lavaderos`).
- **Redis** lo usa el backend solo para las ofertas de asignación (TTL de 120 s) y el candado «el primero que acepta gana» (script Lua `SETNX`). Si Redis no responde, `RedisService` cae a un mapa en memoria del proceso (`backend/src/common/redis/redis.service.ts`). `runt_service` usa Redis como cola de trabajos.
- **Megapagos no usa webhook entrante.** El flujo es: el cliente paga en el banco, Megapagos lo devuelve a `GET /pagos/megapagos/retorno/:idRequest` y, además, una tarea programada concilia los pagos pendientes cada 5 minutos.
- **Didit sí envía un webhook** (`POST /didit/licencia/webhook`), autenticado por un secreto opcional (`DIDIT_WEBHOOK_SECRET`).
- El **chatbot** vive en n8n; la app llama directamente al webhook (`EXPO_PUBLIC_CHATBOT_WEBHOOK_URL`). El repositorio **no contiene** los flujos de n8n exportados, solo su diseño en [03-arquitectura/flujo-n8n-chatbot-rag.md](03-arquitectura/flujo-n8n-chatbot-rag.md).

## 2. Máquina de estados del servicio

Fuente única: `backend/src/servicios/domain/matriz-transiciones.ts` (misma tabla en la base: `transiciones_estado`, 86 filas; una prueba compara ambas con un hash).

Estados (enum `estado_servicio`, en este orden): `solicitado`, `conductor_asignado`, `en_camino_recogida`, `inspeccion_inicial`, `en_camino_lavadero`, `en_lavadero`, `lavado_en_proceso`, `lavado_terminado`, `en_camino_regreso`, `vehiculo_entregado` (los 10 «hitos») y `servicio_finalizado`, `cancelado`.

```mermaid
stateDiagram-v2
  [*] --> solicitado: cliente crea el servicio<br/>(POST /servicios o /servicios/con-pago)
  solicitado --> conductor_asignado: conductor acepta la oferta<br/>(POST /asignaciones/:id/aceptar)<br/>o admin asigna (motor)
  conductor_asignado --> en_camino_recogida: conductor (motor)
  en_camino_recogida --> inspeccion_inicial: conductor (motor)
  inspeccion_inicial --> en_camino_lavadero: conductor (motor)<br/>exige reporte inicial ACEPTADO
  en_camino_lavadero --> en_lavadero: conductor<br/>POST /servicios/:id/llegada-lavadero
  en_lavadero --> lavado_en_proceso: conductor<br/>POST /servicios/:id/iniciar-lavado
  lavado_en_proceso --> lavado_terminado: conductor<br/>POST /servicios/:id/finalizar-lavado
  lavado_terminado --> en_camino_regreso: conductor (motor)
  en_camino_regreso --> vehiculo_entregado: conductor<br/>POST /servicios/:id/confirmar-entrega<br/>exige reporte comparativo validado
  vehiculo_entregado --> servicio_finalizado: rol «sistema»<br/>(dentro de confirmar-entrega) o admin
  solicitado --> cancelado: cliente cancela / admin (con motivo)
  conductor_asignado --> cancelado: cliente cancela / admin (con motivo)
  en_camino_recogida --> cancelado: cliente cancela
  servicio_finalizado --> [*]
  cancelado --> [*]
```

Reglas de la matriz (86 transiciones permitidas, comentario de `generarMatriz()`):

| Quién (`RolMotor`) | Qué puede hacer | ¿Motivo? |
|---|---|---|
| `conductor` | Avanzar de a un paso, del hito 2 al 10 (`conductor_asignado` → … → `vehiculo_entregado`) | No |
| `admin` | Asignar (1→2) y finalizar (10→`servicio_finalizado`) | No |
| `admin` | Cancelar desde los hitos 1, 2 y 3 | Sí (10 a 500 caracteres) |
| `admin` | Corregir entre los hitos 2 a 10 (retroceder, saltar o avanzar) | Sí |
| `sistema` | Solo finalizar (10→`servicio_finalizado`); nunca llega por HTTP | No |
| `cliente` | No figura en el motor: cancela por sus rutas (`GET /servicios/:id/cancelacion`, `POST /servicios/:id/cancelar`); solo se puede en `solicitado`, `conductor_asignado` y `en_camino_recogida` | No |

Sin salida desde `servicio_finalizado` ni `cancelado`, ni siquiera para el admin.

Dónde se aplica cada transición (leído en el código):

- **Motor genérico:** `POST /servicios/:id/transicion` (roles `conductor` y `admin`) → función SQL `cambiar_estado_servicio` (SECURITY DEFINER). Las precondiciones de otras historias se registran en `PRECONDICIONES_TRANSICION` (`servicios.module.ts:118`); hay candados equivalentes en la base: migraciones `hu15_c_candado_estado` (hacia `en_camino_lavadero`), `hu18_c_candado_es425` (hacia `vehiculo_entregado`) y `hu19_e_candado_es426`.
- **Asignación:** `POST /asignaciones/:id/aceptar` actualiza `servicios` directamente (`estado = 'conductor_asignado'`, solo si sigue en `solicitado` y `estado_pago = 'pagado'`), sin pasar por `cambiar_estado_servicio`; el historial lo registra un trigger de la base (según el comentario del código). Si la regla de la matriz y este atajo divergen es **(por confirmar)**: no se leyó el cuerpo del trigger de `historial_estados`, cuyo `CREATE TABLE` no está en el repositorio.
- **Cancelación del cliente:** función SQL `cancelar_servicio_cliente`; la regla (estados, umbral de minutos, tarifa) vive en `cancelacion_evaluar`.
- **Finalización:** `confirmar-entrega` hace `en_camino_regreso → vehiculo_entregado` (conductor) y luego `vehiculo_entregado → servicio_finalizado` (sistema) y crea la fila de `liquidaciones_servicio`.

## 3. Flujos críticos (secuencia)

### 3.1 Solicitud, pago y asignación

```mermaid
sequenceDiagram
  autonumber
  participant C as App cliente
  participant API as Backend NestJS
  participant DB as Supabase (Postgres)
  participant MP as Megapagos
  participant CR as Cron (cada 1 min / 5 min)
  participant R as Redis
  participant RT as Supabase Realtime
  participant D as App conductor

  C->>API: POST /servicios/con-pago {servicio, pago}<br/>(@Roles cliente, @RequiereAceptacion servicio)
  API->>DB: inserta servicios (estado=solicitado; precio lo fija un trigger)
  API->>MP: crea transacción PSE / Bre-B
  API->>DB: registrar_intento_pago_hu21
  API-->>C: 201 + datos para ir al banco
  C->>MP: paga en el banco
  MP-->>C: redirige a GET /pagos/megapagos/retorno/:idRequest
  C->>API: retorno (público, con límite de tasa)
  API->>MP: consulta estado
  API->>DB: sincronizar_intento_pago_hu21 (estado_pago=pagado)
  Note over CR,DB: conciliación cada 5 min por si el cliente no vuelve (hu21-conciliacion-pagos)
  CR->>DB: hu08: servicios solicitado + pagado con recogida en las próximas 2 h
  CR->>DB: conductores_cercanos(lat, lon, límite)
  CR->>R: guarda oferta (TTL 120 s)
  CR->>RT: broadcast de la oferta a cada conductor
  RT-->>D: oferta
  D->>API: POST /asignaciones/:id/aceptar
  API->>R: lock Lua SETNX (el primero gana)
  API->>DB: UPDATE servicios SET estado=conductor_asignado WHERE estado=solicitado AND estado_pago=pagado
  API->>RT: broadcast en canal asignaciones_estado
  API-->>D: 200 {resultado: asignado}
  API--)C: correo de confirmación (asíncrono)
```

Si el conductor pierde el lock responde `409 Este servicio ya fue asignado a otro conductor`; si la base ya no lo tiene en `solicitado` o sin pago, revierte el lock y responde `409 El servicio ya no está disponible para asignación`.

### 3.2 Inspección inicial, lavado y entrega

```mermaid
sequenceDiagram
  autonumber
  participant D as App conductor
  participant API as Backend
  participant DB as Postgres
  participant ST as Storage
  participant V as Visión IA (apagada por defecto)
  participant C as App cliente

  D->>API: POST /servicios/:id/transicion → inspeccion_inicial
  D->>API: POST /servicios/:id/inspeccion (abre)
  loop por cada ángulo exigido
    D->>API: POST …/inspeccion/fotos (JPEG, multipart)
    API->>ST: guarda en inspecciones-fotos (privado)
    API->>V: ¿es un vehículo? (solo si VISION_* completas)
    D->>API: POST …/fotos/:fotoId/confirmar
  end
  D->>API: POST …/inspeccion/cerrar
  D->>API: POST /servicios/:id/reporte-inicial
  API->>V: detector de daños (solo si DANOS_IA_ACTIVA=true)
  D->>API: POST …/reporte-inicial/enviar
  C->>API: POST …/reporte-inicial/responder {aceptar}
  API->>DB: reporte → aceptado
  D->>API: transición → en_camino_lavadero (precondición: reporte aceptado)
  D->>API: POST /servicios/:id/llegada-lavadero
  D->>API: POST /servicios/:id/iniciar-lavado {evidencias[1..8]}
  D->>API: POST /servicios/:id/finalizar-lavado {archivoPath}
  D->>API: transición → en_camino_regreso
  D->>API: POST /servicios/:id/inspeccion-final … (mismas fotos, tipo final)
  D->>API: POST /servicios/:id/reporte-comparativo
  API->>V: comparador inicial vs final (COMPARATIVO_IA_ACTIVA + alcance)
  D->>API: …/reporte-comparativo/confirmar
  C->>API: …/reporte-comparativo/responder (valida o desacuerdo)
  D->>API: POST /servicios/:id/confirmar-entrega {latitud, longitud}
  API->>DB: en_camino_regreso → vehiculo_entregado → servicio_finalizado
  API->>DB: liquidaciones_servicio (porcentajes lavadero/conductor)
```

Si el cliente no acepta el reporte inicial queda `con_discrepancia` y el conductor puede ajustarlo (`POST …/reporte-inicial/ajustar`, nueva versión). Si el comparativo termina en `con_desacuerdo`, lo resuelve un administrador (`POST …/reporte-comparativo/resolver`, motivo de 10 a 500 caracteres).

### 3.3 Pago (detalle y reintento)

```mermaid
sequenceDiagram
  autonumber
  participant C as App cliente
  participant API as Backend
  participant MP as Megapagos
  participant DB as Postgres
  participant CR as Cron conciliación (*/5)

  C->>API: GET /pagos/megapagos/bancos
  API->>MP: lista de bancos PSE
  C->>API: POST /servicios/con-pago (pago: pse|breb)
  API->>MP: login + crea transacción
  API->>DB: pagos / pagos_intentos
  C->>API: GET /pagos/servicio/:id/estado (límite 30/min)
  API->>MP: consulta el estado
  alt rechazado o vencido
    C->>API: POST /pagos/servicio/:id/reintentar (límite 10 por 15 min)
  end
  CR->>DB: intentos pendientes (lote de 50, los más antiguos primero)
  CR->>MP: consulta y sincroniza
  Note over DB: trigger anula el pago si el servicio se cancela (hu21)
```

## 4. Roles y permisos

Roles (`backend/src/auth/domain/rol.ts`): `cliente`, `conductor`, `admin`, `lavadero`. Al registrarse solo se puede elegir `cliente`, `conductor` o `lavadero`; `admin` nunca.

Guards globales (`APP_GUARD`, en este orden, `app.module.ts`):

```mermaid
flowchart TD
  REQ[Petición HTTP] --> J{"JwtAuthGuard<br/>¿@Public()?"}
  J -- sí --> OK[Controlador]
  J -- no --> T["Verifica el Bearer con el JWKS de Supabase<br/>401 si falta o expiró"]
  T --> E["EstadoCuentaGuard<br/>401 cuenta eliminada · 403 CUENTA_DESACTIVADA<br/>503 si no puede leer el estado"]
  E --> RG{"RolesGuard"}
  RG -->|"user.role = null y sin @AllowWithoutRole"| F1[403 Completa tu registro]
  RG -->|"rol no incluido en @Roles"| F2[403 No tienes permiso]
  RG --> P["PoliticasGuard<br/>re-aceptación de documentos vigentes<br/>(salvo @PermitePoliticasPendientes)"]
  P --> A["RequiereAceptacionGuard<br/>@RequiereAceptacion('biometria'|'servicio'|…)<br/>403 con code solo para 'servicio'"]
  A --> OK
```

Decoradores (`backend/src/auth/presentation/decorators/`, `cuenta/presentation/decorators/`, `legal/presentation/decorators/`): `@Public()`, `@Roles(...)`, `@AllowWithoutRole()`, `@CurrentUser()`, `@PermiteCuenta('desactivada','eliminando')`, `@PermitePoliticasPendientes()`, `@RequiereAceptacion(tipo)`. Además `AdministradorGuard` (`@UseGuards`) en los controladores `admin/*` del panel: deja pasar si `user.role === 'admin'` o si el usuario figura en la tabla `administradores`; falla cerrado con 503.

Matriz resumida (detalle por ruta en [api.md](api.md)):

| Área | cliente | conductor | lavadero | admin |
|---|:-:|:-:|:-:|:-:|
| Auth, `/me`, aceptaciones, cuenta | ✔ | ✔ | ✔ | ✔ (no elimina su cuenta desde la app) |
| Catálogo, crear/editar/cancelar servicio, devoluciones | ✔ | — | — | — |
| Ofertas y asignación, ubicación, disponibilidad, ganancias | — | ✔ | — | — |
| Inspección (fotos, cerrar) | — | ✔ | — | lectura |
| Reportes inicial / comparativo (`TODOS` = conductor, cliente, admin; el acceso real se filtra por propiedad del servicio: ajeno → 404) | ✔ (responde) | ✔ (genera, confirma) | — | ✔ (lectura; resuelve el desacuerdo) |
| Pagos Megapagos | ✔ | — | — | ✔ |
| Chat del servicio | ✔ | ✔ | — | ✔ (y consulta de disputa) |
| Lavaderos (mi lavadero, tipos de lavado, ganancias) | lectura | — | ✔ | ✔ |
| PQRS | radica | radica | radica | gestiona |
| Panel `admin/*` (métricas, nómina, devoluciones, cuentas bancarias) | — | — | — | ✔ (`AdministradorGuard`) |

Las reglas de datos no dependen solo del backend: las tablas tienen RLS (ver [modelo-de-datos.md](modelo-de-datos.md)).

## 5. Por qué estas tecnologías (solo con lo que se ve en el repositorio)

| Decisión | Evidencia en el repositorio | Alternativa de los Lineamientos | Por qué (según el repo y las specs) |
|---|---|---|---|
| **Supabase** = Postgres + Auth + Storage + Realtime | 61 migraciones con RLS, funciones `SECURITY DEFINER` y triggers; JWT verificado por JWKS; 5 buckets; canales Realtime (`asignaciones_estado`, chat, conductores en vivo) | Backend propio con BD autoalojada, Firebase | Reúne cuatro servicios gestionados con un solo proveedor: no hay BD en Docker (`docker-compose.yml`) y las reglas críticas (matriz de estados, cancelación, candados de evidencia inmutable) quedan **en la base**, no solo en el API. Costo/límites del plan: **(por confirmar)**, no están en el repo |
| **NestJS 12** (TypeScript, ESM) | `backend/package.json`; módulos por dominio; guards globales, `ValidationPipe` con `whitelist`+`forbidNonWhitelisted`, filtro único de errores, `@nestjs/schedule`, `@nestjs/throttler` | Express plano, otros frameworks | Inyección de dependencias y guards declarativos encajan con Clean Architecture (puertos en `domain`, adaptadores en `infrastructure`); decisión registrada en ADR-001 del documento 03 |
| **Clean Architecture** por módulo | `src/<modulo>/{domain,application,infrastructure,presentation}` | Capas tradicionales | Aísla reglas de negocio de Supabase y de los proveedores de IA/pago (reemplazables) |
| **Expo / React Native** | `frontend/package.json` (Expo ~58, RN 0.88) | App nativa, web | Una base para tres roles; se prueba en Expo Go. iPhone bloqueado por la versión del SDK en Expo Go (nota del equipo, **(por confirmar)** si sigue vigente) |
| **Microservicios Python** (OCR, RUNT) | `ocr_service`, `runt_service` | Hacerlo en Node | PaddleOCR, EasyOCR y Playwright son ecosistema Python; se aíslan para no inflar el backend |
| **Redis** | `redis.service.ts`, `lock-aceptacion.lua`, cola del RUNT | Bloqueo en base | Candado atómico de «primero en aceptar» y cola de trabajos con TTL |
| **Panel admin en Vite + React** | `dashboard/` | Mismo proyecto Expo web | Despliegue independiente; consume la API con CORS (`DASHBOARD_ORIGIN`) |
| **Megapagos** (PSE y Bre-B) | `backend/src/pagos` | Mercado Pago / PayU (decisión pendiente en el documento 03) | El código implementa **solo Megapagos**; el `.env.example` de la raíz y los términos legales (`legal/terminos-clientes.md`) todavía hablan de Mercado Pago: **inconsistencia documental (por confirmar)** |

## Cómo se verificó

| Bloque | Cómo |
|---|---|
| Diagrama de componentes y notas | Leído en el código: `backend/src/app.module.ts`, `main.ts`, `common/redis/redis.service.ts`, `docker-compose.yml`, controladores de `didit` y `pagos`, `frontend/package.json`, `.env.example` |
| Máquina de estados | Leído en el código: `servicios/domain/matriz-transiciones.ts`, `servicios.module.ts`, `asignacion.controller.ts`, `finalizar-servicio-conforme.use-case.ts`, `iniciar-lavado`, `finalizar-lavado`, `registrar-llegada-lavadero` use cases y `migraciones hu15_c/hu18_c/hu19_e`. El conteo de 86 transiciones es el del comentario del código (no se ejecutó la prueba `matriz-transiciones.spec.ts` por separado; sí corrió dentro de `vitest run`: 280 archivos, 5664 pruebas en verde) |
| Secuencias | Leído en el código: controladores `servicios`, `pagos`, `inspecciones`, `reportes-*`, `asignacion.cron.ts`, `conciliacion-pagos.cron.ts`. Los pasos se infirieron de los nombres de métodos y comentarios; el orden exacto de llamadas internas **(por confirmar)** con una corrida real |
| Roles y guards | Leído en el código: `jwt-auth.guard.ts`, `roles.guard.ts`, `administrador.guard.ts`, `estado-cuenta.guard.ts`, `requiere-aceptacion.guard.ts` y decoradores. El comportamiento de `PoliticasGuard` se tomó del comentario de `app.module.ts` (no se leyó su cuerpo) |
| Justificación de tecnologías | Leído en el repositorio (`package.json`, migraciones, documento 03). Las razones de negocio o de costo no están escritas en el repo: marcadas **(por confirmar)** |
