# HU01 — Registro e inicio de sesión · Tareas

- **Requisitos:** [requirements.md](requirements.md) · **Diseño:** [design.md](design.md)
- **Estado:** Aprobado (Fase 3 SDD) el 2026-09-24
- **Rama:** `feature/HU01-auth` · un commit por tarea (Conventional Commits)
- **Alcance del sprint:** los bloques A–E son el compromiso. El bloque F (Google) es extra; si no alcanza, pasa al siguiente sprint.

**Cómo leer esta lista**
- Las tareas se hacen **en orden**, una a la vez. Cada una dura de 1 a 3 horas como máximo.
- 👤 = la haces tú (configuración manual o una acción que requiere tu aprobación). 🤖 = la hago yo.
- Al terminar una tarea se marca `[x]` y se explica qué cambió y cómo probarlo.
- Los bloques A a E cubren correo/contraseña. El bloque F (Google) empieza **solo** cuando E esté completo.

---

## A. Preparación

### [x] T01 👤 Verificar la base de datos (solo lectura)

> **Resultado (2026-09-24):** RLS activo en `aceptaciones_politica` y `administradores`. Políticas de `aceptaciones_politica`: `usuario_acepta_politica` (INSERT, `with_check user_id = auth.uid()`), `usuario_ve_sus_aceptaciones` (SELECT, propio), `admin_todo` (ALL, `es_admin()`). No hay política de UPDATE para usuarios, así que el `upsert` de D-6 debe usar `ignoreDuplicates` (`ON CONFLICT DO NOTHING`), nunca `DO UPDATE`. `es_admin()` existe. El admin está en `administradores` (`user_id` 24d86481…, columna `rol = superadmin`), tiene contraseña y aún no tiene `app_metadata.role`. Con la *publishable key* (anon), la lectura devuelve `[]` y la inserción se rechaza por RLS. Conclusión: CA-15 se prueba en T20, sin esperar el bloque F.
Confirmar que el esquema tiene lo que el diseño supone, sin modificar nada. Se ejecuta en el *SQL Editor* de Supabase (o lo corro yo si el CLI de Supabase está autenticado).

```sql
-- 1. RLS activo
select relname, relrowsecurity from pg_class
where relname in ('aceptaciones_politica', 'administradores');
-- 2. Políticas de aceptaciones_politica (debe haber INSERT y SELECT del propio usuario)
select policyname, cmd, roles, qual, with_check from pg_policies
where tablename = 'aceptaciones_politica';
-- 3. Existe es_admin()
select proname from pg_proc where proname = 'es_admin';
-- 4. El admin existente está en administradores
select a.user_id, u.email, u.raw_app_meta_data, u.encrypted_password is not null as tiene_password
from public.administradores a join auth.users u on u.id = a.user_id;
```
- **Verificación:** `relrowsecurity = true` en ambas tablas; hay una política de INSERT con `with_check` sobre `auth.uid()`; existe `es_admin`; aparece `flashwashlavaautos@gmail.com`.
- Si algo no coincide, me detengo y propongo cómo seguir (sin tocar el esquema).
- **Relacionado con:** D-4, §2.1

### [x] T02 👤 Asignar el rol admin al administrador existente (RF-24) — **requiere tu aprobación antes de ejecutarlo**
Script de una sola vez. Asigna el rol solo si el usuario ya está en `administradores` (design.md §2.1).

```sql
update auth.users u
set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
where u.email = 'flashwashlavaautos@gmail.com'
  and exists (select 1 from public.administradores a where a.user_id = u.id);
-- Debe responder UPDATE 1. Si responde UPDATE 0, el usuario no está en administradores: detenerse.

select email, raw_app_meta_data ->> 'role' as role
from auth.users where email = 'flashwashlavaautos@gmail.com';
```
- **Verificación:** la consulta final devuelve `role = admin`.
- **Nota:** para probar CA-15 en la App, esa cuenta necesita poder iniciar sesión. Si T01 muestra `tiene_password = false`, se le asigna una contraseña desde *Authentication → Users* del panel, o se prueba cuando esté listo Google (bloque F).
- **Nota para admins futuros:** se necesita la fila en `administradores` **y** este mismo `update` (design.md §2.1).
- Se necesita antes de T20.

