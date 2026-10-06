# HU28 — Política de servicio: aceptación previa a solicitar el lavado · Tareas

- **Estado final: COMPLETADA, LISTA PARA PR (2026-10-05).** Todas las tareas están hechas y las confirmaciones de Sofía recibidas (T18 en iPhone y Android real; `01-verificar-antes.sql`: una sola versión de `servicio` activa, la 1.0, `vigente_desde` 2026-09-30 17:47:58.136+00). T19, T20 y T21 se hicieron con `test:hu28 -- --con-cambio-de-version` en lugar de los SQL 02 y 03 (que quedan como plan B).
- **Estado de la Fase 3:** Aprobado (Fase 3 SDD) el 2026-10-05, con dos ajustes: (1) **T09 (build y reinicio del backend) pasa a ir después de T16 y justo antes de T18**, para que el backend con la puerta no quede desplegado mientras la app del celular aún dice «Confirmar solicitud» y todo intento de solicitar recibe 403; (2) T02 agrega un quinto archivo opcional, `05-reiniciar-aceptaciones-cuenta-de-prueba.sql`, para repetir el escenario «nunca aceptó» con una cuenta de prueba.
- **Requisitos / diseño:** [requirements.md](requirements.md) · [design.md](design.md) (aprobados) · [diagnostico.md](diagnostico.md).
- **Reglas:** una tarea a la vez, en orden; un commit por tarea (Conventional Commits, en español); se marca `[x]` al terminar. Te aviso **al terminar cada bloque** (A a E), salvo en las puertas, donde me detengo. **No abro ningún PR.** `.gitignore`, `.agents/` y `skills-lock.json` quedan fuera de los commits.
- **Marcas:** 👤 = acción tuya · 🚪 = **puerta de aprobación** (escribe en la base compartida; me detengo y espero tu confirmación explícita).
- **Sin migración.** Las únicas escrituras en la base compartida son las puertas: **(a)** la corrida de `npm run test:rls` con `probar-rls-hu28.mjs` (T17), **(b)** el SQL de la versión `1.1-prueba` y su reversión (T19 y T21) y **(c)** el SQL opcional de reinicio de las aceptaciones de una **cuenta de prueba** (archivo 05; se usa en T20). Ninguna la ejecuto yo.
- **Backend en Docker:** el contenedor monta `./backend/dist`. **No recompilo ni reinicio el contenedor durante el bloque B ni el C**: sus pruebas (unitarias y e2e, con `tsc --noEmit`) no dependen del contenedor. El `npm run build` y el `docker restart lavacarti-backend` se hacen **una sola vez, en T09, después de T16 y justo antes de tus pruebas manuales (T18)**, de modo que el backend con la puerta y la app con la casilla se desplieguen a la vez (si Docker no responde, te digo qué veo y no insisto).
- **Línea base a no empeorar** (lo que deja `develop`): backend lint con **3** advertencias; pruebas unitarias del backend **510**; e2e **229/230** (el único fallo es el 429 del registro número 11); app **273** pruebas y lint con **3 errores y 7 advertencias**. «Sin advertencias nuevas» se mide contra esto.
- Estimaciones en horas entre paréntesis.

---

## Bloque A — Base de datos (solo archivos; nada se ejecuta aquí)

- [x] **T01 · Script de RLS de la HU28 (solo el archivo)** (3 h) — RF-19, RNF-02, RNF-01
  - Crea `backend/scripts/probar-rls-hu28.mjs` (mismo estilo que `probar-rls-hu06.mjs`) y lo encadena **al final** de `test:rls` en `backend/package.json`. Crea dos cuentas cliente temporales y una versión **inactiva temporal** del documento `servicio` (`hu28-rls-inactiva`); comprueba, **para el tipo `servicio`**: (1) A registra su aceptación de la versión vigente con su token → funciona; (2) A registra a nombre de B → rechazada (`42501`); (3) A registra la versión inactiva → rechazada (`42501`); (4) una versión que no existe → rechazada; (5) sin sesión (llave pública sola) → rechazada; (6) A intenta **modificar** su aceptación → no afecta ninguna fila y no cambia; (7) A intenta **borrar** su aceptación → no afecta ninguna fila y sigue; (8) B no ve las aceptaciones de A y A ve las suyas; (9) limpieza: cuentas, aceptaciones (en cascada con la cuenta) y versión temporal en 0, con conteos finales.
  - Verifica: `node --check`; revisión de que solo escribe en filas que crea, de que borra todo en un `finally`, de que no hay secretos y de que **no toca** la versión activa real. **No se ejecuta aquí.**
  - Commit: `test(legal): script de RLS de la aceptación de la política de servicio`

