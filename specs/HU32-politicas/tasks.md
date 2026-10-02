# HU32 — Políticas legales y aceptación · Tareas

- **Requisitos:** [requirements.md](requirements.md) · **Diseño:** [design.md](design.md) · **Documentos:** [legal/](../../legal/)
- **Estado:** Borrador para aprobación (Fase 4 SDD)
- **Rama:** `feature/HU32-politicas` · un commit por tarea (Conventional Commits)

**Cómo leer esta lista**
- Las tareas van **en orden**, una a la vez, de 1 a 3 horas cada una.
- 👤 = la haces tú (ejecutar la migración, configurar servicios externos, completar datos, enviar a revisión). 🤖 = la hago yo.
- **Semana 1 = bloque B:** el contrato de rutas para HU28 se entrega primero, para que Santiago pueda avanzar.
- Las verificaciones que tocan la base real usan cuentas de prueba (`+hu32…`) que se borran al final de cada tarea.

---

## A. Base de datos y documentos

### [x] T01 🤖 Escribir la migración
- **Archivos:** `supabase/migrations/20261001000000_hu32_politicas.sql` (design.md §4).
- **Verificación:** revisión del SQL contigo. **No se ejecuta en esta tarea.**

> **Resultado (2026-09-30):** probada en un Postgres desechable (PGlite) con una réplica de las tablas afectadas tal como están en Supabase: se aplica completa en una transacción; registra `terminos 1.0` y `privacidad 1.0` como inactivas; RLS sigue activo en las 3 tablas; 11/11 comprobaciones: una sola versión activa por tipo, tipo desconocido rechazado, se acepta la versión activa, se rechaza la inactiva, la inexistente y la de otra persona, la re-aceptación de 1.0 a 2.0 funciona, `aviso` no es aceptable y `anon` solo lee versiones activas.

### [x] T02 👤 Revisar y ejecutar la migración — **requiere tu aprobación explícita**
1. Antes de ejecutar, en el SQL Editor (solo lectura):
   ```sql
   select tipo, version, count(*) from public.aceptaciones_politica group by 1, 2 order by 1, 2;
   ```
   Si aparece alguna fila `biometria`, avísame antes de seguir: `legal/autorizacion-biometricos.md` pasa a 2.0 (design.md §4, notas).
2. Ejecutar el archivo de T01 completo en el SQL Editor.
3. Comprobación:
   ```sql
   select tipo, version, activo from public.documentos_legales order by 1, 2;          -- terminos 1.0 y privacidad 1.0 inactivas
   select relname, relrowsecurity from pg_class where relname in ('documentos_legales','aceptaciones_politica','verificaciones_rostro');  -- true
   select pg_get_constraintdef(oid) from pg_constraint where conname = 'aceptaciones_politica_tipo_check';
   ```
- **Relacionado con:** RNF-01, DD-1, H-11

> **Resultado (2026-09-30):** comprobación previa: solo `privacidad 1.0` y `terminos 1.0` (11 filas cada una), sin `biometria`. Migración ejecutada en el SQL Editor. Verificado por API (solo lectura): `documentos_legales` con las dos versiones 1.0 inactivas, `CHECK` ampliado, FK `(tipo, version)`, política de inserción con versión activa, 4 columnas nuevas en `verificaciones_rostro` y RLS activo en las 3 tablas.
>
> **Efecto no previsto:** con las versiones 1.0 inactivas, el registro de HU01 que aún corre en `develop` (inserta `1.0`) queda rechazado por RLS. Arreglo propuesto: reactivar las 1.0 hasta integrar HU32, y que `legal:sync` permita excluir `terminos` y `privacidad` (T03).

### [x] T03 🤖 Script `npm run legal:sync`
- **Archivos:** `backend/scripts/legal-sync.ts`, `backend/scripts/legal-sync.spec.ts` (parser), `backend/package.json` (script).
- Lee `legal/*.md` (sin `README.md`), toma título y versión, inserta la versión nueva como activa y desactiva la anterior; **falla** si el contenido cambió sin subir la versión (design.md §5.7).
- **Opción `--excluir terminos,privacidad`:** sincroniza todo menos esos tipos. Mientras HU32 no esté en `develop`, se usa **siempre** con esa opción, para no desactivar `terminos 1.0` y `privacidad 1.0`, que el registro de HU01 en `develop` todavía necesita (efecto descubierto en T02). Opción `--simular`: muestra el plan sin escribir.
- **Verificación:** pruebas del parser y del plan (versión, título, contenido cambiado sin versión → error, exclusiones). Ejecución real contra Supabase con `--excluir terminos,privacidad`: quedan activos los 5 documentos nuevos en `1.0`, y `terminos 1.0` y `privacidad 1.0` **siguen activos**; una segunda ejecución no cambia nada.

> **Resultado (2026-09-30):** 11 pruebas en verde (`scripts/legal-sync.spec.ts`), incluida la lectura de los 7 documentos reales. Ejecución real con `--excluir terminos,privacidad`: quedaron activos `antecedentes`, `aviso`, `biometria`, `servicio` y `terminos_conductor` en 1.0, y `terminos 1.0` y `privacidad 1.0` siguen activos; la segunda ejecución no cambió nada. Se ejecuta con `node` directamente (Node 22.19 ejecuta TypeScript sin compilar). Nota: `tsc` y `oxlint` ya reportaban un error y avisos en `develop` (`jwt-auth.guard.spec.ts`, `didit.service.ts`), ajenos al script; se corrigen en T11 y T12.

---

## B. Contrato para HU28 (semana 1)

### [x] T04 🤖 Dominio y repositorios del módulo `legal`
- **Archivos:** `backend/src/legal/domain/documento.ts` (tipos, documentos del registro por rol), `application/documentos.repository.ts`, `application/aceptaciones.repository.ts`, `infrastructure/supabase-*.ts`, `legal.module.ts`.
- **Verificación:** `npm run build` y lint.

### [x] T05 🤖 `GET /legal` y `GET /legal/:documento` (públicos)
- **Archivos:** `backend/src/legal/presentation/legal.controller.ts`.
- **Verificación:** con `curl` y sin token: `/legal` lista los 7; `/legal/politica-servicio-cancelacion` → `200` con `version` y `contenido`; `/legal/no-existe` → `404` «No encontramos ese documento».
- **Relacionado con:** RF-03, RF-05, CA-11

> **Resultado (2026-09-30):** verificado en el puerto 3100 sin token: `/legal` lista 7 documentos vigentes; `/legal/politica-servicio-cancelacion` → `200` con `tipo`, `version`, `vigenteDesde`, `titulo` y `contenido`; `/legal/no-existe` → `404` «No encontramos ese documento». **Transitorio:** mientras `terminos 1.0` y `privacidad 1.0` sigan activas (hasta el paso de integración de T28), aparecen con el slug de relleno de la migración (`terminos-1.0`, `privacidad-1.0`) y sin texto; el visor de la app (T20) debe tolerarlo.

### [x] T06 🤖 `GET /aceptaciones/estado`, `GET /aceptaciones/pendientes` y `POST /aceptaciones`
- **Archivos:** `backend/src/legal/application/aceptaciones.service.ts`, `presentation/aceptaciones.controller.ts`, DTO.
- La versión la pone el servidor; aceptar dos veces no duplica; tipo que no corresponde al rol → `400`.
- **Verificación:** contra Supabase con una cuenta cliente de prueba: `estado?tipo=servicio` → `{aceptada:false, versionVigente:"1.0", versionAceptada:null}`; `POST {tipo:"servicio"}` → `201`; `estado` → `aceptada:true`; `POST {tipo:"terminos_conductor"}` → `400`.
- **Relacionado con:** RF-30 a RF-33, CA-16, CA-18

