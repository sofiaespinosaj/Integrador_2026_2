# HU32 — Políticas legales y aceptación · Diseño

- **Requisitos:** [requirements.md](requirements.md) (aprobado 2026-09-30) · **Documentos:** [legal/](../../legal/) (Fase 2 aprobada)
- **Estado:** Aprobado (Fase 3 SDD) el 2026-09-30, con los ajustes de migración, estado `sinVerificar`, alternativa a Vercel y prueba de tablas.
- **Base:** `develop` @ `ecf40c4`

## 1. Vista general

```mermaid
flowchart LR
  subgraph Repo["Repositorio (git)"]
    MD["legal/*.md<br/>fuente única, con versión"]
  end
  MD -- "npm run legal:sync" --> DB
  MD -- "build del sitio (CI)" --> WEB
  subgraph Supabase
    DB[("documentos_legales<br/>aceptaciones_politica<br/>verificaciones_rostro")]
  end
  WEB["Sitio estático público<br/>(Vercel)"]
  API["API NestJS<br/>LegalModule · RetencionModule"]
  APP["App Expo"]
  DIDIT["Didit"]
  APP -- "GET /legal · /aceptaciones" --> API
  API --> DB
  API -- "DELETE sesión a los 30 días" --> DIDIT
  APP -. "enlace «ver en la web»" .-> WEB
  Play["Google Play / público"] -.-> WEB
```

- **`legal/*.md` es la fuente única.** La versión va en el encabezado de cada archivo.
- **`npm run legal:sync`** (script del backend, con la service role key) copia el contenido y la versión de cada archivo a la tabla `documentos_legales` y activa la versión nueva.
- **La API** sirve los documentos a la app, registra las aceptaciones, bloquea el uso si falta una aceptación y borra las fotos biométricas a los 30 días.
- **Un sitio estático** generado desde `legal/` da la **URL pública** que pide Google Play.

## 2. Decisiones de diseño

| # | Decisión | Alternativa descartada | Por qué |
|---|---|---|---|
| DD-1 | **Tabla `documentos_legales`** con `(tipo, version)`, contenido, fecha de vigencia y `activo`; se llena desde `legal/` con `npm run legal:sync` | Manifiesto JSON generado en el backend | La base de datos puede **garantizar** que solo se acepte la versión vigente: la política RLS de inserción de `aceptaciones_politica` lo comprueba, y una llave foránea `(tipo, version)` impide aceptar versiones que no existen. Con un manifiesto, esa garantía solo existiría en el código de la API, y un usuario podría insertar directo en Supabase con la clave pública (CA-12). También permite saber qué falta aceptar con una sola consulta. |
| DD-2 | **URL pública: sitio estático en Vercel**, generado desde `legal/` en cada push a `develop`/`main` | (a) La API: corre en red local y no es accesible desde internet. (b) Supabase Storage o Edge Functions: sirven el HTML como `text/plain` en el dominio por defecto **[VERIFICAR]**. (c) GitHub Pages: el repositorio es privado y Pages privado requiere plan de pago. | Vercel publica sitios estáticos gratis desde repositorios privados y da una URL fija (`https://<proyecto>.vercel.app/politica-tratamiento-datos`). No depende de la API ni de la red local. Cuando el backend se despliegue, la API también puede servir las páginas, pero la URL del sitio no cambia. |
| DD-3 | **Re-aceptación como un guard global** (`PoliticasGuard`) y un estado nuevo en la app (`politicasPendientes`), igual que `sinRol` en HU01 | Revisar solo en la app | Con solo la app, una llamada directa a la API se saltaría la re-aceptación (RF-13). El guard usa una caché en memoria de 60 s por usuario, que se invalida al aceptar, para no consultar la base en cada petición. |
| DD-4 | **Las aceptaciones las inserta la API** con el token del usuario (pasa por RLS), tomando la versión de `documentos_legales` | Que la app inserte directo en Supabase | La versión la decide el servidor (RF-11). RLS sigue activo y valida la versión vigente como segunda barrera. |
| DD-5 | **Autorización biométrica: un componente que envuelve** a `BotonEscanearCedula` y `BotonVerificacionDidit`, más un guard `@RequiereAceptacion('biometria')` en la API | Modificar los componentes de HU02 y HU31 | Cumple RF-18: los componentes de tus compañeros no cambian por dentro. El guard hace que la regla no dependa de la app (RF-16). |
| DD-6 | **Retención con `@nestjs/schedule` en el backend**, diaria, que procesa **todo lo vencido** (no solo lo del día) y también corre al arrancar. **Respaldo:** retención de 1 mes configurada en la consola de Didit. | `pg_cron` + `pg_net` en Supabase | `pg_cron` no está habilitado (H-10) y la llamada a Didit necesita la API key, que tendría que vivir en la base de datos. Como el backend todavía corre en un computador, la tarea se pone al día cada vez que arranca, y el respaldo de Didit borra aunque el backend esté apagado. Cuando el backend se despliegue, corre todos los días. |
| DD-7 | **Borrado en Didit con su API** (`DELETE /v3/session/{id}/delete/`), guardando el `session_id` en `verificaciones_rostro` | Solo la retención de la consola | La consola borra al mes **como mínimo**; la API permite cumplir exactamente los 30 días y dejar constancia de cada borrado (RF-21). |
| DD-8 | **Identidad y «perfil completo» salen de `clientes`/`conductores`** (S-1 a S-4). La API los agrega a la sesión en login, refresh y `/me` | Seguir leyéndolos del JWT (`user_metadata`) | `user_metadata` es editable por el usuario. Las tablas solo las escribe el backend con la service role key. |
| DD-9 | **Visor de documentos con `react-native-markdown-display`** | Convertir a HTML y usar un WebView | Es JavaScript puro (funciona en Expo Go), muestra el mismo Markdown de `legal/` y respeta el tema de la app. |

