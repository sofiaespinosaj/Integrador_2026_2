# HU06 — Solicitud del servicio · Tareas

- **Estado:** Aprobado (Fase 3 SDD) el 2026-10-04, con dos correcciones: (1) el SQL de limpieza resuelve al cliente de prueba con la misma subconsulta en la vista previa y en el UPDATE; (2) el identificador de la solicitud se renueva con una huella de los campos que viajan al backend (T16, T18, T21).
- **Requisitos / diseño:** [requirements.md](requirements.md) · [design.md](design.md) (aprobados) · [diagnostico.md](diagnostico.md).
- **Reglas:** una tarea a la vez, en orden; un commit por tarea (Conventional Commits, en español); se marca `[x]` al terminar. Te aviso **al terminar cada bloque** (A, B, C, D), salvo en las puertas, donde me detengo. **No abro ningún PR.** `.gitignore`, `.agents/` y `skills-lock.json` quedan fuera de todos los commits.
- **Marcas:** 👤 = acción tuya · 🚪 = **puerta de aprobación** (escribe en la base compartida o decide algo; me detengo y espero tu confirmación).
- **Backend en Docker:** cada tarea que cambie `backend/src` termina con `npm run build` en `backend/` y `docker restart lavacarti-backend`, y te lo digo.
- **Línea base a no empeorar (HU05):** backend 199 pruebas unitarias, e2e con 1 fallo previo (el 429 del registro número 11), lint con 3 advertencias; app 69 pruebas, lint con 3 errores y 7 advertencias previos de HU03/OCR. «Sin advertencias nuevas» se mide contra esto.
- **Limitador:** no hay uno global (solo `@UseGuards(ThrottlerGuard)` en login, registro y sesión de licencia). No se toca; `POST /servicios` queda sin límite de frecuencia propio (decisión aprobada).
- Estimaciones en horas entre paréntesis.

---

## Bloque A — Base de datos (solo archivos; nada se ejecuta sin puerta)

- [x] **T01 · Archivo de la migración de la llave foránea** (1 h) — RF-17, RF-31, RNF-03
  - Crea `supabase/migrations/20261005000200_hu06_servicios_vehiculo_fk.sql` con el SQL de `design.md` §3 (`servicios_vehiculo_id_fkey` → `vehiculos(id)`, `NO ACTION`, idempotente, con comprobación de filas huérfanas).
  - Verifica: revisión del SQL (idempotente, un único cambio de esquema, comentarios con la precondición verificada); `git diff` muestra un solo archivo nuevo.
  - Commit: `feat(db): llave foránea de servicios.vehiculo_id hacia vehiculos para la HU06`

- [x] **T02 · 🚪 👤 Aplicar la migración a la base compartida** (0,5 h) — **puerta de aprobación**
  - **Solo con tu confirmación explícita.** La ejecutas tú en el SQL Editor (o me autorizas por escrito). Antes te muestro el SQL final.
  - Verifica (solo lectura): `select conname, pg_get_constraintdef(oid) from pg_constraint where conname = 'servicios_vehiculo_id_fkey';` muestra `FOREIGN KEY (vehiculo_id) REFERENCES vehiculos(id)`; ejecutarla dos veces no cambia nada ni falla.
  - Sin commit; el resultado se anota aquí.
  - **Resultado (2026-10-04, aplicada por Sofía en el SQL Editor):** `servicios_vehiculo_id_fkey` existe con la definición `FOREIGN KEY (vehiculo_id) REFERENCES vehiculos(id)` (sin `ON DELETE`, o sea `NO ACTION`).

## Bloque B — Backend

- [x] **T03 · Reglas de la solicitud y validación de la hora, con la tabla de casos compartida** (2 h) — RF-05, RF-06, RF-15, RNF-09
  - Crea `backend/src/servicios/domain/reglas-solicitud.ts` (constantes «provisional, pendiente de Credilondon», `ESTADOS_NO_ACTIVOS` y `esHoraRecogidaValida(instante, ahora)`: franja exacta con **segundos y milisegundos en cero**, día hábil, entre 7:00 y 17:00 incluidas, plazo mínimo y horizonte, hora de Colombia fija en UTC-5), `specs/HU06-solicitud-servicio/casos-hora-recogida.json` (**tabla única** de casos que leerán las pruebas del backend y de la app: día hábil y domingo, 7:00 y 17:00 incluidas, 6:30 y 17:30 fuera, plazo de 2 h justo y 1 minuto antes, horizonte, cambio de día por el desfase, **una franja válida con `.500` ms es inválida**, segundos distintos de cero) y `reglas-solicitud.spec.ts` que recorre la tabla.
  - Verifica: `npx vitest run` y `npx tsc --noEmit` limpios; la tabla tiene al menos 20 casos.
  - Commit: `feat(servicios): reglas de la solicitud y validación de la hora de recogida`

