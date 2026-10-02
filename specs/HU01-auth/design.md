# HU01 — Registro e inicio de sesión · Diseño

- **Requisitos:** [requirements.md](requirements.md) (aprobado 2026-09-24)
- **Estado:** Aprobado (Fase 2 SDD) el 2026-09-24, con los ajustes D-14 (renovación única) y D-15 / 2.1 (rol admin en dos lados)

## 1. Vista general

```mermaid
flowchart LR
  subgraph Celular["Celular (Expo Go)"]
    App["App Expo<br/>AuthContext + axios<br/>SecureStore"]
  end
  subgraph PC["Computador (red local)"]
    API["API NestJS :3000<br/>AuthModule + guards"]
  end
  subgraph Supabase
    Auth["Supabase Auth<br/>(emite JWT, JWKS)"]
    DB[("Postgres + RLS<br/>aceptaciones_politica")]
  end
  Google["Google OAuth"]

  App -- "HTTP · EXPO_PUBLIC_API_URL" --> API
  API -- "service role key: crear usuario, asignar rol, logout" --> Auth
  API -- "publishable key: login, refresh" --> Auth
  API -- "token del usuario (RLS activo)" --> DB
  API -. "JWKS (cacheado)" .-> Auth
  App -. "solo Google: signInWithOAuth / exchangeCodeForSession (publishable key)" .-> Auth
  Auth -.-> Google
```

**Principios:**
- Supabase Auth es la única fuente de tokens. La API no firma JWT.
- La API es la única que conoce la *service role key*.
- La App habla con la API para todo, **excepto** el canje OAuth de Google, que por diseño ocurre entre la App y Supabase.
- Después de cualquier login (contraseña o Google), la sesión se maneja igual: tokens en SecureStore, renovación y logout por la API.

## 2. Decisiones de diseño

| # | Decisión | Alternativa descartada | Por qué |
|---|---|---|---|
| D-1 | **Verificar el JWT localmente con JWKS** (`jose`: `createRemoteJWKSet` + `jwtVerify`, validando `iss = ${SUPABASE_URL}/auth/v1`, `aud = authenticated`, `exp` y algoritmo `ES256`). | `supabase.auth.getUser(token)` en cada petición. | El proyecto ya firma con claves asimétricas (ECC P-256), así que la verificación no necesita secreto. Es local, sin una llamada de red por petición, y `jose` cachea las llaves y las recarga si aparece un `kid` nuevo (rotación). Costo aceptado: un access token revocado sigue siendo válido hasta que vence (L-01). |
| D-2 | **El rol se lee de `payload.app_metadata.role`.** | El claim `role` de primer nivel. | El `role` de primer nivel del JWT de Supabase es el rol de Postgres (`authenticated`), no el de negocio. Confundirlos rompería el RBAC. |
| D-3 | **Registro con `auth.admin.createUser`** (`email_confirm: true`, `app_metadata: { role }`) y después `signInWithPassword` para obtener la sesión. | `auth.signUp` + `updateUserById`. | El usuario nace ya confirmado (decisión 8.1) y **con el rol en el mismo paso**, así no existe un momento en que la cuenta esté sin rol. `signUp` no permite escribir `app_metadata`. |
| D-4 | **Las aceptaciones se insertan con el token del propio usuario** (cliente de Supabase con `Authorization: Bearer <access token>`), no con la service role key. | Insertar con la service role key. | Así la inserción pasa por RLS (política «el usuario inserta sus propias filas»). Prueba que RLS sigue activo y funcionando, que es parte de la definición de terminado. |
| D-5 | **Compensación en el registro:** si falla el login posterior o la inserción de aceptaciones, la API borra el usuario con `auth.admin.deleteUser` (RF-05). | Transacción. | Auth y la tabla están en servicios distintos; no hay transacción común. Las filas de `aceptaciones_politica` se borran solas por el `on delete cascade`. |
| D-6 | **En `complete-registration` el orden es: aceptaciones primero (idempotentes) y rol al final.** Inserción con `upsert(..., { onConflict: 'user_id,tipo,version', ignoreDuplicates: true })` (`ON CONFLICT DO NOTHING`, que solo necesita la política de INSERT). Implementado en el mismo `insertAceptaciones` que usa el registro, que así también es idempotente. | Rol primero y compensar. | El rol es lo que «desbloquea» la cuenta, así que se asigna al final. Si la asignación del rol falla, un reintento no choca con el `unique` y no hace falta compensar. |
| D-7 | **Un cliente de Supabase nuevo por operación** para `signInWithPassword`, `refreshSession` y el cliente con token de usuario (`persistSession: false`, `autoRefreshToken: false`). El cliente admin sí es único. | Un cliente compartido. | `supabase-js` guarda la sesión en memoria. Con un cliente compartido, dos logins simultáneos se pisarían. Crear un cliente es barato. |
| D-8 | **Guards globales** (`APP_GUARD`): toda ruta exige token salvo las marcadas con `@Public()`. | `@UseGuards` en cada controlador. | Seguro por defecto: una ruta nueva olvidada queda protegida, no abierta. |
| D-9 | **Rate limit con `@nestjs/throttler`**, solo en `POST /auth/login` (5 / 15 min) y `POST /auth/register` (10 / h), por IP, almacenamiento en memoria. | Guard global. | Solo esas rutas lo piden (RNF-05). La memoria alcanza para el MVP (una sola instancia); se reinicia al reiniciar la API. |
| D-10 | **Al abrir la App, siempre se renueva la sesión** (`POST /auth/refresh`) si hay refresh token guardado. | Decodificar el access token en la App y decidir. | Una sola llamada da tokens frescos **y** el usuario con su rol actual (sirve también después de `complete-registration` y si cambian el rol en Supabase). Evita lógica de JWT en la App. |
| D-11 | **Navegación con `expo-router`** y `Stack.Protected` según el estado de sesión. | React Navigation manual. | Viene con la plantilla de Expo, es compatible con Expo Go, y `Stack.Protected` expresa directamente «qué pantallas existen en cada estado». |
| D-12 | **Cliente HTTP `axios`** con interceptores. | `fetch` con envoltorio propio. | El interceptor de respuesta con reintento es el caso típico de axios; menos código propio. |
| D-13 | **Google: `supabase-js` en la App con `flowType: 'pkce'`, `persistSession: false`, `autoRefreshToken: false`, `detectSessionInUrl: false`.** | Persistir la sesión con `supabase-js`. | RF-27: `supabase-js` solo hace el canje. El `code_verifier` de PKCE queda en memoria mientras el navegador está abierto. Después del canje, los tokens pasan a SecureStore y el cliente de Supabase no se vuelve a usar. **No se llama a `supabase.auth.signOut()` en la App**, porque revocaría la sesión recién obtenida. |
| D-14 | **Un solo punto de renovación en la App: `refrescarSesion()`** con una promesa compartida. La usan el arranque (5.2) y el interceptor (5.3). | Una renovación en el arranque y otra en el interceptor. | El refresh token es de un solo uso. Si el arranque y una petición con `401` renuevan en paralelo con el mismo token, la segunda falla y cierra la sesión sin motivo. |
| D-15 | **El rol admin vive en dos lugares y ambos deben coincidir** (ver 2.1). | Unificar la fuente de verdad en esta HU. | Unificar exigiría cambiar `es_admin()` o las políticas RLS, y el esquema no se modifica en esta HU. |