- [x] **T02 · SQL de la versión de prueba y del reinicio de una cuenta de prueba (solo archivos)** (1,5 h) — RF-07, RF-08, RF-20 (para poder probarlos)
  - Crea `specs/HU28-politica-servicio/sql/` con `01-verificar-antes.sql` (solo lectura), `02-activar-1.1-prueba.sql`, `03-revertir-1.1-prueba.sql` y `04-limpieza-opcional.sql` (y el quinto, descrito abajo), con **exactamente** el SQL de `design.md` §7.2 (precondiciones, transacción, un solo activo por tipo, verificación al final), comentarios de cabecera que repitan la advertencia («**nadie corre `legal:sync` mientras `1.1-prueba` esté activa**» y «los clientes del equipo verán la casilla de nuevo»). **No van en `supabase/migrations/`** (no son migraciones).
  - Agrega un **quinto archivo opcional**, `05-reiniciar-aceptaciones-cuenta-de-prueba.sql` (🚪 escribe en la base compartida; **no lo ejecuto yo**), para repetir el estado «nunca aceptó» (escenario A de T20) con una **cuenta de prueba**. Cabecera: «**SOLO para cuentas de prueba. Nunca con una persona real: borra la evidencia de aceptación.**». Contenido: El **correo aparece una sola vez**: dentro de una transacción, una tabla temporal (`create temp table … on commit drop`) resuelve la cuenta **una vez** por su correo (`clientes c join auth.users u on u.id = c.user_id where u.email = '<correo>'`); un `do $$` verifica que haya **exactamente una** cuenta; y la **vista previa** (conteos por versión, sin identificadores de personas), el `delete` de `aceptaciones_politica` (**filtrado por ese usuario y por `tipo = 'servicio'`**, no toca otros tipos ni otras cuentas) y el **conteo final** usan esa misma tabla temporal. Es **una sola sentencia con CTE** (así el SQL Editor muestra su resultado: un único JSON con las cuentas resueltas, las aceptaciones de `servicio` antes por versión —sin identificadores de personas—, cuántas se borraron y el modo «ensayo» o «borrado»). La primera línea `param` lleva **los dos valores en el mismo sitio**: el correo y `borrar boolean` en `false` (ensayo: no cambia nada); para borrar se cambia ese valor a `true`. El `delete … returning` filtra por ese usuario, por `tipo = 'servicio'`, por `param.borrar` y por que la cuenta sea exactamente una. Se menciona en T18 y en T20 para reservar el orden de las cuentas.
  - Agrega también un **sexto archivo de solo lectura**, `06-ver-aceptacion-y-servicios-cuenta-de-prueba.sql` (un único JSON; el correo aparece **una sola vez**; la cuenta se resuelve por correo): la aceptación de tipo `servicio` de la cuenta de prueba (versión, fecha y hora), la política activa y sus servicios recientes, para la verificación de T18.
  - Verifica: el SQL de los archivos 02 a 04 es idéntico al de `design.md` (diff); orden de los `update` (primero se desactiva la vigente); precondiciones; ningún `delete` fuera de los archivos 04 y 05; en el 05, el correo aparece **una sola vez**, la vista previa, el `delete` y el conteo final usan la **misma** tabla temporal, el `delete` filtra también por `tipo = 'servicio'`, es **una sola sentencia** que devuelve un JSON, `borrar` está en `false` por omisión (ensayo) y la cabecera dice que es solo para cuentas de prueba y que el correo y `borrar` se cambian en un solo lugar. **No se ejecuta aquí.**
  - Commit: `docs(HU28): SQL de la versión de prueba 1.1-prueba y su reversión`

## Bloque B — Backend

- [x] **T03 · Códigos de error y filtro con `code` opcional** (1,5 h) — RF-12, A-2
  - Crea `backend/src/legal/domain/codigos.ts` (`CODIGO_POLITICA_SERVICIO_PENDIENTE`, `CODIGO_VERSION_NO_VIGENTE`) y modifica `backend/src/common/http-exception.filter.ts`: lee un `code` opcional de la excepción (`extraerCodigo`) y solo entonces lo agrega al cuerpo. **Nada más cambia.**
  - Verifica: pruebas del filtro (`http-exception.filter.spec.ts`, nuevo o ampliado): con `code` el cuerpo lo lleva; **sin él es exactamente `{ statusCode, message }`** para 400, 401, 403, 404, 409 y 500 (`Object.keys` igual a `['message','statusCode']`); mensajes de arreglo (validación) siguen devolviendo el primero; `tsc`.
  - Commit: `feat(common): el filtro de errores deja pasar un código opcional`

- [x] **T04 · Guard: mensaje y código para la política de servicio** (1,5 h) — RF-10, RF-12, RF-16
  - Modifica `backend/src/legal/presentation/requiere-aceptacion.guard.ts`: `MENSAJES.servicio = 'Debes aceptar la política de servicio y cancelación'`, `CODIGOS.servicio`, y lanza `ForbiddenException({ message, code })` solo cuando hay código (`biometria` sigue lanzando el texto simple: su cuerpo no cambia).
  - Verifica: ampliar `requiere-aceptacion.guard.spec.ts`: `servicio` sin aceptación → 403 con mensaje y `code`; `biometria` → **mismo mensaje y sin `code`**; con la versión vigente aceptada pasa; con una versión anterior, no; sin versión vigente, 403; el tipo sin mensaje propio conserva el genérico.
  - Commit: `feat(legal): el guard de aceptación responde con código para la política de servicio`

- [x] **T05 · `POST /aceptaciones` con `version` opcional** (2,5 h) — RF-27, RF-28, RF-03, RF-07
  - Modifica `backend/src/legal/presentation/dto/aceptacion.dto.ts` (nuevo `AceptarDto` con `tipo` y `version` opcional: `@IsOptional() @IsString() @Matches(/^[0-9A-Za-z.\-]{1,20}$/)`, mensaje «La versión no es válida»; `AceptacionDto` queda para el GET), `aceptaciones.controller.ts` (el `POST` usa `AceptarDto` y pasa `version`) y `aceptaciones.service.ts` (`aceptar(..., version?)`: si `version` viene y no es la vigente → `ConflictException({ message: 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala', code: CODIGO_VERSION_NO_VIGENTE })` **sin llamar a `registrar`**; siempre registra `vigente.version`).
  - Verifica: pruebas del servicio (sin `version` registra la vigente; con la vigente registra; con otra → 409 con `code` y **`registrar` no se llama**; invalida la caché solo si registró) y del DTO (opcional; formato inválido y más de 20 caracteres → 400; campos extra → 400; el DTO del GET sigue rechazando `version`); las pruebas existentes de la HU32 siguen en verde sin tocarlas (RF-27).
  - Commit: `feat(legal): POST /aceptaciones acepta una versión opcional y rechaza la que ya no es vigente`