- [x] **T04 · Puertos, reloj y `GET /servicios/reglas`** (2,5 h) — RF-05, RF-06, RF-20, RNF-09
  - Crea `domain/servicio.ts` (`ServicioCreado`, `DatosNuevoServicio`), `domain/servicios.repositorio.ts` (puerto), `domain/reloj.ts` y `infrastructure/reloj-sistema.ts`, `application/obtener-reglas.use-case.ts` (+ prueba). Modifica `presentation/servicios.controller.ts` (`GET /servicios/reglas`) y `servicios.module.ts`. Crea `backend/test/servicios-reglas.e2e-spec.ts`.
  - Verifica: unitarias y e2e verdes; `GET /servicios/reglas` → 200 con la forma exacta y `ahoraUtc` del reloj inyectado; 403 conductor y administrador; 401 sin token. Build y reinicio del contenedor; `curl` sin token → 401.
  - Commit: `feat(servicios): GET /servicios/reglas con la hora del servidor`

- [x] **T05 · DTO de la solicitud** (2 h) — RF-01, RF-02, RF-14, RF-16
  - Crea `presentation/dto/crear-servicio.dto.ts` (campos y mensajes de `design.md` §2.3; `trim`; indicaciones vacías como ausentes) y `crear-servicio.dto.spec.ts` usando `crearValidationPipe`.
  - Verifica: pruebas de cada campo, dirección corta/larga/solo espacios, coordenadas fuera de rango o no finitas, fecha que no es ISO con `Z`, y **un campo `precio` → 400 `El campo "precio" no está permitido`**.
  - Commit: `feat(servicios): DTO de la solicitud con validaciones en español`

- [x] **T06 · Repositorio con la llave de servicio** (3 h) — RF-09, RF-17, RF-18, RF-19, RF-21, RF-22
  - Crea `infrastructure/supabase-servicios.repositorio.ts` (cliente por `user_id` con `rostro_verificado`, búsqueda por `id`, vehículo del cliente, tipo activo, conteo de activas con `not in`, `INSERT` **sin `precio`** que devuelve la fila con `tipos_lavado(nombre)`) y su `.spec.ts` con el cliente de Supabase simulado.
  - Verifica: consultas y filtros esperados; el `INSERT` no lleva `precio`; mapeo de la fila (`precio` número, fechas ISO UTC, `indicacionesAcceso` nulo); errores traducidos por **código** (`23505` y el del trigger de precio); ningún registro con dirección, coordenadas ni indicaciones.
  - Commit: `feat(servicios): repositorio de servicios con la llave de servicio`

- [x] **T07 · Caso de uso de crear la solicitud** (3 h) — RF-09, RF-14 a RF-22, RF-25, RNF-02, RNF-03
  - Crea `application/crear-servicio.use-case.ts` con el orden de `design.md` §2.4 y `crear-servicio.use-case.spec.ts`.
  - Verifica (una prueba por rama): sin identidad (403) y sin perfil (403); **`id` existente del mismo cliente → `creado: false` sin llamar a las demás validaciones, aun con límite alcanzado, hora vencida o vehículo borrado**; `id` de otro cliente → 409; vehículo ajeno e inexistente → la misma respuesta; tipo inactivo → 400; hora → 400; límite → 409; creación sin `precio` y con entrega = recogida y estado `solicitado`; `23505` mismo cliente → 200 y otro cliente → 409; error del trigger de precio → 400; error inesperado → 500; el `Logger` **no recibe** dirección, coordenadas ni indicaciones.
  - Commit: `feat(servicios): caso de uso para crear la solicitud con idempotencia`

- [x] **T08 · `POST /servicios` y cableado del módulo** (2 h) — RF-09, RF-20, RF-22, RF-24
  - Modifica `servicios.controller.ts` (`@Post()`, `@Res({ passthrough: true })`: 201 al crear y 200 en el reintento; comentario que marca dónde irá `@RequiereAceptacion('servicio')`) y `servicios.module.ts` (caso de uso, repositorio, reloj).
  - Verifica: `tsc`, build y unitarias; **recompilo y reinicio el contenedor** y compruebo `curl -X POST …/servicios` sin token → 401 (la ruta existe). Aviso del bloque.
  - Commit: `feat(servicios): POST /servicios para crear la solicitud`