## 3. Diagramas de secuencia

### 3.1 Aceptación en el registro

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant App
  participant API
  participant DB as Supabase (RLS)

  App->>API: GET /legal (lista de vigentes)
  API->>DB: documentos_legales where activo
  API-->>App: [{tipo, slug, titulo, version}]
  P->>App: elige rol → ve casillas (no premarcadas) de los documentos del registro de su rol + aviso de privacidad
  P->>App: marca todas y envía
  App->>API: POST /auth/register {email, password, rol, aceptaciones:[tipos]}
  API->>API: valida que aceptaciones == documentos del registro del rol (cliente: terminos, privacidad; conductor: terminos_conductor, privacidad, antecedentes)
  alt falta alguna
    API-->>App: 400 «Debes aceptar …»
  end
  API->>DB: crear usuario (HU01) → sesión
  API->>DB: INSERT aceptaciones_politica (tipo, version vigente del servidor) con el token del usuario
  Note over DB: RLS: user_id = auth.uid() y (tipo, version) activo en documentos_legales
  alt falla el INSERT
    API->>DB: borrar usuario (compensación HU01)
    API-->>App: 500
  end
  API-->>App: 201 Sesion (user.politicasPendientes = [])
```

«Completa tu registro» (Google) sigue el mismo flujo con `POST /auth/complete-registration {rol, aceptaciones}`.

### 3.2 Re-aceptación por cambio de versión

```mermaid
sequenceDiagram
  autonumber
  actor E as Equipo
  participant Sync as legal:sync
  participant DB as Supabase
  actor P as Persona
  participant App
  participant API

  E->>E: edita legal/politica-tratamiento-datos.md y sube la versión a 2.1
  E->>Sync: npm run legal:sync
  Sync->>DB: inserta (privacidad, 2.1) activo; desactiva (privacidad, 2.0)
  P->>App: abre la app
  App->>API: POST /auth/refresh
  API->>DB: pendientes = documentos del registro del rol cuya versión activa no está aceptada
  API-->>App: 200 Sesion (user.politicasPendientes = ["privacidad"])
  App->>App: estado = politicasPendientes → pantalla «Actualizamos nuestras políticas»
  opt intenta usar la API igual
    App->>API: GET /me
    API-->>App: 403 «Debes aceptar la nueva versión de nuestras políticas» (PoliticasGuard)
  end
  P->>App: lee, marca la casilla (no premarcada) y acepta
  App->>API: POST /aceptaciones {tipo:"privacidad"}
  API->>DB: INSERT (privacidad, 2.1, now())
  API->>API: invalida la caché del guard para ese usuario
  API-->>App: 201 {tipo, version:"2.1", aceptadoAt}
  App->>API: POST /auth/refresh
  API-->>App: 200 Sesion (politicasPendientes = [])
  App-->>P: Home
