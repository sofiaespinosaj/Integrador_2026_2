# HU09 — Transición en tiempo real de los 10 hitos · Tareas (Fase 3)

Base: `requirements.md` y `design.md` aprobados. Una tarea = un commit (Conventional Commits, en español, rama `feature/HU09-transicion-estados`). Push al terminar cada entrega (no antes, salvo que me lo pidas).
**Leyenda:** 👤 acción tuya (ejecutar SQL, desplegar con tu OK, pruebas en celular, crear o limpiar cuentas y servicios desechables) · 🚧 **puerta de aprobación**: me detengo y espero tu confirmación del resultado antes de seguir · RF = `requirements.md` · §n = `design.md`.
**Línea base de partida** (`develop` en `c8fc428`): tsc de la app 0 errores · pruebas de la app **648** · pruebas del backend **691** · `expo lint` 3 errores y 7 advertencias · backend lint 3 advertencias · e2e con 1 fallo previo (429 en el registro n.º 11).

**Reglas de la ejecución** (de tus indicaciones):
- **Yo no ejecuto SQL, no creo cuentas ni servicios, no corro `test:rls`, `test:hu28`, `test:hu33` ni `test:hu09`.** Todo eso es 👤 y con tu confirmación.
- **Orden de ejecución sobre la base:** M1 → M2 → `M3-verificar` (contraste: A–D y H1–H2 deben salir `PERMITIDO`) → desplegar backend → M4a → aviso al equipo → M3 → `M3-verificar` (A–D, F y H1–H4 bloqueados). M4b opcional al final y solo con su precondición.
- **Cada ejecución es una tarea 👤 y una puerta 🚧.** Tú pegas el JSON de la verificación; yo lo leo y solo entonces sigo. **Si `M2-verificar` da `ok: false`, aunque sea solo por el hash, no sigo y me pasas el JSON.**
- **Un archivo de migración solo se mueve a `supabase/migrations/` cuando confirmes que se ejecutó y verificó**, con nombre de fecha `AAAAMMDDHHMMSS_hu09_<letra>_<tema>.sql` (la fecha es la de la ejecución). Las verificaciones y reversas se quedan en `specs/HU09-transicion-estados/sql/`.
- **Aviso al equipo en dos momentos** (tú lo envías): (1) antes de M1, porque toca objetos compartidos de forma compatible (trigger del historial, permisos y política del historial, función y tabla nuevas); (2) antes de M3, porque es el que cambia el comportamiento (el candado). Los textos de ambos avisos se redactan en T42 (`revision-final.md`) y te los paso antes de cada uno.
- **Backend:** tras cada bloque de cambios del backend, `npm run build` + `docker restart lavacarti-backend` **solo después de que M1 y M2 estén verificadas** (T11), y te aviso. Los cambios de la entrega 2 y 3 en el backend se redistribuyen igual (T28 y T36).
- **Fin de línea y md5:** la base guarda lo que se pega, y desde Windows entra con CRLF. Por eso **todos los md5 de guardas y verificaciones se calculan sobre el cuerpo sin `\r`** (`md5(replace(prosrc, E'\r', ''))`); los valores esperados no cambian porque se calcularon sobre cuerpos con solo `\n` (ver `design.md`, cambio 10). Además `.gitattributes` con `*.sql text eol=lf` (ya hecho en un commit aparte; sin cambios masivos).
- **Antes de levantar cualquier contenedor o ejecutar algo, aunque sea local, te pregunto.** Lo único que corro sin preguntar son las pruebas, el lint y el build de las tareas de medición (T05, T22, T29, T38). Los resultados locales no reemplazan tus verificaciones en la base real.

---

## Entrega 1 — Motor, matriz, historial y cierre de rutas

### Bloque A — Backend y pruebas en memoria (no tocan la base)