> **Resultado (2026-09-30):** verificado en el puerto 3100 contra Supabase con una cuenta cliente temporal (borrada al final, sin filas huérfanas): `estado?tipo=servicio` → `{aceptada:false, versionVigente:"1.0", versionAceptada:null}`; `POST {tipo:"servicio"}` → `201` y, repetido, `201` con la misma `aceptadoAt` (no duplica); `estado` → `aceptada:true`; `POST {tipo:"terminos_conductor"}` y `estado?tipo=aviso` → `400` «Ese documento no aplica para tu cuenta»; `tipo` inexistente → `400`; `version` en el cuerpo → `400` (la pone el servidor); sin token → `401`; `pendientes` → `[]`. Falta `@PermitePoliticasPendientes()` en este controlador: llega con el guard en T09.

### [x] T07 🤖 Pruebas del contrato y entrega a HU28
- **Archivos:** `aceptaciones.service.spec.ts`, `backend/test/legal.e2e-spec.ts`.
- **Verificación:** `npm test` y `npm run test:e2e` en verde. Luego te paso el mensaje para Santiago con design.md §7.
- **Relacionado con:** RF-34

> **Resultado (2026-09-30):** `aceptaciones.service.spec.ts` (18 pruebas: estado, aceptar idempotente, pendientes por rol, tipos inválidos por rol) y `test/legal.e2e-spec.ts` (17 pruebas: `/legal` sin token 200/404, CA-16, CA-17 con `pendientes`, CA-18, `version` en el cuerpo → 400, 401 sin token, 403 sin rol), todas en verde. `crearApp` acepta repositorios legales falsos. Queda en rojo **una** prueba de HU01 que ya fallaba en `develop` antes de HU32 (`GET /me` no espera `profileCompleted`, mismo origen que el error de `tsc` en `jwt-auth.guard.spec.ts`); se corrige en T10, cuando cambia la respuesta de `/me`. **Por decisión del equipo, no se hace PR parcial y el mensaje para Santiago se envía después de unir HU32 a `develop` (paso 5 de T28).**

---

## C. Registro y re-aceptación

### [x] T08 🤖 Registro con `aceptaciones[]` y versiones vigentes
- **Archivos:** `backend/src/auth/presentation/dto/register.dto.ts`, `complete-registration.dto.ts`, `auth.service.ts`, `supabase-auth.gateway.ts` (quita la versión fija `1.0`).
- **Verificación:** registro de cliente → 2 filas (`terminos 2.0`, `privacidad 2.0`); de conductor → 3 filas; sin un documento → `400` y sin cuenta.
- **Relacionado con:** RF-08 a RF-11, CA-01, CA-02, CA-04

> **Resultado (2026-09-30):** `register` y `complete-registration` reciben `aceptaciones: TipoDocumento[]`; `AceptacionesService.prepararAlta` valida **antes** de crear la cuenta o asignar el rol (falta uno → `400` con el nombre del documento; uno que no es del registro del rol → `400`) y trae las versiones vigentes; `registrarEnAlta` las inserta con el token de la persona. Se quitó `insertAceptaciones` y la versión fija `1.0` del gateway. Verificado en el puerto 3100 contra Supabase (cuentas temporales borradas, sin filas huérfanas): cliente → 2 filas, conductor → 3 filas, cada una con la versión vigente y la hora del servidor; sin privacidad o sin antecedentes → `400` y **ninguna cuenta creada**; el formato viejo (`aceptaTerminos`) → `400`. Las filas quedan en `1.0` porque `terminos`/`privacidad` `2.0` se activan en el paso de integración de T28; allí se comprueba el `2.0`. **La app deja de poder registrarse contra esta rama hasta T21** (sigue enviando `aceptaTerminos`/`aceptaPrivacidad`). Pruebas existentes adaptadas (unitarias 81/81; e2e todo en verde salvo la de `/me` que ya fallaba, T10).

### [x] T09 🤖 `PoliticasGuard` y `politicasPendientes` en la sesión
- **Archivos:** `backend/src/legal/presentation/politicas.guard.ts`, `decorators/permite-politicas-pendientes.decorator.ts`, `app.module.ts` (guard global), `auth.service.ts` (sesión).
- **Verificación:** una cuenta que solo aceptó `1.0` → login con `politicasPendientes: ["terminos","privacidad"]`; `GET /me` → `403`; tras aceptar ambas → `200`. `servicio` y `biometria` nunca aparecen como pendientes.
- **Relacionado con:** RF-12, RF-13, CA-08, CA-09, CA-17

> **Resultado (2026-09-30):** `PoliticasGuard` global después de `RolesGuard`, con caché de 60 s por usuario que se invalida al aceptar; `@PermitePoliticasPendientes()` en `/aceptaciones/*`, `/auth/logout` y `/auth/complete-registration`. `login`, `refresh` y `/me` devuelven `user.politicasPendientes` (registro y «Completa tu registro» devuelven `[]`). Verificado en el puerto 3100 contra Supabase sin tocar los documentos compartidos: como activar `terminos 2.0` rompería el registro de `develop`, se usó una cuenta cliente temporal **sin aceptaciones** (mismo camino que una que solo aceptó versiones viejas): login → `["terminos","privacidad"]`; `/me` y `/auth/profile` → `403` «Debes aceptar la nueva versión de nuestras políticas»; `/aceptaciones/pendientes`, `/legal` y `logout` siguen funcionando; tras aceptar ambas → `/me` `200` y `refresh` con `[]` (cuenta borrada). La prueba con `2.0` real se hace en el paso de integración de T28.
> **Efecto al integrar (esperado):** hoy hay 4 conductores en la base con `terminos` + `privacidad` (HU01 les registró los términos de clientes). Al integrar, verán «Actualizamos nuestras políticas» con `terminos_conductor`, `privacidad 2.0` y `antecedentes`; los 7 clientes, con `terminos 2.0` y `privacidad 2.0`; el admin no tiene documentos del registro.

### [x] T10 🤖 Pruebas de registro y re-aceptación
- **Archivos:** `politicas.guard.spec.ts`, ampliación de `auth.service.spec.ts` y `test/auth.e2e-spec.ts`.
- **Verificación:** unitarias y e2e en verde.

> **Resultado (2026-09-30):** unitarias **105/105** y e2e **66/66** en verde. Nuevas: `politicas.guard.spec.ts` (pública, sin rol, sin pendientes, 403, decorador en método y en clase); `aceptaciones.service.spec.ts` amplía `prepararAlta` (2 y 3 documentos, faltantes, de más), `registrarEnAlta` y la caché (60 s con reloj simulado, por persona, invalidación al aceptar); `auth.service.spec.ts` (valida antes de crear la cuenta, pendientes en login, sin rol); e2e de re-aceptación de punta a punta (login/refresh con pendientes → `/me` 403 → aceptar ambas → 200; una sola no basta; con pendientes puede leer, consultar y cerrar sesión; admin nunca queda bloqueado), registro de conductor con 3 filas y casos `400` sin crear cuenta. Se corrigió la prueba de `/me` que ya fallaba en `develop`. **Bug encontrado por las pruebas y corregido:** sin el campo `aceptaciones`, la API respondía «El tipo de documento no existe» en vez de «Debes aceptar los documentos del registro» (orden de los decoradores en los DTO). Sigue pendiente el error de `tsc` en `jwt-auth.guard.spec.ts` (no afecta a `vitest`), que se corrige en T11 al cambiar `AuthUser`.

