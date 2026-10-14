# HU05 — Selección del tipo de lavado · Tareas

- **Estado:** Aprobado (Fase 4 SDD) el 2026-10-04. Ajustes: T09 deja `tsc` fallando hasta T10 y T13 (anotado en su commit); T14 sin la prueba de catálogo vacío en el celular; se avisa al terminar cada bloque (A, B, C, D), salvo en las puertas T03 y T08, donde se pide confirmación.
- **Requisitos / diseño:** [requirements.md](requirements.md) · [design.md](design.md) (aprobados).
- **Reglas:** una tarea a la vez, en orden; un commit por tarea (Conventional Commits, en español); se marca `[x]` al terminar; después de cada tarea o bloque te digo qué cambió y cómo probarlo. **Nada toca la base compartida sin tu confirmación (T03 y T08 son puertas).** No se modifica código de HU03. `.gitignore`, `.agents/` y `skills-lock.json` quedan fuera de todos los commits.
- **Línea base a no empeorar:** backend 189 pruebas, 3 advertencias de lint existentes, e2e con 1 fallo previo (429 del registro número 11); app 36 pruebas y lint con 4 errores y 7 advertencias previos (HU03). «Sin advertencias nuevas» se mide contra esto.
- Estimaciones en horas entre paréntesis. 👤 = acción tuya.

---

## Bloque A — Base de datos (solo archivos; nada se ejecuta)

- [x] **T01 · Migración: lectura de vehículos propios** (1 h) — RF-19, RNF-01
  - Crea `supabase/migrations/20261005000000_hu05_vehiculos_select.sql` (SQL de design §4.1, con `mi_cliente_id()`).
  - Verifica: revisión del SQL (idempotente, solo `select`, solo `vehiculos`); `git diff` muestra un único archivo nuevo.
  - Commit: `feat(db): política de lectura de vehículos propios para HU05`

- [x] **T02 · Migración de datos: tipos de lavado provisionales** (1 h) — RF-18
  - Crea `supabase/migrations/20261005000100_hu05_tipos_lavado_pruebas.sql` (design §4.2: `id` explícito, `where not exists` por nombre, comentario de provisionales pendientes de Credilondon).
  - Verifica: revisión del SQL; el comentario lista Estándar $45.000 y 10/10 $90.000 como provisionales.
  - Commit: `feat(db): tipos de lavado provisionales de prueba para HU05`

- [x] **T03 · 👤 Aplicar las dos migraciones a la base compartida** (0,5 h) — puerta de aprobación
  - **Solo con tu confirmación explícita.** Tú las ejecutas en el SQL Editor (o me autorizas por escrito a hacerlo). Antes te muestro el SQL final.
  - Verifica con SQL de solo lectura: `pg_policies` de `vehiculos` muestra `cliente_ve_sus_vehiculos` (SELECT); `select nombre, precio_base from tipos_lavado order by precio_base` devuelve 4 filas; ejecutar la T02 dos veces no cambia el conteo.
  - Sin commit (no cambia archivos). Se anota el resultado en este archivo.
  - **Resultado (2026-10-04, aplicado por Sofía en el SQL Editor):** política en `vehiculos`: `cliente_ve_sus_vehiculos`, SELECT, `authenticated`, condición `cliente_id = (select mi_cliente_id())`. `tipos_lavado`: 4 filas activas y sin repetidos — Lavado Básico $30.000, Estándar $45.000, Lavado Premium $60.000, 10/10 $90.000.

## Bloque B — Backend

- [x] **T04 · Caso de uso de vehículos seleccionables** (1,5 h) — RF-05, RF-06, RNF-02
  - Crea `backend/src/servicios/domain/vehiculo-seleccionable.ts` y `backend/src/servicios/application/listar-vehiculos-seleccionables.use-case.ts` (envuelve `ListarVehiculosUseCase`, mapea a `{ id, placa, marca, linea, modelo, color }`).
  - Prueba: `listar-vehiculos-seleccionables.use-case.spec.ts` — mapea bien, devuelve `[]` si no hay vehículos y **las claves devueltas son exactamente esas seis** (no pasan `cedulaPropietario`, `vin`, `numeroMotor`, `chasis`, `soatInfo`, `rtmInfo`).
  - Verifica: `npx vitest run` verde; `npx tsc --noEmit` limpio.
  - Commit: `feat(servicios): caso de uso de vehículos seleccionables con datos mínimos`