| ID | Tarea | Archivos | Verificación | Cubre |
|---|---|---|---|---|
| **T01** | **Matriz como dato (lógica pura).** `matriz-transiciones.ts`: tipos `EstadoServicio` y `RolMotor` (`conductor`, `admin`, `sistema`), `HITOS`, `generarMatriz()` con las reglas de §1.1 (86 filas), `buscarTransicion(origen, destino, rol)`, `MOTIVO_MIN`=10 y `MOTIVO_MAX`=500, `hashMatriz()` (md5 canónico). **Spec `matriz-transiciones.spec.ts`:** cuadrícula literal 12×12 de `requirements.md` §2 → **576 casos** (origen × destino × rol), 86 filas (admin 77, conductor 8, sistema 1), orden de los hitos, terminales sin salida, `sistema` solo 10→F, y **paridad:** el hash coincide con la línea «hash esperado» de `M2-verificar.sql`. | `backend/src/servicios/domain/matriz-transiciones.ts`, `.spec.ts` | `npm test` backend | RF-02, RF-03, RF-07 |
| **T02** | **Caso de uso del motor.** Puerto `MotorEstadosGateway.cambiar(...)` (`resultado: 'cambiado' \| 'idempotente'`); `PrecondicionTransicion` y token `PRECONDICIONES_TRANSICION` (`[]`); `CambiarEstadoServicioUseCase`: pre-chequeo de rol y matriz con los mismos mensajes, motivo (10–500, recortado), actor obligatorio salvo `sistema`, conductor solo en la asignación, ejecuta las precondiciones del destino, llama al gateway, **log de rechazo sin datos personales ni el texto del motivo**. **Spec con gateway falso** que hace comparar-y-cambiar en memoria: rol por transición, conductor que no es el asignado → 404, cliente → 403, motivo (vacío, 9, 10, 500, 501), asignación (sin conductor, inexistente, no verificado, inactivo, cuenta no activa), **concurrencia** (`Promise.all`: dos iguales → `cambiado` + `idempotente` con una sola fila; dos con destinos distintos → una gana y la otra 409), idempotencia al repetir, precondición de prueba que rechaza, `sistema` con actor nulo, log sin motivo/dirección/correo. | `application/cambiar-estado-servicio.use-case.ts`, `.spec.ts`, `application/precondiciones-transicion.ts`, `application/motor-estados.gateway.ts` | `npm test` | RF-01, 03–08, 22, 23 |
| **T03** | **Gateway con Supabase y traducción de errores.** `SupabaseMotorEstadosGateway`: `rpc('cambiar_estado_servicio', …)` con la llave de servicio; traduce `ES404/ES409/ES422/ES423/ES400` (con su `hint`) a las excepciones y mensajes de §4.3; error desconocido → 500 «No se pudo cambiar el estado» con solo el código en el log. **Spec** con cada SQLSTATE y `hint` (incluido `ES400`+`rol` → 403). | `infrastructure/supabase-motor-estados.gateway.ts`, `.spec.ts` | `npm test` | RF-01, 02, 04, 08 |
| **T04** | **Controlador y DTO.** `POST /servicios/:id/transicion` con `@Roles('conductor','admin')`, DTO `{estadoEsperado, estadoDestino, motivo?, conductorId?}` (valores del enum, uuid, `class-validator`), actor y rol **solo** del JWT, `ParseUUIDPipe` en `:id`, respuesta `200 {resultado, estado}`. Registrar en `servicios.module.ts`. **E2e en memoria** (patrón `servicios-*.e2e-spec.ts`): cliente 403, conductor 200/404, admin 200, estado fuera del enum 400, cuerpo con `actor`/`rol`/`hora` ignorado o rechazado, errores traducidos, `sistema` imposible por HTTP. **Guards globales (§4.3b):** e2e en memoria con el `EstadoCuentaGuard` real (patrón de `cuenta-desactivada.e2e-spec.ts`): cuenta `desactivada` → 403, `eliminando` → 409, `eliminada` → 401 y **estado ilegible → 503 fail-closed**, siempre con el error de siempre y **sin llamar al caso de uso** (no hay transición). **Contrato de fuente** `guards-globales.fuente.test.ts`: ningún controlador nuevo usa `@Public`, `@AllowWithoutRole`, `@PermiteCuenta`, `@ExigeReaceptacionBiometrica` ni `@PermitePoliticasPendientes` (se amplía en T23 y T34). | `presentation/transicion-servicio.controller.ts`, `dto/transicion.dto.ts`(+spec), `servicios.module.ts`, `backend/test/servicios-transicion.e2e-spec.ts` | `npm test` y `npm run test:e2e` (sin empeorar el fallo 429 previo) | RF-01, 03, 05, 21 |
| **T05** | **Medición del backend** (sin desplegar): `npm test`, `npm run lint`, `npm run build`. Anotar en «Registro de mediciones». | `tasks.md` | tests ≥ 691 + nuevos, lint ≤ 3 advertencias, build sin errores | RNF-07, RNF-08 |
| **T06** | **Script de integración `probar-flujo-hu09.mjs` y `npm run test:hu09` (se escribe, NO se ejecuta).** Con el patrón de `probar-flujo-hu33.mjs` + `hu33-seguridad.mjs` (prefijo `hu09-<corrida>-<n>@example.com` y marca en `app_metadata`; **no recibe correos ni ids de fuera**; confirmación escrita `--confirmo`; limpieza en `finally` y con SIGINT/SIGTERM; «limpieza en 0»). El admin desechable se crea **en `app_metadata` y en `administradores`**, y por eso el script lleva estas **protecciones contra un admin huérfano con poder real**: (i) **rutina de limpieza de huérfanos al inicio**, restringida a cuentas con prefijo `hu09-` **y** la marca en `app_metadata` **y** que figuren en el registro propio de cuentas que el script crea (nunca por un correo escrito a mano ni sin marca; si falta cualquiera de las tres cosas, no toca la cuenta y la reporta); (ii) el admin **vive el menor tiempo posible**: se crea justo antes de la sección que lo usa y se borra (de `administradores` y de Auth) apenas esa sección termina, no al final del script; (iii) **al final imprime «admins desechables restantes: N» y falla con un mensaje claro si N > 0**; (iv) **contraseñas aleatorias** por cuenta y **no se imprimen credenciales**, salvo las del cliente en `--manual`. Escenarios: ciclo completo de los 10 hitos con cliente, conductor y admin por HTTP; pares prohibidos; conductor ajeno; asignación con conductor `inactivo`; concurrencia real (2 peticiones simultáneas); idempotencia; hora del servidor y una fila por cambio; `sistema` finaliza con actor nulo (llamada a la función con llave de servicio); la tabla `transiciones_estado` coincide con la constante; orden de los hitos igual al enum real; inmutabilidad del historial con token real; historial sobrevive a la anonimización. Secciones: `--prueba-en-seco` (solo lectura, sin confirmación), `--antes-del-candado` (por defecto), `--candado` (conductor y admin intentando cambiar `estado`/`conductor_id`/alta por la API con tokens reales → falla; `cancelar_servicio` sigue funcionando) y `--manual` (crea cliente, conductor y admin desechables y un servicio, imprime las credenciales del cliente y **espera** a que avances cada hito con Enter, para la prueba en celular; limpia al final). **Adaptar `probar-rls-hu06.mjs` (líneas 157–179) solo si hace falta aceptar `42501`** (sin ejecutarlo). | `backend/scripts/probar-flujo-hu09.mjs`, `backend/package.json`, `probar-rls-hu06.mjs` (si aplica) | `node --check` y revisión de que nada pueda tomar una cuenta que no creó | RF-01–14, RNF-10 |