- [x] **T09 · Pruebas e2e de la creación** (3 h) — RF-14 a RF-22, RF-25, RF-30
  - Crea `backend/test/servicios-crear.e2e-spec.ts` con el repositorio y el reloj simulados (`crearApp` con `sobrescribir`): 201 con la forma exacta; 200 en reintento; **400 `El campo "precio" no está permitido`**; 400 por cada campo del DTO; **403 sin identidad verificada**; 403 conductor, administrador, sin rol y con políticas pendientes; 401 sin token; 404 vehículo ajeno igual al inexistente (cuerpos idénticos); 400 tipo inactivo y hora; 409 límite y 409 `id` de otro cliente; 500 con mensaje fijo. **Un e2e por cada caso de RF-22** (mismo cliente con límite alcanzado, mismo cliente con hora vencida, otro cliente, `id` nuevo con reglas). Incluye un contrato con una fila de ejemplo (se sustituye por la real en T24).
  - Verifica: `npm run test:e2e` → solo falla el 429 previo; todos los nuevos pasan.
  - Commit: `test(servicios): pruebas e2e de la creación de la solicitud`

- [x] **T10 · Script de RLS de la HU06 (solo el archivo)** (3 h) — RF-10, RF-16, RF-23, RF-31
  - Crea `backend/scripts/probar-rls-hu06.mjs` y modifica `test:rls` en `backend/package.json` para encadenar los tres scripts. **No se ejecuta aquí.** Crea con valores aleatorios (cédula, correo, placa) dos cuentas y clientes, un vehículo, un servicio por la llave de servicio y un tipo inactivo temporal. Comprobaciones (design §6): un cliente con su token **no inserta** en `servicios`, **no actualiza ni borra** los suyos y **solo ve los suyos**; INSERT omitiendo `precio` funciona y queda con el del catálogo; INSERT con precio distinto termina con el del catálogo; tipo inactivo falla con «El tipo de lavado no existe o no está activo»; historial con un registro `solicitado` y `cambiado_por` nulo; `id` repetido → `23505` sin duplicar historial; **con la llave aplicada, borrar un vehículo con servicios devuelve el error y se imprime su `code`**; limpieza en orden (servicios, vehículo, clientes, tipos temporales, cuentas) con conteos finales en 0.
  - Verifica: `node --check` y lint del script; revisión de que ninguna operación de un cliente toca datos reales.
  - Commit: `test(rls): prueba de RLS de servicios y de la llave foránea para la HU06`

- [x] **T11 · 🚪 Ejecutar `npm run test:rls` (con tu confirmación)** (1 h) — **puerta de aprobación** — *requiere T02 y T10*
  - Escribe filas temporales en la base compartida (las borra). **Antes de correrlo te pido confirmación.** Si algo falla, te muestro la salida real y no corrijo nada en la base sin tu aprobación.
  - Verifica: todas las comprobaciones de HU32, HU05 y HU06 correctas; limpieza en 0; **se anota qué `code` devuelve `supabase-js` al borrar un vehículo con servicios**.
  - Sin commit; el resultado se anota aquí.
  - **Resultado (2026-10-04, ejecutado con tu confirmación; sin otra corrida en curso, sin conexiones al puerto 3000 y con el backend apagado):** `npm run test:rls` → HU32 **15/15**, HU05 **22/22** y HU06 **25/25**; `exit=0`. Limpieza final de HU32: aceptaciones 0, documento temporal 0; de HU05: vehículos 0, clientes 0, tipos temporales 0, cuentas de Auth 0; de HU06: servicios 0, historial 0, vehículos 0, clientes 0, tipos temporales 0, cuentas de Auth 0.
  - **RF-31 (verificación previa):** al borrar un vehículo con servicios, `supabase-js` devuelve el código **`23503`** y el mensaje `update or delete on table "vehiculos" violates foreign key constraint "servicios_vehiculo_id_fkey" on table "servicios"`. El código es el esperado: se puede implementar T12 detectándolo por código.
  - También quedó demostrado: INSERT omitiendo `precio` y mandando `precio: 1` terminan con el precio del catálogo (30000); un tipo inactivo falla con `P0001` y el mensaje del trigger; `id` repetido → `23505` sin duplicar historial; el historial lo crea el trigger con `cambiado_por` nulo; un cliente no inserta (`42501`), no actualiza ni borra, y solo ve sus servicios.