### 2.1 Fuente de verdad del rol admin

Hay dos comprobaciones de «es admin», cada una en su capa:

| Capa | Qué revisa | Qué protege |
|---|---|---|
| API (NestJS) | `app_metadata.role = 'admin'` en el JWT (`RolesGuard`) | rutas con `@Roles('admin')`, por ejemplo `GET /admin/ping` |
| Base de datos (RLS) | la función `es_admin()`, que busca `auth.uid()` en la tabla `administradores` | lecturas y escrituras de admin en las tablas (por ejemplo, ver todas las filas de `aceptaciones_politica`) |

**Regla: todo administrador debe existir en los dos lados.** Si solo tiene `app_metadata.role = 'admin'`, pasa los guards de la API pero RLS le niega los datos. Si solo está en `administradores`, RLS le da acceso pero la API responde `403`.

- **Admin existente (RF-24):** el script de una sola vez de `tasks.md` asigna `app_metadata.role = 'admin'` **solo** al usuario de `flashwashlavaautos@gmail.com` que ya tiene fila en `administradores` (la condición `exists` lo garantiza).
- **Admins futuros:** crear un admin requiere las dos cosas: (1) la fila en `administradores` con su `user_id` y (2) `app_metadata.role = 'admin'` en `auth.users`. Esta HU no incluye una pantalla ni un endpoint para hacerlo; hasta que exista (HU del panel de admin), se hace con un script SQL equivalente al de RF-24. Después de asignar el rol, la persona debe renovar la sesión (o volver a entrar) para que su JWT lo traiga.

## 3. Diagramas de secuencia