---

## D. Seguridad, identidad y edad

### [x] T11 🤖 Identidad y «perfil completo» desde las tablas (S-1, S-3, S-4)
- **Archivos:** `backend/src/auth/infrastructure/jwks-token-verifier.ts` (sin `user_metadata`), `supabase-auth.gateway.ts` (perfil desde `clientes`/`conductores`; sin chequeo de cédula en `user_metadata`), `auth.service.ts`, `me.controller.ts`, `domain/auth-user.ts` (`identidadVerificada`).
- **Verificación:** en una cuenta de prueba, escribir `profile_completed:true` y una cédula en `user_metadata` con la clave pública y renovar la sesión → sigue `profileCompleted:false` y la cédula no aparece.
- **Relacionado con:** RF-26, RF-28, RF-29, CA-20

> **Resultado (2026-09-30):** `AuthUser` (lo que sale del token) queda en `id`, `email` y `role`; la sesión y `/me` devuelven `UsuarioSesion` con `profileCompleted` (hay fila en `clientes`/`conductores`), `identidadVerificada` (`rostro_verificado`), los datos de identidad **de la tabla** y `politicasPendientes`. `JwksTokenVerifier` y `aSesion` ya no leen `user_metadata`; se quitó el chequeo de cédula duplicada contra `user_metadata` (S-3). Como el token ya no trae datos de identidad, se quitó también el respaldo `user.*` en `didit.service.ts` (S-2); el rechazo por dato faltante, los logs y la edad siguen en T12. Verificado en el puerto 3100 (cuenta y fila temporales borradas): la persona escribió `profile_completed:true`, `names` y `documentNumber` en su `user_metadata` con la clave pública y renovó la sesión → `profileCompleted:false`, `identidadVerificada:false` y sin cédula (CA-20); tras `POST /auth/profile` → `profileCompleted:true`, `identidadVerificada:false` y el nombre de la tabla. `tsc` queda limpio (se fue el error heredado de `develop`); unitarias 108/108, e2e 67/67.
> **Efecto al integrar (esperado):** quien tenga `profile_completed` en `user_metadata` pero no fila en su tabla volverá a ver «Completa tu perfil». La app sigue leyendo `user_metadata` en `google.ts` y mostrando los datos del JWT en `perfil.tsx` hasta T22 (S-1 y S-4 en la app).

### [x] T12 🤖 Didit: sin respaldo en `user_metadata`, sin imagen de ejemplo, logs sin datos personales, `session_id` y edad
- **Archivos:** `backend/src/didit/application/didit.service.ts`, `didit-api.client.ts`, `backend/src/ocr/infrastructure/http-ocr.gateway.ts` (log).
- **Verificación:** pruebas (T14); revisión de que ningún `logger` imprime nombres, cédula, fechas ni URLs.
- **Relacionado con:** RF-23, RF-24, RF-27, RF-35, H-6, H-11

> **Resultado (2026-09-30):**
> - **Logs (H-6):** ya no se imprimen la respuesta de Didit, los datos que se guardan en `verificaciones_rostro`/`clientes`, el cuerpo de los errores de Didit y del OCR, los datos extraídos por el OCR ni el nombre del archivo subido; solo quedan estados, códigos HTTP, IDs de sesión y de usuario. El cuerpo del error de Didit tampoco se devuelve a la app.
> - **Rastro de H-7 y S-2:** sin `sample_selfie.png`; un «aprobado» sin imágenes o sin nombres, apellidos, cédula o fecha de nacimiento legible responde `502` y **no** registra nada ni marca a nadie como verificado. Sin respaldo con el correo para el nombre.
> - **Edad (RF-35, D-5):** `didit/domain/edad.ts` entiende `1998-04-12` y `10-MAY-1995` (meses en español e inglés) y calcula la edad con el día de Colombia; menos de 18 años, o el aviso `MIN_AGE_NOT_REACHED` de Didit → `rechazado` (se registra el intento, no se completa el perfil).
> - **H-11:** `didit_session_id` se guarda en `verificaciones_rostro` (también en el reintento).
> - Se quitaron los avisos de `oxlint` de `didit.service.ts`. Se completó el ejemplo de la prueba de `personal_number` (fecha e imagen), que con la regla nueva ya no era un aprobado válido. Unitarias 108/108, e2e 67/67. Las pruebas nuevas van en T14; la prueba con Didit real, en T24.
> - **Texto del mensaje de edad:** CA-19 decía «FlashWash es solo para mayores de 18 años», pero en la Fase 2 se dejó `[NOMBRE COMERCIAL]` porque FlashWash es una marca existente. Se usa uno neutro: «Solo pueden usar el servicio personas mayores de 18 años.» Se ajusta cuando se defina el nombre (T27).

### [x] T13 🤖 `@RequiereAceptacion('biometria')` en Didit y OCR
- **Archivos:** `backend/src/legal/presentation/requiere-aceptacion.guard.ts`, `didit.controller.ts`, `ocr.controller.ts` (deja de ser `@Public()`).
- **Verificación:** sin autorización → `POST /didit/session` y `POST /ocr/process-id` responden `403` sin contactar Didit ni el OCR; sin token, el OCR → `401`; con autorización → funcionan como antes.
- **Relacionado con:** RF-16, CA-06

> **Resultado (2026-09-30):** `@RequiereAceptacion(tipo)` + `RequiereAceptacionGuard` global (después de `PoliticasGuard`; solo actúa en rutas con el decorador, así Didit y OCR no importan el módulo legal) y `AceptacionesService.aceptoVigente`. Puesto en todo `DiditController` y en `POST /ocr/process-id`, que deja de ser `@Public()`. Verificado en el puerto 3100 con una cuenta cliente temporal (borrada, sin filas): sin autorización, `/didit/session`, `/didit/verify-status` y `/ocr/process-id` → `403` «Debes autorizar el tratamiento de tus datos biométricos antes de verificar tu identidad» y **ninguna** llamada a Didit ni al OCR en el log (los guards corren antes del interceptor que lee el archivo); OCR sin token → `401`; tras `POST /aceptaciones {tipo:"biometria"}`, `verify-status` llega a Didit (sesión inventada → 404 de Didit, sin crear sesiones reales) y el OCR procesa la imagen. La app ya envía el token al OCR (`core/api/client.ts`), así que el escaneo sigue funcionando una vez autorizado (T23 pone la autorización antes del botón).

### [x] T14 🤖 Pruebas de seguridad, Didit y edad
- **Archivos:** `didit.service.spec.ts`, `jwks-token-verifier.spec.ts`, `requiere-aceptacion.guard.spec.ts`, e2e.
- **Verificación:** en verde; incluye 17 años → rechazado (formatos `1998-04-12` y `10-MAY-1995`), aviso `MIN_AGE_NOT_REACHED` → rechazado y sin imágenes → error.
- **Relacionado con:** CA-19, CA-20