```

### 3.3 Autorización biométrica antes de Didit

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant W as ConAutorizacionBiometrica
  participant App as Botón Didit / cédula (HU31 / HU02)
  participant API
  participant DB as Supabase
  participant Didit

  P->>W: abre la pantalla de verificación (Perfil)
  W->>API: GET /aceptaciones/estado?tipo=biometria
  API-->>W: {aceptada:false, versionVigente:"1.0", versionAceptada:null}
  W-->>P: autorización biométrica: qué datos, que es sensible y facultativo, Didit en la UE, borrado a 30 días; casilla sin marcar
  alt no autoriza
    W-->>P: «Sin esta autorización no podemos verificar tu identidad ni prestarte el servicio» + Cerrar sesión / Volver luego
  else autoriza
    P->>W: marca y confirma
    W->>API: POST /aceptaciones {tipo:"biometria"}
    API->>DB: INSERT (biometria, 1.0, now())
    W->>App: ahora sí muestra el botón original
    P->>App: «Verificar identidad con Didit»
    App->>API: POST /didit/session
    API->>API: @RequiereAceptacion('biometria') ✔
    API->>Didit: crear sesión
    API->>DB: guardar didit_session_id
    Didit-->>P: cédula, rostro, prueba de vida
    App->>API: POST /didit/verify-status
    API->>Didit: decisión (incluye MIN_AGE_NOT_REACHED si es menor)
    API->>API: si edad < 18 → rechazado
    API->>DB: verificaciones_rostro + clientes/conductores (sin datos de user_metadata)
  end
  Note over API,Didit: A los 30 días: RetencionService → DELETE sesión en Didit, borra URLs y marca fotos_eliminadas_at
```

## 4. Base de datos: migración propuesta

Archivo: `supabase/migrations/20261001000000_hu32_politicas.sql`. **No se ejecuta sin tu aprobación** (tarea 👤). RLS sigue activo en todas las tablas.

```sql
-- 1. Registro de versiones de los documentos legales
create table public.documentos_legales (
  tipo          varchar(30)  not null,
  version       varchar(20)  not null,
  slug          varchar(60)  not null,
  titulo        varchar(120) not null,
  contenido_md  text         not null,
  vigente_desde timestamptz  not null,
  activo        boolean      not null default false,
  created_at    timestamptz  not null default now(),
  primary key (tipo, version),
  constraint documentos_legales_tipo_check check (tipo in
    ('terminos','terminos_conductor','privacidad','aviso','biometria','antecedentes','servicio'))
);
-- Una sola versión activa por tipo
create unique index documentos_legales_un_activo on public.documentos_legales (tipo) where activo;

alter table public.documentos_legales enable row level security;
-- Lectura pública de las versiones activas (son documentos públicos); escritura solo con service role.
create policy documentos_legales_lectura on public.documentos_legales
  for select to anon, authenticated using (activo);

-- 2. Registrar como INACTIVAS todas las combinaciones (tipo, version) ya aceptadas,
--    para que las aceptaciones existentes cumplan la FK del paso 3.
--    (Al 2026-09-30 solo existen terminos 1.0 y privacidad 1.0, 11 filas cada una.)
insert into public.documentos_legales (tipo, version, slug, titulo, contenido_md, vigente_desde, activo)
select distinct
  a.tipo,
  a.version,
  a.tipo || '-' || a.version,
  'Versión anterior (' || a.tipo || ' ' || a.version || ')',
  '(texto anterior a HU32; ya no está vigente)',
  min(a.aceptado_at) over (partition by a.tipo, a.version),
  false
from public.aceptaciones_politica a
on conflict (tipo, version) do nothing;

-- 3. Tipos nuevos y versión obligatoria de un documento existente
alter table public.aceptaciones_politica drop constraint aceptaciones_politica_tipo_check;
alter table public.aceptaciones_politica add constraint aceptaciones_politica_tipo_check
  check (tipo in ('terminos','terminos_conductor','privacidad','biometria','antecedentes','servicio'));
alter table public.aceptaciones_politica add constraint aceptaciones_politica_documento_fk
  foreign key (tipo, version) references public.documentos_legales (tipo, version);

-- 4. El usuario solo puede aceptar la versión ACTIVA (segunda barrera de RF-11 / CA-12)
drop policy usuario_acepta_politica on public.aceptaciones_politica;
create policy usuario_acepta_politica on public.aceptaciones_politica
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.documentos_legales d
                where d.tipo = aceptaciones_politica.tipo
                  and d.version = aceptaciones_politica.version
                  and d.activo)
  );

-- 5. Retención de biométricos (H-11, RF-20, RF-21)
alter table public.verificaciones_rostro
  add column didit_session_id   text,
  add column fotos_eliminadas_at timestamptz,
  add column borrado_didit_at    timestamptz,
  add column borrado_error       text;
create index verificaciones_rostro_retencion
  on public.verificaciones_rostro (created_at) where fotos_eliminadas_at is null;
```