> **Resultado (2026-09-24):** ejecutado en el SQL Editor; `role = admin` confirmado.

---

## B. Backend (correo/contraseña)

### [x] T03 🤖 Inicializar el proyecto NestJS
- **Archivos:** `backend/` (generado con `npx @nestjs/cli new backend --skip-git --package-manager npm`), `src/main.ts`, `src/app.module.ts`, `backend/.env.example`. Se quitan el `AppController` y el `AppService` de ejemplo que genera la plantilla.
- Configurar `ConfigModule` con `envFilePath: ['.env', '../.env']` y validación de `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SERVICE_ROLE_KEY`; `listen(PORT ?? 3000, '0.0.0.0')`.
- **Verificación:** `npm run build` sin errores; `npm run start:dev` arranca y `curl http://localhost:3000/cualquiera` responde `404` en JSON; sin `SUPABASE_URL` la API no arranca y dice qué falta.

### [x] T04 🤖 Formato uniforme de errores y validación global
- **Archivos:** `src/common/http-exception.filter.ts`, `src/main.ts`.
- `ValidationPipe` con `whitelist`, `forbidNonWhitelisted`, `transform` y un `exceptionFactory` que devuelve el primer mensaje. El filtro responde siempre `{ statusCode, message }`, y los errores no controlados se convierten en `500` «Ocurrió un error inesperado. Intenta de nuevo» sin detalles internos.
- **Verificación:** `curl` a una ruta inexistente devuelve `{ "statusCode": 404, "message": "…" }` sin otros campos.
- **Relacionado con:** RNF-07, RNF-08, RNF-09

### [x] T05 🤖 Dominio y puertos
- **Archivos:** `src/auth/domain/rol.ts`, `src/auth/domain/auth-user.ts`, `src/auth/application/auth.gateway.ts`, `src/auth/application/token-verifier.ts`.
- Tipos `Rol`, `ROLES_REGISTRABLES`, `AuthUser`, `Sesion` (la forma de `SessionResponse`) y las dos clases abstractas (design.md §4.4).
- **Verificación:** `npm run build`.

### [x] T06 🤖 Verificador de JWT con JWKS
- **Archivos:** `src/auth/infrastructure/jwks-token-verifier.ts`; dependencia `jose`.
- `createRemoteJWKSet(${SUPABASE_URL}/auth/v1/.well-known/jwks.json)`; `jwtVerify` con `issuer`, `audience: 'authenticated'` y `algorithms: ['ES256']`; devuelve `AuthUser` con `role = app_metadata.role ?? null` (D-1, D-2).
- **Verificación:** se prueba en T13. Comprobación rápida: `curl ${SUPABASE_URL}/auth/v1/.well-known/jwks.json` devuelve una llave `EC` / `P-256`.

### [x] T07 🤖 Guards, decoradores y rutas de prueba de RBAC
- **Archivos:** `src/auth/presentation/guards/jwt-auth.guard.ts`, `roles.guard.ts`; `decorators/public.decorator.ts`, `roles.decorator.ts`, `allow-without-role.decorator.ts`, `current-user.decorator.ts`; `me.controller.ts`, `admin.controller.ts`; `src/auth/auth.module.ts`; `APP_GUARD` en `app.module.ts`.
- Lógica según design.md §4.5.
- **Verificación:** `GET /me` y `GET /admin/ping` sin token → `401`; con `Authorization: Bearer basura` → `401`.
- **Relacionado con:** RF-19 a RF-22, RF-33