- [x] **T06 · `GET /aceptaciones/estado` con `aceptadoAt`** (1,5 h) — RF-18
  - Modifica `aceptaciones.service.ts` (`EstadoAceptacion.aceptadoAt: string | null`, calculado de la aceptación de la versión vigente; nulo si no la aceptó o solo aceptó una anterior). Actualiza las dos comparaciones exactas de `backend/test/legal.e2e-spec.ts` (líneas 50 y 57) para incluir el campo nuevo.
  - Verifica: pruebas del servicio (aceptada → fecha; sin aceptar → nulo; solo una versión anterior → nulo; la aceptación de otro usuario no cuenta); `legal.e2e-spec.ts` en verde con el campo nuevo; `tsc`.
  - Commit: `feat(legal): el estado de la aceptación devuelve la fecha y hora de aceptación`

- [x] **T07 · La puerta en `POST /servicios`** (1 h) — RF-10, RF-11, RF-14, RF-15
  - Modifica `backend/src/servicios/presentation/servicios.controller.ts`: `@RequiereAceptacion('servicio')` **solo** en `crear` (sustituye el comentario de la HU06 sobre el gancho). Ningún otro método ni ruta lo lleva.
  - Verifica: `tsc`; las pruebas e2e de la HU06 que ya existen siguen en verde (usan `ACEPTO_TODO`, que incluye `servicio`); grep de que `@RequiereAceptacion` aparece **una sola vez** en `servicios.controller.ts` y que ninguna ruta de servicios usa `@PermitePoliticasPendientes()`.
  - Commit: `feat(servicios): exigir la aceptación de la política de servicio al solicitar`

- [x] **T08 · Pruebas e2e de la puerta, de `POST /aceptaciones` y de los errores** (3 h) — RF-10 a RF-16, RF-27, RF-28, RF-12, RNF-09
  - Crea `backend/test/servicios-politica.e2e-spec.ts` (app completa con repositorios en memoria): `POST /servicios` **sin** aceptación → 403 con el **cuerpo exacto** `{ statusCode, message, code }` y no se llama a `crear`; **con** aceptación → 201 y reintento idempotente → 200; **tras un cambio de versión** (el documento vigente pasa a otra versión) → 403 y tras aceptar la nueva → 201; **editar, consultar y cancelar** (`PATCH`, `GET /servicios`, `GET /servicios/:id`, `POST …/cancelar`, `reglas`, `catalogo`, `vehiculos`) **sin aceptación** → funcionan; conductor y administrador → 403 de rol (no el de aceptación); sin sesión → 401; políticas generales pendientes → su 403 sin `code`; identidad sin verificar **con** aceptación → su 403. Amplía `backend/test/legal.e2e-spec.ts`: `POST /aceptaciones` con `version` vigente → 201; con otra → **409 con el cuerpo exacto** y sin fila nueva; **sin `version` → igual que hoy** para `servicio`, `biometria` y `terminos` (RF-27). Agrega la prueba del cuerpo de los demás errores (401, 403 de rol, 403 de políticas, 404, 400 de validación, 409 de límite, 500): `Object.keys(body)` igual a `['message','statusCode']` (RF-12).
  - Verifica: `npm run test:e2e` verde salvo el 429 previo; pruebas unitarias del backend verdes (≥ 510 más las nuevas); `npm run lint` con las mismas 3 advertencias; `npx tsc --noEmit` sin errores (**no** se compila a `dist`: el contenedor no se toca hasta T09).
  - Commit: `test(servicios): pruebas e2e de la aceptación previa de la política de servicio`

## Bloque C — App (Expo Go)

- [x] **T10 · Lógica pura de la política de servicio** (2 h) — RF-04, RF-07, RF-08, RF-26, RNF-04
  - Crea `frontend/src/features/servicios/domain/politica-servicio.ts` con las constantes (`SLUG_POLITICA_SERVICIO`, `CODIGO_POLITICA_PENDIENTE`, `CODIGO_VERSION_NO_VIGENTE`, `ETIQUETA_CASILLA`, `TEXTO_CANCELACION`) y las funciones `esPoliticaPendiente`, `esVersionNoVigente`, `puedeSolicitarPolitica`, `mensajeVersionNueva` y `textoAceptada` (con `fechaLegible`) de `design.md` §3.1. `TEXTO_CANCELACION` lleva el comentario «texto de la app, no del documento legal; lo cambiará la HU29; pendiente de Credilondon».
  - Verifica: `politica-servicio.test.ts`: cada función con sus bordes (código y estado correctos; el mismo estado sin código no cuenta; todas las combinaciones de `puedeSolicitarPolitica`; `textoAceptada` con y sin fecha y con fecha inválida; la frase de `TEXTO_CANCELACION` exacta); ninguna usa el reloj del teléfono; `tsc`.
  - Commit: `feat(servicios): lógica pura de la política de servicio en la app`