**Notas:**
- Las políticas existentes `usuario_ve_sus_aceptaciones` y `admin_todo` no cambian.
- **Versión inicial de `biometria`:** la consulta del 2026-09-30 no encontró aceptaciones `biometria` guardadas, así que la autorización biométrica definitiva empieza en **1.0**. Si antes de ejecutar la migración apareciera alguna, se sube `legal/autorizacion-biometricos.md` a **2.0** (igual que `terminos` y `privacidad`), para que nadie quede como si hubiera aceptado un texto que no leyó. La tarea T02 lo vuelve a comprobar.
- El `slug` de las filas inactivas no se usa para mostrar documentos: `GET /legal/:documento` solo lee filas activas.

## 5. Backend

### 5.1 Módulos

```
backend/src/
├── legal/                                   # nuevo
│   ├── domain/documento.ts                  # TipoDocumento, DOCUMENTOS_REGISTRO por rol, Documento
│   ├── application/
│   │   ├── documentos.repository.ts         # puerto: vigentes(), vigente(slug|tipo)
│   │   ├── aceptaciones.service.ts          # estado(), aceptar(), pendientes(), registrarEnAlta()
│   │   └── aceptaciones.repository.ts       # puerto: aceptadas(user), insertar(token, user, tipo, version)
│   ├── infrastructure/supabase-*.ts         # implementaciones
│   ├── presentation/
│   │   ├── legal.controller.ts              # GET /legal, GET /legal/:documento (públicos)
│   │   ├── aceptaciones.controller.ts       # GET /aceptaciones/estado, GET /aceptaciones/pendientes, POST /aceptaciones
│   │   ├── politicas.guard.ts               # global, después de RolesGuard (DD-3)
│   │   ├── requiere-aceptacion.guard.ts     # @RequiereAceptacion('biometria')
│   │   └── decorators/permite-politicas-pendientes.decorator.ts
│   └── legal.module.ts
├── retencion/                               # nuevo
│   ├── retencion-biometricos.service.ts     # ejecutar(ahora = new Date())
│   ├── retencion.scheduler.ts               # @Cron diario + al arrancar
│   └── retencion.module.ts
└── scripts/legal-sync.ts                    # npm run legal:sync
```

Cambios en módulos existentes (mínimos):
- **auth:** `RegisterDto` y `CompleteRegistrationDto` cambian `aceptaTerminos`/`aceptaPrivacidad` por `aceptaciones: TipoDocumento[]`; `AuthService.register` y `completeRegistration` delegan en `AceptacionesService.registrarEnAlta`; la sesión (`login`, `refresh`, `/me`) agrega `politicasPendientes` y el perfil desde las tablas (DD-8). `JwksTokenVerifier` deja de leer `user_metadata`. Se quita el chequeo de cédula duplicada contra `user_metadata` (S-3).
- **didit:** `@RequiereAceptacion('biometria')` en `POST /didit/session` y `POST /didit/verify-status`; guardar `didit_session_id`; sin respaldo desde `user_metadata` (S-2) ni imagen de ejemplo (rastro de H-7); rechazo por edad (RF-35); logs sin datos personales (H-6); nuevo método `DiditApiClient.deleteSession(id)`.
- **ocr:** `POST /ocr/process-id` deja de ser `@Public()` y pasa a `@RequiereAceptacion('biometria')`; log sin datos (H-6).