### [x] T08 🤖 Adaptador de Supabase Auth
- **Archivos:** `src/auth/infrastructure/supabase-auth.gateway.ts`; dependencia `@supabase/supabase-js`.
- Cliente admin único (service role key) y clientes nuevos por operación (D-7). Métodos: `createUser`, `deleteUser`, `signIn`, `refresh`, `signOut`, `insertAceptaciones(token, userId)` y el mapeo de errores de design.md §4.3. (`getUserRole`, `setUserRole` y el `upsert` se agregan en T23.)
- **Verificación:** `npm run build`. Se ejercita en T09 a T11.

### [x] T09 🤖 `POST /auth/register`
- **Archivos:** `src/auth/presentation/dto/register.dto.ts`, `src/auth/application/auth.service.ts` (`register`), `src/auth/presentation/auth.controller.ts`; `ThrottlerModule` con los throttlers `login` y `registro` en `app.module.ts`.
- Flujo de design.md §3.1: `createUser` → `signIn` → `insertAceptaciones` con el token del usuario → compensación con `deleteUser` si algo falla.
- **Verificación (contra Supabase real):**
  - `curl -X POST :3000/auth/register` con datos válidos → `201` con tokens.
  - En SQL: `select tipo, version from aceptaciones_politica where user_id = '<id>'` → 2 filas; `select raw_app_meta_data->>'role' from auth.users where id = '<id>'` → `cliente`.
  - Mismo correo en MAYÚSCULAS → `409`; `aceptaTerminos: false` → `400`; `rol: "admin"` → `400`; `password: "abcdefgh"` → `400`; campo extra `app_metadata` → `400`.
- **Relacionado con:** RF-01 a RF-09, CA-01 a CA-08

> **Resultado (2026-09-24):** casos de error verificados en el puerto 3100 (sin términos, sin privacidad, `rol: admin`, 3 contraseñas débiles, correo inválido y `app_metadata` extra → `400`; correo existente en mayúsculas → `409`), sin crear usuarios. Registro real de `espinosaj.sofia@gmail.com` → `201`, `app_metadata.role = cliente`, correo confirmado, 2 filas en `aceptaciones_politica` (`terminos` y `privacidad`, `1.0`) insertadas con el token del usuario (RLS activo). Con su token: `GET /me` → `200`, `GET /admin/ping` → `403` (CA-14). Esta cuenta se conserva como cliente de prueba.

### [x] T10 🤖 `POST /auth/login` con rate limit
- **Archivos:** `dto/login.dto.ts`, `auth.service.ts` (`login`), `auth.controller.ts`.
- **Verificación:** credenciales correctas → `200`; contraseña errada y correo inexistente → mismo `401` con el mismo cuerpo; el 6.º intento en 15 minutos → `429` «Demasiados intentos…». Con el token recibido: `GET /me` → `200 { id, email, role }`; `GET /admin/ping` → `403`.
- **Relacionado con:** RF-10 a RF-12, CA-09 a CA-11, CA-14

> **Resultado (2026-09-24):** en el puerto 3100: contraseña errada, correo inexistente y correo en mayúsculas → mismo `401` «Correo o contraseña incorrectos»; sin contraseña o correo inválido → `400`; el 6.º intento → `429` sin llamar a Supabase. Login correcto con la cuenta cliente de prueba verificado en el puerto 3000 (`200`, `role = cliente`, `/me` → `200`).

### [x] T11 🤖 `POST /auth/refresh` y `POST /auth/logout`
- **Archivos:** `dto/refresh.dto.ts`, `auth.service.ts` (`refresh`, `logout`), `auth.controller.ts`.
- **Verificación:** refresh válido → `200` con un par nuevo; usar el refresh **anterior** otra vez → `401`; `logout` → `204`, y después el refresh de esa sesión → `401`.
- **Relacionado con:** RF-14, RF-15, RF-18, CA-12, CA-13, CA-18