- [x] **T12 · 🚪 RF-31: 409 al eliminar un vehículo con servicios** (1,5 h) — **puerta de verificación** — *requiere T11*
  - **Solo si T11 mostró `23503`.** Si la base devuelve otro código, **me detengo y te digo qué devuelve** antes de escribir nada.
  - Modifica `eliminar` en `backend/src/vehiculos/infrastructure/supabase-vehiculos.repositorio.ts` (si `errDelete.code === '23503'` → `ConflictException('Este vehículo tiene servicios asociados y no se puede eliminar')`; lo demás sigue en 500) y crea su prueba (cliente simulado: con `23503` → 409; con otro código o texto parecido → 500). **Cambio mínimo, en un commit propio.** Build y reinicio del contenedor.
  - Verifica: pruebas verdes; `git diff --stat` solo toca ese archivo y su prueba; el frontend no cambia (ya muestra `mensajeDeError`).
  - Commit: `fix(vehiculos): responder 409 al eliminar un vehículo con servicios asociados`

## Bloque C — App (Expo Go)

- [x] **T13 · Dependencias y permiso de ubicación en español** (1 h) — RF-03, RNF-02, RNF-05
  - Ejecuta `npx npm@11 install expo-location@~57.0.20 expo-crypto@~57.0.3` en `frontend/` y agrega el plugin en `frontend/app.json`: `["expo-location", { "locationWhenInUsePermission": "LavaCarTi usa tu ubicación una sola vez, cuando lo pides, para marcar el punto de recogida de tu servicio. No la seguimos ni la usamos en segundo plano." }]`.
  - Verifica: `package.json` cambia solo en esas dos líneas; el lock **agrega** `expo-location` y `expo-crypto` en la raíz y **quita** la copia anidada `expo-auth-session/node_modules/expo-crypto` (es la misma versión `57.0.3`, solo sube de nivel; revisado con una simulación previa); `npx tsc --noEmit` y `npx expo export --platform android` compilan.
  - Commit: `chore(app): agregar expo-location y expo-crypto con el texto del permiso en español`

- [x] **T14 · Tipos y validaciones de la solicitud** (2 h) — RF-01, RF-02
  - Crea `frontend/src/features/servicios/domain/solicitud.ts` (`DatosSolicitud`, `ReglasSolicitud`, `ServicioCreado`, `CrearServicioReq`) y `validaciones.ts` (`validarDireccion`, `validarIndicaciones`, con los límites que llegan de las reglas) con sus pruebas.
  - Verifica: pruebas de dirección vacía, corta, de 200 y 201, solo espacios, e indicaciones vacías, de 500 y 501; `tsc` y pruebas verdes.
  - Commit: `feat(servicios): tipos y validaciones de la solicitud en la app`

- [x] **T15 · Fecha y hora en hora de Colombia** (3 h) — RF-05, RF-06
  - Crea `domain/horario.ts` (`diasConFranjas`, `esFranjaValida` con **segundos y milisegundos en cero**, `aHoraColombia`, `formatearFechaHora` sin `Intl`, con nombres de días y meses escritos a mano) y su prueba, que **lee `specs/HU06-solicitud-servicio/casos-hora-recogida.json`** (la misma tabla del backend) además de casos de formato y de cambio de día por el desfase.
  - Verifica: todos los casos de la tabla compartida dan lo mismo que en el backend; `tsc` y pruebas verdes.
  - Commit: `feat(servicios): cálculo de franjas y formato de fecha y hora en hora de Colombia`

- [x] **T16 · Identificador de la solicitud y cliente HTTP** (2 h) — RF-16, RF-22, RF-27
  - Crea `domain/idempotencia.ts` con funciones puras: `debeReutilizarId(error)` (sin respuesta, tiempo agotado o 5xx → sí; 4xx → no); `huellaSolicitud(datos, seleccion)` (cadena determinista con **los campos que viajan al backend**, normalizados como los normaliza el DTO: `tipoLavadoId`, `vehiculoId`, `direccion` sin espacios sobrantes, `latitud`, `longitud`, `fechaHoraRecogida`, `indicacionesAcceso` con vacío = ausente); y `resolverIdSolicitud(previo, huellaActual, generarId)`, que **reutiliza el id solo si la huella no cambió** y genera uno nuevo si cambió cualquier dato de la solicitud o de la selección después de haberse generado. Modifica `infrastructure/servicios.api.ts` (`getReglas()`, `crearServicio(req)`); pruebas con el cliente `api` simulado.
  - Verifica: `crearServicio` envía exactamente `id, tipoLavadoId, vehiculoId, direccion, latitud, longitud, fechaHoraRecogida, indicacionesAcceso` (**sin `precio`**); `debeReutilizarId` para 400, 404, 409 (no) y 500, tiempo agotado, sin respuesta (sí); **mismos datos → mismo id; cambiar cada uno de los 7 campos (dirección, indicaciones, latitud, longitud, fecha y hora, `tipoLavadoId`, `vehiculoId`) → id nuevo**; indicaciones vacías y ausentes → mismo id; espacios sobrantes en la dirección → mismo id; un id que ya se renovó por un rechazo 4xx no se vuelve a usar; el 200 y el 201 se tratan como éxito.
  - Commit: `feat(servicios): cliente HTTP de la solicitud y regla del identificador`