- [x] **T11 · Cliente HTTP de las aceptaciones** (1,5 h) — RF-27, RF-03, RF-18
  - Modifica `frontend/src/core/legal/aceptaciones.ts`: `EstadoAceptacion.aceptadoAt: string | null`; `aceptar(tipo, version?)` envía **exactamente** `{ tipo }` sin `version` y `{ tipo, version }` con ella, y **devuelve** la aceptación registrada (`{ tipo, version, aceptadoAt }`). Los llamadores actuales (`aceptar-politicas.tsx`, `ConAutorizacionBiometrica.tsx`) no cambian.
  - Verifica: `aceptaciones.test.ts` (nuevo): `aceptar('biometria')` envía el cuerpo **exactamente** `{ tipo: 'biometria' }`; `aceptar('servicio', '1.0')` envía `{ tipo, version }` y devuelve la aceptación; `estadoAceptacion` acepta `aceptadoAt`; un 409 se propaga; `tsc` (los dos llamadores siguen compilando).
  - Commit: `feat(legal): la app envía la versión mostrada al aceptar y lee la fecha de aceptación`

- [x] **T12 · El 403 de aceptación conserva el identificador** (1,5 h) — RF-20, D-7
  - Modifica `frontend/src/features/servicios/domain/idempotencia.ts`: `debeReutilizarId(error)` devuelve `true` si `esPoliticaPendiente(error)` (antes de las reglas actuales). **Los demás 4xx siguen renovando el `id`.**
  - Verifica: ampliar `idempotencia.test.ts`: el 403 con `POLITICA_SERVICIO_PENDIENTE` **conserva** el `id`; los demás 403 y todos los 4xx **lo renuevan** (incluido el 409 de un `id` ajeno); secuencia completa del escenario 3 de `design.md` §2.4 (respuesta perdida → 403 → aceptar → mismo `id` → 200 con el mismo servicio); las pruebas existentes de la HU06 siguen en verde.
  - Commit: `fix(servicios): el rechazo por política pendiente conserva el identificador de la solicitud`

- [x] **T13 · Hook `usePoliticaServicio`** (2,5 h) — RF-01 a RF-09, RF-25
  - Crea `frontend/src/features/servicios/application/usePoliticaServicio.ts` con `fase`, `estado`, `marcada`, `errorCarga`, `aviso`, `aceptando`, `puedeSolicitar` y las funciones `cargar`, `marcar`, `aceptarSiHaceFalta` (**nunca lanza**; devuelve `'ok' | 'cambio' | 'error'`) y `alPoliticaPendiente` de `design.md` §3.2. Sin `useEffect` para cargar (lo llama `resumen.tsx` desde su `useFocusEffect`); si la versión vigente cambió, desmarca la casilla; un fallo de recarga con datos ya cargados no los pierde.
  - Verifica: `tsc` y lint sin errores nuevos. Como no hay librería de pruebas de componentes, la lógica que importa queda en las funciones puras de T10 (ya probadas) y se verifica el hook con la secuencia de las pruebas manuales (T18); revisión de que **no** guarda nada en disco ni usa el reloj del teléfono.
  - Commit: `feat(servicios): hook para consultar y registrar la aceptación de la política de servicio`

- [x] **T14 · `Casilla` con alto mínimo de 44** (1 h) — RNF-05, RNF-07
  - Modifica `frontend/src/core/ui/Casilla.tsx`: `minHeight: 44` en `styles.fila` (y nada más). Es un componente **compartido** (registro, autorización biométrica, re-aceptación, y ahora la política de servicio).
  - Verifica: revisión del diff (una sola línea); `tsc`, lint y el bundle de Android compilan; las pruebas existentes siguen en verde. La comprobación visual en el registro, la biometría y la re-aceptación va en las pruebas manuales (T18, punto 10 de `design.md` §7.1).
  - Commit: `fix(ui): la casilla de aceptación tiene un área táctil mínima de 44`

- [x] **T15 · Componente `PoliticaServicio`** (2 h) — RF-01, RF-02, RF-04, RF-05, RF-06, RF-26, RNF-05, RNF-07
  - Crea `frontend/src/features/servicios/presentation/PoliticaServicio.tsx` (solo presentación, recibe el estado del hook por props): **siempre** la línea fija `TEXTO_CANCELACION`; según la fase, indicador pequeño, aviso de error con «Reintentar» (sin tapar el resumen), «Aceptaste la política de servicio v… el …» + enlace (sin casilla) o `Casilla` sin marcar con `ETIQUETA_CASILLA` + enlace «Leer la política completa»; y el `aviso` si lo hay. El enlace abre `/legal/[doc]` con `SLUG_POLITICA_SERVICIO` y tiene área táctil de al menos 44 dp. Tipografía de `tipografia`; ningún texto desbordado.
  - Verifica: `tsc`, lint sin errores nuevos, bundle de Android; revisión de que usa `Casilla` sin premarcar y de que ningún texto sale de la tarjeta (`flexShrink`/líneas); prueba de lectura de archivo (estilo `sin-reloj-del-telefono.test.ts`): el componente contiene la frase de `TEXTO_CANCELACION` solo a través de la constante.
  - Commit: `feat(servicios): componente con la casilla, el enlace y la línea de cancelación de la política`

- [x] **T16 · Integrar la política en el resumen** (3 h) — RF-01 a RF-09, RF-20, RF-24, RF-25
  - Modifica `frontend/src/app/solicitar/resumen.tsx` (mínimo): usa el hook y llama `politica.cargar()` dentro del `useFocusEffect` existente; `puedeConfirmar` suma `politica.puedeSolicitar`; reemplaza el comentario de la HU28 por `<PoliticaServicio ... />` entre el resumen y el bloque de error; botón «**Solicitar servicio**» (y «Reintentar» tras un fallo de envío o de aceptación); en `confirmar()`, después de la comprobación de la hora y antes de `asegurarId`, `const aceptacion = await politica.aceptarSiHaceFalta()` y, si no es `'ok'`, libera `envioEnCurso` y `enviando` y sale; en el `catch` de `crearServicio`, si `esPoliticaPendiente(error)`: `registrarFalloDeEnvio(error)` (conserva el `id`) y `politica.alPoliticaPendiente()` **sin** el error genérico. Todo lo escrito y la selección se conservan en cualquier rama.
  - Verifica: `tsc`, lint (3 errores y 7 advertencias, sin nuevos), `npx vitest run` (273 más las nuevas), bundle de Android compila; grep de que ya no aparece «Confirmar solicitud»; la prueba de «sin reloj del teléfono» sigue en verde; revisión de que el flujo de la HU06 (huella, reintento, modo avión) no cambió salvo el 403 con `code`.
  - Commit: `feat(servicios): casilla de aceptación de la política de servicio en el resumen`