- [x] **T05 · Controlador y módulo: rol cliente, dos GET, sin solicitar** (2 h) — RF-12, RF-14, RF-05, DD-2, DD-3, DD-6
  - Modifica `servicios.controller.ts` (`@Roles('cliente')` en la clase; `GET catalogo` y `GET vehiculos` con `@CurrentUser()`; sin `POST`), `servicios.module.ts` (agrega `ListarVehiculosSeleccionablesUseCase`, `ListarVehiculosUseCase` y `{ provide: VehiculosRepositorio, useClass: SupabaseVehiculosRepositorio }`; quita `GetVehiculosUseCase`), `servicios.gateway.ts` y `supabase-servicios.gateway.ts` (quita `getVehiculos`).
  - Elimina: `application/get-vehiculos.use-case.ts`, `domain/vehiculo.ts`, `presentation/dto/solicitar-servicio.dto.ts`.
  - **No** modifica ningún archivo de `backend/src/vehiculos/`.
  - Verifica: `npm run build` y `npx vitest run` verdes; `git diff --stat -- backend/src/vehiculos` vacío; arranque local (`npm run start:dev`) y `GET /servicios/vehiculos` con el token de un cliente devuelve solo las seis claves.
  - Commit: `refactor(servicios): restringir a rol cliente, reutilizar vehículos de HU03 y eliminar solicitar`

- [x] **T06 · Catálogo: columnas explícitas, camelCase y errores sin detalle** (1,5 h) — RF-01, RF-03, DD-4, DD-5
  - Modifica `domain/tipo-lavado.ts` (`precioBase`, sin `activo`), `supabase-servicios.gateway.ts` (`select('id, nombre, descripcion, precio_base')`, `.eq('activo', true)`, orden ascendente, `precio_base → precioBase` con `Number()`, error → `InternalServerErrorException('No pudimos cargar los tipos de lavado. Intenta de nuevo')` y detalle al `Logger` sin datos personales).
  - Prueba: `supabase-servicios.gateway.spec.ts` con cliente Supabase simulado — columnas pedidas, filtro y orden, mapeo, lista vacía → `[]`, y que el mensaje de error **no** contiene `error.message`.
  - Verifica: `npx vitest run` verde; lint sin advertencias nuevas.
  - Commit: `feat(servicios): catálogo con columnas explícitas, precioBase y errores sin detalle`

- [x] **T07 · Pruebas e2e de servicios** (2,5 h) — RF-12, RF-14, RF-15, RF-16, RF-17, RNF-02
  - Modifica `backend/test/helpers.ts`: `crearApp` recibe un cuarto parámetro opcional para sobrescribir proveedores (sin cambiar las llamadas actuales). Crea `backend/test/servicios.e2e-spec.ts`.
  - Casos: 200 con forma exacta en ambos GET (cliente con políticas al día); 401 sin token; 403 para `conductor`, `admin` y sin rol; 403 con políticas pendientes; `POST /servicios/solicitar` → 404; `GET /servicios/catalogo?precio=1` ignora el parámetro; el caso de uso de vehículos se invoca con el `sub` del token; el cuerpo de vehículos nunca trae campos sensibles.
  - Verifica: `npm run test:e2e` → solo falla el test previo del 429 (mismo que en develop); todos los de servicios pasan.
  - Commit: `test(servicios): pruebas e2e de catálogo y vehículos por rol`

- [x] **T08 · Prueba de RLS de HU05** (2,5 h) — RF-19, CA-11, RNF-01 — *requiere T03*
  - Crea `backend/scripts/probar-rls-hu05.mjs` (estilo `probar-rls-hu32.mjs`) y cambia `test:rls` en `backend/package.json` para correr ambos scripts en cadena.
  - Crea con llave de servicio dos cuentas `cliente`, sus filas en `clientes` (`user_id`, `nombre`, `apellido`, `cedula`, `correo`, `rostro_verificado`, con `cedula`/`correo` aleatorios) y un vehículo (`cliente_id`, `placa` aleatoria válida) para el cliente A. Comprueba: A ve su vehículo con su token; B ve 0; sin sesión 0; `insert`/`update`/`delete` por token rechazados o 0 filas; `tipos_lavado` solo muestra activos con la llave pública y un usuario no puede insertar/actualizar/desactivar. Limpia todo y reporta los conteos restantes.
  - **Antes de correrlo te pido confirmación** (escribe filas temporales en la base compartida, como el de HU32).
  - Verifica: `npm run test:rls` → todas las comprobaciones correctas de HU32 y HU05; limpieza en 0.
  - **Resultado (2026-10-04, ejecutado con tu confirmación):** `npm run test:rls` → HU32 15/15 y HU05 22/22; limpieza final en 0 (vehículos, clientes, tipos temporales y cuentas de Auth). Contra `tipos_lavado` real solo hubo intentos sin efecto; cambios y borrados solo sobre la fila temporal. Confirma que `mi_cliente_id()` devuelve el cliente correcto (A lee su vehículo, B no).
  - Commit: `test(rls): prueba de RLS de vehículos y catálogo para HU05`