> **Resultado (2026-09-30):** unitarias **142/142** y e2e **71/71** en verde; `tsc` y `oxlint` limpios en `src` y `test`.
> - `edad.spec.ts`: formatos `1998-04-12`, `10-MAY-1995`, meses en español e inglés, fechas imposibles (`2001-02-30`) → no se entienden; el cumpleaños 18 con el día de Colombia (a las 11 p. m. del día anterior aún tiene 17).
> - `didit.service.spec.ts` (reloj simulado): aprobado completo guarda `didit_session_id` y la foto real; 17 años (`2009-05-10`, `10-MAY-2009`, un día antes de cumplir 18) → `rechazado`, sin tocar `clientes` ni `user_metadata`; el día que cumple 18 → aprobado; `MIN_AGE_NOT_REACHED` → rechazado con el mensaje de edad; sin imágenes → error sin registrar nada; sin nombres, apellidos, cédula o fecha legible → error; los logs no contienen nombre, cédula, fecha, URLs ni correo.
> - `requiere-aceptacion.guard.spec.ts` y e2e de CA-06: sin autorización, Didit y OCR → `403` sin llamar a `DiditApiClient` ni a `OCRGateway`; OCR sin token → `401`; con la autorización vigente funcionan; una autorización de una versión anterior no sirve.
> - CA-20 quedó probada en T11 (`jwks-token-verifier.spec.ts` y e2e de `/me`).
> - Observación: con documentos del registro pendientes, `PoliticasGuard` responde primero (403 de re-aceptación) y luego `RequiereAceptacionGuard`; es el orden del diseño (§5.4).

---

## E. Retención de 30 días

### [x] T15 🤖 `deleteSession` y `RetencionBiometricosService`
- **Archivos:** `backend/src/didit/infrastructure/didit-api.client.ts` (`deleteSession`), `backend/src/retencion/retencion-biometricos.service.ts`, `retencion.module.ts`.
- **Verificación:** pruebas en T17.
- **Relacionado con:** RF-20 a RF-22

> **Resultado (2026-10-01):** `DiditApiClient.deleteSession` (`404` cuenta como borrada; otro error → `HTTP <código>` o «sin conexión con Didit»). `RetencionBiometricosService.ejecutar(ahora)` con el puerto `RetencionRepository` (`retencion/application`) y `SupabaseRetencionRepository` (`retencion/infrastructure`), para poder probarlo con fecha simulada. Por cada verificación vencida: vacía `foto_path` (la columna no admite `null`), borra las URLs de cédula y rostro en `clientes`/`conductores` si su `rostro_verificado_at` es igual de antiguo, borra `identidad/<user_id>/*`, pide el borrado a Didit si hay `didit_session_id` y marca `fotos_eliminadas_at`/`borrado_didit_at`. Lo nuestro se borra aunque Didit falle; en ese caso queda `borrado_error` y sin `fotos_eliminadas_at`, para reintentar. Log solo con conteos e IDs de verificación. Verificado contra Supabase con filas desechables de una cuenta temporal (borradas después): la de 31 días quedó sin foto, con `fotos_eliminadas_at` y `borrado_didit_at`, y Didit (simulado) recibió su `session_id`; la de 29 días no se tocó; las URLs de `clientes` quedaron en `null` con `rostro_verificado` intacto; una segunda ejecución no procesó nada. Hoy ninguna verificación real tiene 30 días (la más antigua es del 28-sep-2026).

### [x] T16 🤖 Programación diaria y al arrancar
- **Archivos:** `backend/src/retencion/retencion.scheduler.ts`, `app.module.ts`, `.env.example` (`RETENCION_BIOMETRICOS_DIAS`); dependencia `@nestjs/schedule`.
- **Verificación:** al arrancar el backend, el log muestra «Retención: N verificaciones procesadas» sin datos personales.

> **Resultado (2026-10-01):** `@nestjs/schedule` 12.0.2 instalado con `npx npm@11 install`; queda en `package.json` y en `package-lock.json` (con sus dependencias `cron`, `luxon` y `@types/luxon`). Antes de instalar se descartó del `package-lock.json` un cambio sin commit que venía de antes (una entrada opcional `vite-tsconfig-paths/node_modules/typescript` que genera npm 10); quedó guardado como parche y npm 11 no la volvió a generar. `ScheduleModule.forRoot()` en `app.module.ts`; `RetencionScheduler` con `@Cron('0 3 * * *', { timeZone: 'America/Bogota' })` y `onApplicationBootstrap` sin bloquear el arranque; si falla, lo registra y se reintenta en la siguiente ejecución. `RETENCION_BIOMETRICOS_DIAS=30` en `backend/.env.example` (si no es un entero mayor que 0, la API no arranca). En las e2e la retención se sustituye por un doble, porque no hay Supabase real. Verificado en el puerto 3100: al arrancar, el log muestra «Retención: 0 verificaciones procesadas (0 completas, 0 con error)», sin datos personales (hoy ninguna verificación tiene 30 días).

### [x] T17 🤖 Pruebas de retención con fecha simulada
- **Archivos:** `retencion-biometricos.service.spec.ts`.
- **Verificación:** 30 días → borra URLs, pide el borrado a Didit y marca `fotos_eliminadas_at`, sin cambiar `resultado`; 29 días → no toca nada; error de Didit → deja `borrado_error` y reintenta la siguiente vez; `404` de Didit → cuenta como borrado.
- **Relacionado con:** CA-13, CA-14, RNF-05

> **Resultado (2026-10-01):** unitarias **161/161** y e2e **71/71** en verde; `tsc` y `oxlint` limpios. `retencion-biometricos.service.spec.ts` usa un «hoy» simulado (`2026-11-15`) y un repositorio en memoria con la misma regla que la consulta real: 30 días → vacía la foto, borra las del perfil y del bucket, pide el borrado a Didit y marca `fotos_eliminadas_at`/`borrado_didit_at` sin cambiar `resultado` (CA-13); 29 días y 29 días 23 h 59 min → no toca nada (CA-14); procesa todo lo vencido, no solo lo del día; error de Didit → borra lo nuestro, deja `borrado_error`, no marca `fotos_eliminadas_at` y al día siguiente reintenta y queda registrado (RF-22); sin `session_id` (verificaciones anteriores a HU32) → se borra sin llamar a Didit; un error en una verificación no detiene las demás; una segunda ejecución no repite; respeta `RETENCION_BIOMETRICOS_DIAS` y rechaza valores no válidos; el log solo lleva conteos (sin URLs, usuarios ni sesiones). `didit-api.client.spec.ts`: `deleteSession` llama a `DELETE /v3/session/{id}/delete/`, `404` cuenta como borrada, otro código → `HTTP <código>`, sin red → error corto. `retencion.scheduler.spec.ts`: corre al arrancar y, si falla, lo registra sin romper.

---

## F. URL pública

### [x] T18 🤖 Build del sitio legal
- **Archivos:** `legal/site/build.mjs` (Markdown → HTML, con la versión y la leyenda de borrador visibles), `vercel.json`.
- **Verificación:** `node legal/site/build.mjs` genera `legal/site/dist/<slug>.html` para los 7 documentos y un índice; se abren bien en el navegador.

