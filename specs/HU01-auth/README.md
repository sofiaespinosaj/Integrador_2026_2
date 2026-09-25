# HU01 — Registro e inicio de sesión

> Borrador. Las secciones de cómo correr la API y la App se completan en T28.

## Prueba de humo contra Supabase real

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