> **Resultado (2026-09-24):** verificado en el puerto 3100 con un usuario temporal (`+t11`, borrado al final): refresh → `200` con un par nuevo; después de usar el nuevo, reusar el anterior → `401` (L-05: antes de eso Supabase lo acepta); logout → `204` y el refresh de esa sesión → `401`; el access token de la sesión cerrada sigue sirviendo en `/me` hasta su `exp` (L-01); logout repetido → `204` (se corrigió: Supabase responde `AuthSessionMissingError` y antes daba `500`); logout sin token → `401`; refresh con basura → `401`; sin `refreshToken` → `400`.

---

## C. Pruebas del backend

### [x] T12 🤖 Pruebas unitarias de los guards
- **Archivos:** `src/auth/presentation/guards/jwt-auth.guard.spec.ts`, `roles.guard.spec.ts`; helper `backend/test/guard-context.ts` (fuera de `src/` para que no entre al build).
- Casos: ruta `@Public`; sin cabecera; token inválido; usuario sin rol con y sin `@AllowWithoutRole` (`403` «Completa tu registro…»); `@Roles('admin')` con `cliente` (`403`) y con `admin` (pasa).
- **Verificación:** `npm test` en verde.

### [x] T13 🤖 Pruebas unitarias del verificador y del servicio de auth
- **Archivos:** `jwks-token-verifier.spec.ts`, `auth.service.spec.ts`.
- Verificador: par de llaves ES256 generado en la prueba; firma de otra llave, `exp` vencido, `iss` o `aud` incorrectos → error; `app_metadata.role` extraído y `null` si falta.
- Servicio (con `AuthGateway` falso): registro OK; compensación cuando falla `signIn` o `insertAceptaciones` (se llama a `deleteUser`); login; refresh; logout.
- **Verificación:** `npm test` en verde.

### [x] T14 🤖 Pruebas e2e de los endpoints
- **Archivos:** `backend/test/auth.e2e-spec.ts`, `backend/test/helpers.ts` (JWKS local + emisión de tokens de prueba); configuración en `backend/vitest.config.e2e.ts` (con variables de Supabase falsas que tienen prioridad sobre el `.env`).
- `AppModule` real con `AuthGateway` falso y `TokenVerifier` apuntando al JWKS local (design.md §8). Todos los códigos de la tabla de design.md §4.1 para los endpoints de correo/contraseña, incluido el `429` del 6.º login.
- **Verificación:** `npm run test:e2e` en verde, sin llamadas a Supabase real.

### [x] T15 🤖👤 Prueba de humo contra Supabase real
- **Archivos:** borrador de la sección «Prueba de humo» de `specs/HU01-auth/README.md` (comandos `curl` + consultas SQL).
- Secuencia: registro → 2 filas en `aceptaciones_politica` **con RLS activo** (`relrowsecurity = true`) → login → `/me` → refresh → logout → el refresh viejo da `401`.
- **Verificación:** tú ejecutas la secuencia y confirmas los resultados. Al final se borran los usuarios de prueba desde el panel (las aceptaciones se van con ellos por el `cascade`).

> **Resultado (2026-09-24):** ejecutada con la cuenta `+humo` contra la API del puerto 3000: todos los pasos y las consultas SQL coincidieron (rol `conductor`, confirmado, 2 aceptaciones, `relrowsecurity = true` en ambas tablas). La cuenta se borró.

---

## D. App (correo/contraseña)

### [x] T16 🤖 Inicializar el proyecto Expo
- **Archivos:** `frontend/` (generado con `npx create-expo-app@latest frontend`, luego `npm run reset-project` para quitar las pantallas de ejemplo), `frontend/.env.example`; dependencias con `npx expo install expo-secure-store` y `npm i axios`.
- **Verificación:** `npx expo start` → escaneas el QR con Expo Go y la App abre sin errores. Confirmamos que la versión del SDK coincide con la de tu Expo Go.