### 5.2 Endpoints

| Método y ruta | Acceso | Entrada | Respuesta | Errores |
|---|---|---|---|---|
| `GET /legal` | Público | — | `200 [{ tipo, slug, titulo, version, vigenteDesde }]` (solo las versiones activas de los 7 documentos, incluido el aviso de privacidad) | — |
| `GET /legal/:documento` | Público | `documento` = slug (p. ej. `politica-tratamiento-datos`) | `200 { tipo, slug, titulo, version, vigenteDesde, contenido }` (Markdown) | `404` «No encontramos ese documento» |
| `GET /aceptaciones/estado?tipo=` | Token con rol; permitido con políticas pendientes | `tipo` | `200 { aceptada, versionVigente, versionAceptada }` | `400` tipo inexistente o no aplicable al rol |
| `GET /aceptaciones/pendientes` | Token con rol; permitido con pendientes | — | `200 [{ tipo, slug, titulo, versionVigente, versionAceptada }]` | — |
| `POST /aceptaciones` | Token con rol; permitido con pendientes | `{ tipo }` | `201 { tipo, version, aceptadoAt }` (la versión la pone el servidor; idempotente) | `400` tipo inválido para el rol · `404` sin versión vigente |
| `POST /auth/register` | Público (cambia) | `{ email, password, rol, aceptaciones: TipoDocumento[] }` | igual que HU01 | `400` «Debes aceptar …» si falta un documento del registro del rol |
| `POST /auth/complete-registration` | Sin rol (cambia) | `{ rol, aceptaciones }` | igual que HU01 | igual |
| `POST /didit/session`, `POST /didit/verify-status` | + `@RequiereAceptacion('biometria')` | igual | igual | `403` «Debes autorizar el tratamiento de tus datos biométricos» |
| `POST /ocr/process-id` | Token + `@RequiereAceptacion('biometria')` (ya no público) | igual | igual | `401` sin token · `403` sin autorización |

**Tipos por rol** (`domain/documento.ts`):

| | Registro y re-aceptación | Solo con `POST /aceptaciones` |
|---|---|---|
| cliente | `terminos`, `privacidad` | `biometria`, `servicio` |
| conductor | `terminos_conductor`, `privacidad`, `antecedentes` | `biometria` |

### 5.3 DTO

```ts
const TIPOS = ['terminos','terminos_conductor','privacidad','biometria','antecedentes','servicio'] as const;

class AceptarDto {
  @IsIn(TIPOS, { message: 'Tipo de documento no válido' }) tipo: TipoDocumento;
}
class EstadoQueryDto {
  @IsIn(TIPOS, { message: 'Tipo de documento no válido' }) tipo: TipoDocumento;
}
// RegisterDto / CompleteRegistrationDto
@IsArray() @ArrayUnique() @IsIn(TIPOS, { each: true }) aceptaciones: TipoDocumento[];
// + validación en el servicio: debe contener exactamente DOCUMENTOS_REGISTRO[rol]
```

### 5.4 `PoliticasGuard` (orden global: `JwtAuthGuard` → `RolesGuard` → `PoliticasGuard`)

1. Si la ruta es `@Public()` o `@PermitePoliticasPendientes()` → pasa. Llevan este decorador: `/aceptaciones/*`, `/auth/logout`, `/auth/complete-registration`.
2. Si el usuario no tiene rol → pasa (lo maneja `RolesGuard`).
3. `pendientes = DOCUMENTOS_REGISTRO[rol]` cuya versión activa no está en sus aceptaciones (caché 60 s por usuario).
4. Si hay pendientes → `403` «Debes aceptar la nueva versión de nuestras políticas».

`@RequiereAceptacion(tipo)` hace lo mismo para un tipo concreto (`biometria`), con su propio mensaje.