- [x] **T09 · Build y reinicio del backend (después de T16, antes de T18)** (0,5 h) — para tus pruebas manuales — *requiere T08 y T16*
  - **Hecho (2026-10-05):** `npm run build` sin errores. El contenedor había desaparecido (Docker Desktop recreó el entorno); Sofía levantó los contenedores con `docker compose up -d` y arrancaron con el `dist` nuevo (`./backend/dist` montado en `/app/dist`; `codigos.js` y `VERSION_NO_VIGENTE` presentes). Sin token, `POST /servicios`, `POST /aceptaciones`, `GET /aceptaciones/estado` y `GET /servicios` responden 401 (una ruta inexistente responde 404).
  - Se hace **después** de la app (T16) y **justo antes** de tus pruebas manuales (T18), no antes: así el backend con la puerta no queda desplegado mientras el celular aún dice «Confirmar solicitud» y todo intento de solicitar recibe 403. `npm run build` en `backend/` y `docker restart lavacarti-backend` (verifico antes con `docker ps` que Docker responde; si no, te digo qué veo y no insisto). Compruebo que, sin token, `POST /servicios` y `GET /aceptaciones/estado` responden 401 (las rutas existen) y que el contenedor tiene los archivos nuevos en `/app/dist`. **Te aviso al terminar.** Ningún commit (se marca en `tasks.md`, que se incluye en el commit de la tarea siguiente que toque este archivo).
  - Verifica: `docker ps` con `lavacarti-backend` arriba; 401 sin token en las dos rutas; los archivos nuevos en `/app/dist`.

## Bloque D — Pruebas con la base compartida y pruebas manuales

- [x] **T17 · 🚪 👤 Ejecutar `npm run test:rls` ampliado (con tu confirmación explícita)** (1 h) — **puerta de aprobación (a)** — *requiere T01*
  - **Resultado real (2026-10-05, Sofía confirmó; sin otra corrida en curso):** `npm run test:rls` salió con código 0: HU32 15/15, HU05 22/22, HU06 39/39 y **HU28 15/15**, con la limpieza en 0 en cada script (en la HU28: aceptaciones, versiones temporales y cuentas de Auth). Para el tipo `servicio`: no se puede aceptar una versión inactiva ni inexistente, ni a nombre de otro, ni sin sesión; la aceptación propia de la versión vigente funciona (también como la hace el backend, sin duplicar); no se puede modificar ni borrar (ni la propia ni la de otro); cada quien ve solo las suyas, con versión, fecha y hora; y el documento activo real no cambió (1.0).
  - Antes de ejecutar: me confirmas de forma explícita y verifico que **no haya otra corrida en curso** (procesos `probar-rls`) y qué ve `docker ps`; el backend local **no** necesita estar apagado. Ejecuto `npm run test:rls` (HU32, HU05, HU06 y HU28) y te pego la **salida completa**. Si algo falla o la limpieza no queda en 0, **no corrijo nada**: te lo reporto.
  - Verifica: salida pegada; las comprobaciones de la HU28 en verde; limpieza en 0 (cuentas, aceptaciones y versión temporal).
  - Sin commit; el resultado se registra en T23.

- [x] **T18 · 👤 Pruebas manuales en Expo Go** (2 h) — todos los criterios, RNF-05 a RNF-07 — *requiere T09 y T16*
  - Te dejo la lista de `design.md` §7.1 y tú la ejecutas en celular físico (iPhone y Android real), con el backend recompilado y reiniciado: casilla sin marcar y botón deshabilitado; aceptar y solicitar (con la fila de `aceptaciones_politica` y los servicios de tu cuenta de prueba, por la consulta de solo lectura `sql/06-ver-aceptacion-y-servicios-cuenta-de-prueba.sql`); «Aceptaste…» en la siguiente solicitud; texto o estado sin cargar; falla de red al aceptar; doble toque; editar, consultar y cancelar sin la política; interfaz sin desbordes; y **`Casilla` en el registro, la autorización biométrica y la re-aceptación de políticas** (por el cambio de `minHeight`). Los escenarios de cambio de versión van en T20. **Estado (2026-10-05): HECHA por Sofía en iPhone y Android real; todo funciona** (casilla sin marcar con el botón deshabilitado, falla de red al aceptar, doble toque, Android, y `Casilla` en el registro, la biometría y la re-aceptación); lo que el script cubre por HTTP está en «Verificación automática». **Reserva el orden de las cuentas:** la primera prueba (casilla y aceptar) gasta el estado «nunca aceptó» de la cuenta que uses; si quieres repetirlo con la misma cuenta de prueba, usa el archivo opcional `05-reiniciar-aceptaciones-cuenta-de-prueba.sql` (puerta; solo cuentas de prueba), o reserva una cuenta nueva sin aceptación para el escenario A de T20.
  - Sin commit; lo que falle se corrige en una tarea nueva con su commit.