**Bloque A: HECHO (T01–T06).** Un commit por tarea. `tsc --noEmit` del backend sin errores. **Aún no se despliega el backend ni se ejecutó nada contra la base compartida.** Nota de T06: `probar-rls-hu06.mjs` NO necesita cambios (leído, no ejecutado): sus expectativas son «cero filas afectadas», que siguen siendo ciertas cuando la base responde `42501` (historial sin escritura, servicios sin DELETE, `anon` sin SELECT), porque `data` queda nulo.

### Bloque B — Ejecución sobre la base (todo 👤, todo 🚧)

| ID | Tarea | Archivos | Verificación | Cubre |
|---|---|---|---|---|
| **T07** | 👤 **Aviso al equipo n.º 1** (tú lo envías): vienen M1, M2 y M4a, **compatibles hacia atrás**: `registrar_cambio_estado` con `clock_timestamp()` y actor/rol/motivo opcionales, `historial_estados` con 3 columnas nulables y sin escritura desde la app, tabla `transiciones_estado` y función `cambiar_estado_servicio` (solo `service_role`), `servicios` sin DELETE/TRUNCATE para la app. Texto en T42. | — | tu confirmación de que lo enviaste | RNF-06 |
| **T08 ✅ (2026-10-07)** | 🚧👤 **Ejecutar M1** (`M1-historial.sql`) y pasarme el JSON de `M1-verificar.sql`. | `sql/pendientes/M1-*.sql` | `ok: true`; `md5_registrar_cambio_estado` = `ed8f36533213c11908874af4a9f42170` (md5 del cuerpo **sin `\r`**: no cambia si lo pegaste con CRLF); sin privilegios de escritura de la app; políticas `admin_ve_historial` y `participantes_ven_historial`. **Me detengo hasta ver tu JSON.** Si la guardia aborta, me pasas el mensaje. | RF-09, 10, 12 |
| **T09 ✅** | **Mover M1** a `supabase/migrations/AAAAMMDDHHMMSS_hu09_a_historial.sql` (`git mv`) **solo tras tu «M1 ejecutada y verificada»**. | `supabase/migrations/…` | commit | RNF-06 |
| **T10 ✅ (2026-10-07)** | 🚧👤 **Ejecutar M2** (`M2-transicion.sql`) y pasarme el JSON de `M2-verificar.sql`. | `sql/pendientes/M2-*.sql` | `ok: true`, 86 filas (admin 77, conductor 8, sistema 1), hash `b4ec1fd26c3f510886b1175a90ef7af2`, función `SECURITY DEFINER` con `search_path` que incluye `pg_temp`, EXECUTE solo `service_role`. **Si `ok` sale `false`, aunque sea solo por el hash: no sigo y me pasas el JSON.** (M2 no compara cuerpos de funciones: no le afecta el CRLF.) | RF-01, 02, 04, 08 |
| **T11 ✅** | **Mover M2** a `supabase/migrations/…_hu09_b_transicion.sql` **solo tras tu confirmación**. | `supabase/migrations/…` | commit | RNF-06 |
| **T12 ✅ (2026-10-07)** | 🚧👤 **Contraste con `M3-verificar.sql` ANTES de M3** (BEGIN…ROLLBACK; no deja cambios). Esperado: **A, B, C, D, H1 y H2 = `PERMITIDO`** (es el hueco que el candado corrige), F ya bloqueado (`42501`), E `PERMITIDO`, H3 y H4 bloqueados por RLS (`42501`), G1–G10 como en el diseño, `md5_proteger_campos_servicio` = `d9bb23c507dbe5e5783f2630c928eec1` (cuerpo sin `\r`). Si no hay servicio `solicitado` sin conductor, admin o conductor apto saldrá «omitida». **Me pasas el JSON y me detengo.** | `sql/pendientes/M3-verificar.sql` | contraste coherente | RF-11, RF-12 |
| **T13 ✅ (2026-10-07)** | 🚧 **Desplegar el backend** (con tu «adelante»): `npm run build` y `docker restart lavacarti-backend` en `backend/`; te aviso al terminar. | — | contenedor arriba; `GET /health` (o la ruta de salud que exista) responde | RF-21 |
| **T14 ✅ (2026-10-07, 62/62)** | 👤 **Antes, `npm run test:hu09 -- --prueba-en-seco`** (no escribe nada: valida variables de entorno, tablas y columnas del sembrado, la función y el backend; todo PASS) y **luego** `npm run test:hu09` (sección por defecto) con tu confirmación escrita (`--confirmo`)**, de preferencia contra un backend de prueba en el puerto 3100 sin tocar el 3000. Pásame el resultado. | `backend/scripts/probar-flujo-hu09.mjs` | todas las pruebas pasan y «limpieza en 0» | RF-01–09, 12, 14 |
| **T15 ✅ (2026-10-07)** | 🚧👤 **Ejecutar M4a** (`M4a-servicios-sin-delete-ni-truncate.sql`) y pasarme `M4-verificar.sql`. | `sql/pendientes/M4a-*.sql`, `M4-verificar.sql` | `servicios_authenticated` = `["INSERT","SELECT","UPDATE"]` y `servicios_anon_borra_o_trunca` = `false` | RF-13 |
| **T16 ✅** | **Mover M4a** a `supabase/migrations/…_hu09_d_servicios_sin_delete.sql` **solo tras tu confirmación**. | `supabase/migrations/…` | commit | RNF-06 |
| **T17 ✅** | 👤 **Aviso al equipo n.º 2** (tú lo envías, **antes de M3**): desde M3, **ningún usuario de la app (admin incluido) cambia `estado`, `conductor_id`, `cancelado_at` ni `cancelado_por`, ni crea servicios con estado distinto de `solicitado` o con conductor**; HU08, HU15 y HU22 deben pasar por `cambiar_estado_servicio`; `cancelar_servicio` y `cancelar()` no cambian. Texto en T42. | — | tu confirmación | RF-11 |
| **T18 ✅ (2026-10-07)** | 🚧👤 **Ejecutar M3** (`M3-candado.sql`). Si su guardia aborta (md5 distinto o `SECURITY DEFINER` inesperado), me pasas el mensaje y no sigues. | `sql/pendientes/M3-candado.sql` | termina sin error | RF-11 |
| **T19 ✅** | 🚧👤 **`M3-verificar.sql` DESPUÉS de M3** y pasarme el JSON. Esperado: **A, B, C, D, F y H1–H4 = `bloqueado`** (mensaje «Cambio no permitido (el estado y el conductor los cambia el sistema)»), **E = `PERMITIDO`**, G1–G10 igual, `H5` = `PERMITIDO`, `md5_proteger_campos_servicio` = `2caa074a6ec7817238cc5c8691b6939e`, `md5_proteger_alta_servicio` = `e9ab6ec6435807b1fcfdee0f3ce969de` (ambos sobre el cuerpo sin `\r`), `trigger_de_alta_activo` = `true`. | `sql/pendientes/M3-verificar.sql` | coincide con lo esperado | RF-11 |
| **T20 ✅** | **Mover M3** a `supabase/migrations/…_hu09_c_candado.sql` **solo tras tu confirmación**. | `supabase/migrations/…` | commit | RNF-06 |
| **T21 ✅ (17/17)** | 👤 **`npm run test:hu09 -- --candado`** (confirmación `--confirmo`): tokens reales de conductor y admin desechables intentan cambiar `estado`/`conductor_id`/alta por la API → fallan; `cancelar_servicio` sigue funcionando; el backend crea y cancela servicios como siempre. | `probar-flujo-hu09.mjs` | pasa y «limpieza en 0» | RF-11 |