### 5.5 Sesión (cambios en la respuesta de HU01)

```json
{
  "accessToken": "…", "refreshToken": "…", "expiresAt": 1790000000,
  "user": {
    "id": "uuid", "email": "a@b.co", "role": "cliente",
    "profileCompleted": true,          // existe fila en clientes/conductores (DD-8)
    "identidadVerificada": true,       // rostro_verificado en esa fila
    "names": "…", "lastNames": "…", "documentNumber": "…",  // desde la tabla, no desde user_metadata
    "politicasPendientes": []           // tipos del registro sin la versión vigente aceptada
  }
}
```

### 5.6 Retención (RF-20 a RF-22)

`RetencionBiometricosService.ejecutar(ahora)`:
1. Selecciona `verificaciones_rostro` con `created_at <= ahora - RETENCION_BIOMETRICOS_DIAS` y `fotos_eliminadas_at is null`.
2. Por cada una:
   - Si tiene `didit_session_id` → `DELETE /v3/session/{id}/delete/`. `2xx` o `404` (ya no existe) → `borrado_didit_at = ahora`. Error → `borrado_error = <código>` y **se reintenta la siguiente vez** (no marca `fotos_eliminadas_at`).
   - Borra `foto_path`; en `clientes`/`conductores` del usuario borra `foto_cedula_url` y `reconocimiento_facial_url` (si la verificación del perfil es igual de antigua); borra `identidad/<user_id>/*` en Storage si existe.
   - `fotos_eliminadas_at = ahora`, `borrado_error = null`. **No** cambia `resultado` ni `rostro_verificado` (CA-13).
3. Registra en el log solo `id` de la verificación y conteos, sin URLs ni datos personales.

`RetencionScheduler`: `@Cron('0 3 * * *', { timeZone: 'America/Bogota' })` + ejecución al arrancar (`onApplicationBootstrap`). Las pruebas llaman `ejecutar(fechaSimulada)` directamente.

### 5.7 `npm run legal:sync` (`backend/scripts/legal-sync.ts`)

1. Lee `legal/*.md` (excepto `README.md`) y toma de cada uno el título (`# …`) y la versión (`- **Versión:** x.y`).
2. Si `(tipo, version)` no existe en `documentos_legales` → la inserta con `activo = true` y `vigente_desde = now()`, y desactiva la anterior del mismo tipo (en una transacción).
3. Si ya existe con **contenido distinto** → **falla** con «Cambiaste el contenido de <archivo> sin subir la versión». Así, un cambio de texto siempre obliga a re-aceptar.
4. Muestra un resumen de qué versiones quedaron activas.

## 6. App

### 6.1 Pantallas y componentes

| Pieza | Qué hace |
|---|---|
| `app/legal/[doc].tsx` (se reescribe) | Visor: `GET /legal/:doc` → título, «Versión x · vigente desde …», contenido con `react-native-markdown-display` y enlace «Ver en la web» (`EXPO_PUBLIC_LEGAL_URL`). Ya no hay textos provisionales |
| `core/legal/textos.ts` | **Se elimina** (CA-15) |
| `core/legal/useDocumentos.ts` (nuevo) | Carga `GET /legal` para armar las casillas según el rol |
| `core/legal/AvisoPrivacidad.tsx` (nuevo) | Bloque corto con el aviso de privacidad y enlace a la política (RF-07) |
| `registro.tsx` y `completar-registro.tsx` | Casillas **no premarcadas** según el rol elegido: cliente 2, conductor 3; envían `aceptaciones: [...]`; muestran `AvisoPrivacidad` |
| `app/aceptar-politicas.tsx` (nuevo) | Estado `politicasPendientes`: «Actualizamos nuestras políticas», una casilla por documento pendiente, «Aceptar y continuar» y «Cerrar sesión» |
| `app/verifica-identidad.tsx` (nuevo) | Estado `sinVerificar`: «Verifica tu identidad», con `ConAutorizacionBiometrica` (que ya informa qué datos y para qué; ahí no se repite `AvisoPrivacidad`) envolviendo `BotonVerificacionDidit` (y `BotonEscanearCedula` si se mantiene el OCR propio), «Cerrar sesión»; al terminar, `refrescarSesion()` |
| `features/legal/ConAutorizacionBiometrica.tsx` (nuevo) | Envuelve a `BotonVerificacionDidit` y `BotonEscanearCedula` en `perfil.tsx` (DD-5). Sin autorización muestra la explicación y la casilla; con ella muestra el botón original |