### 3.1 Registro (correo/contraseña)

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant App
  participant API as API NestJS
  participant Auth as Supabase Auth
  participant DB as Postgres (RLS)

  P->>App: correo, contraseña, rol, ☐ términos, ☐ privacidad
  App->>App: valida (casillas marcadas, regla de contraseña)
  App->>API: POST /auth/register
  API->>API: Throttler (10/h por IP) → ValidationPipe (DTO)
  alt DTO inválido (casilla falsa, rol ≠ cliente/conductor, contraseña débil)
    API-->>App: 400 { statusCode, message }
  end
  API->>Auth: admin.createUser(email, password, email_confirm: true, app_metadata.role)
  alt correo ya existe
    Auth-->>API: email_exists
    API-->>App: 409 «Ya existe una cuenta con este correo»
  end
  Auth-->>API: user.id
  API->>Auth: signInWithPassword (cliente nuevo, publishable key)
  Auth-->>API: access token (con app_metadata.role) + refresh token
  API->>DB: INSERT aceptaciones_politica ×2 (terminos, privacidad · 1.0) con token del usuario
  alt falla el login o el INSERT
    API->>Auth: admin.deleteUser(user.id)
    API-->>App: 500 «No se pudo completar el registro. Intenta de nuevo»
  end
  API-->>App: 201 { accessToken, refreshToken, expiresAt, user: { id, email, role } }
  App->>App: guarda tokens en SecureStore → estado conSesion
  App-->>P: Home según rol
```

### 3.2 Inicio de sesión (correo/contraseña)

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant App
  participant API as API NestJS
  participant Auth as Supabase Auth

  P->>App: correo, contraseña
  App->>API: POST /auth/login
  API->>API: Throttler (5 / 15 min por IP)
  alt límite excedido
    API-->>App: 429 «Demasiados intentos…» (no se llama a Supabase)
  end
  API->>Auth: signInWithPassword (cliente nuevo)
  alt invalid_credentials (correo inexistente o contraseña errada)
    API-->>App: 401 «Correo o contraseña incorrectos»
  end
  Auth-->>API: sesión
  API-->>App: 200 { accessToken, refreshToken, expiresAt, user }
  App->>App: SecureStore → estado según user.role
```

### 3.3 Renovación automática (interceptor)

```mermaid
sequenceDiagram
  autonumber
  participant App as App (axios)
  participant API as API NestJS
  participant Auth as Supabase Auth

  App->>API: GET /me (Bearer access vencido)
  API->>API: JwtAuthGuard: jwtVerify → exp vencido
  API-->>App: 401
  App->>App: ¿ya hay un refresh en curso? → sí: espera esa misma promesa
  App->>API: POST /auth/refresh { refreshToken } (instancia axios sin interceptores)
  API->>Auth: refreshSession(refresh_token) (cliente nuevo)
  alt refresh inválido / usado / revocado
    Auth-->>API: refresh_token_not_found | refresh_token_already_used | session_not_found
    API-->>App: 401 «Tu sesión expiró. Inicia sesión de nuevo»
    App->>App: borra SecureStore → estado sinSesion + mensaje
  else válido
    Auth-->>API: nuevo par (el refresh anterior queda invalidado)
    API-->>App: 200 { accessToken, refreshToken, expiresAt, user }
    App->>App: guarda el nuevo par
    App->>API: reintenta GET /me una sola vez (marca _retry)
    API-->>App: 200
  end
```

### 3.4 Cierre de sesión

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant App
  participant API as API NestJS
  participant Auth as Supabase Auth

  P->>App: «Cerrar sesión»
  App->>API: POST /auth/logout (Bearer access)
  API->>API: JwtAuthGuard (permitido aunque no tenga rol)
  API->>Auth: admin.signOut(accessToken, 'local')
  Note right of Auth: revoca el refresh token de esta sesión.<br/>El access token vive hasta su exp (L-01).
  API-->>App: 204
  App->>App: borra SecureStore (también si la llamada falló) → sinSesion
  App-->>P: Login