## Bloque C — App (Expo Go)

- [x] **T09 · Dominio: tipos, precio en COP y construcción de la selección** (1,5 h) — RF-02, RF-11, DD-7, DD-8
  - Modifica `frontend/src/features/servicios/domain/tipos.ts` (`TipoLavado` con `precioBase`; `VehiculoSeleccionable`; `SeleccionLavado`; se quitan `Vehiculo`, `SolicitarServicioReq/Res`). Crea `domain/precio.ts` (`formatearCop`) y `domain/seleccion.ts` (`construirSeleccion`, `etiquetaVehiculo`).
  - Pruebas: `precio.test.ts` (0, 45000 → `$ 45.000`, 1250000 → `$ 1.250.000`, redondeo) y `seleccion.test.ts` (solo IDs + resumen; etiqueta con y sin marca/línea).
  - Verifica: `npx vitest run` verde. (`tsc` fallará en la API y la pantalla hasta T10 y T13: esperado; se deja anotado en el commit.)
  - Commit: `feat(servicios): tipos, formato de precio en COP y construcción de la selección`

- [x] **T10 · Cliente HTTP de servicios** (1 h) — RF-05, RF-14
  - Modifica `features/servicios/infrastructure/servicios.api.ts`: `getCatalogo()` → `/servicios/catalogo`, `getVehiculosSeleccionables()` → `/servicios/vehiculos`; se elimina `solicitarServicioLavado`.
  - Prueba: `servicios.api.test.ts` (cliente `api` simulado, estilo `didit-licencia-api.test.ts`): rutas y datos devueltos; no existe la función de solicitar.
  - Verifica: `npx vitest run` verde.
  - Commit: `feat(servicios): cliente HTTP del catálogo y vehículos seleccionables`

- [x] **T11 · Contexto de la selección** (1,5 h) — RF-11, DD-7
  - Crea `features/servicios/application/SeleccionLavadoContext.tsx` (`SeleccionLavadoProvider`, `useSeleccionLavado`; `limpiar()` automático al cambiar `user?.id`). Modifica `frontend/src/app/_layout.tsx`: envuelve `Navegacion` con el provider dentro de `AuthProvider`.
  - Verifica: `npx tsc --noEmit` sin errores nuevos en estos archivos; la app arranca (`npx expo export --platform android` compila); manual: cerrar sesión y entrar con otra cuenta no conserva selección (se comprueba completo en T14).
  - Commit: `feat(servicios): contexto compartido de la selección de lavado`

- [x] **T12 · Tarjetas de lavado y selector de vehículo** (1,5 h) — RF-01, RF-02, RF-05, RNF-02
  - Modifica `presentation/WashTypeCard.tsx` (precio con `formatearCop`; muestra la descripción solo si existe, sin «Sin descripción» inventado) y `presentation/VehicleSelector.tsx` (usa `VehiculoSeleccionable`, etiqueta con `etiquetaVehiculo`, placa en mayúsculas; el estado vacío lo maneja la pantalla).
  - Verifica: `npx tsc --noEmit` sin errores en estos archivos; `npx expo lint` sin advertencias nuevas en ellos.
  - Commit: `feat(servicios): tarjetas con precio en COP y selector de vehículo con datos mínimos`