> **Resultado (2026-10-01):** `legal/site/` con su propio `package.json` y `package-lock.json` (`marked` 18.0.14, licencia MIT, sin dependencias; instalado con npm 11) y `build.mjs`: lee `legal/*.md` (menos `README.md`), exige los 7 y el encabezado (título, versión, vigencia), y escribe `dist/<slug>.html` + `index.html`. Cada página muestra «Versión x · Vigente desde …» y la **leyenda de borrador con su texto exacto** como aviso destacado; las tablas se desplazan en pantallas angostas; modo claro y oscuro; sin recursos externos. Vacía `dist/` en lugar de borrarla (en Windows falla si la carpeta está abierta). `vercel.json` en la raíz: `framework: null`, `installCommand: npm ci --prefix legal/site`, `buildCommand: npm run build --prefix legal/site`, `outputDirectory: legal/site/dist`, `cleanUrls: true` (así `/politica-tratamiento-datos` funciona sin `.html`, como lo cita el aviso de privacidad). Verificado con los mismos comandos de Vercel desde la raíz y con capturas en Edge: 7 páginas + índice, 8 tablas (5 en la política de datos), a 375 px de ancho todo cabe y las tablas anchas se desplazan dentro de su caja; en claro y en oscuro se leen bien. `dist/` y `node_modules/` ya los ignora el `.gitignore` de la raíz.

### [x] T19 👤 Publicar el sitio
- Crear el proyecto en **Vercel** conectado al repositorio (build de T18). Si el repositorio es de una **organización** y el plan gratuito no lo permite: **Cloudflare Pages** o **Netlify** con el mismo build.
- Copiar la URL en `[URL PÚBLICA DE LOS DOCUMENTOS]` (en `legal/`) y en `EXPO_PUBLIC_LEGAL_URL`.
- **Verificación:** abrir la URL desde **datos móviles**, sin sesión (CA-10).

> **Resultado (2026-10-01):** publicado en Vercel: **https://lavado-legal.vercel.app**. Rama de producción **temporal: `feature/HU32-politicas`**; al unir HU32 a `develop` hay que cambiarla a `develop` (paso de integración de T28). La usuaria abrió `/politica-tratamiento-datos` desde datos móviles sin iniciar sesión (CA-10); `/` y `/politica-tratamiento-datos` responden `200`. La URL se puso en `legal/aviso-privacidad.md` (único documento que la citaba), que sube a **1.1**, y en `legal/README.md`; `legal:sync --excluir terminos,privacidad` activó `aviso 1.1` (la `1.0` queda inactiva como historial) y dejó `terminos`/`privacidad` en `1.0`. El aviso no se acepta, así que el cambio no pide re-aceptación. `EXPO_PUBLIC_LEGAL_URL=https://lavado-legal.vercel.app` queda anotada para T20.

---

## G. App

### [x] T20 🤖 Visor de documentos y eliminación de los textos provisionales
- **Archivos:** `frontend/src/app/legal/[doc].tsx`, `frontend/src/core/legal/useDocumentos.ts`, `core/legal/AvisoPrivacidad.tsx`; se borra `core/legal/textos.ts`; dependencia `react-native-markdown-display`.
- **Verificación:** los 7 documentos se ven con versión y fecha; ya no aparece «Texto provisional».
- **Relacionado con:** RF-06, RF-07, CA-15
- **Configuración:** `EXPO_PUBLIC_LEGAL_URL=https://lavado-legal.vercel.app` (definida en T19) en `frontend/.env.example` y en el `.env.local` de cada quien, para el enlace «Ver en la web» (`<URL>/<slug>`).

> **Resultado (2026-10-01):**
> - **Visor** `app/legal/[doc].tsx`: `doc` es el **slug** que devuelve `GET /legal`; muestra título, «Versión x · Vigente desde 30 de septiembre de 2026» (`core/legal/fecha.ts`, en hora de Colombia y sin `Intl`), el Markdown con `react-native-markdown-display` (la leyenda de borrador y las casillas «☐ Autorizo» como citas destacadas, tablas con bordes) y «Ver en la web» si hay `EXPO_PUBLIC_LEGAL_URL`. Error de la API (p. ej. `404` «No encontramos ese documento») con «Reintentar».
> - `core/legal/documentos.ts` (tipos y llamadas), `core/legal/useDocumentos.ts` (una carga de `GET /legal` por sesión de la app, `deTipo(tipo)`), `core/legal/AvisoPrivacidad.tsx` (bloque con enlaces al aviso y a la política; se ubica en las pantallas en T21 y T22). Se borró `core/legal/textos.ts` (CA-15): ya no existen `TEXTOS_LEGALES` ni «Texto provisional». En `registro.tsx` y `completar-registro.tsx` los enlaces usan el slug vigente de `useDocumentos` (las casillas por rol llegan en T21).
> - **Dependencia:** `react-native-markdown-display` 7.0.2 (MIT, JS puro, compatible con Expo Go), instalada con npm 11. `npm audit` marca `markdown-it` (≤ 14.3.0, también en la bifurcación mantenida); el visor solo procesa nuestros documentos de `legal/`, nunca texto de usuarios, así que no hay entrada maliciosa que explotar. La bifurcación `@ronradtke/…` se descartó porque agrega un paquete nativo de íconos, riesgoso en Expo Go.
> - **Verificado** con la app en web (Expo, puerto 8090) contra la API en el puerto 3100, en Edge a 390 px: política de servicio (con su tabla de cancelación), autorización de antecedentes (tabla y «☐ Autorizo»), aviso 1.1 y `privacidad-1.0` se ven con versión y fecha; `no-existe` → «No encontramos ese documento». Las tablas de 2 columnas se leen bien en el ancho de un teléfono. `tsc` limpio, `eslint` sin errores nuevos (quedan 5 avisos que ya existían en `perfil.tsx` y `useOCR.test.ts`), pruebas 15/15.
> - **Pendiente para T24:** la política de tratamiento de datos (5 tablas, una de 3 columnas) solo se puede ver en la app después del paso de integración de T28, porque hoy la versión activa de `privacidad` es la `1.0` de relleno; revisar ahí cómo se ven sus tablas en Expo Go.

### [x] T21 🤖 Casillas por rol en el registro y en «Completa tu registro»
- **Archivos:** `frontend/src/app/registro.tsx`, `completar-registro.tsx`, `features/auth/infrastructure/auth.ts`.
- **Verificación:** cliente ve 2 casillas y conductor 3, todas sin marcar; «Crear cuenta» se habilita solo con todas.
- **Relacionado con:** RF-08, CA-01 a CA-03

> **Resultado (2026-10-01):** componente compartido `core/legal/CasillasRegistro.tsx` en `registro.tsx` y `completar-registro.tsx`: muestra `AvisoPrivacidad` (RF-07) y una casilla **no premarcada** por documento del registro del rol (`core/legal/registro.ts`: cliente 2, conductor 3), cada una con enlace al slug vigente; sin rol pide elegirlo primero; al cambiar de rol se desmarcan todas. El botón se habilita solo con todas (`aceptoTodo`). `DatosRegistro` y `completarRegistro` envían `aceptaciones: TipoDocumento[]` con lo marcado; ya no existen `aceptaTerminos`/`aceptaPrivacidad` en la app, así que el registro desde la app vuelve a funcionar contra esta rama. Pruebas `registro.test.ts` (19/19 en total), `tsc` limpio y `eslint` sin avisos nuevos. Verificado en la app web (puerto 8090) contra la API en el 3100: sin rol 0 casillas; conductor 3 sin marcar y botón deshabilitado (también con 2 de 3); al pasar a cliente 2 casillas sin marcar; con 1 de 2 deshabilitado y con 2 de 2 habilitado; «Crear cuenta» creó la cuenta (rol cliente, filas `terminos 1.0` y `privacidad 1.0`) y la app pasó a `/perfil`; cuenta borrada, sin filas. Los enlaces del aviso y de las casillas abren el documento vigente.