```

### 3.5 Google: primer ingreso y «Completa tu registro»

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant App
  participant WB as expo-web-browser
  participant Auth as Supabase Auth
  participant G as Google
  participant API as API NestJS
  participant DB as Postgres (RLS)

  P->>App: «Continuar con Google»
  App->>App: redirectTo = AuthSession.makeRedirectUri() (exp://IP:8081)
  App->>Auth: signInWithOAuth({ provider: google, redirectTo, skipBrowserRedirect: true }) · PKCE
  Auth-->>App: url de autorización (verifier queda en memoria)
  App->>WB: openAuthSessionAsync(url, redirectTo)
  WB->>G: consentimiento
  alt la persona cancela / cierra
    WB-->>App: { type: 'cancel' | 'dismiss' }
    App-->>P: sigue en Login, sin mensaje
  end
  G->>Auth: callback
  Auth-->>WB: redirect exp://…?code=XYZ
  WB-->>App: { type: 'success', url }
  App->>Auth: exchangeCodeForSession(code)
  Auth-->>App: sesión (sin app_metadata.role si es nuevo)
  App->>App: SecureStore; role ausente → estado sinRol
  App-->>P: «Completa tu registro»
  P->>App: rol + ☐ términos + ☐ privacidad
  App->>API: POST /auth/complete-registration (Bearer)
  API->>API: JwtAuthGuard → RolesGuard (@AllowWithoutRole) → DTO
  API->>Auth: admin.getUserById → ¿ya tiene rol?
  alt ya tiene rol
    API-->>App: 409 «Tu registro ya está completo»
  end
  API->>DB: UPSERT aceptaciones ×2 (ignoreDuplicates) con token del usuario
  API->>Auth: admin.updateUserById(app_metadata.role)
  API-->>App: 200 { user: { id, email, role } }
  App->>API: POST /auth/refresh
  API-->>App: 200 (nuevo JWT con role)
  App-->>P: Home según rol
```

**Ingreso posterior con Google / correo ya existente (CA-22, CA-24):** mismo flujo hasta el canje; la sesión ya trae `app_metadata.role` → estado `conSesion` directo. En CA-24, Supabase vincula la identidad `google` al usuario existente (vinculación automática por correo verificado), así que el `id` y el rol se conservan.

## 4. API (NestJS)

### 4.1 Endpoints

Formato de error (todos): `{ "statusCode": number, "message": string }`.
Respuesta de sesión (`SessionResponse`):
```json
{
  "accessToken": "eyJ…",
  "refreshToken": "v1a…",
  "expiresAt": 1790000000,
  "user": { "id": "uuid", "email": "a@b.co", "role": "cliente" }
}
```
`role` es `"cliente" | "conductor" | "admin" | null`.

| Método y ruta | Acceso | Entrada | Respuesta OK | Errores |
|---|---|---|---|---|
| `POST /auth/register` | Público · 10/h por IP | `RegisterDto` | `201 SessionResponse` | `400` validación · `409` correo existe · `429` · `500` registro incompleto (compensado) |
| `POST /auth/login` | Público · 5/15 min por IP | `LoginDto` | `200 SessionResponse` | `400` · `401` «Correo o contraseña incorrectos» · `429` |
| `POST /auth/refresh` | Público | `RefreshDto` | `200 SessionResponse` | `400` · `401` «Tu sesión expiró. Inicia sesión de nuevo» |
| `POST /auth/logout` | Token (con o sin rol) | — | `204` | `401` |
| `POST /auth/complete-registration` | Token (con o sin rol) | `CompleteRegistrationDto` | `200 { user }` | `400` · `401` · `409` «Tu registro ya está completo» |
| `GET /me` | Token con rol | — | `200 { id, email, role }` | `401` · `403` sin rol |
| `GET /admin/ping` | `@Roles('admin')` | — | `200 { "ok": true }` | `401` · `403` |

### 4.2 DTO (`class-validator` + `class-transformer`)

`ValidationPipe` global con `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true` (RNF-07). El `exceptionFactory` devuelve el **primer** mensaje como `string`.

```ts
// Regla compartida
const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
const MSG_PASSWORD = 'La contraseña debe tener mínimo 8 caracteres e incluir letras y números';

class RegisterDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail({}, { message: 'Ingresa un correo válido' })
  email: string;

  @IsString() @Matches(PASSWORD_REGEX, { message: MSG_PASSWORD })
  password: string;                      // 72 = límite de bcrypt en Supabase

  @IsIn(['cliente', 'conductor'], { message: 'El rol debe ser cliente o conductor' })
  rol: 'cliente' | 'conductor';

  @Equals(true, { message: 'Debes aceptar los términos y condiciones' })
  aceptaTerminos: boolean;

  @Equals(true, { message: 'Debes aceptar la política de privacidad' })
  aceptaPrivacidad: boolean;
}

class LoginDto {
  @Transform(/* trim + lowercase */) @IsEmail({}, { message: 'Ingresa un correo válido' }) email: string;
  @IsString() @IsNotEmpty({ message: 'Ingresa tu contraseña' }) password: string; // sin regla de fuerza: no revelar la política en login
}

class RefreshDto {
  @IsString() @IsNotEmpty() refreshToken: string;
}

class CompleteRegistrationDto {
  @IsIn(['cliente', 'conductor'], { message: 'El rol debe ser cliente o conductor' }) rol: 'cliente' | 'conductor';
  @Equals(true, { message: 'Debes aceptar los términos y condiciones' }) aceptaTerminos: boolean;
  @Equals(true, { message: 'Debes aceptar la política de privacidad' }) aceptaPrivacidad: boolean;
}
```