- [x] **T19 · 🚪 👤 Activar la versión `1.1-prueba` (SQL en la base compartida)** *(HECHA con el script `test:hu28 -- --con-cambio-de-version`, no con el SQL 02: cambio de método; el SQL queda como plan B)* (0,5 h) — **puerta de aprobación (b)** — *requiere T02 y T16*
  - Los archivos están en `specs/HU28-politica-servicio/sql/`. **Antes:** avisas al equipo (los clientes verán la casilla de nuevo y **nadie debe correr `legal:sync`** mientras la prueba esté activa) y corres `01-verificar-antes.sql` (debe haber exactamente una activa: la 1.0). Después corres `02-activar-1.1-prueba.sql` (con transacción y precondiciones) y, **después de correr el archivo, corres `01-verificar-antes.sql` y me pegas ESE resultado** (la activa debe ser `1.1-prueba`); no dependo del `select` interno de la transacción para verlo. No hay caché que esperar: el cambio se nota al instante (`design.md` §7.2). **Yo no ejecuto este SQL.**
  - Verifica: la salida muestra `1.1-prueba` activa y la `1.0` inactiva.
  - Sin commit.

- [x] **T20 · 👤 Pruebas del cambio de versión** *(HECHA con el script `test:hu28 -- --con-cambio-de-version`: escenarios A y B de punta a punta)* (1,5 h) — RF-07, RF-08, RF-13, RF-20 — *requiere T19*
  - Con `1.1-prueba` activa y **las cuentas ya reservadas** (el escenario A necesita una cuenta de prueba **sin ninguna aceptación de `servicio`**: una cuenta nueva, o una a la que le corriste el archivo `05-reiniciar-aceptaciones-cuenta-de-prueba.sql`, 🚪 solo cuentas de prueba, que yo no ejecuto; el escenario B necesita una cuenta que **ya aceptó la 1.0**): **escenario A** (una persona que nunca aceptó marca la casilla leyendo la 1.0 mientras tú activas la versión de prueba y luego pulsa «Solicitar servicio» → «La política de servicio se actualizó (versión 1.1-prueba)…», casilla desmarcada, nada se perdió, no se registró nada de la 1.0 por error); **escenario B** (una cuenta que ya había aceptado la 1.0 con el resumen abierto pulsa «Solicitar servicio» → 403 → mismo aviso, casilla sin marcar; al aceptar, **un solo servicio**); y que editar, consultar y cancelar siguen funcionando. Verificación de solo lectura en la base: aceptaciones de `1.1-prueba` y un único servicio por intento.
  - Sin commit; lo que falle se corrige en una tarea nueva con su commit.

- [x] **T21 · 🚪 👤 Revertir la versión de prueba (SQL en la base compartida)** *(HECHA por el propio script, que revierte siempre y verifica; no se usó el SQL 03, que queda como plan B)* (0,5 h) — **puerta de aprobación (b)** — *requiere T20*
  - Corres `03-revertir-1.1-prueba.sql` y, **después de correr el archivo, corres `01-verificar-antes.sql` y me pegas ESE resultado** (la activa debe volver a ser la `1.0`, con su fecha de vigencia original; no dependo del `select` interno de la transacción); avisas al equipo de que la prueba terminó. `04-limpieza-opcional.sql` solo si quieres borrar la versión de prueba y las aceptaciones de **cuentas de prueba** (nunca de personas reales). **Yo no ejecuto este SQL.**
  - Verifica: solo una versión activa de `servicio` (la `1.0`); una persona que solo aceptó la de prueba vuelve a ver la casilla.
  - Sin commit.

## Verificación automática con `npm run test:hu28` (reemplaza pruebas manuales con SQL; los SQL 02 a 05 quedan como plan B)

Script `backend/scripts/probar-flujo-hu28.mjs` (commit `bc21c05`): por HTTP contra el contenedor `lavacarti-backend`, con **cuentas temporales** que crea y borra el propio script. **Modo por defecto** (no cambia la política vigente), ejecutado por Sofía: **32/32 PASS, limpieza en 0.** Comprobaciones cubiertas (hechas):

- [x] **Puerta:** cuenta nueva sin aceptación (estado `aceptada = false`); `POST /servicios` sin aceptar → 403 con el cuerpo exacto `{ statusCode, message, code: 'POLITICA_SERVICIO_PENDIENTE' }` y sin servicio creado (RF-10, RF-12).
- [x] **`POST /aceptaciones` con `version`:** versión que no es la vigente → 409 `VERSION_NO_VIGENTE` sin registrar nada; versión de formato inválido → 400; versión vigente → se registra y el estado pasa a `aceptada = true` con `aceptadoAt` (RF-17, RF-18, RF-28).
- [x] **No duplicación:** repetir la aceptación no duplica; el mismo UUID reenviado no crea un segundo servicio (RF-11, RF-20 del lado del servidor).
- [x] **La aceptación es anterior o igual a `created_at`** del servicio creado (evidencia sin columna, S-4).
- [x] **Editar, consultar y cancelar NO exigen la política** (cuenta con un servicio creado por el administrador y sin aceptar), igual que `reglas`, `catalogo` y `vehiculos`; y crear con esa cuenta sigue dando 403 con el código (RF-14, RF-21).
- [x] **Flujos sin `version`** (cliente: términos, privacidad y servicio; conductor: sus documentos): siguen igual (RF-27).
- [x] **Otros errores del filtro** (400 de validación, 404, 401) conservan el cuerpo exacto `{ statusCode, message }` sin `code` (RF-12).