> **Resultado (2026-09-24):** Expo SDK 57 (plantilla con rutas en `src/app/`), `expo-doctor` 21/21, abre en Expo Go en el celular. Nota: si la CLI tiene sesión iniciada (`npx expo whoami`), Expo Go debe tener la misma cuenta; si no, usar `npx expo start --offline`.

### [x] T17 🤖 Almacenamiento, cliente HTTP y `refrescarSesion()`
- **Archivos:** `src/auth/tokenStorage.ts`, `src/api/client.ts` (axios, interceptores, `refrescarSesion()` con promesa compartida — D-14), `src/api/auth.ts`.
- **Verificación:** `npx tsc --noEmit`. Comprobación del refresh único: una pantalla temporal que dispare 3 peticiones a `/me` con un access token alterado debe mostrar **una sola** llamada a `/auth/refresh` en el log de la API. La pantalla temporal se borra al terminar.
- **Relacionado con:** RF-13, RF-14, RF-16

> **Resultado (2026-09-24):** código listo; `tsc` y `expo lint` limpios (`expo lint` agregó `eslint` + `eslint-config-expo` y `eslint.config.js`, de la plantilla). Tipos en `src/api/tipos.ts`. La comprobación de «una sola renovación» se hizo como prueba automática en vez de pantalla temporal: `frontend/src/api/client.test.ts` (Vitest, `npm test`): 3 peticiones con 401 simultáneas → 1 sola llamada a `/auth/refresh`; refresh inválido → borra tokens y avisa; error de red → no cierra la sesión; 401 del login no renueva. Se verificó que la prueba falla (3 renovaciones) si se quita la promesa compartida.

### [x] T18 🤖 `AuthContext`, navegación protegida y arranque
- **Archivos:** `src/auth/AuthContext.tsx`, `src/app/_layout.tsx`, `src/app/(app)/index.tsx` (Home provisional).
- Estados `cargando | sinSesion | sinRol | conSesion` con `Stack.Protected`; arranque con `refrescarSesion()`; error de red → «No se pudo conectar con el servidor» + «Reintentar».
- **Verificación:** sin sesión, la App abre en Login (provisional). Con la API apagada y una sesión guardada: aparece «Reintentar» y la sesión **no** se borra.
- **Relacionado con:** RF-15, RF-17, CA-17

### [x] T19 🤖 Pantalla de Login
- **Archivos:** `src/app/login.tsx`.
- **Verificación:** entrar con la cuenta creada en T09 → Home; contraseña errada → «Correo o contraseña incorrectos».
- **Relacionado con:** CA-09, CA-10

### [x] T20 🤖 Registro, textos legales y Home por rol
- **Archivos:** `src/app/registro.tsx`, `src/app/legal/[doc].tsx`, `src/legal/textos.ts` (texto provisional marcado), `src/auth/validacion.ts`, `src/app/(app)/index.tsx` (Home cliente / conductor / admin + «Cerrar sesión» + «Probar acceso admin» solo para admin).
- **Verificación:** registrar un cliente y un conductor desde el celular; las casillas empiezan desmarcadas; el botón no se habilita sin ambas; el admin (T02) ve «Probar acceso admin» → `200`.
- **Relacionado con:** RF-02, RF-08, RF-23, CA-01 a CA-05, CA-07, CA-15, CA-18

---

## E. Pruebas manuales de la App (Expo Go, celular físico)

### [x] T21 👤🤖 Lista de verificación de correo/contraseña
Yo preparo los datos; tú ejecutas en el celular y marcas el resultado. Para los casos de token vencido, bajo temporalmente la duración del access token en *Authentication → Sessions* del panel (por ejemplo a 60 s) y luego la restauro.