- [x] **T17 · Ubicación de una sola lectura** (2 h) — RF-03, RF-04, RNF-02
  - Crea `infrastructure/ubicacion.ts` (`pedirUbicacionUnaVez()` con `requestForegroundPermissionsAsync`, `hasServicesEnabledAsync` y `getCurrentPositionAsync` con tiempo máximo de 15 s; errores tipados `permiso_negado`, `no_puede_preguntar`, `gps_apagado`, `tiempo_agotado` con mensajes en español). **Sin `watchPositionAsync`, segundo plano ni geocodificación.** Prueba del mapeo de errores con `expo-location` simulado.
  - Verifica: pruebas de cada error y del éxito; `grep` confirma que no aparece `watchPositionAsync` ni `startLocationUpdatesAsync`; las coordenadas no se registran.
  - Commit: `feat(servicios): lectura única de la ubicación con errores en español`

- [x] **T18 · Estado compartido en memoria y rutas base** (2 h) — RF-13, RNF-02
  - Crea `application/SolicitudContext.tsx` (`datos`, `actualizar`, `idSolicitud` (guardado con su huella), `asegurarId(datos, seleccion)` (usa `resolverIdSolicitud`: renueva el id si cambió cualquier dato o la selección después de generarlo), `registrarFalloDeEnvio(error)` (conserva el id si el resultado es incierto y lo descarta tras un 4xx), `servicioCreado`, `registrarCreado`, `limpiar`; se descarta al cambiar de usuario; **sin escribir en disco**), `application/useExigirSeleccion.ts`, `app/solicitar/_layout.tsx` (Stack sin encabezado) y modifica `app/_layout.tsx` (proveedor y `<Stack.Screen name="solicitar" />` dentro del guard de sesión).
  - Verifica: `tsc`, lint y bundle; `grep` confirma que no se usa `SecureStore`, `AsyncStorage` ni `localStorage` para estos datos; sin selección, el hook lleva a `/reservar-lavado`.
  - Commit: `feat(servicios): estado compartido en memoria de la solicitud y rutas base`

- [x] **T19 · Pantalla de dirección** (3 h) — RF-01, RF-02, RF-03, RF-04
  - Crea `app/solicitar/direccion.tsx`: dirección (≤ 200), botón «Usar mi ubicación actual» con el aviso «Usaremos tu ubicación actual como punto de recogida. Confirma que estás en esa dirección», indicaciones multilínea con contador (≤ 500), estados de ubicación (cargando, guardada, permiso negado con «Reintentar» y «Abrir ajustes», GPS apagado, tiempo agotado). «Continuar» deshabilitado hasta tener dirección válida y coordenadas. `FondoLavado` con `encabezadoFijo` y `onVolver`, `tipografia`, sin desbordes.
  - Verifica: `tsc`, lint sin advertencias nuevas, bundle; sin textos a mano de tamaño de letra.
  - Commit: `feat(servicios): pantalla de dirección con ubicación actual e indicaciones de acceso`

- [x] **T20 · Pantalla de fecha y hora** (3 h) — RF-05, RF-06
  - Crea `app/solicitar/fecha-hora.tsx` y `presentation/SelectorFechaHora.tsx`: pide `GET /servicios/reglas` (cargando, error con «Reintentar»), muestra días y franjas válidas calculadas con `ahoraUtc` del servidor, la nota «Hora de Colombia» y guarda el instante en UTC. «Continuar» hasta elegir una franja.
  - Verifica: `tsc`, lint, bundle; las franjas mostradas coinciden con `esFranjaValida`; sin «NaN» ni «undefined».
  - Commit: `feat(servicios): pantalla de fecha y hora con franjas válidas del servidor`