**Modo `npm run test:hu28 -- --con-cambio-de-version`** (T19, T20 y T21), ejecutado por Sofía tras avisar al equipo: **41/41 PASS.** Ventana cerrada con la **1.0 activa y su `vigente_desde` original verificado**, copia `1.1-prueba` borrada, limpieza en 0. Escenarios A y B cubiertos de punta a punta:

- [x] **B-1 a B-4:** con la política cambiada, quien aceptó la 1.0 recibe el 403 con el código; su estado muestra `aceptada = false`, versión vigente de prueba y versión aceptada 1.0; acepta la nueva; y al reenviar con el mismo `id` se crea **un solo** servicio (RF-08, RF-13, RF-20).
- [x] **A-1 y A-2:** si la versión cambia mientras la persona lee, aceptar la 1.0 da 409 `VERSION_NO_VIGENTE`, no se registra nada y el estado muestra la versión nueva (RF-07, RF-28).

**Cambio de método:** T19, T20 y T21 se hicieron con el script en lugar de los SQL 02 y 03. El cambio de versión del script **no usa transacción** (el cliente de Supabase no las tiene y el backend no tiene acceso directo a Postgres): hace los mismos pasos que los SQL, en el mismo orden y con las mismas precondiciones, uno por uno; si el proceso se mata a la fuerza podría quedar la política cambiada. **Por eso los SQL 01 a 05 quedan como plan B** y no se usaron.

- [x] **Confirmación de Sofía (2026-10-05):** `sql/01-verificar-antes.sql` (solo lectura) muestra **una sola versión de `servicio` activa: la 1.0**, con `vigente_desde` 2026-09-30 17:47:58.136+00 (el original). Correcto.

## Bloque E — Cierre

- [x] **T22 · README de la HU28** (2 h) — Definición de terminado — *requiere T17 y T20*
  - **Hecho (2026-10-05):** `README.md` escrito: la puerta (guard, orden, códigos, `version` opcional, `aceptadoAt`), la app, la idempotencia, las notas (línea de cancelación como texto de la app, aceptación antes de crear, límite de la huella, `ON DELETE CASCADE` para la HU33 y legal, evidencia sin columna, `legal:sync`, reconstruir el backend), los pendientes de Credilondon y legal, y cómo probar (`test:hu28` en sus dos modos con la limitación de que el cambio de versión no usa transacción, y los SQL como plan B). **Se actualizará con el resultado del modo `--con-cambio-de-version` y de las pruebas del celular cuando Sofía los confirme.**
  - Crea `specs/HU28-politica-servicio/README.md` con: qué hace la HU; cómo funciona la **puerta** (el guard de aceptación solo en `POST /servicios`, el 403 con `POLITICA_SERVICIO_PENDIENTE`, el orden de los guards, `POST /aceptaciones` con `version` opcional y su 409, `aceptadoAt` en `estado`, qué hace la app y cómo se conserva el `id`); las **notas de §6 de requisitos** (la línea de cancelación es texto de la app y la cambiará la HU29, pendiente de Credilondon; la aceptación se registra antes de crear el servicio y queda registrada si la creación falla; el límite de la huella de la HU06; **`ON DELETE CASCADE`** de `aceptaciones_politica.user_id` para la HU33 y legal); los **pendientes de Credilondon y legal** (aviso de borrador y marcadores del texto, funciones aún inexistentes, tensión del bloqueo de 2 h de la HU06 con lo que el texto promete para menos de 2 h, evidencia sin columna en `servicios` y cuándo cambiaría); **cómo probar** (comandos, la lista manual y el SQL de la versión de prueba con su advertencia de `legal:sync`); y que `legal/` no se tocó.
  - Verifica: cada afirmación coincide con el código y las migraciones (`grep`); enlaces relativos válidos; las rutas y los códigos citados existen.
  - Commit: `docs(HU28): README con la puerta de aceptación, notas, pendientes y cómo probar`