### Bloque C — Cierre de la entrega 1

| ID | Tarea | Archivos | Verificación | Cubre |
|---|---|---|---|---|
| **T22 ✅** | **Medición E1 y anotar** en el registro; push de la rama. | `tasks.md` | tsc 0 errores; pruebas ≥ línea base; lint no peor | RNF-08 |

**Fin de E1:** push y aviso «E1 lista».

---

## Entrega 2 — Lectura por rol y línea de tiempo del cliente

| ID | Tarea | Archivos | Verificación | Cubre |
|---|---|---|---|---|
| **T23 ✅ (2026-10-07)** | **Trazabilidad del cliente (backend).** `trazabilidad.ts` (dominio: `EventoTraza`, `ordenarEventos` por `created_at`, posición del estado en el enum e `id`; DTO del cliente con **claves exactas** `servicioId, estado, generadoAt, eventos[{estado, fechaHora}]`); puerto `TrazabilidadRepositorio`; `SupabaseTrazabilidadRepositorio` (lee `servicios` y `historial_estados` con la llave de servicio, solo las columnas necesarias); `ObtenerTrazabilidadClienteUseCase` (servicio ajeno o inexistente → **404**, nunca 403; `generadoAt` del `Reloj`); `GET /servicios/:id/trazabilidad` en `ServiciosController`. **Pruebas:** orden con empates, propiedad, **contrato de claves** (sin `actor`, `rol`, `motivo`, id de fila ni datos del conductor). **Guards globales (§4.3b):** e2e en memoria con el `EstadoCuentaGuard` real: cuenta `desactivada` (403), `eliminando` (409), `eliminada` (401) y **estado ilegible (503, fail-closed)** → el error de siempre y **no se consulta** el servicio ni el historial; el controlador nuevo entra en `guards-globales.fuente.test.ts` (sin decoradores que salten los guards). | `backend/src/servicios/domain/trazabilidad.ts`, `application/…`, `infrastructure/…`, `servicios.controller.ts`, specs y e2e | `npm test` + e2e | RF-15 |
| **T24 ✅ (2026-10-07)** | **Lógica pura de la línea de tiempo (app).** `features/trazabilidad/domain/tipos.ts` y `lineaDeTiempo.ts`: `construirLineaDeTiempo(estado, eventos)` con `SECUENCIA_ACTIVA`, hora con `formatearFechaHora(…, UTC_OFFSET_COLOMBIA_MINUTOS)`; reglas de §5.2 (completado con la hora del **último** evento, actual, pendiente sin hora aunque haya fila vieja, salto sin hora, cancelado con cierre, finalizado, estado desconocido). **`lineaDeTiempo.test.ts`:** los 12 estados, historiales con salto/retroceso/vacío/evento sin hora, y **ningún `NaN`/`undefined`/`null`** en lo producido. `aplicadorOrdenado.ts` (secuencia y `generadoAt` por texto ISO, sin `Date`) con su prueba. | `frontend/src/features/trazabilidad/domain/*` | `npm test` app | RF-16, RNF-01 |
| **T25 ✅ (2026-10-07)** | **API y hook de carga.** `trazabilidad.api.ts` (`getTrazabilidad(id)` con el cliente `api` existente); `useTrazabilidad(id)` (cargando/error/datos/recargar, aplica solo la respuesta más nueva). **Pruebas** con la API simulada: errores, 404, respuestas desordenadas. | `frontend/src/features/trazabilidad/infrastructure/trazabilidad.api.ts`, `application/useTrazabilidad.ts`, tests | `npm test` app | RF-16, RF-19 |
| **T26 ✅ (2026-10-07)** | **Componentes.** `LineaDeTiempo.tsx` (10 hitos + cierre; marca ✓/punto/vacío + texto; `minHeight` por fila, objetivos ≥ 44 dp; `Animated` breve y `AccessibilityInfo.isReduceMotionEnabled`; `accessibilityLabel` por hito; `tipografia` y tokens, sin hexadecimales) e `IndicadorConexion.tsx` (por ahora solo «Actualizado a las …» con `generadoAt` formateado; el estado de conexión llega en E3). **Contratos de fuente:** sin hexadecimales, con `tipografia`, **sin `Date.now`/`new Date`/`Date.parse`** (se añaden a `sin-reloj-del-telefono.test.ts`), sin `actor`/`rol`/`motivo`. | `frontend/src/features/trazabilidad/presentation/*`, `…/sin-reloj-del-telefono.test.ts` | `npm test` app + `npx tsc --noEmit` | RF-16, RF-18, RNF-01–03 |
| **T27 ✅ (2026-10-07)** | **Integración en el detalle y contrato con Home.** En `servicios/[id]/index.tsx`: sección «Seguimiento»; una sola `recargarTodo()` (detalle + trazabilidad en paralelo) usada por el foco; «Paso N de 10» con `progresoServicio(trazabilidad.estado ?? servicio.estado)`. Prueba de contrato: Home y detalle importan `progresoServicio`; no hay una segunda secuencia. | `frontend/src/app/(app)/servicios/[id]/index.tsx`, tests | `npm test`, tsc, lint no peor | RF-16, RF-17 |
| **T28 ✅ (2026-10-07)** | 🚧 **Desplegar el backend con el endpoint de trazabilidad** (con tu «adelante»): `npm run build` + `docker restart lavacarti-backend`; aviso. | — | contenedor arriba | RF-15 |
| **T29 ✅ (2026-10-07; antes de T28)** | **Medición E2:** tsc, vitest app y backend, lint de ambos, `npx expo export --platform android`. Anotar. | `tasks.md` | no peor que la línea base; export sin errores | RNF-08 |
| **T30 ✅ (2026-10-07)** | 👤 **Pruebas manuales de E2 en Expo Go** con `npm run test:hu09 -- --manual` (cuentas y servicio desechables que crea el script con tu confirmación; yo no las creo): línea de tiempo en un servicio en cada punto del ciclo, **cancelado**, **finalizado**, **un salto del admin** (hito sin hora), hora de Bogotá, texto grande, ~320 dp, objetivos ≥ 44 dp, un cliente **no** ve el servicio de otro (404), «Paso N de 10» igual en Home y en el detalle. Registra el resultado en «Registro de pruebas manuales». | — | tu reporte | RF-15–17, RNF-01–03 |