### 4.3 Traducción de errores de Supabase

Se mapea por `error.code` de `AuthApiError` (nunca se reenvía el mensaje crudo, RNF-08):

| Código Supabase | HTTP | Mensaje |
|---|---|---|
| `email_exists`, `user_already_exists` | 409 | Ya existe una cuenta con este correo |
| `invalid_credentials` | 401 | Correo o contraseña incorrectos |
| `weak_password` | 400 | (MSG_PASSWORD) |
| `refresh_token_not_found`, `refresh_token_already_used`, `session_not_found`, `session_expired` | 401 | Tu sesión expiró. Inicia sesión de nuevo |
| `over_request_rate_limit` | 429 | Demasiados intentos. Intenta de nuevo en unos minutos |
| cualquier otro | 500 | Ocurrió un error inesperado. Intenta de nuevo |

### 4.4 Módulos y estructura (Clean Architecture, según el ADR)

```
backend/
├── src/
│   ├── main.ts                      # listen(0.0.0.0, PORT)
│   ├── app.module.ts                # ConfigModule, ThrottlerModule, AuthModule, APP_GUARD, APP_PIPE, APP_FILTER (así aplican también en e2e)
│   ├── config/env.validation.ts     # variables obligatorias; la API no arranca si faltan
│   ├── common/
│   │   ├── http-exception.filter.ts # respuesta uniforme { statusCode, message }
│   │   └── validation.ts            # ValidationPipe global (primer mensaje, en español)
│   └── auth/
│       ├── auth.module.ts
│       ├── domain/
│       │   ├── rol.ts               # type Rol = 'cliente'|'conductor'|'admin'; ROLES_REGISTRABLES
│       │   └── auth-user.ts         # { id, email, role: Rol | null }
│       ├── application/
│       │   ├── auth.gateway.ts      # puerto (abstract class): createUser, deleteUser, signIn, refresh,
│       │   │                        #   signOut, getUserRole, setUserRole, insertAceptaciones(token, …)
│       │   ├── token-verifier.ts    # puerto (abstract class): verify(token) → AuthUser
│       │   └── auth.service.ts      # casos de uso: register, login, refresh, logout, completeRegistration
│       ├── infrastructure/
│       │   ├── supabase-auth.gateway.ts   # implementa AuthGateway con supabase-js + mapeo de errores (4.3)
│       │   └── jwks-token-verifier.ts     # implementa TokenVerifier con jose (D-1, D-2)
│       └── presentation/
│           ├── auth.controller.ts   # /auth/*
│           ├── me.controller.ts     # GET /me
│           ├── admin.controller.ts  # GET /admin/ping
│           ├── dto/                 # 4.2
│           ├── guards/
│           │   ├── jwt-auth.guard.ts   # global; respeta @Public(); pone req.user
│           │   └── roles.guard.ts      # global; ver 4.5
│           └── decorators/
│               ├── public.decorator.ts
│               ├── roles.decorator.ts             # @Roles('admin', …)
│               ├── allow-without-role.decorator.ts
│               └── current-user.decorator.ts      # @CurrentUser() → AuthUser
└── test/
    └── auth.e2e-spec.ts
```

Los dos puertos (`AuthGateway`, `TokenVerifier`) siguen el ADR de Clean Architecture y son los puntos que se sustituyen en las pruebas; no se agregan más abstracciones.

### 4.5 Guards (orden global: `JwtAuthGuard` → `RolesGuard`)

**`JwtAuthGuard`**
1. Si la ruta tiene `@Public()` → pasa.
2. Lee `Authorization: Bearer <token>`; si falta → `401`.
3. `tokenVerifier.verify(token)` → si falla (firma, `iss`, `aud`, `exp`, formato) → `401`.
4. `req.user = { id: sub, email, role: app_metadata?.role ?? null }`; el `accessToken` también se guarda en la petición (para logout y la inserción con RLS).

**`RolesGuard`**
1. Si la ruta tiene `@Public()` → pasa.
2. Si `req.user.role` es `null`: pasa solo si la ruta tiene `@AllowWithoutRole()`; si no → `403` «Completa tu registro para continuar» (RF-33).
3. Si la ruta tiene `@Roles(...)` y el rol no está incluido → `403` «No tienes permiso para esta acción».
4. En otro caso → pasa.

El `ThrottlerGuard` se aplica solo en `login` y `register` con `@UseGuards`, y con `@SkipThrottle` para el throttler con nombre que no corresponde (D-9). Mensaje: «Demasiados intentos. Intenta de nuevo en unos minutos».

### 4.6 Seguridad adicional