### [x] T22 🤖 Estados `politicasPendientes` y `sinVerificar` y sus pantallas
- **Archivos:** `features/auth/application/AuthContext.tsx`, `app/_layout.tsx`, `app/aceptar-politicas.tsx`, `app/verifica-identidad.tsx`, `features/auth/infrastructure/google.ts` (refresca con la API), `features/auth/domain/tipos.ts`, `app/(app)/index.tsx` y `(app)/perfil.tsx` (usan `identidadVerificada` de la sesión).
- **Verificación:** manual en T24.
- **Relacionado con:** RF-12, RF-14, RF-37, CA-21

> **Resultado (2026-10-01):**
> - **Estados:** `features/auth/domain/estado.ts` (`estadoDe`, con pruebas): sin rol → `sinRol`; documentos pendientes → `politicasPendientes`; sin identidad verificada → `sinVerificar`; si no, `conSesion`. **El administrador no pasa por `sinVerificar`**: no tiene fila en `clientes`/`conductores` ni se verifica con Didit (sin esta excepción quedaba bloqueado). `AuthUser` de la app trae `identidadVerificada` y `politicasPendientes` de la API.
> - **Pantallas:** `app/aceptar-politicas.tsx` (lee `GET /aceptaciones/pendientes`; por documento dice de qué versión a cuál cambió, casilla sin marcar con enlace al documento; «Aceptar y continuar» acepta cada uno y renueva la sesión; «Cerrar sesión») y `app/verifica-identidad.tsx` (explicación, `AvisoPrivacidad`, botón de Didit, «Cerrar sesión»; al aprobarse renueva la sesión y pasa al Home). `_layout.tsx` protege cada pantalla por estado; `legal/[doc]` queda disponible en todos los estados con conexión (también desde el perfil, para T23).
> - **S-1 y S-4 en la app:** `google.ts` ya no arma la sesión con `user_metadata.profile_completed`: guarda los tokens de Google y pide la sesión a la API (`/auth/refresh`). El Home exige `identidadVerificada` (no `profileCompleted`), y el perfil solo dice «Identidad Verificada» si la API lo confirma; si no, «Tu identidad todavía no está verificada».
> - `tsc` limpio, `eslint` sin avisos nuevos, pruebas 25/25 (`estado.test.ts`: orden de los estados, perfil guardado sin verificar no alcanza, admin).
> - **Verificado en la app web** (puerto 8090, API en el 3100) con una cuenta cliente temporal sin aceptaciones (borrada después): login → `/aceptar-politicas` con 2 casillas sin marcar y botón deshabilitado (también con 1 de 2); con 2 de 2 → acepta (filas `terminos 1.0` y `privacidad 1.0`) → `/verifica-identidad`; abrir `/` a mano sigue mostrando «Verifica tu identidad»; «Cerrar sesión» → `/login`. Mientras no se integre (T28), los títulos de `terminos`/`privacidad` son los de relleno de la migración («Versión anterior (terminos 1.0)»). Falta en T24: la verificación real con Didit hasta el Home, en Expo Go.

### [x] T23 🤖 `ConAutorizacionBiometrica`
- **Archivos:** `frontend/src/features/legal/ConAutorizacionBiometrica.tsx`, uso en `verifica-identidad.tsx` y `perfil.tsx`. **Sin modificar** `BotonVerificacionDidit` ni `BotonEscanearCedula` por dentro.
- **Verificación:** manual en T24; `tsc` y lint limpios.
- **Relacionado con:** RF-15, RF-17, RF-18, CA-05, CA-07

> **Resultado (2026-10-01):** `features/legal/ConAutorizacionBiometrica.tsx` consulta `GET /aceptaciones/estado?tipo=biometria`: si ya autorizó muestra el botón original; si no, una tarjeta con qué datos se tratan, que son sensibles y facultativos, Didit en la UE, borrado a 30 días, enlace a la autorización completa y una casilla **sin marcar**; «Autorizar y continuar» registra `biometria` con `POST /aceptaciones` y solo entonces aparece el botón; «Ahora no» explica que es facultativo y que sin ella no se puede verificar la identidad ni usar el servicio (RF-17), con «Cerrar sesión» en la pantalla. Envuelve a `BotonVerificacionDidit` en `verifica-identidad.tsx` y en `perfil.tsx`; **sin cambios** dentro de `features/didit` ni `features/ocr` (RF-18). `BotonEscanearCedula` no se usa hoy en ninguna pantalla (ya estaba así), así que no hubo que envolverlo; si se vuelve a mostrar, va dentro del mismo componente. `tsc` limpio, `eslint` sin avisos nuevos, pruebas 25/25.
> **Verificado en la app web** (8090, API en el 3100) con una cuenta cliente temporal (borrada): en «Verifica tu identidad» aparece la autorización con la casilla sin marcar, «Autorizar y continuar» deshabilitado y **sin** botón de Didit; «Ahora no» muestra el aviso de RF-17 y sigue sin botón; al marcar y autorizar se registra `biometria 1.0` y aparece «Verificar identidad con Didit»; al recargar la app ya no la vuelve a pedir. Ninguna llamada a `/didit/` en toda la prueba (no se creó ninguna sesión real). Falta en T24: el flujo completo con Didit en Expo Go.
> **Corrección (2026-10-01, prueba manual de la usuaria):** al aprobarse Didit la app quedaba en `/legal/undefined` («No encontramos ese documento») en lugar del Home. Causa (T22): `legal/[doc]` quedó permitido en todos los estados y estaba antes de `(app)` en `_layout.tsx`; al pasar a `conSesion`, expo-router abre la primera pantalla permitida. Se movió el visor al final. Verificado en la app web: un cliente verificado entra a `/`, y una cuenta de conductor en «Verifica tu identidad» que pasa a verificada entra al Home del conductor (cuentas borradas).
> **Corrección (2026-10-01, prueba manual con Google):** (1) `AvisoPrivacidad` se quitó de «Verifica tu identidad»: salía en cada pantalla del recorrido y ahí la autorización biométrica ya informa lo mismo con más detalle; queda en el registro y en «Completa tu registro» (RF-07 actualizado en `requirements.md` y `design.md`; **para la revisión legal T27**: confirmar que la autorización biométrica basta como aviso en ese punto). (2) «Ver en la web» ya no se muestra en los documentos de relleno de la migración (`privacidad-1.0`, `terminos-1.0`), que no existen en el sitio y daban 404 (`core/legal/urlPublica.ts`, con pruebas). (3) «texto anterior a HU32; ya no está vigente» salía al abrir los términos y la política desde las casillas: era el relleno de `terminos 1.0` y `privacidad 1.0`, que siguen activas hasta el paso de integración de T28 (activar `2.0` antes rompería el registro de `develop`). **Solución provisional (2026-10-01, con una actualización de datos en Supabase, sin cambiar el esquema):** a esas dos filas se les puso el **título y el texto de los borradores `2.0`** (`terminos-clientes.md` y `politica-tratamiento-datos.md`), manteniendo versión `1.0`, `slug` y `activo`; así la app muestra el texto real. Cuidado: mientras tanto, lo que se acepte como «1.0» es ese borrador. El paso de integración no cambia: `legal:sync` (simulado) planifica `terminos-clientes 2.0` y `politica-tratamiento-datos 2.0` como «insertar_y_activar (reemplaza a 1.0)», y quien aceptó `1.0` verá «Actualizamos nuestras políticas».
> **Corrección (2026-10-01, prueba en Android):** si la lista de documentos no cargaba (la app no llegaba al backend), el registro mostraba las casillas **sin enlaces y sin ningún aviso**, y la persona podía marcarlas sin haber podido leer el documento. Ahora `CasillasRegistro` solo muestra las casillas cuando todos los documentos de su rol cargaron; si no, muestra el error («No se pudo conectar con el servidor») y «Reintentar». Verificado en la app web: con el backend caído → error, 0 casillas y «Reintentar»; al levantar el backend y reintentar → aparecen las casillas con sus enlaces. El visor de un documento ya mostraba el error con «Reintentar». **Causa más probable de lo que se vio en Android y en el celular de la usuaria:** `EXPO_PUBLIC_API_URL` en el `frontend/.env.local` apunta a una IP vieja (p. ej. la del hotspot) y la app no llega al backend; el comportamiento no depende de la plataforma (el código de los documentos no tiene ramas por `Platform`). Pendiente de confirmar con el compañero: qué `EXPO_PUBLIC_API_URL` tiene y de qué rama corre su backend (si es `develop`, no tiene `/legal` todavía).
> **Nota de pruebas:** en Windows, Metro (Expo) a veces no detecta archivos cambiados por herramientas externas; si la app no muestra un cambio, reiniciar con `npx expo start --clear` (en Expo Go basta recargar).