**Fin de E2:** push y aviso «E2 lista».

---

## Entrega 3 — Tiempo real, respaldo y endpoint de admin

| ID | Tarea | Archivos | Verificación | Cubre |
|---|---|---|---|---|
| **T31 ✅ (2026-10-07)** | **Renovación de sesión y adaptador del canal.** `client.ts`: `alRenovarSesion(callback)` (≈ 8 líneas, avisa cuando `refrescarSesion` guarda tokens nuevos; prueba). `canalServicio.ts`: único archivo que toca `supabase-js` para Realtime: `setAuth(accessToken)`, canal `postgres_changes` `UPDATE` de `public.servicios` con `filter: id=eq.<id>`, **callback que no lee ni registra el evento**, estados `SUBSCRIBED/CHANNEL_ERROR/TIMED_OUT/CLOSED`, `cerrar()` que hace `removeChannel`. | `frontend/src/core/api/client.ts`(+test), `frontend/src/features/trazabilidad/infrastructure/canalServicio.ts` | `npm test`, tsc | RF-19 |
| **T32 ✅ (2026-10-07)** | **Hook `useServicioEnVivo`.** Según §5.4: suscribe al enfocar; `SUBSCRIBED` → `recargar()`; error/caída → `conexion='respaldo'` y polling de ~15 s (y recrear el canal); `AppState` (segundo plano cierra, primer plano relee y reabre); `useFocusEffect` + limpieza total; `setAuth` al renovar la sesión. **Pruebas con canal simulado y temporizadores falsos:** filtro correcto; el evento dispara relectura y **su contenido no se usa**; reconexión relee; respaldo arranca y se detiene; eventos **duplicados y desordenados no retroceden**; segundo plano y vuelta; **al desmontar no queda canal, temporizador ni listener**; `setAuth` tras renovar. | `frontend/src/features/trazabilidad/application/useServicioEnVivo.ts` + test | `npm test` app | RF-19, RNF-05 |
| **T33 ✅ (2026-10-07)** | **Indicador de conexión y cableado en el detalle.** `IndicadorConexion` con el estado real: «Actualizado a las …» en vivo; «Sin conexión en vivo; actualizando cada 15 s» solo cuando la conexión es `respaldo`. `servicios/[id]/index.tsx` usa `useServicioEnVivo(id, recargarTodo)`. Contratos de fuente ampliados (sin `console.*` del evento). | `frontend/src/features/trazabilidad/presentation/IndicadorConexion.tsx`, detalle, tests | tests, tsc, lint no peor | RF-18, RF-19 |
| **T34 ✅ (2026-10-07)** | **Trazabilidad del administrador.** `GET /admin/servicios/:id/trazabilidad` con `@Roles('admin')`; `ObtenerTrazabilidadAdminUseCase`; DTO con `eventos[{estado, fechaHora, actor:{id, rol}\|null, motivo\|null}]`, **sin cédula, teléfono ni licencia del conductor**; 403 si no es admin, 404 si no existe. Pruebas (DTO distinto del cliente, claves exactas, roles). **Guards globales (§4.3b):** e2e en memoria con el `EstadoCuentaGuard` real (una cuenta de admin `desactivada`, `eliminando`, `eliminada` o con el estado ilegible recibe 403/409/401/503 y **no consulta nada**); el controlador entra en `guards-globales.fuente.test.ts`. Sin pantalla. | `backend/src/admin/…` o `auth/presentation`, specs y e2e | `npm test` + e2e | RF-20 |
| **T35 ✅ (2026-10-07; escrita, sin correr)** | **Pruebas de Realtime para `test:hu09`** (se escriben, no se corren): con un cliente `supabase-js` autenticado con el token del cliente desechable, recibe el `UPDATE` de su servicio y **no** recibe el de otro; el evento llega tras un avance por el motor. Añadir como sección `--realtime`. | `backend/scripts/probar-flujo-hu09.mjs` | `node --check` | RF-19 |
| **T36** | 🚧 **Desplegar el backend con el endpoint de admin** (con tu «adelante»): `npm run build` + `docker restart lavacarti-backend`; aviso. | — | contenedor arriba | RF-20 |
| **T37** | 👤 **`npm run test:hu09 -- --realtime`** (confirmación `--confirmo`) y la prueba del endpoint de admin dentro de `test:hu09`. | `probar-flujo-hu09.mjs` | pasa; «limpieza en 0» | RF-19, 20 |
| **T38 ✅ (2026-10-07)** | **Medición E3:** tsc, vitest app y backend, lint de ambos, e2e, `npx expo export --platform android`. Anotar. | `tasks.md` | no peor que la línea base | RNF-08 |
| **T39** | 👤 **Pruebas manuales de E3 en Expo Go** (§7.4): (1) conductor avanza y el cliente lo ve **sin recargar** (con `--manual`, dos terminales o celular + consola); (2) **modo avión** con el detalle abierto: aparece «sin conexión en vivo» y al volver la red se reconcilia; (3) **segundo plano** y vuelta; (4) cancelado, finalizado y salto del admin; (5) salir de la pantalla y avanzar: no llega nada, al volver ya está al día; (6) texto grande y ~320 dp; (7) «reducir movimiento» sin animación; (8) Home y detalle con el mismo «Paso N de 10». Registrar. | — | tu reporte | RF-16–19, RNF-03–05 |
| **T40** | 🚧👤 **M4b (opcional, al final).** Solo con tu decisión: correr `M4b-precondicion-anon-solo-lectura.sql` y pasarme el JSON. **Si `puede_ejecutarse_m4b` es `false` o aparece cualquier política, vista o función, NO se ejecuta y lo reportamos.** Si es `true`: ejecutar `M4b-anon-sin-acceso.sql`, `M4-verificar.sql` (esperado `anon_privilegios = []`), y **revisar las pruebas RLS** que usan la llave pública sin sesión (ahora fallan con `42501` en vez de lista vacía). Mover el archivo solo tras tu confirmación. | `sql/pendientes/M4b-*.sql` | `anon_privilegios = []` | RF-13 |