- No se registran en logs cuerpos de `/auth/*`, contraseñas ni tokens (RNF-04). Los errores 500 se registran con el `code` de Supabase, sin datos personales.
- Los clientes nuevos de Supabase (D-7) se crean con `persistSession: false` y `autoRefreshToken: false`.
- La API arranca solo si existen `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SERVICE_ROLE_KEY` (validación en `ConfigModule`).
- **Nota operativa:** todas las llamadas `signInWithPassword` y `refreshSession` salen desde la IP del computador, así que cuentan contra el límite por IP de Supabase Auth. En pruebas intensivas puede aparecer `429` de Supabase; se ajusta en *Authentication → Rate Limits* del panel si hace falta.

## 5. App (Expo, en `frontend/`)

### 5.1 Estructura

```
frontend/                             # Expo SDK 57; rutas en src/app/ (convención de la plantilla)
└── src/
    ├── app/                          # expo-router: solo pantallas y layouts
    │   ├── _layout.tsx               # <AuthProvider> + Stack.Protected por estado
    │   ├── login.tsx
    │   ├── registro.tsx
    │   ├── legal/[doc].tsx           # doc = terminos | privacidad (texto provisional)
    │   ├── completar-registro.tsx
    │   └── (app)/index.tsx           # Home: HomeCliente | HomeConductor | HomeAdmin según role
    ├── api/
    │   ├── client.ts                 # axios + interceptores (5.3)
    │   └── auth.ts                   # register, login, refresh, logout, completeRegistration, me
    ├── auth/
    │   ├── AuthContext.tsx           # estado de sesión + acciones (5.2)
    │   ├── tokenStorage.ts           # expo-secure-store: get/set/clear
    │   ├── google.ts                 # flujo OAuth (5.4)
    │   └── validacion.ts             # regla de contraseña (misma regex que la API)
    ├── lib/supabase.ts               # createClient solo para Google (D-13)
    └── legal/textos.ts               # textos provisionales
```

### 5.2 Estado de sesión (`AuthContext`)

```ts
type Estado = 'cargando' | 'sinConexion' | 'sinSesion' | 'sinRol' | 'conSesion';
interface AuthState { estado: Estado; user: AuthUser | null; aviso?: string }
// acciones: login, register, loginConGoogle, completarRegistro, logout
```

| Estado | Pantallas disponibles (`Stack.Protected`) |
|---|---|
| `cargando` | splash nativo (debajo queda el login) |
| `sinConexion` | `sin-conexion` («No se pudo conectar con el servidor» + «Reintentar»); la sesión no se borra |
| `sinSesion` | `login`, `registro`, `legal/[doc]` |
| `sinRol` | `completar-registro`, `legal/[doc]` |
| `conSesion` | `(app)` (Home según `user.role`) |

**Al abrir la App (RF-17, D-10):**
1. Lee el refresh token de SecureStore. Si no hay → `sinSesion`.
2. `refrescarSesion()` (5.3, D-14):
   - `200` → guarda el nuevo par → `conSesion` si `user.role`, si no `sinRol`.
   - `401` → borra SecureStore → `sinSesion` con aviso «Tu sesión expiró…».
   - Error de red o timeout → **no** borra los tokens; muestra «No se pudo conectar con el servidor» con botón «Reintentar» (un servidor apagado no debe cerrar la sesión).

**Almacenamiento:** dos claves en SecureStore, `fw.accessToken` y `fw.refreshToken`. El usuario no se persiste (se obtiene del refresh).

### 5.3 Interceptor (`src/api/client.ts`)

- `api = axios.create({ baseURL, timeout: 10000 })`, con `baseURL = resolverApiUrl(EXPO_PUBLIC_API_URL, Constants.expoConfig.hostUri)` (`src/api/apiUrl.ts`): si la variable no está definida, usa `http://<IP que conoce Expo>:3000`, así cambiar de red no exige editar archivos (decidido el 2026-09-25).
- **Petición:** agrega `Authorization: Bearer <accessToken>` si existe.
- **`refrescarSesion(): Promise<SessionResponse>`** — única función que llama a `POST /auth/refresh` en toda la App (D-14):
  ```ts
  let enCurso: Promise<SessionResponse> | null = null;
  export function refrescarSesion() {
    if (!enCurso) {
      enCurso = (async () => {
        const refreshToken = await tokenStorage.getRefresh();
        const { data } = await axiosSinInterceptores.post('/auth/refresh', { refreshToken });
        await tokenStorage.set(data.accessToken, data.refreshToken);
        return data;
      })().finally(() => { enCurso = null; });
    }
    return enCurso;
  }
  ```
  Quien llama mientras hay una renovación en curso recibe la misma promesa. La función solo guarda tokens; **no** borra SecureStore ni cambia el estado. Cada llamador decide qué hacer según el error (`401` o error de red).