- [x] **T13 · Pantalla de reserva: estados y «Continuar»** (3 h) — RF-07, RF-08, RF-09, RF-10, RF-11, RF-14, DD-9
  - Modifica `frontend/src/app/(app)/reservar-lavado.tsx`: carga en paralelo con `useFocusEffect` (spinner de pantalla completa solo si aún no hay datos); estados de error con «Reintentar» que **conservan** lo elegido; catálogo vacío; sin vehículos con botón «Registrar vehículo» → `/escanear-tarjeta`; descarta selecciones que ya no existan tras recargar; resumen + «Continuar» (deshabilitado si falta algo) que llama `guardar(construirSeleccion(...))` y muestra «Siguiente paso: dirección y hora (próximamente)» sin navegar ni llamar a la API; cambiar una elección llama `limpiar()`. Se elimina el `Alert` de «¡Éxito!».
  - Verifica: `npx tsc --noEmit` limpio en todo `frontend`; `npx vitest run` (36 previas + nuevas) verde; `npx expo lint` sin errores ni advertencias nuevos respecto a la línea base; `npx expo export --platform android` compila.
  - Commit: `feat(servicios): pantalla de reserva con estados vacío, error y resumen de selección`

- [x] **T14 · 👤 Pruebas manuales en Expo Go** (1,5 h) — RNF-07, CA-01 a CA-10 — *requiere T03*
  - Con backend local y celular físico (`EXPO_PUBLIC_API_URL` a la IP de la red). Yo te dejo la lista paso a paso y tú la ejecutas; anotamos resultados aquí.
  - Lista: (1) catálogo con 4 tipos de menor a mayor y precio `$ 30.000 … $ 90.000`; (2) elegir tipo y vehículo, resumen y «Continuar» → texto «Siguiente paso…», sin navegar; (3) cambiar elección oculta el texto; (4) cliente sin vehículos → aviso, «Registrar vehículo», registrar, volver y verlo sin reiniciar; (5) modo avión → mensaje + «Reintentar» conserva lo elegido; (6) conductor y administrador no ven el botón, y por API reciben 403; (7) cerrar sesión y entrar con otra cuenta no conserva la selección; (8) un cliente solo ve sus vehículos. **El catálogo vacío no se prueba en el celular** (no se desactivan tipos en la base compartida): el backend se cubre con la prueba unitaria del gateway (lista vacía → `[]`) y el estado de la pantalla se revisa en T16 contra el código.
  - Sin commit; si algo falla, se corrige en una tarea nueva con su commit.
  - **Resultado (2026-10-04, Sofía):** pruebas 2 a 8 pasaron. La prueba 1 mostró «$ NaN» (probable backend de otra rama); se endurece la app en T17 y se agregan ajustes de interfaz en el Bloque E.

## Bloque D — Cierre

- [x] **T15 · README de la HU y actualización de `docs/09-onboarding-tecnico.md`** (2 h) — Definición de terminado
  - Crea `specs/HU05-tipo-lavado/README.md` (corto): qué hace la HU; cómo probarla; **contrato para la HU06** (`SeleccionLavado`, solo IDs, el precio nunca viaja del cliente, verificar vehículo y tipo en backend, exigir `identidadVerificada = true`; el INSERT en `servicios` y su política `cliente_solicita_servicio`, y la política `conductor_ve_vehiculos_asignados`, son de la HU06); **valores provisionales pendientes de Credilondon** (lista: Estándar $45.000 y 10/10 $90.000, más confirmar nombres, descripciones y precios de Básico $30.000 y Premium $60.000; **las descripciones provisionales deben quitarse cuando Credilondon confirme**); **posible requisito futuro**: SOAT vencido (el conductor mueve el vehículo); notas conocidas (deriva de la migración HU03 vs la base; `GET /vehiculos` de HU03 sin `@Roles`; HU03 registra el `userId` en un log; el Home solo muestra el botón con identidad verificada).
  - Actualiza `docs/09-onboarding-tecnico.md` (aporte de Santiago, desactualizado) para reflejar el estado actual: módulos `legal`, `didit`, `retencion`, `vehiculos`, `servicios`, guards globales (`PoliticasGuard`, `RequiereAceptacionGuard`), sesión con `identidadVerificada` y `politicasPendientes`, migraciones en `supabase/migrations/` y pruebas (`test:rls`). Solo se corrige lo que la HU05 deja desactualizado y lo ya obsoleto que comprobé en el código; no se reescribe el resto.
  - **Nota de T23 para el README:** en `docker-compose.yml` el backend monta `./backend/dist`; después de cambiar el código del backend hay que ejecutar `npm run build` (en `backend/`) y reiniciar el contenedor (`docker restart lavacarti-backend`), de lo contrario el celular habla con la compilación anterior.
  - Verifica: cada afirmación del README y del documento coincide con el código/migraciones (se contrasta con `grep`); enlaces relativos válidos.
  - Commit: `docs(HU05): README de la HU y actualización del onboarding técnico`

