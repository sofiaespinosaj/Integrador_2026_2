# HU01 — Registro e inicio de sesión

Registro e inicio de sesión con correo/contraseña o Google, sesión con JWT de Supabase y renovación automática, roles (`cliente`, `conductor`, `admin`) y aceptación de términos y privacidad.

- Especificación: [requirements.md](requirements.md) · [design.md](design.md) · [tasks.md](tasks.md)
- Backend: [`backend/`](../../backend/) (NestJS) · App: [`frontend/`](../../frontend/) (Expo, probada con Expo Go)

## Requisitos previos

- **Node.js 22** (recomendado 22.22 o más reciente; la CLI de Nest avisa con versiones anteriores) y npm 10 u 11.
- **Expo Go** en el celular. Si en el computador tienes sesión iniciada en la CLI de Expo (`npx expo whoami`), Expo Go debe tener la **misma cuenta**; si no, arranca Expo con `--offline`.
- Acceso al proyecto de Supabase `flashwash` para copiar las llaves.
- **Instalar dependencias con `npm install`**, que usa el `package-lock.json` del repo. Para **agregar** una dependencia nueva, usa `npx npm@11 install <paquete>`: npm 10.9 falla al recalcular el lockfile (error `edgesOut`).

## 1. Backend

```powershell
cd backend
npm install
copy .env.example .env      # y completar los valores
npm run start:dev           # http://localhost:3000
```