- **Respuesta `401`:**
  - Si la petición es `/auth/login`, `/auth/register` o `/auth/refresh`, o ya tiene `_retry` → rechaza sin renovar.
  - Si no: marca `_retry` y espera `refrescarSesion()`; todas las peticiones que fallaron a la vez comparten la misma promesa (RF-16).
  - Éxito → reintenta la original una vez con el nuevo access token.
  - Fallo con `401` → `clear()` en SecureStore y llama a `onSesionExpirada()` (registrado por `AuthContext`) → `sinSesion` con aviso. Fallo de red → rechaza la petición sin cerrar la sesión.
- `completarRegistro` (Google) también renueva con `refrescarSesion()`.
- Mensajes de error: la App muestra `error.response.data.message` (ya viene en español); si no hay respuesta, «No se pudo conectar con el servidor».

### 5.4 Google (`src/auth/google.ts`)

```ts
const redirectTo = AuthSession.makeRedirectUri();            // en Expo Go: exp://<IP>:8081
const { data } = await supabase.auth.signInWithOAuth({
  provider: 'google', options: { redirectTo, skipBrowserRedirect: true },
});
const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
if (res.type !== 'success') return null;                     // cancelar/cerrar → sin error (RF-28)
const code = new URL(res.url).searchParams.get('code');      // si viene error_description → mostrar mensaje genérico
const { data: s } = await supabase.auth.exchangeCodeForSession(code);
// → tokenStorage.set(s.session.access_token, s.session.refresh_token)
// → estado = s.session.user.app_metadata.role ? 'conSesion' : 'sinRol'
```

- `lib/supabase.ts` importa `react-native-url-polyfill/auto` (recomendado por Supabase para React Native) y usa las opciones de D-13.
- **PKCE en Expo Go:** si el motor JS no tiene `crypto.subtle`, `supabase-js` usa el método `plain` en vez de `S256`. Se acepta para el MVP: el `code_verifier` viaja solo por HTTPS hacia Supabase, así que una app que intercepte el redirect `exp://` obtiene el `code` pero no puede canjearlo. Se comprueba en la tarea de implementación y se anota el resultado.
- Si Android cierra la App mientras el navegador está abierto, el verificador en memoria se pierde y el canje falla. La persona ve «No se pudo iniciar sesión con Google. Intenta de nuevo».

### 5.5 Pantallas

**Estilo visual (pedido el 2026-09-24):** tema de lavado de autos en azules (`src/ui/tema.ts`): encabezado con degradado azul profundo → celeste y burbujas, logo `car-wash`, tarjeta blanca redondeada para los formularios, campos con ícono y botón principal con degradado. Componentes en `src/ui/`: `FondoLavado`, `CampoTexto`, `Boton`, `Aviso`. Dependencias: `expo-linear-gradient` y `@expo/vector-icons` (compatibles con Expo Go).

**Cuenta sin rol:** desde T26 una sesión sin rol va a «Completa tu registro» (estado `sinRol`). Si faltan `EXPO_PUBLIC_SUPABASE_*`, la App funciona igual y el botón de Google muestra «El inicio de sesión con Google no está configurado».

| Pantalla | Contenido | Validación en la App |
|---|---|---|
| **Login** | correo, contraseña, «Iniciar sesión», «Continuar con Google», enlace «Crear cuenta», aviso (sesión expirada / errores) | campos no vacíos |
| **Registro** | correo, contraseña, selector `Cliente` / `Conductor` (sin admin), ☐ «Acepto los términos y condiciones» (enlace), ☐ «Acepto la política de privacidad» (enlace); botón deshabilitado hasta que todo sea válido | correo, regla de contraseña, rol elegido, ambas casillas |
| **Legal** | título + banner «Texto provisional — no válido legalmente» + texto | — |
| **Completa tu registro** | «Hola, <correo>», selector de rol, dos casillas no premarcadas, «Continuar», «Cerrar sesión» | rol + ambas casillas |
| **Home** | «Hola, <correo>», «Tu rol: Cliente/Conductor/Administrador», «Cerrar sesión». Solo el Home admin tiene «Probar acceso admin» (llama a `/admin/ping` y muestra el resultado, para probar RBAC en el celular) | — |

## 6. Variables de entorno

### Backend (`backend/.env`; si no existe, se lee `../.env` de la raíz, que ya tiene los valores)