- [x] CA-01 Registro de cliente → Home de cliente; 2 filas en `aceptaciones_politica`
- [x] CA-02 Registro de conductor → Home de conductor
- [x] CA-03 / CA-04 Sin alguna casilla → no se puede enviar
- [x] CA-05 Casillas desmarcadas al abrir Registro
- [x] CA-06 Correo ya registrado → «Ya existe una cuenta con este correo»
- [x] CA-07 Contraseña débil → mensaje de la regla
- [x] CA-08 La App no ofrece la opción admin
- [x] CA-09 Login correcto → Home del rol
- [x] CA-10 Login incorrecto → mismo mensaje para correo inexistente y contraseña errada
- [x] CA-11 6.º intento → «Demasiados intentos…»
- [x] CA-12 Access token vencido → la App sigue funcionando sin pedir login — no se probó a mano; cubierto por `frontend/src/api/client.test.ts` (renovación y reintento) y por T11 contra Supabase real
- [x] CA-13 Refresh revocado (logout desde otro dispositivo o `curl`) → vuelve al login con «Tu sesión expiró…» — no se probó a mano; cubierto por `client.test.ts` (borra tokens y avisa) y por T11 (refresh revocado → `401`)
- [x] CA-14 Cliente/conductor: `/admin/ping` → `403` (con `curl` usando su token) — verificado en T09 con la cuenta cliente de prueba
- [x] CA-15 Admin: «Probar acceso admin» → OK
- [x] CA-17 Cerrar la App y volver a abrirla → entra directo al Home
- [x] CA-18 Cerrar sesión → Login; el refresh viejo da `401`
- [x] CA-19 Cambiar `user_metadata.role` con la publishable key (`curl`) → sigue siendo `cliente` — verificado el 2026-09-24: Supabase acepta `user_metadata.role = admin`, pero el JWT trae `app_metadata.role = cliente` y `/admin/ping` → `403`

> **Resultado (2026-09-24):** rondas 1, 2 y 4 probadas en un iPhone con Expo Go contra la API en el computador: todo pasó. Cuentas creadas desde la App: `espinosaj.sofia+app1@gmail.com` (cliente) y `+app2` (conductor), ambas confirmadas y con 2 filas en `aceptaciones_politica`. La ronda 3 (CA-12, CA-13) no se hizo a mano porque exige bajar la duración del token en Supabase; queda cubierta por pruebas automáticas.

---

## F. Google (empieza cuando A–E estén completos)

### [x] T22 👤 Configuración manual de Google y Supabase
**Google Cloud Console**
1. Crear (o elegir) un proyecto → *APIs y servicios → Pantalla de consentimiento de OAuth*: tipo **Externo**, nombre «LavaCarTi», correo de soporte, dominio de Supabase (`<ref>.supabase.co`) en dominios autorizados. Mientras esté en modo **Prueba**, agregar como *usuarios de prueba* las cuentas de Google con las que vas a probar.
2. *Credenciales → Crear credenciales → ID de cliente de OAuth* → tipo **Aplicación web**.
   - *URI de redireccionamiento autorizados:* `https://<ref>.supabase.co/auth/v1/callback`
3. Copiar el **Client ID** y el **Client secret**.

**Supabase (panel del proyecto)**
4. *Authentication → Sign In / Providers → Google*: activar, pegar Client ID y Client secret, guardar. (El secret queda solo en Supabase; no va ni en la App ni en el backend.)
5. *Authentication → URL Configuration → Redirect URLs*: agregar `exp://**` (comodín para las URL de Expo Go con túnel, `exp://<id>.exp.direct`; las direcciones con IP nunca sirven, ver L-06).
6. *Authentication → Sign In / Providers*: confirmar que **Allow new users to sign up** está activo (lo necesita el primer ingreso con Google).

- **Verificación:** me pasas la *Redirect URL* que muestra Supabase para Google (sin el secret) y confirmo que coincide con la de Google Cloud.
- Las variables `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` del `.env.example` raíz **no** se usan en este diseño; en T30 propongo quitarlas.