| Variable | Qué es |
|---|---|
| `SUPABASE_URL` | URL del proyecto |
| `SUPABASE_PUBLISHABLE_KEY` | Clave pública (`sb_publishable_...`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secreta.** Solo en el backend, nunca en la App ni en el repositorio |
| `PORT` | Opcional, por defecto `3000` |

Si `backend/.env` no existe, la API lee el `.env` de la raíz del repositorio. Sin esas tres variables no arranca y dice cuáles faltan. La API escucha en `0.0.0.0` para que el celular llegue por la red local; en Windows hay que permitir **Node.js** en el firewall (red privada, o pública si el Wi-Fi está marcado así).

Comprobación rápida: `curl.exe http://localhost:3000/me` → `401 «Debes iniciar sesión»`.

## 2. App

```powershell
cd frontend
npm install
copy .env.example .env.local   # opcional, ver tabla
npx expo start                 # escanear el QR con Expo Go
```

| Variable | ¿Obligatoria? | Qué es |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | No | URL del backend. Vacía → la App usa `http://<IP que muestra Expo>:3000` automáticamente. Definirla solo con `--tunnel` o si el backend está en otra máquina o en la nube. |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Solo para Google | Públicas por diseño. Sin ellas la App funciona y el botón de Google avisa que no está configurado. |

Todo lo que empieza por `EXPO_PUBLIC_` queda dentro de la App: **nunca** poner ahí la service role key.

**Cada cambio en `.env.local` exige reiniciar Expo con caché limpia** (`npx expo start -c`); la recarga en caliente no lo lee.

### Correo y contraseña (red local)

Celular y computador en la **misma red** (Wi-Fi o el punto de acceso del celular). `npx expo start` y listo: la App toma la IP del computador desde Expo. Al cambiar de red, basta con reiniciar Expo.

### Google en Expo Go (requiere túnel)

Supabase rechaza direcciones de regreso con una IP (`exp://192.168.x.x:8081`) y manda a `localhost` (limitación L-06), así que:

```powershell
npx expo start --tunnel -c
```

y en `frontend/.env.local` definir `EXPO_PUBLIC_API_URL=http://<IP del computador>:3000` (con túnel la App no puede deducirla; la IP se ve con `ipconfig`, adaptador Wi-Fi). `@expo/ngrok` ya está en las dependencias del proyecto. Si se intenta Google sin túnel, la App lo avisa antes de abrir Google.

Configuración de Google (ya hecha en el proyecto `flashwash`; ver T22 en [tasks.md](tasks.md)): cliente OAuth tipo **Aplicación web** en Google Cloud con la URI `https://<ref>.supabase.co/auth/v1/callback`, proveedor Google activo en Supabase y `exp://**` en *Authentication → URL Configuration → Redirect URLs*. Mientras la app de Google esté en modo **Prueba**, solo entran los Gmail agregados como usuarios de prueba.

## 3. Pruebas

```powershell
cd backend
npm test             # unitarias (guards, verificador JWKS, AuthService)
npm run test:e2e     # endpoints con Supabase simulado (no tocan el proyecto real)

cd ../frontend
npm test             # cliente HTTP (renovación única) y resolución de la URL del backend
npx tsc --noEmit
npm run lint
```

## 4. Qué deja esta HU para las siguientes

- **El rol** está en `app_metadata.role` del JWT (`GET /me` lo devuelve). Una ruta nueva queda protegida por defecto; para restringirla por rol se usa `@Roles('admin')`, y `@Public()` solo en rutas abiertas.
- **No se crean filas en `clientes` ni `conductores`**: exigen nombre y cédula, que llegan con el OCR de HU02. Una cuenta puede existir sin perfil; HU02 debe detectarlo y pedir la cédula.
- **Admin en dos lados:** la API revisa `app_metadata.role = 'admin'` y las políticas RLS revisan la tabla `administradores` (`es_admin()`). Un admin nuevo necesita ambas cosas (ver design.md §2.1 y el script de T02).
- **Aceptaciones:** cada cuenta (registro o «Completa tu registro») tiene `terminos` y `privacidad` versión `1.0` en `aceptaciones_politica`. Los textos legales de la App son **provisionales**.

## 5. Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| Expo Go: «not signed in to Expo Go as …» | La CLI tiene sesión: iniciar la misma cuenta en Expo Go, o `npx expo start --offline` |
| La App: «No se pudo conectar con el servidor» | El celular no llega al backend: misma red, backend corriendo, firewall de Windows, y Expo reiniciado si cambió `.env.local` |
| Tras elegir la cuenta de Google, Safari abre `localhost` | Expo corre por IP: usar `--tunnel` (L-06) |
| Google: «Acceso bloqueado» / `access_denied` | Ese Gmail no está en los usuarios de prueba de Google Auth Platform |
| `--tunnel`: «Install @expo/ngrok and try again» | Correr `npm install` en `frontend/` (ya viene como dependencia) |
| «Demasiados intentos…» en el login | Límite de 5 intentos cada 15 minutos por IP; reiniciar el backend borra el contador en desarrollo |

## 6. Prueba de humo contra Supabase real

Recorre el flujo completo contra el proyecto real de Supabase, con la API corriendo en el computador (`cd backend && npm run start:dev`). Las pruebas automáticas (`npm test`, `npm run test:e2e`) **no** tocan Supabase; esta sí.

Se usa una cuenta temporal con alias de Gmail (`+humo`). No llega ningún correo, porque la API crea las cuentas ya confirmadas. Al final se borra.

### 1. Flujo en PowerShell

```powershell
$API = "http://localhost:3000"
$EMAIL = "tucorreo+humo@gmail.com"      # cambia "tucorreo" por tu Gmail
$PASS = "HumoHU01" + (Get-Random -Maximum 99999)
$json = "application/json"

# Registro → 201 con la sesión
$s1 = Invoke-RestMethod -Method Post "$API/auth/register" -ContentType $json -Body (@{
  email = $EMAIL; password = $PASS; rol = "conductor"; aceptaTerminos = $true; aceptaPrivacidad = $true
} | ConvertTo-Json)
$s1.user                                   # role = conductor → copia el id para el paso 2

# Login → 200
$s2 = Invoke-RestMethod -Method Post "$API/auth/login" -ContentType $json -Body (@{ email = $EMAIL; password = $PASS } | ConvertTo-Json)
$h = @{ Authorization = "Bearer $($s2.accessToken)" }
Invoke-RestMethod "$API/me" -Headers $h    # id, email, role = conductor
curl.exe -s -H "Authorization: Bearer $($s2.accessToken)" "$API/admin/ping"   # 403

# Refresh → 200 con un par nuevo
$s3 = Invoke-RestMethod -Method Post "$API/auth/refresh" -ContentType $json -Body (@{ refreshToken = $s2.refreshToken } | ConvertTo-Json)
$s3.refreshToken -ne $s2.refreshToken     # True

# Logout → 204
curl.exe -s -o NUL -w "logout: %{http_code}`n" -X POST -H "Authorization: Bearer $($s3.accessToken)" "$API/auth/logout"

# El refresh de la sesión cerrada ya no sirve → 401
try {
  Invoke-RestMethod -Method Post "$API/auth/refresh" -ContentType $json -Body (@{ refreshToken = $s3.refreshToken } | ConvertTo-Json)
} catch { "refresh: $($_.Exception.Response.StatusCode.value__) $($_.ErrorDetails.Message)" }
```

En Windows PowerShell 5.1, las tildes del mensaje de error pueden verse mal (`sesi�n`). Es solo la consola: la API responde en UTF-8.

### 2. Verificación en el SQL Editor de Supabase

```sql
-- Reemplaza <id> por el id que mostró $s1.user
select email, raw_app_meta_data ->> 'role' as role, email_confirmed_at is not null as confirmado
from auth.users where id = '<id>';                                -- conductor, true

select tipo, version, aceptado_at
from public.aceptaciones_politica where user_id = '<id>';         -- terminos 1.0 y privacidad 1.0

select relname, relrowsecurity
from pg_class where relname in ('aceptaciones_politica', 'administradores');   -- true en ambas
```

### 3. Limpieza

En *Authentication → Users*, borra la cuenta `+humo`. Sus filas de `aceptaciones_politica` se borran solas por el `on delete cascade`.

### Resultado esperado

| Paso | Esperado |
|---|---|
| Registro | `201`, `role = conductor` |
| Login, `/me` | `200`, `role = conductor` |
| `/admin/ping` | `403` «No tienes permiso para esta acción» |
| Refresh | `200`, refresh token distinto |
| Logout | `204` |
| Refresh después del logout | `401` «Tu sesión expiró. Inicia sesión de nuevo» |
| SQL | rol `conductor`, confirmado, 2 aceptaciones, RLS `true` en ambas tablas |