**Fin de E3:** push y aviso «E3 lista».

---

## Cierre

| ID | Tarea | Archivos | Verificación | Cubre |
|---|---|---|---|---|
| **T41 ✅ (2026-10-07)** | **README** de `specs/HU09-transicion-estados/`: qué cambió; **la matriz completa** (la cuadrícula) y cómo se genera y se compara (hash, `test:hu09`); **cómo se registran los tiempos** (`clock_timestamp()` del servidor, una fila por cambio real, orden); cómo se usa el motor (endpoint, errores, función); **cómo enganchar HU15** (`en_camino_lavadero`), **HU22** (`servicio_finalizado`) y **HU08** (asignación; **añadir su fila `solicitado → conductor_asignado` para `sistema` en la tabla, la constante, la cuadrícula y el hash**); **límite conocido: las precondiciones viven en el backend y no son atómicas con la transición** (si una HU futura lo necesita, debe moverlas a la función); mientras HU15/HU22 no existan **esas reglas no se aplican**; las dos rutas de cancelación con reglas distintas (HU29); admin en `app_metadata` y en `administradores` (HU01 D-15); trazabilidad del conductor fuera de alcance; Realtime en Home fuera de alcance; **avisos al equipo**; cómo probar (`test:hu09` y sus secciones, `M3-verificar`, pruebas manuales). | `specs/HU09-transicion-estados/README.md` | revisión | todos |
| **T42 ✅ (2026-10-07)** | **Revisión final** (`revision-final.md`): checklist de la definición de terminado (§6 del prompt), lista de **avisos al equipo** (con los textos de T07 y T17), objetos compartidos tocados (trigger, funciones, RLS, permisos, publicación: ninguna migración de publicación), estado de cada migración y de sus archivos movidos, mediciones finales, `git status` sin `.gitignore`/`.agents/`/`skills-lock.json`, que no hay llaves, que `legal/` no cambió, y la **descripción sugerida del PR**. **No abro el PR.** | `specs/HU09-transicion-estados/revision-final.md` | revisión | todos |
| **T43** | 👤 **Limpieza y cierre:** confirmar que no quedan cuentas, servicios ni historial desechables en la base (el script imprime «limpieza en 0»), que M1–M4a (y M3) están movidas a `supabase/migrations/`, y que mandaste los dos avisos. Push final y abres el PR a `develop`. | — | tu confirmación | RNF-10 |