### 6.2 Estados (`AuthContext`)

`Estado = 'cargando' | 'sinConexion' | 'sinSesion' | 'sinRol' | 'politicasPendientes' | 'sinVerificar' | 'conSesion'`

`entrar(sesion)`, en este orden:
1. Sin rol → `sinRol` («Completa tu registro»).
2. Con `politicasPendientes.length > 0` → `politicasPendientes` («Actualizamos nuestras políticas»).
3. Con `identidadVerificada === false` → **`sinVerificar`**: pantalla obligatoria **«Verifica tu identidad»** (`app/verifica-identidad.tsx`), con `ConAutorizacionBiometrica` envolviendo los botones de Didit y de cédula, más «Cerrar sesión».
4. Si no → `conSesion`.

En `_layout.tsx` cada estado tiene su `Stack.Protected`: `politicasPendientes` → `aceptar-politicas` y `legal/[doc]`; `sinVerificar` → `verifica-identidad` y `legal/[doc]`. Al terminar la verificación, la app llama a `refrescarSesion()` y pasa a `conSesion`.

**Perfil** sigue mostrando el estado de la verificación (verificada o no) con los datos que vienen de la API, pero ya no es el lugar donde se obliga a verificar.

**Para otras HU:** la app no es la única barrera. **HU06 (solicitar servicio) debe exigir en su endpoint `identidadVerificada = true`**, leída de `clientes`/`conductores` en el backend (no de la app ni de `user_metadata`), y responder `403` si no se cumple.

**Google:** `google.ts` deja de armar el usuario desde `user_metadata`; después del canje guarda los tokens y llama a `refrescarSesion()` para recibir el usuario calculado por la API (S-1).

### 6.3 Coordinación con HU02 y HU31

- Los componentes `BotonEscanearCedula` y `BotonVerificacionDidit` **no se modifican por dentro**.
- **DS-1 (aprobado):** «Completa tu registro» no tiene botones de verificación; en `develop` ya los quitó el commit `a434768`. La verificación se hace en la pantalla obligatoria **«Verifica tu identidad»** (estado `sinVerificar`, §6.2), que usa los mismos componentes de HU02 y HU31 envueltos en `ConAutorizacionBiometrica`. Perfil solo muestra el estado.

## 7. Contrato para HU28 (estable desde la primera semana)

HU28 (Santiago) solo necesita estas tres llamadas, con el token del cliente:

```http
GET  /legal/politica-servicio-cancelacion
→ 200 { "tipo":"servicio", "slug":"politica-servicio-cancelacion", "titulo":"…", "version":"1.0", "vigenteDesde":"…", "contenido":"# …" }

GET  /aceptaciones/estado?tipo=servicio
→ 200 { "aceptada": false, "versionVigente": "1.0", "versionAceptada": null }

POST /aceptaciones   { "tipo": "servicio" }
→ 201 { "tipo":"servicio", "version":"1.0", "aceptadoAt":"2026-10-01T15:04:05.000Z" }
```

Uso esperado en HU28: al abrir «Solicitar servicio», si `aceptada` es `false` mostrar la política (visor `legal/[doc]`) con una casilla no premarcada, y deshabilitar «Solicitar servicio» hasta llamar a `POST /aceptaciones`. `servicio` **no** entra en `politicasPendientes` ni bloquea el login.

**Semana 1 (T-contrato):** estas rutas se entregan primero, con la tabla y los datos reales, para que HU28 pueda empezar aunque el resto de HU32 siga en curso.

## 8. Variables de entorno

| Dónde | Variable | Uso |
|---|---|---|
| Backend | `RETENCION_BIOMETRICOS_DIAS` | Opcional, por defecto `30` |
| Backend | `LEGAL_DIR` | Opcional para `legal:sync`, por defecto `../legal` |
| Backend | `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` | Ya existen (HU31). La llave debe **rotarse** (👤) |
| App | `EXPO_PUBLIC_LEGAL_URL` | Opcional: URL del sitio público para «Ver en la web» |
| Vercel | — | Sin secretos: solo construye HTML desde `legal/` |