- [x] **T16 · Revisión final y cierre** (2 h) — Definición de terminado
  - Ejecuta: `npm run build`, `npx vitest run`, `npm run test:e2e`, `npm run lint` (backend); `npx tsc --noEmit`, `npx vitest run`, `npx expo lint` y `npx expo export --platform android` (app); `npm run test:rls` (con tu confirmación).
  - Revisa: ninguna llave ni dato personal en el diff (`git diff develop...HEAD`), el historial conserva `987c174`, no se modificó `backend/src/vehiculos/`, ningún cambio de esquema fuera de las dos migraciones aprobadas, y marca el checklist de la definición de terminado del encargo.
  - Entrega en el chat: resumen de lo hecho, resultados reales (incluidos los fallos previos que siguen igual) y la **lista de lo que Santiago debe saber** para que se la envíes. No abro el PR a develop salvo que me lo pidas.
  - Commit: `docs(HU05): cierre de tareas y resultados de la revisión final`
  - **Resultados (2026-10-04):**
    - Backend: `npm run build` y `tsc` limpios; 199 pruebas unitarias; e2e 92/93 (el único fallo es el `429 en el registro número 11…`, igual que en `develop`); lint 3 advertencias (las mismas de `develop`).
    - App: `tsc` limpio; 69 pruebas; lint 10 problemas (3 errores y 7 advertencias, todos previos en archivos de HU03 y de OCR; antes eran 11) y **ninguno** en los archivos de la HU05, Home, `FondoLavado`, tema ni `_layout`; el bundle de Android compila.
    - RLS: `npm run test:rls` se ejecutó en T08 (HU32 15/15, HU05 22/22, limpieza en 0). No se volvió a correr: ni la base ni los scripts cambiaron desde entonces.
    - Revisión del diff contra `develop` (43 archivos): sin llaves ni datos personales en líneas añadidas; sin `.env` versionados; `987c174` de Santiago es ancestro de `HEAD`; `backend/src/vehiculos/` sin cambios; el único cambio de esquema son las dos migraciones aprobadas y aplicadas.
    - Estados de la pantalla (catálogo vacío, sin vehículos, error con reintento, «Continuar») revisados contra el código de `reservar-lavado.tsx`.
    - Pendiente de Sofía: repetir en Expo Go los puntos 8 y 9 del README (encabezado fijo y pantalla de ~320 dp) tras los últimos ajustes de interfaz. No se abrió el PR a `develop`.

---

## Bloque E — Ajustes tras las pruebas manuales (T14)

> Pedidos el 2026-10-04 tras T14. Requisitos en el apéndice «Ajustes de interfaz» de `requirements.md` (AI-01 a AI-06). Orden: T17 → T18 → T19 → T20 → T21; T22 solo después de que apruebes la propuesta; luego T15 y T16. El Home es compartido con otros roles: cambios mínimos.

- [x] **T17 · Precio inválido: nunca «NaN»** (1,5 h) — AI-01, CA-12
  - Modifica `domain/precio.ts` (`esPrecioValido`; `formatearCop` devuelve «Precio no disponible» si el valor no es un número finito ≥ 0), `domain/seleccion.ts` (`tipoSeleccionable`), `presentation/WashTypeCard.tsx` (tarjeta deshabilitada y atenuada si no hay precio válido) y `app/(app)/reservar-lavado.tsx` (no se puede elegir un tipo sin precio válido ni continuar con él).
  - Pruebas: `precio.test.ts` (`undefined`, `null`, `NaN`, `Infinity`, negativo, texto → «Precio no disponible»; nunca contiene «NaN») y `seleccion.test.ts` (`tipoSeleccionable`).
  - Commit: `fix(servicios): no mostrar NaN y bloquear tipos sin precio válido`

- [x] **T18 · Quitar «Tu rol: …» del Home** (0,5 h) — AI-02, CA-13
  - Modifica `app/(app)/index.tsx`: se quita la etiqueta y lo que queda sin uso por este cambio (`chip`, `chipTexto`, `nombre` e `icono` de `POR_ROL`, tipo `Icono`). Nada más del Home.
  - Verifica: `tsc` y lint sin errores nuevos; el Home de cada rol no la muestra.
  - Commit: `fix(home): quitar la etiqueta «Tu rol» del Home`