### [x] T23 🤖 Backend: `POST /auth/complete-registration`
- **Archivos:** `dto/complete-registration.dto.ts`; `auth.gateway.ts` + `supabase-auth.gateway.ts` (`getUserRole`, `setUserRole`, `upsertAceptaciones`); `auth.service.ts` (`completeRegistration`); `auth.controller.ts` con `@AllowWithoutRole()`; `@AllowWithoutRole()` también en `logout`.
- Orden de D-6: `getUserRole` → si ya tiene rol, `409` → `upsert` de aceptaciones con el token del usuario → `setUserRole`.
- **Verificación:** se prueba en T24 y T27.
- **Relacionado con:** RF-30, RF-31, RF-33

> **Resultado (2026-09-25):** verificado contra Supabase real (puerto 3100) con una cuenta temporal sin rol, borrada al final: `/me` → `403`; `rol: admin` o una casilla falsa → `400` sin filas; conductor → `200`, `app_metadata` conserva `provider`/`providers` y agrega `role`, 2 aceptaciones; repetido → `409`; refresh → JWT con el rol; reintento con las aceptaciones ya creadas → `200` sin duplicarlas (`ON CONFLICT DO NOTHING` pasa por RLS); logout → `204`. `insertAceptaciones` quedó idempotente (un solo método para registro y complete-registration).

### [x] T24 🤖 Pruebas del backend para usuario sin rol
- **Archivos:** `roles.guard.spec.ts`, `auth.service.spec.ts`, `test/auth.e2e-spec.ts` (ampliados).
- Casos: token sin rol → `/me` `403`, `logout` `204`, `complete-registration` `200`; con rol → `409`; `rol: "admin"` o casilla falsa → `400`; reintento después de un fallo en `setUserRole` no choca con el `unique`.
- **Verificación:** `npm test` y `npm run test:e2e` en verde.