Dependencias nuevas: backend `@nestjs/schedule`; app `react-native-markdown-display` (JS puro, compatible con Expo Go); sitio: script de build con `marked` **[VERIFICAR]** licencia y versión.

## 9. Configuración fuera del código (👤)

- **Ejecutar la migración** en Supabase después de aprobarla.
- **Vercel:** crear el proyecto conectado al repositorio privado, con el comando de build del sitio legal (se deja listo en el repo), y copiar la URL en `[URL PÚBLICA DE LOS DOCUMENTOS]` y `EXPO_PUBLIC_LEGAL_URL`.
  - **Si el repositorio pertenece a una organización de GitHub** y el plan gratuito de Vercel no permite conectarlo, la alternativa es **Cloudflare Pages** o **Netlify**, con el **mismo build** (un comando que genera HTML estático en una carpeta).
- **Didit (consola):** restricción de edad para Colombia (mínimo 18, *Decline*), retención de 1 mes, sin retención de plantillas biométricas, y **rotar la API key**.
- Completar los marcadores de la empresa en `legal/` y enviar a revisión legal.

## 10. Estrategia de pruebas

| Nivel | Qué |
|---|---|
| Unitarias | `AceptacionesService` (estado, aceptar idempotente, pendientes por rol, tipos inválidos por rol), `PoliticasGuard` y `RequiereAceptacionGuard`, validación de edad (formatos `1998-04-12` y `10-MAY-1995`), `RetencionBiometricosService` con **fecha simulada** (30 días sí, 29 no, error de Didit reintenta, `404` de Didit cuenta como borrado), parser de `legal-sync` (versión, contenido cambiado sin versión) |
| e2e | `GET /legal` y `/legal/:doc` sin token (200/404); registro de cliente (2 filas) y conductor (3); registro sin un documento → 400; `estado`/`POST /aceptaciones` (contrato HU28, CA-16 a CA-18); re-aceptación: versión nueva → `/me` 403 → aceptar → 200; Didit y OCR sin `biometria` → 403; perfil no se completa editando `user_metadata` (CA-20) |
| Contra Supabase real | La migración: RLS rechaza insertar una versión no activa con la clave pública (CA-12) |
| Manual (Expo Go) | Lista en `tasks.md`: casillas, visor (incluido **cómo se ven las tablas** de la política de datos: secciones 4, 6, 9 y 10), re-aceptación, «Verifica tu identidad», autorización biométrica antes de Didit y de la cámara, menor de edad (si Didit lo permite en su modo de prueba), URL pública desde datos móviles |

## 11. Trazabilidad

| Requisito | Diseño |
|---|---|
| RF-01, RF-02 | DD-1, §4, §5.7 |
| RF-03, RF-05 | §5.2 `GET /legal/:documento` |
| RF-04 | DD-2 (Vercel), §9 |
| RF-06, RF-07 | §6.1 visor y `AvisoPrivacidad`; CA-15 elimina `textos.ts` |
| RF-08 a RF-11 | §3.1, §5.2, §5.3, DD-4, política RLS de §4 |
| RF-12 a RF-14 | §3.2, DD-3, §5.4, §6.2 |
| RF-15 a RF-18 | §3.3, DD-5, `@RequiereAceptacion`, §6.3 |
| RF-19 | `antecedentes` en el registro del conductor; HU27 usará `@RequiereAceptacion('antecedentes')` |
| RF-20 a RF-22, RF-20b | DD-6, DD-7, §5.6, columnas de §4, §9 |
| RF-23 a RF-25 | §5.1 cambios en didit y ocr; §8 |
| RF-26 a RF-29 | DD-8, §5.5, §6.2 |
| RF-37, RF-38 | §6.2 (`sinVerificar`, nota para HU06) |
| RF-30 a RF-34 | §5.2, §7 |
| RF-35, RF-36 | §3.3, §5.1 (didit), §9 (consola de Didit) |