| Variable | Uso | ¿Secreta? |
|---|---|---|
| `SUPABASE_URL` | URL del proyecto; también `iss` y URL del JWKS (`${SUPABASE_URL}/auth/v1/.well-known/jwks.json`) | No |
| `SUPABASE_PUBLISHABLE_KEY` | clientes de login/refresh y cliente con token de usuario | No |
| `SUPABASE_SERVICE_ROLE_KEY` | cliente admin (crear/borrar usuario, rol, logout) | **Sí, solo backend** |
| `PORT` | puerto HTTP (por defecto `3000`) | No |

### App (`frontend/.env.local`)

| Variable | Uso |
|---|---|
| `EXPO_PUBLIC_API_URL` | **Opcional.** Vacía → `http://<IP de Expo>:3000` automáticamente. Definirla con `--tunnel` o si el backend está en otra máquina o en la nube. |
| `EXPO_PUBLIC_SUPABASE_URL` | solo flujo Google |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | solo flujo Google |

Todo lo que empieza por `EXPO_PUBLIC_` queda embebido en el bundle, así que **nunca** puede ir ahí la service role key. Se agregará un `frontend/.env.example` y `backend/.env.example` con los nombres, sin valores.

**Red local:** la API escucha en `0.0.0.0`. En Windows hay que permitir Node.js en el firewall para redes **privadas**, y el celular y el computador deben estar en la misma red Wi-Fi.

## 7. Dependencias

- **Backend:** `@nestjs/*` v12 (proyecto ESM, `"type": "module"`), `@nestjs/config`, `@nestjs/throttler`, `@supabase/supabase-js`, `jose` v6, `class-validator`, `class-transformer`. Pruebas: `vitest` y `supertest`; lint: `oxlint` (vienen con la plantilla de Nest 12, que reemplazó Jest y ESLint). Las dependencias se instalan con el `package-lock.json` del repo; generar el lockfile desde cero con npm 10.9 falla por un bug de npm (`edgesOut`), así que se generó con npm 11.
- **App:** plantilla de `create-expo-app` (incluye `expo-router`), `expo-secure-store`, `axios`. Para Google: `@supabase/supabase-js`, `react-native-url-polyfill`, `expo-web-browser`, `expo-auth-session`. Todas funcionan en Expo Go. Se instalan con `npx expo install` para que coincidan con el SDK de Expo Go.

## 8. Estrategia de pruebas

| Nivel | Qué | Cómo |
|---|---|---|
| Unitarias (backend) | `JwtAuthGuard`, `RolesGuard` (incluye usuario sin rol y `@AllowWithoutRole`), `AuthService` (registro OK, compensación, `complete-registration` 409, mapeo de errores), `JwksTokenVerifier` (firma inválida, `exp`, `iss`, `aud`, extracción de `app_metadata.role`) | Vitest. `AuthGateway` falso. Para el verificador: par de llaves ES256 generado en la prueba con `jose` y `createLocalJWKSet`. |
| e2e (backend) | Todos los endpoints de 4.1 con sus códigos: 201/400/409/429 en registro, 200/401/429 en login, 200/401 en refresh, 204 en logout, 403/200 en `/admin/ping`, 403 sin rol en `/me`, 200/409 en `complete-registration` | Vitest + supertest sobre `AppModule` real, con `AuthGateway` falso y `TokenVerifier` apuntando al JWKS local de prueba. No crean usuarios reales en Supabase. |
| Humo contra Supabase real | registro → fila en `aceptaciones_politica` con RLS activo → login → refresh → logout → refresh viejo da 401 | Lista de comandos `curl` en el README + consulta SQL de verificación. |
| Manual (App) | Todos los CA en un celular con Expo Go | Lista de verificación en `tasks.md`. |

## 9. Trazabilidad

| Requisito | Dónde se resuelve |
|---|---|
| RF-01, RF-04, RF-05 | 3.1 · D-3, D-4, D-5 · `AuthService.register` |
| RF-02, RF-03, RF-06, RF-08, RF-09 | 4.2 DTO · 5.5 Registro |
| RF-07, RF-11 | 4.3 mapeo |
| RF-10, RF-12 | 3.2 · D-9 |
| RF-13 a RF-17 | 5.2, 5.3 · D-10 |
| RF-18 | 3.4 |
| RF-19 a RF-22, RF-33 | 4.5 guards · D-1, D-2, D-8 |
| RF-23 | 5.5 Home |
| RF-24 | script SQL en `tasks.md` |
| RF-25 a RF-32 | 3.5 · 5.4 · D-6, D-13 |
| RNF-01 a RNF-07 | 4.6 · 6 · D-1, D-9 |
| RNF-08, RNF-09 | 4.3 · `http-exception.filter.ts` |
| RNF-10, RNF-11 | 6 · 7 |
| RNF-12 | 8 |