- [x] **T21 · Pantalla de resumen y confirmación del envío** (3 h) — RF-07, RF-08, RF-26, RF-27, RF-28, RF-29, RF-24
  - Crea `app/solicitar/resumen.tsx` y `presentation/ResumenSolicitud.tsx`: al entrar pide **en paralelo** reglas y catálogo; vuelve a `fecha-hora` con el mensaje (sin llamar a la API) si la franja ya no cumple; avisa si el precio cambió y bloquea con «Precio no disponible» si es inválido; botones «Editar» (dirección y fecha/hora); lugar marcado para la casilla de la HU28. «Confirmar solicitud» con referencia `useRef` + botón deshabilitado, `asegurarId(datos, seleccion)` **en cada intento** (el id se reutiliza solo si no se editó nada), errores: se conserva el identificador solo si `debeReutilizarId` (sin respuesta, tiempo agotado o 5xx) **y no se editó nada**, y se descarta el id con `registrarFalloDeEnvio(error)` tras un 4xx; «Reintentar» sin perder lo escrito; «Cambiar fecha y hora» si la hora fue rechazada.
  - Verifica: `tsc`, lint, bundle y pruebas; revisión de que el cuerpo enviado no incluye `precio`; **prueba de la secuencia con las funciones de T16**: confirmar → fallo de red → reintento sin editar → **mismo id**; confirmar → fallo de red → editar la dirección (o cambiar la hora, las coordenadas, las indicaciones, el tipo o el vehículo) → reintento → **id nuevo**; rechazo 4xx → id nuevo.
  - Commit: `feat(servicios): resumen de la solicitud con confirmación, reintento e identificador`

- [x] **T22 · Confirmación y enlace desde Reservar lavado** (2 h) — RF-11, RF-12
  - Crea `app/solicitar/confirmacion.tsx` («Solicitud creada» con el resumen **de la respuesta**, el aviso «Aún no hay un conductor asignado; te avisaremos cuando lo haya» y «Volver al inicio» con `router.replace('/')`, que descarta selección, datos e identificador) y modifica `app/(app)/reservar-lavado.tsx`: «Continuar» navega a `/solicitar/direccion` y desaparece el texto «Siguiente paso: … (próximamente)».
  - Verifica: `tsc`, lint, bundle y pruebas (la de la HU05 sobre el texto se actualiza); sin `servicioCreado`, la pantalla vuelve al Home.
  - Commit: `feat(servicios): pantalla de confirmación y enlace desde Reservar lavado`

## Bloque D — Pruebas manuales y cierre

- [ ] **T23 · 👤 Pruebas manuales en Expo Go** (2 h) — todos los criterios, RNF-05 a RNF-07 — *requiere T02, el backend recompilado y reiniciado, y la IP de tu Wi-Fi en `frontend/.env.local`*
  - Te dejo la lista paso a paso (la misma del README) y tú la ejecutas: ubicación concedida/negada/GPS apagado; dirección corta y larga; contador de indicaciones; franjas válidas (sin domingos, plazo de 2 h); cambio de la hora entre pasos; precio cambiado entre el resumen y la confirmación; doble toque en «Confirmar»; **modo avión al confirmar y reintento (un solo servicio en la base)**; límite de 3 activas (usa el SQL de limpieza del README); cliente sin identidad verificada; conductor y administrador sin acceso; confirmación y «Volver al inicio»; encabezado fijo; textos en ~320 dp; ningún «NaN» ni «undefined»; y la comprobación en la base con una consulta de solo lectura (estado `solicitado`, precio del catálogo, historial).
  - Sin commit; si algo falla se corrige en una tarea nueva con su commit.
  - **Hallazgo 1 (2026-10-04, Sofía, en iPhone):** con modo avión la app mostraba la pantalla «Fecha y hora» con «No se pudo conectar con el servidor» y «Reintentar», sin los horarios ni el motivo. Se leyó el código y había dos caminos que la producían: (a) `fecha-hora` y `resumen` tapaban la pantalla con el error de conexión aunque ya hubiera datos cargados, y (b) al confirmar, la revalidación de la franja hacía `router.back()` a `fecha-hora`, que sin red solo mostraba el error de conexión y perdía el motivo («la hora ya no está disponible»). **Corrección:** una recarga fallida con datos ya cargados ahora los conserva y muestra un aviso («No pudimos actualizar…»), y la revalidación al confirmar avisa en el mismo resumen («La hora elegida ya no está disponible. Elige otra») con el botón «Cambiar fecha y hora», sin navegar. Entrar sin red a `fecha-hora` o a `resumen` por primera vez sigue mostrando el error de conexión con «Reintentar» (no hay nada que mostrar todavía).