---

## H. Pruebas y cierre

### [ ] T24 👤🤖 Pruebas manuales en Expo Go
**Estado al 2026-10-01** (🤖 = ya verificado por Claude en la app web, a 369 px, contra la API; 👤 = falta hacerlo en el celular; ⏳ = depende del paso de integración de T28 o de T26):
- [x] 🤖 Registro de cliente: 2 casillas sin marcar, aviso de privacidad visible (CA-01, CA-03) — T21.
- [x] 🤖 Registro de conductor: 3 casillas (CA-02) — T21.
- [ ] 👤 Visor: los 7 documentos con versión y fecha (CA-15). 🤖 Ya se ve cada uno y las **tablas** de la política de datos (secciones 4, 6, 9 y 10) y de la política de servicio y la autorización de antecedentes caben en 369 px, sin desplazamiento horizontal ni palabras partidas (ancho de columna según su contenido, texto de 14 px: `core/legal/tablas.ts`). Falta mirarlo en el celular.
- [ ] ⏳ Cuenta con políticas `1.0` → «Actualizamos nuestras políticas» → aceptar → sigue (CA-08, CA-09): necesita `terminos 2.0` y `privacidad 2.0` activas, o sea **después de T28**. La mecánica de la pantalla ya se probó con una cuenta sin aceptaciones (T22).
- [ ] 👤 Cuenta sin verificar → «Verifica tu identidad» → autorización biométrica sin marcar → Didit → Home (CA-05, CA-21). 🤖 Verificado hasta el botón de Didit y el paso a Home con la verificación ya registrada; falta la verificación real con Didit (la redirección al Home se corrigió en `dcd3a66`).
- [x] 🤖 No autorizar → mensaje de que es facultativo y la consecuencia; «Cerrar sesión» funciona (CA-07) — T23.
- [ ] 👤 Perfil muestra el estado de verificación con datos de la API (después de verificar con Didit: «Identidad Verificada» y los datos).
- [x] Menor de edad (CA-19): cubierta con la captura de la consola de Didit (restricción de edad, T26) y las pruebas unitarias de la regla de 18 años; no se hace prueba real con una persona menor (decisión de la usuaria, 2026-10-01).
- [x] 👤 URL pública desde datos móviles (CA-10) — T19.

**Pruebas que dependen de T28:** la re-aceptación con `2.0` (arriba); comprobar en la app que los términos y la política de datos muestran su versión «2.0» y el botón «Ver en la web» (hoy esos dos documentos son `1.0` provisionales y sin enlace web); un registro de prueba con las filas `terminos 2.0` y `privacidad 2.0` (paso 3 de T28); y que las cuentas que aceptaron `1.0` vean «Actualizamos nuestras políticas» (CA-09). **T26 ya está cerrada** (edad, retención de 1 mes, sin plantillas, llave rotada). **Dependen de T27, que la usuaria decidió no esperar para T28:** las fechas «Vigente desde» reales (hoy se ve la fecha en que se cargó cada documento) y los marcadores `[...]` de los textos.

### [x] T25 🤖 Prueba contra Supabase: RLS rechaza una versión no vigente
- Con la clave pública y el token de una cuenta de prueba, insertar directo en `aceptaciones_politica` una versión inactiva (`privacidad 1.0`) → RLS lo rechaza (CA-12).

> **Resultado (2026-10-01):** `npm run test:rls` (desde `backend/`, script `scripts/probar-rls-hu32.mjs`) corre **15 comprobaciones** contra Supabase real con dos cuentas temporales y un documento inactivo temporal (se borran al terminar; sin filas restantes): una versión **inactiva que existe** y una que **no existe** → rechazadas (`42501`); `aviso` no se acepta (`23514`); la versión **vigente** → aceptada; aceptar a nombre de **otra persona** y sin sesión → rechazado; modificar o borrar la propia aceptación → no afecta ninguna fila (la prueba no se puede alterar); leer las aceptaciones de otra persona → ninguna; `documentos_legales` sin sesión solo muestra versiones activas; un usuario **no puede** publicar, alterar ni desactivar documentos. **15/15.** Se puede repetir en cualquier momento, también después del paso de integración de T28.

### [x] T26 👤 Consola de Didit
- Restricción de edad por país: **Colombia, mínimo 18, *Decline***.
- Retención de datos: **1 mes**; retención de plantillas biométricas: **desactivada**.
- **Rotar la API key** y compartir la nueva solo por privado (H-8).

> **Resultado (2026-10-01):** Melody configuró en la consola de Didit: restricción de edad **Colombia, mínimo 18, *Decline***; retención de datos en el mínimo (**1 mes**); retención de **plantillas biométricas desactivada**; **webhook vacío** (nuestro flujo no usa webhook: el backend consulta la decisión de la sesión directamente con `GET /v3/session/{id}/decision` desde `POST /didit/verify-status`, así que no hay ruta ni secreto de webhook que configurar); y confirmó que los datos se tratan en **Europa**. La **llave anterior** (la que estuvo en el historial del repositorio y se pegó en un chat) fue **rotada y revocada**; la nueva se está cargando en el `.env` y en Docker de la usuaria y se comparte con el resto solo por privado. Respaldo para las 6 verificaciones anteriores a HU32, que no tienen `didit_session_id`: la retención de 1 mes de la consola. **CA-19** (menor de 18) se da por cubierta con la **captura de la consola** (restricción de edad) y las **pruebas unitarias** del backend (17 años en `1998-04-12` y `10-MAY-1995`, y el aviso `MIN_AGE_NOT_REACHED`); no se hace prueba real con una persona menor. Pendiente solo de la usuaria: que cada integrante use la llave nueva en su `.env` (el flujo de Didit falla con la anterior).