---

## Orden y dependencias

```
T01→T02→T03→T04→T05→T06   (backend en memoria; sin tocar la base)
          │
          ▼   🚧 T07 aviso 1 → T08 M1 → T09 → T10 M2 → T11 → T12 contraste → T13 deploy → T14 test:hu09
                              → T15 M4a → T16 → T17 aviso 2 → T18 M3 → T19 verificar → T20 → T21 test:hu09 --candado → T22
E2: T23 → T24 → T25 → T26 → T27 → T28 deploy → T29 → T30
E3: T31 → T32 → T33 ; T34 → T35 → T36 deploy → T37 → T38 → T39 → (T40 opcional)
Cierre: T41 → T42 → T43
```

- **T01–T06** no necesitan la base. **T12** (contraste) debe ir **antes** de M3 y **después** de M2.
- **T13** (backend) va **después** de M1 y M2 verificadas; **M3 (T18) va después** de T13 y T14.
- **M4a** es independiente; va entre T13 y M3 como acordamos.
- **Ningún `git mv` de migración** sin tu confirmación del resultado.

## Trazabilidad requisito → tarea

| Requisito | Tareas |
|---|---|
| RF-01 una sola puerta | T02–T04, T10, T14 |
| RF-02 matriz | T01, T03, T10 |
| RF-03 rol y vínculo | T01, T02, T04, T14 |
| RF-04 asignación | T02, T03, T10, T14 |
| RF-05 avance del conductor | T02, T04, T14 |
| RF-06 intervención del admin | T02, T04, T14 |
| RF-07 finalización | T01, T02, T14 |
| RF-08 atomicidad e idempotencia | T02, T10, T14 |
| RF-09 hora del servidor | T08, T14 |
| RF-10 actor, rol y motivo | T08, T10, T14 |
| RF-11 cierre de rutas | T18–T21 |
| RF-12 historial inmutable | T08, T14, T21 |
| RF-13 servicios sin DELETE | T15, T40 |
| RF-14 cuentas eliminadas | T06, T14 |
| RF-15 trazabilidad cliente (backend) | T23 |
| RF-16 línea de tiempo (app) | T24–T27, T30 |
| RF-17 coherencia con Home | T27, T30 |
| RF-18 transición fluida | T26, T33 |
| RF-19 tiempo real | T31–T33, T35, T37, T39 |
| RF-20 trazabilidad admin | T34, T37 |
| RF-21 endpoint del motor | T04, T13 |
| RF-22 observabilidad | T02 |
| RF-23 ganchos | T02, T41 |
| RNF-01–05 | T24–T26, T32, T39 |
| RNF-06–08, RNF-10 | T05, T22, T29, T38, T42, T43 |

## Registro de mediciones (se completa durante la implementación)

| Momento | tsc app | Pruebas app | Pruebas backend | `expo lint` | Backend lint | e2e | export Android |
|---|---|---|---|---|---|---|---|
| Línea base (`c8fc428`) | 0 | 648 | 691 | 3 err / 7 adv | 3 adv | 1 fallo (429) | — |
| T05 · bloque A (backend; la app no cambió) | — | — | **1791** (51 archivos; el aumento viene de las tablas de casos de la matriz) | — | 3 adv, 0 err | 1 fallo (429), 336 de 337 | — |
| T22 (E1) | 0 (la app no cambió desde `c8fc428`) | 648 (sin cambios) | **1796** (51 archivos) | 3 err / 7 adv (sin cambios) | 3 adv, 0 err | 1 fallo (429), 336 de 337 | — |
| T29 (E2) | 0 | **741** (50 archivos; +93 de la trazabilidad) | **1812** (54 archivos) | 3 err / 7 adv (sin cambios) | 3 adv, 0 err | 1 fallo (429), 348 de 349 | `expo export --platform android` sin errores |
| T38 (E3) | 0 | **800** (52 archivos) | **1826** (55 archivos) | 3 err / 7 adv (sin cambios) | 3 adv, 0 err | 1 fallo (429), 360 de 361 | `expo export --platform android` sin errores |