- [x] **T19 · Escala tipográfica única en el tema** (1,5 h) — AI-05, CA-16
  - Auditoría: ninguna pantalla define `fontFamily`, así que toda la app usa la fuente del sistema; los tamaños sí varían (9 a 30). Define `tipografia` en `core/ui/tema.ts` a partir de lo que ya usan `FondoLavado`, `Boton` y `CampoTexto` y la aplica a todo lo de HU05 (`WashTypeCard`, `VehicleSelector`, `reservar-lavado`). No toca pantallas de otras HU: se entrega la lista de diferencias.
  - Verifica: `grep` de `fontSize`/`fontWeight` en archivos de HU05 sin valores escritos a mano; `tsc` y pruebas verdes.
  - Commit: `feat(ui): escala tipográfica en el tema y aplicarla a la HU05`

- [x] **T20 · Pantalla «Reservar lavado» con el encabezado de la app** (2 h) — AI-03, CA-14
  - Modifica `core/ui/FondoLavado.tsx` (prop opcional `onVolver`: flecha arriba a la izquierda respetando la safe area; sin la prop nada cambia para login, registro ni Perfil) y `app/(app)/reservar-lavado.tsx` (usa `FondoLavado` en todos sus estados, flecha que vuelve —`router.back()` o Home si no hay historial— y espacio inferior para la barra de pestañas y los botones flotantes).
  - Verifica: `tsc`, lint y bundle; manual en Expo Go (se agrega a la lista de T14).
  - Commit: `feat(servicios): encabezado de la app, safe area y flecha de volver en Reservar lavado`

- [x] **T21 · Textos que no se salen de su casilla** (1,5 h) — AI-04, CA-15
  - Modifica `domain/seleccion.ts` (`tituloVehiculo`, `detalleVehiculo`, con prueba), `presentation/VehicleSelector.tsx` (línea 1: marca y línea; línea 2: placa, modelo y color; `flexShrink` y `numberOfLines` con «…»), `presentation/WashTypeCard.tsx` (nombre que se ajusta, precio que no se encoge) y el resumen en `reservar-lavado.tsx`.
  - Verifica: pruebas de las funciones; revisión de estilos; **manual en un ancho de 320 dp** (Expo Go, pantalla pequeña), porque el repositorio no tiene pruebas de componentes.
  - Commit: `fix(servicios): evitar que los textos se salgan de las tarjetas`

- [x] **T22 · Home del cliente: tarjeta de acción y sin «Cerrar sesión»** (1 h) — AI-06 — *opción A aprobada el 2026-10-04*
  - Modifica `app/(app)/index.tsx`, solo para el rol cliente: la tarjeta de bienvenida pasa a «¿Listo para tu lavado?» con el texto «Elige tu vehículo y el tipo de lavado, y te lo lavamos a domicilio.» y el botón «Reservar lavado» dentro; se quita el botón suelto «Reservar un Lavado» y «Cerrar sesión» no se muestra al cliente. Conductor y administrador no cambian (conservan «Cerrar sesión»).
  - Verifica: `tsc` y lint sin errores nuevos; revisión de las tres ramas por rol; el cliente sin identidad verificada sigue yendo a Perfil, que tiene «Cerrar sesión».
  - Commit: `feat(home): tarjeta de acción para reservar y sin cerrar sesión para el cliente`

- [x] **T24 · Escala tipográfica con los valores dominantes de la app** (1 h) — AI-05
  - Cambia `tipografia` en `core/ui/tema.ts`: título 30 (peso 800), sección 20, cuerpo 15, etiqueta y detalle 14, ayuda 12; la vuelve a aplicar a `WashTypeCard`, `VehicleSelector` y `reservar-lavado` (ya usan los tokens). No toca pantallas de otras HU.
  - Verifica: `tsc` y pruebas; `grep` sin tamaños a mano en HU05.
  - Commit: `feat(ui): escala tipográfica con los valores dominantes de la app`