### [ ] T27 👤 Datos de la empresa y revisión legal
- Completar los marcadores de `legal/` (lista en `legal/README.md`) y decidir los plazos y tarifas.
- Firmar o solicitar los contratos de transmisión o DPA (Supabase, Didit, Google, Mercado Pago, proveedor de antecedentes).
- Enviar los 7 documentos a revisión de Credilondon o de un abogado.

> **Revisión de coherencia entre documentos (2026-10-01, a pedido de la usuaria).** Se leyeron los 7 documentos completos. **Coinciden:** borrado de fotos a los 30 días (política, autorización biométrica, aviso), mayoría de edad, plazos de PQRS (15 días hábiles; consultas 10+5; reclamos 15+8), encargados y países (Supabase EE. UU., Didit UE, Mercado Pago), regla de las 2 horas, y el texto exacto de las casillas con el de la app. **Corregido:** el aviso (1.1 → **1.2**, activada con `legal:sync`) no mencionaba lo propio de los conductores (licencia y antecedentes, ubicación, proveedor de antecedentes) ni el derecho a acceder gratis; la política de datos no listaba como finalidad registrar el nombre y la cédula verificados en el perfil (sí lo decía la autorización biométrica); los dos documentos 2.0 mostraban a los usuarios una línea «Reemplaza: el texto provisional…», que se quitó; la reversión del pago estaba casi textual en los términos de clientes y en la política de servicio, y ahora los términos remiten a la política de servicio; el README tenía el aviso en 1.0. **Repetición que se deja a propósito:** los datos del responsable y el cómo ejercer derechos en el aviso y en cada autorización (cada documento debe valerse solo cuando se muestra), y la regla del reporte inicial en los términos de clientes, la política de servicio y los términos de conductores (cada audiencia la necesita). **Se dejó sin tocar:** la política de servicio (1.0) repite en su §1 lo que explica su §2; subir su versión cambiaría el «1.0» que citan el contrato de HU28 y CA-16, así que se ajusta junto con la revisión legal. **Para esta tarea:** el README de `legal/` tiene ahora la sección «Afirmaciones que dependen del producto» (tipo de sangre, PQRS «Datos personales», eliminar la cuenta desde la app, ubicación solo en servicio activo, almacenamiento con enlaces firmados, plazos `[PLAZO]` con el mismo valor). Las filas `terminos 1.0` y `privacidad 1.0` de la base se actualizaron con el texto corregido; el paso de integración de T28 no cambia.

### [x] T28 🤖 README de la HU, paso de integración y definición de terminado
- **Archivos:** `specs/HU32-politicas/README.md` (cómo sincronizar documentos, publicar una versión nueva, probar la retención, el contrato para HU28 y el **paso de integración**), nota en `specs/HU32-politicas/requirements.md` sobre HU06 (RF-38).
- **Paso de integración (en el mismo momento en que se une HU32 a `develop`):**
  1. Se hace el merge de `feature/HU32-politicas` en `develop` (PR aprobado).
  2. **Inmediatamente después**, se ejecuta `npm run legal:sync` **sin exclusiones**, que activa `terminos 2.0` y `privacidad 2.0` y desactiva las `1.0`.
  3. Se comprueba: `select tipo, version, activo from documentos_legales order by 1, 2;` y un registro de prueba (2 filas `2.0`).
  4. Cualquier persona con sesión verá «Actualizamos nuestras políticas» en su próximo ingreso (CA-09).
  - En Vercel (proyecto `lavado-legal`), cambiar la rama de producción de `feature/HU32-politicas` a `develop` y comprobar que https://lavado-legal.vercel.app sigue respondiendo.
  5. Se envía a Santiago (HU28) el mensaje con el contrato de design.md §7.
  - Entre el paso 1 y el 2 el registro sigue funcionando con `1.0` (cuyo texto, desde 2026-10-01, es el del borrador `2.0`; ver la corrección de T23); **no se debe ejecutar el paso 2 antes del merge**, porque rompería el registro de `develop` (T02).
- **Nota para el equipo (en el README de la HU):** agregar `EXPO_PUBLIC_LEGAL_URL=https://lavado-legal.vercel.app` al `frontend/.env.local` de cada quien (ya está en `frontend/.env.example`); sin ella el visor funciona, pero no muestra «Ver en la web».
- **Nota para el equipo (en el README de la HU):** usar **npm 11** al instalar dependencias (`npx npm@11 install <paquete>` o actualizar npm). Con npm 10.9 el `package-lock.json` cambia solo (agrega o quita entradas opcionales, por ejemplo `vite-tsconfig-paths/node_modules/typescript`) y aparecen diferencias que nadie hizo.
> **Resultado (2026-10-02):** PR #8 mergeado a `develop` por Natalia (incluye hasta `c9d07dc`). `legal:sync` **sin exclusiones** (simulado antes: solo cambiaban `terminos` y `privacidad`): `terminos 2.0` y `privacidad 2.0` activos, `1.0` inactivos; activas: antecedentes 1.0 · aviso 1.2 · biometria 1.0 · privacidad 2.0 · servicio 1.0 · terminos 2.0 · terminos_conductor 1.0. Verificado con cuentas de prueba (borradas, sin filas restantes): registro de cliente → `terminos 2.0` + `privacidad 2.0`; de conductor → `terminos_conductor 1.0` + `privacidad 2.0` + `antecedentes 1.0`; cuenta con solo `1.0` → `politicasPendientes ["terminos","privacidad"]`, `/me` 403, y tras aceptar `/me` 200; `GET /legal/terminos-clientes` → versión 2.0 sin relleno. Efecto en cuentas existentes: 8 clientes y 4 conductores verán «Actualizamos nuestras políticas». El README de la HU **no entró en el PR #8**; se agregó en `docs/HU32-readme`. **Vercel:** la rama de producción pasa de `feature/HU32-politicas` a `develop`; el plan Hobby bloquea los despliegues de commits de otras personas en repositorios privados (ver el README, sección del sitio público). **Ojo con `main`:** el PR #6 llevó HU32 a `main` y el PR #7 lo **revirtió**; para que HU32 llegue a `main` hay que revertir ese revert (ver la nota en el README).
- **Verificación:** lista de la definición de terminado:
  - [ ] Los 7 documentos en `legal/`, sin marcadores salvo los de revisión legal, y enviados a revisión. **Decisión (2026-10-01): T28 no espera a T27.** Se integra con los borradores tal como están (con sus marcadores `[...]` y la leyenda de borrador); este punto queda abierto hasta que la empresa aliada o un abogado los revise, y al publicar cada versión definitiva se sube su versión y se corre `legal:sync`.
  - [x] Se ven en la app y en la URL pública sin sesión.
  - [x] Cada aceptación en `aceptaciones_politica` con tipo, versión, fecha y hora; RLS activo.
  - [x] Un cambio de versión obliga a re-aceptar.
  - [x] La autorización biométrica se registra antes de cualquier llamada a Didit.
  - [x] La retención borra las fotos a los 30 días (probada con fecha simulada).
  - [x] Ya no existen los textos provisionales de HU01.
  - [x] Las pruebas del backend pasan.