- [x] **T23 · Revisión final y lista para avisar al equipo** (2 h) — Definición de terminado — *requiere T22 y T21*
  - **Resultados reales (2026-10-05):** backend `tsc` limpio; **560** pruebas unitarias en verde; e2e **257/258** (solo falla el 429 previo del registro); lint con las mismas **3** advertencias; `npm run build` no se repitió (no hubo cambios en `backend/src` desde T09 y el contenedor ya corre ese `dist`). App: `tsc` limpio; **335** pruebas en verde; lint con los mismos **3 errores y 7 advertencias**; el bundle de Android compila. Contra la base real: `test:rls` **15/15** en la HU28 (T17; no se repitió: no cambió nada en la base ni en el script) y `test:hu28` **32/32** (modo por defecto) y **41/41** (con cambio de versión), limpieza en 0 en todos.
  - **Revisión de la rama:** parte de `3768440` (`develop` con la HU05 y la HU06), 26 commits propios; **sin cambios fuera** de `backend/src/{common,legal,servicios}`, `backend/{test,scripts,package.json}`, `frontend/src/{core/legal,core/ui,features/servicios,app/solicitar}` y `specs/HU28-politica-servicio`; **ningún cambio en `legal/` ni en `supabase/migrations/`**; sin llaves ni datos personales en el diff, sin `console.log` nuevos, sin `.env` versionados (solo los `.env.example`); `@RequiereAceptacion('servicio')` aparece **una sola vez** en `servicios.controller.ts` y ninguna ruta de servicios usa `@PermitePoliticasPendientes()`.
  - **Cierre (2026-10-05):** Sofía confirmó (1) las pruebas del celular de T18 (iPhone y Android: todo funciona), (2) la verificación con `01-verificar-antes.sql` (una sola versión activa, la 1.0, con su fecha original) y (3) aprobó el README y esta revisión. **La HU queda completada y lista para PR** (no se abre PR desde la sesión: lo abre Sofía).
  - **Lista de avisos al equipo:** ver la sección «Qué avisar al equipo» del README.
  - Ejecuta: backend `npm run build`, `tsc`, `npx vitest run`, `npm run test:e2e`, `npm run lint`; app `tsc`, `npx vitest run`, `npx expo lint`, `npx expo export --platform android`; `npm run test:rls` solo con tu confirmación (ya corrió en T17: se cita su salida y se decide contigo si se repite). Revisa: que la rama parta de `3768440`; que fuera de `backend/src/legal`, `backend/src/common`, `backend/src/servicios/presentation/servicios.controller.ts` y `frontend` no haya cambios; ninguna llave ni dato personal en el diff; sin `.env` versionados; **ningún cambio en `legal/` ni en `supabase/migrations/`**; y los criterios de `requirements.md` y del backlog.
  - Entrega en el chat: resumen, resultados reales (incluidos los fallos previos que siguen igual) y **la lista de lo que debes avisar al equipo**: (1) el **filtro de errores es compartido** y ahora puede llevar `code` (solo en dos errores nuevos); (2) **`POST /aceptaciones` acepta `version` opcional** (los flujos sin `version` siguen igual); (3) **`GET /aceptaciones/estado` devuelve `aceptadoAt`**; (4) **`Casilla` tiene `minHeight: 44`** (mirar registro, biometría y re-aceptación); (5) **recompilar el backend** y reiniciar el contenedor; (6) **no correr `legal:sync` mientras `1.1-prueba` esté activa** (y que, mientras lo esté, los clientes verán la casilla); (7) a partir de esta HU un cliente **debe aceptar la política para crear un servicio**, por la app o llamando al endpoint; (8) el pendiente de Credilondon y legal sobre el texto. **No abro ningún PR.**
  - Commit: `docs(HU28): cierre de tareas y resultados de la revisión final`

---

## Trazabilidad de requisitos

| Requisito | Tareas |
|---|---|
| RF-01 casilla y enlace antes de confirmar | T13, T15, T16, T18 |
| RF-02 casilla sin marcar y botón deshabilitado | T13, T15, T16, T18 |
| RF-03 aceptación al solicitar, con la versión mostrada | T11, T13, T16 |
| RF-04 «Aceptaste…» si ya aceptó | T10, T15, T16 |
| RF-05 consulta del estado y su fallo | T13, T15, T16 |
| RF-06 texto desde el endpoint, con reintento | T15, T16 |
| RF-07 la versión mostrada es la registrada | T05, T08, T10, T13, T16, T20 |
| RF-08 403 con `code` → recargar y pedir aceptar | T10, T13, T16, T20 |
| RF-09 falla de red al aceptar | T13, T16, T18 |
| RF-10 puerta en `POST /servicios` | T04, T07, T08 |
| RF-11 con aceptación se crea | T07, T08 |
| RF-12 `code` y cuerpo de los demás errores | T03, T04, T08 |
| RF-13 cambio de versión exige aceptar de nuevo | T08, T20 |
| RF-14 editar, consultar y cancelar sin la puerta | T07, T08, T18, T20 |
| RF-15 controles de acceso conservados | T07, T08 |
| RF-16 sin versión vigente | T04, T13, T15 |
| RF-17 registro de versión, fecha y hora | T05, T17, T18 |
| RF-18 `aceptadoAt` en `estado` | T06, T11 |
| RF-19 no alterar la aceptación (RLS) | T01, T17 |
| RF-20 el 403 conserva el `id` | T12, T16, T20 |
| RF-21 servicios existentes intactos | T08, T18 |
| RF-22 política completa con reporte y cancelación | T15, T18 |
| RF-23 política tal como esté en la base | T22 |
| RF-24 botón «Solicitar servicio» | T16 |
| RF-25 doble toque | T13, T16, T18 |
| RF-26 línea de cancelación | T10, T15, T22 |
| RF-27 `POST /aceptaciones` sin `version` igual | T05, T08, T11 |
| RF-28 409 si la versión no es la vigente | T05, T08 |
| RNF-01, RNF-02 seguridad e integridad de la evidencia | T01, T04, T05, T17 |
| RNF-03 privacidad | T05, T13, T23 |
| RNF-04 idioma | T04, T05, T10, T15 |
| RNF-05 accesibilidad de la casilla | T14, T15, T18 |
| RNF-06, RNF-07 Expo Go e interfaz | T14, T15, T16, T18 |
| RNF-08 rendimiento | T13, T16 |
| RNF-09 calidad | T03 a T08, T10 a T12, T17 |
| RNF-10 sin cambios en `legal/` ni migraciones | T02, T23 |

**Orden de dependencias (orden de ejecución):** T01 → T02; T03 → T04 → T05 → T06 → T07 → T08; T10 → T11 → T12 → T13 → T14 → T15 → T16; **T08 y T16 → T09 (build y reinicio, una sola vez)** → T18 (tus pruebas manuales); T01 → T17 (puerta); T02 → T19 (puerta) → T20 → T21 (puerta); T17 y T20 → T22 → T23. El archivo 05 de T02 lo usas, si hace falta, entre T18 y T20. Los bloques B y C no esperan a las puertas (sus pruebas usan simulaciones); solo T17, T19 y T21 escriben en la base compartida. **Puertas de aprobación:** T17 (`test:rls` ampliado), T19 (activar `1.1-prueba`), T21 (revertirla) y el SQL opcional 05 (reinicio de una cuenta de prueba, en T20). Total estimado: ~38,5 h.