- [x] **T24 · Contrato con la forma real de la respuesta** (1,5 h) — RF-09, RNF-03 — *requiere T23*
  - **Hecho (2026-10-04):** fila real de `servicios` capturada con la consulta de solo lectura (solicitud creada desde la app: `precio` 60000 numérico, `created_at` con `+00:00` y microsegundos, relación `tipos_lavado` como objeto). Sustituye al ejemplo en `servicios-crear-contrato.e2e-spec.ts` (3/3) y se añadió la prueba equivalente en `servicios.api.test.ts` (10/10). Solo `cliente_id` quedó de relleno (`cli-1`).
  - Con el primer servicio real creado en T23, 👤 me pasas la respuesta que vio la app o el resultado de una consulta de solo lectura (`select to_jsonb(s) from servicios s where id = '…'`). Sustituyo el ejemplo de T09 por esa forma real en el contrato e2e del backend y agrego la prueba equivalente en la app (misma lección de la HU05: `precio` numérico, claves exactas, fechas ISO).
  - Verifica: pruebas del backend y de la app verdes; las pruebas fallan si se reintroduce una forma distinta (comprobación puntual).
  - Commit: `test(servicios): contrato de la solicitud con la forma real de la respuesta`

- [x] **T25 · README de la HU06** (2 h) — Definición de terminado
  - Crea `specs/HU06-solicitud-servicio/README.md` con: qué hace la HU; API (`POST /servicios`, `GET /servicios/reglas`) y errores; **contrato de la HU28** (`@RequiereAceptacion('servicio')` en `POST /servicios`, mensaje en el guard, casilla en `resumen.tsx`; endpoints de `legal` y `aceptaciones`); **supuestos** (entrega = recogida, ubicación de una sola lectura, sin zona geográfica, reglas provisionales); **pendientes de Credilondon** (plazo de 2 h, horario lunes a sábado 7:00 a 17:00, horizonte de 14 días, límite de 3 activas, largos de texto, zona de servicio); **para la HU33**: borrar un cliente elimina sus vehículos en cascada, pero `servicios` no tiene cascada hacia clientes ni hacia vehículos, así que la eliminación de cuenta con servicios fallará hasta decidir qué pasa con ese historial; **riesgos** (`conductor_ve_asignados_y_disponibles` y `conductor_acepta_y_actualiza`, `cambiado_por` nulo en el primer registro del historial, sin `CHECK` en la base, límite de activas no atómico, sin limitador de frecuencia); **la HU06 se une a `develop` después de la HU05**; cómo correr y probar (incluido recompilar el backend); y el **SQL de limpieza para pruebas** (abajo).
  - **Cómo se resuelve el cliente de prueba (verificado 2026-10-04):** `clientes` no tiene migración en el repositorio, así que la columna `correo` no se puede ver ahí. La evidencia es que el código que ya corre contra la base escribe `correo` en `clientes` (`supabase-auth.gateway.ts`, `didit.service.ts`) y que el script `probar-rls-hu05.mjs` insertó filas con `correo` (22/22 correctas); además `correo` es `NOT NULL` y único. Por eso el SELECT de vista previa y el UPDATE resuelven el cliente por `clientes.correo` con **la misma subconsulta**. Si Sofía prefiere confirmarlo, una consulta de solo lectura: `select column_name, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'clientes' and column_name = 'correo';`.
  - **SQL de limpieza para pruebas (lo ejecuta Sofía; solo para pruebas, no borra nada):**
    ```sql
    -- SOLO PARA PRUEBAS. Antes de la HU29 no hay cancelación ni lista de servicios.
    -- 1) Mira qué se va a cancelar (cambia el correo por el del cliente de prueba):
    select s.id, s.estado, s.created_at
    from public.servicios s
    where s.cliente_id = (select id from public.clientes where correo = 'cliente-de-prueba@ejemplo.com')
      and s.estado not in ('servicio_finalizado', 'cancelado');

    -- 2) Pasa a «cancelado» esos servicios (no borra filas; el historial registra el cambio):
    update public.servicios
    set estado = 'cancelado', cancelado_at = now()
    where cliente_id = (select id from public.clientes where correo = 'cliente-de-prueba@ejemplo.com')
      and estado not in ('servicio_finalizado', 'cancelado');
    ```
    Nota en el README: es solo para pruebas con una cuenta de prueba; filtra por `cliente_id`. Si el trigger `servicios_proteger` rechazara el cambio desde el SQL Editor, me dices qué mensaje devuelve antes de seguir.
  - Verifica: cada afirmación coincide con el código y las migraciones (`grep`); enlaces relativos válidos.
  - Commit: `docs(HU06): README con el contrato de la HU28, supuestos, pendientes y riesgos`