## Registro de ejecuciones sobre la base 👤

| Paso | Fecha | Resultado (`ok`) | Archivo movido a `supabase/migrations/` |
|---|---|---|---|
| M1 + `M1-verificar` | 2026-10-07 | `ok: true` (md5 `ed8f3653…`, escritura de la app revocada, 2 políticas) | `20261007130000_hu09_a_historial.sql` |
| M2 + `M2-verificar` | 2026-10-07 | `ok: true` (86 filas, hash `b4ec1fd2…`, EXECUTE solo `service_role`) | `20261007130100_hu09_b_transicion.sql` |
| `M3-verificar` (contraste) | 2026-10-07 | A, B, C, D, H1, H2 = `PERMITIDO` (el hueco real); F = `42501`; E y H5 = `PERMITIDO`; H3, H4 = `42501`; G1–G10 como en el diseño; md5 `d9bb23c5…`; sin cambios (ROLLBACK) | — |
| M4a + `M4-verificar` | 2026-10-07 | `servicios_authenticated = ["INSERT","SELECT","UPDATE"]`, `servicios_anon_borra_o_trunca = false` | `20261007130200_hu09_d_servicios_sin_delete.sql` |
| M3 + `M3-verificar` | 2026-10-07 | A, B, C, D, F, H1–H4 bloqueados («Cambio no permitido…»); E y H5 `PERMITIDO`; G1–G10 igual; md5 `2caa074a…` y `e9ab6ec6…`; `trigger_de_alta_activo = true` | `20261007130300_hu09_c_candado.sql` |
| M4b (opcional) | | | |

## Registro de pruebas manuales 👤

| Prueba | Dispositivo | Resultado |
|---|---|---|
| E2 (T30) | Celular con Expo Go | Todo bien: la línea de tiempo, las horas de Bogotá y los cambios se ven al volver a enfocar la pantalla. Sin tiempo real en E2, como se esperaba (llega en E3). |
| E3 (T39) | | |

## Estado del backend (dist y contenedor)

| Fecha | Qué pasó | Consecuencia |
|---|---|---|
| T05 y re-medición del bloque A | Se corrió `npm run build`. **`backend/dist` (volumen del contenedor `lavacarti-backend`) ya tiene el código nuevo de la HU09.** | El contenedor **sigue corriendo el código viejo en memoria**: no se reinició. Si se reiniciara (a mano o por una caída) cargaría el código nuevo **antes** de existir M1 y M2: `POST /servicios/:id/transicion` respondería 500 hasta que existan. El resto de rutas no depende de M1/M2. |
| Desde ahora | **Acordado con Sofía: no hay más `npm run build` ni `docker restart` hasta T13.** | En T13 se hace el despliegue con la puerta 🚧, tras M1 y M2 verificadas. |
| 2026-10-07 (T13) | Con el «adelante» de Sofía: `npm run build` (sin cambios en `src` desde el build anterior) y `docker restart lavacarti-backend`. Contenedor arriba en el puerto 3000; log: `Mapped {/servicios/:id/transicion, POST}` y «Nest application successfully started»; `GET /legal` → 200 y `POST /servicios/:id/transicion` sin sesión → 401. | **El contenedor ya corre el código nuevo de la HU09** (con M1 y M2 ya verificadas). El código viejo en memoria dejó de existir. |

## Registro de corridas de `test:hu09` 👤

| Fecha | Sección | Resultado | Causa y acción |
|---|---|---|---|
| 2026-10-07 | `--antes-del-candado` (1.ª corrida, contra el 3000) | **36/62**. Pasan: comprobaciones previas, asignación del admin, correcciones y rechazos del admin, E3 (asignación inválida), E5 (función y rol `sistema`), E6 (matriz), E7 (historial inmutable), E8 (cuenta eliminada) y la **limpieza (todo en 0, 0 cuentas y 0 admins restantes)**. Fallan los 26 casos en que **pide el conductor**. | **Fallo del sembrado del script, no del motor:** todo lo del conductor recibió 403 «Debes aceptar la nueva versión de nuestras políticas». El guard exige a un conductor `terminos_conductor`, `privacidad` y `antecedentes`, y el script le hacía aceptar `terminos`. Corregido con `POLITICAS_POR_ROL`; la prueba en seco ahora verifica que haya un documento activo para cada política que acepta el sembrado. **T14 sigue abierta: hay que repetir la corrida.** |
| 2026-10-07 | `--antes-del-candado` (2.ª corrida, contra el 3000, tras corregir el sembrado) | **62/62.** Limpieza en 0; 0 cuentas y 0 admins desechables restantes. | **T14 ✅.** Ciclo de los 10 hitos con hora y actor del servidor, pares prohibidos, asignación inválida, concurrencia real, rol `sistema`, matriz, historial inmutable y cuenta eliminada. |
| 2026-10-07 | `--candado` (tras M3, contra el 3000) | **17/17.** Limpieza en 0; 0 cuentas y 0 admins desechables restantes. | **T21 ✅.** Con tokens reales: el conductor y el admin no cambian `estado`, `conductor_id` ni `cancelado_at`; no se crean altas con estado distinto de `solicitado` ni con conductor; `cancelar_servicio`, el motor, el `cancelar()` del backend y el alta con la llave de servicio siguen funcionando. |