- [x] **T25 · «Reservar lavado» con encabezado fijo** (1,5 h) — AI-03
  - Confirmado el problema: `FondoLavado` pone el encabezado dentro del `ScrollView`, así que al desplazar el título sube bajo la barra de estado. Se agrega a `core/ui/FondoLavado.tsx` un modo opcional `encabezadoFijo` (barra degradada fija con safe area, flecha y título; solo el contenido se desplaza); sin la prop, login, registro y Perfil no cambian. Reemplaza la flecha absoluta de T20 (queda sin uso). `reservar-lavado.tsx` lo usa.
  - Verifica: `tsc`, lint, bundle y pruebas; manual en Expo Go al desplazar.
  - Commit: `fix(servicios): encabezado fijo en Reservar lavado para que no quede bajo la barra de estado`
---

- [x] **T23 · Diagnóstico de «Precio no disponible» y pruebas de contrato** (1,5 h) — AI-01
  - **Hallazgo (2026-10-04):** con una cuenta cliente temporal (borrada al terminar) se midieron las dos capas. Supabase devuelve `precio_base` como **número** (no texto). El backend en `192.168.1.17:3000` respondía con la forma vieja (`precio_base`, `created_at`, `activo`): el contenedor corre con `./backend/dist` montado desde el disco y ese `dist` era de una compilación intermedia (el `npm run build` de T05, con `select('*')`); después de T06 no se había recompilado. **No era un error del código fuente ni de la app** (la app lee `precioBase`, que es lo que el backend actual devuelve).
  - **Corrección:** `npm run build` y reinicio del contenedor `lavacarti-backend`. Verificado: `GET /servicios/catalogo` devuelve 4 claves (`id`, `nombre`, `descripcion`, `precioBase`) y `precioBase` numérico (30000, 45000, 60000, 90000).
  - **Pruebas nuevas con la forma real de la respuesta:** `backend/test/servicios-contrato.e2e-spec.ts` (AppModule con el `SupabaseServiciosGateway` real y las filas reales de la base: solo 4 claves, `precioBase` numérico, sin `precio_base`/`created_at`/`activo`, y un `numeric` que llega como texto se convierte en número; se comprobó que fallan si se reintroduce la forma vieja) y `frontend/src/features/servicios/domain/catalogo-contrato.test.ts` (la respuesta real se muestra en COP y es elegible; la de un backend viejo da «Precio no disponible» y no se elige).
  - Commit: `test(servicios): contrato del catálogo con la forma real de la respuesta`

## Trazabilidad de requisitos

| Requisito | Estado inicial | Tareas |
|---|---|---|
| RF-01 catálogo con descripción y precio | 🟡 | T06, T12 |
| RF-02 precio en COP | ❌ | T09, T12 |
| RF-03 catálogo desde la base | ✅ | T06 (se conserva; prueba) |
| RF-04 seleccionar tipo | ✅ | — (se conserva en T12/T13) |
| RF-05 listar vehículos propios | 🟡 | T04, T05, T10, T12 |
| RF-06 solo los vehículos del cliente | 🟡 | T04, T05, T07, T08 |
| RF-07 sin vehículos | ❌ | T13 |
| RF-08 catálogo vacío | ❌ | T13 |
| RF-09 error de carga | 🟡 | T13 |
| RF-10 resumen y «Continuar» | 🟡 | T13 |
| RF-11 guardar la selección | ❌ | T09, T11, T13 |
| RF-12 solo rol cliente en la API | ❌ | T05, T07 |
| RF-13 botón solo a clientes | ✅ | — |
| RF-14 sin `POST /servicios/solicitar` | ❌ | T05, T07, T10, T13 |
| RF-15 ninguna ruta con cuerpo / sin precio del cliente | 🟡 | T05, T07 |
| RF-16 sesión obligatoria | ✅ | T07 (prueba) |
| RF-17 políticas pendientes | ✅ | T07 (prueba) |
| RF-18 datos de prueba | ❌ | T02, T03 |
| RF-19 política SELECT de vehículos | ❌ | T01, T03, T08 |
| RNF-01 a RNF-08 | — | T04, T06, T07, T08, T12, T14, T16 |

Orden de dependencias: T01 → T02 → T03 → (T08, T14); T04 → T05 → T06 → T07; T09 → T10 → T11 → T12 → T13 → T14; T15 y T16 al final. Los bloques B y C pueden avanzar sin esperar a T03 (sus pruebas usan simulaciones); solo T08 y T14 necesitan la base ya migrada. Total estimado: ~28 h.