### [x] T25 🤖 App: botón «Continuar con Google»
- **Archivos:** `src/lib/supabase.ts`, `src/auth/google.ts`, `src/app/login.tsx`; dependencias con `npx expo install expo-web-browser expo-auth-session` y `npm i @supabase/supabase-js react-native-url-polyfill`; `frontend/.env.example` con `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- **Verificación:** con `npx expo start --tunnel` (L-06) y `EXPO_PUBLIC_API_URL` definida: tocar el botón abre Google; cancelar → vuelve al Login sin mensaje (CA-23); completar → la App guarda la sesión. Con Expo por IP, la App muestra «Para entrar con Google en Expo Go, inicia Expo con: npx expo start --tunnel». Anotar aquí si PKCE usó `S256` o `plain` (design.md §5.4): `sin verificar` (no afecta el funcionamiento; ver §5.4).

> **Resultado (2026-09-25):** con `--tunnel` el inicio con Google funciona en un iPhone con Expo Go; hizo falta L-06 (Supabase rechaza redirecciones con IP) y `@expo/ngrok` como dependencia del proyecto.
- **Relacionado con:** RF-25 a RF-28

### [ ] T26 🤖 App: pantalla «Completa tu registro»
- **Archivos:** `src/app/completar-registro.tsx`, `src/auth/AuthContext.tsx` (acción `completarRegistro` → API → `refrescarSesion()`), `src/api/auth.ts`.
- **Verificación:** una cuenta de Google nueva ve la pantalla, elige rol, marca las casillas y llega al Home del rol.
- **Relacionado con:** RF-29, RF-30, CA-20, CA-21, CA-25

### [ ] T27 👤🤖 Lista de verificación de Google (Expo Go)
- [ ] CA-20 Primer ingreso → «Completa tu registro» → Home de conductor; 2 filas en `aceptaciones_politica`
- [ ] CA-21 Sin casillas → no se puede enviar; `rol: "admin"` por `curl` → `400`
- [ ] CA-22 Segundo ingreso con la misma cuenta → Home directo; sin filas nuevas
- [ ] CA-23 Cancelar en Google → Login sin error y sin tokens
- [x] CA-24 Cuenta creada con contraseña, luego Google con el mismo correo → Home directo; en `auth.users` un solo usuario con identidades `email` y `google`; la contraseña sigue funcionando — verificado el 2026-09-25 con `espinosaj.sofia@gmail.com`: un solo usuario, proveedores `email+google`, rol `cliente` y 2 aceptaciones
- [ ] CA-25 Cerrar la App sin completar el registro → al abrir, otra vez «Completa tu registro»; «Cerrar sesión» funciona

> **Estado (2026-09-25):** falta probar en el celular CA-20, CA-21, CA-22 y CA-25 (primer ingreso con un Gmail **sin** cuenta en LavaCarTi, agregado como usuario de prueba en Google) y confirmar CA-23. El backend de «Completa tu registro» ya está verificado contra Supabase real (T23) y con pruebas (T24). El bloque F era extra al compromiso del sprint.

> **Bloqueo (2026-09-25):** Google marcó el proyecto de Google Cloud `flashwash-509712` por una posible infracción de sus condiciones (revisión automática) y deshabilitó el cliente de OAuth (`Error 401: disabled_client`). Se envió la apelación (ticket `O62G2RAZUNZOAMYKPTGQBLS6T4`; respuesta estimada en 2 días hábiles). Mientras tanto no se crean otros proyectos ni se reintenta Google. Si se aprueba, no hay que cambiar nada en Supabase ni en la App: solo retomar CA-20 a CA-23 y CA-25.

---

## G. Cierre

### [x] T28 🤖 README de la HU y actualización de los README
- **Archivos:** `specs/HU01-auth/README.md` (requisitos previos, `.env` de cada lado, cómo sacar la IP local, firewall de Windows, `npm run start:dev`, `npx expo start`, pruebas, prueba de humo), `backend/README.md` y `frontend/README.md` (quitar el aviso «Pendiente de inicialización»).
- **Verificación:** alguien del equipo puede levantar los dos proyectos siguiendo solo el README.

### [x] T29 🤖 Revisión de secretos y de RLS
- `git grep` de la service role key, de `sb_secret_` y de `service_role` en todo el repositorio y en el bundle exportado (`npx expo export` → buscar en `dist/`).
- SQL: `relrowsecurity = true` en `aceptaciones_politica` y `administradores`.
- **Verificación:** ninguna coincidencia de llaves secretas; RLS activo.

> **Resultado (2026-09-25):** la service role key no aparece en ningún commit de la rama ni en el bundle de la App (`npx expo export`); el único archivo `.env*` versionado son los `.env.example`. La búsqueda de `sb_secret_`/`GOCSPX-` solo encontró el texto `sb_secret_` que usa `@supabase/functions-js` para detectar claves secretas por su prefijo (no es una clave). La *publishable key* sí está en el bundle, como se espera (RNF-01). RLS activo en las **17** tablas de `public`, todas con políticas (consulta de solo lectura con la API de administración de Supabase).

### [x] T30 🤖 Definición de terminado
- Revisar la lista de requirements.md contra los resultados de T21 y T27, `npm test`, `npm run test:e2e`.
- Quitar del `.env.example` raíz las variables `GOOGLE_OAUTH_*`, que no se usan (aprobado el 2026-09-24).
- **Verificación:** todos los ítems de la definición de terminado marcados:
  - [x] Se cumplen los criterios de aceptación de correo/contraseña (CA-01 a CA-19) y CA-24 de Google. **Pendientes:** CA-20 a CA-23 y CA-25 (primer ingreso con Google en el celular; ver T27).
  - [x] Funciona en un celular real (iPhone) con Expo Go contra el backend en el computador.
  - [x] Las filas de `aceptaciones_politica` se crean y RLS sigue activo (17 tablas, T29).
  - [x] Ninguna llave secreta en la App ni en el repositorio (T29).
  - [x] Las pruebas del backend pasan: 35 unitarias y 38 e2e; la App: 10 pruebas (2026-09-25).
  - [x] Existe `specs/HU01-auth/README.md` (T28).