- [ ] **T26 · Revisión final y lista para avisar al equipo** (2 h) — Definición de terminado
  - Ejecuta: backend `npm run build`, `tsc`, `npx vitest run`, `npm run test:e2e`, `npm run lint`; app `tsc`, `npx vitest run`, `npx expo lint`, `npx expo export --platform android`; `npm run test:rls` solo con tu confirmación (puerta). Revisa: que la rama conserve el historial de la HU05 y de Santiago; ninguna llave ni dato personal en el diff (`git diff`), sin `.env` versionados, ningún cambio de esquema fuera de la migración aprobada, `backend/src/vehiculos/` solo con el cambio de RF-31, y los criterios de `requirements.md`.
  - Entrega en el chat: resumen, resultados reales (incluidos los fallos previos que siguen igual) y **la lista de lo que debes avisar al equipo** (la HU06 se une después de la HU05; la migración de la llave foránea aplicada; 409 al borrar un vehículo con servicios; dependencias nuevas `expo-location` y `expo-crypto`; recompilar el backend; el límite de 3 activas durante las pruebas y el SQL de limpieza; los riesgos de las políticas de conductor). **No abro ningún PR.**
  - Commit: `docs(HU06): cierre de tareas y resultados de la revisión final`

---

## Trazabilidad de requisitos

| Requisito | Tareas |
|---|---|
| RF-01 dirección | T05, T14, T19 |
| RF-02 instrucciones | T05, T14, T19 |
| RF-03 ubicación de una lectura | T13, T17, T19 |
| RF-04 errores de ubicación | T17, T19 |
| RF-05 selector de fecha y hora | T03, T04, T15, T20 |
| RF-06 hora de Colombia / UTC | T03, T15, T20 |
| RF-07 resumen | T21 |
| RF-08 precio vigente | T21 |
| RF-09 crear el servicio | T06, T07, T08, T09, T24 |
| RF-10 historial | T10, T11 |
| RF-11 «Solicitud creada» | T22 |
| RF-12 «Continuar» de la HU05 | T22 |
| RF-13 sin selección | T18 |
| RF-14 validar en el backend | T05, T07 |
| RF-15 hora, plazo, horario, horizonte | T03, T07 |
| RF-16 sin precio del cliente | T05, T09, T10, T16 |
| RF-17 vehículo propio | T01, T02, T06, T07, T09 |
| RF-18 tipo activo | T06, T07, T09, T10 |
| RF-19 identidad verificada | T06, T07, T09 |
| RF-20 rol, sesión, políticas | T04, T08, T09 |
| RF-21 límite de activas | T06, T07, T09 |
| RF-22 idempotencia | T07, T08, T09 |
| RF-23 solo backend y RLS | T10, T11 |
| RF-24 gancho de la HU28 | T08, T21, T25 |
| RF-25 error inesperado | T07, T09 |
| RF-26 doble toque | T21 |
| RF-27 identificador | T16, T21 |
| RF-28 falla de red | T21 |
| RF-29 hora rechazada | T21 |
| RF-30 sesión vencida | T09 (401), T21 (interceptor existente) |
| RF-31 409 al borrar vehículo | T10, T11, T12 |
| RNF-01 a RNF-09 | T06, T07, T10, T13, T17, T18, T19 a T22, T23, T26 |

**Orden de dependencias:** T01 → T02 (puerta) → (T11, T23); T03 → T04 → T05 → T06 → T07 → T08 → T09; T10 → T11 (puerta) → T12 (puerta); T13 → T14 → T15 → T16 → T17 → T18 → T19 → T20 → T21 → T22; T23 → T24 → T25 → T26. Los bloques B y C no esperan a T02 (sus pruebas usan simulaciones); solo T11, T12 y T23 necesitan la base ya migrada. **Puertas de aprobación:** T02 (migración de la llave foránea), T11 (ejecución de `test:rls`) y T12 (verificación del código del borrado antes de implementar RF-31). Total estimado: ~55 h.
