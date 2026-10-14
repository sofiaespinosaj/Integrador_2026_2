# HU36 — Pantalla de inicio del cliente · Tareas (Fase 3)

Base: `requirements.md` y `design.md` aprobados. Una tarea = un commit (Conventional Commits, en español, rama `feature/HU36-home-cliente`), push al terminar cada bloque.
**Leyenda:** 👤 acción de Sofía · 🚧 **puerta de aprobación** (me detengo y espero tu «adelante» antes de empezar) · RF = `requirements.md` · §n = `design.md`.
**Línea base de partida** (en `develop`, `36df3b7`): tsc sin errores · 412 pruebas · `expo lint` 3 errores y 7 advertencias · `expo export --platform android` sin errores (a medir en T10). Backend y base de datos: **no se tocan** en ninguna tarea; no creo servicios, vehículos ni cuentas.

**Ajustes que se desprenden de tus respuestas a `design.md`** (se leen junto con él):
- La secuencia de estados se deriva de `NOMBRES_ESTADO`; **no se toca `estados.ts`**. La prueba con el orden literal es la protección.
- El contrato de «estrellas» usa límites de palabra o los nombres exactos de ícono (`star`, `star-outline`), sin falsos positivos con `start`/`restart`.
- Pruebas manuales 1, 3 y 7 (servicios activos reales; la 7, llegar al máximo) **escriben en la base compartida**: van marcadas 👤, con cuenta desechable que crea Sofía y cancelando lo creado al terminar. Yo no creo servicios.

---

## Entrega 1 — Estructura y datos reales

| ID | Tarea | Archivos | Verificación | Cubre |
|---|---|---|---|---|
| **T01** | **Lógica pura: saludo y progreso.** `primerNombre`, `saludo`, `iniciales`; `SECUENCIA_ACTIVA` (derivada de `NOMBRES_ESTADO` filtrando `esEstadoActivo`), `progresoServicio`, `pasoServicio` («Paso N de 10»). Pruebas: una por cada uno de los 12 estados + desconocido y vacío → `null`; orden fijado con literal; longitud 10. | `features/home/domain/saludo.ts`, `progreso.ts` + `.test.ts` | `npx vitest run features/home` en verde; `estados.ts` sin cambios (`git diff --stat`) | RF-01, RF-04, RNF-09 |
| **T02** | **Lógica pura: servicio activo, tarjeta y contador.** `elegirServicioActivo` (más próximo por texto ISO, sin `Date`), `contarActivos`/`otrosActivos`, `estadoBanner`; `modeloTarjetaActiva(servicio, extras)` con slots `conductor`/`eta`/`rastreo` (`conductor` solo `{nombre, fotoUrl?}`); `indicadorNotificaciones` (tope «9+»). Pruebas con y sin cada dato (ETA válido/0/negativo/`NaN`/`Infinity`/ausente; conductor con/sin nombre, con campos extra que se ignoran; rastreo con/sin función; sin ningún extra). | `domain/servicioActivo.ts`, `tarjetaActiva.ts`, `notificaciones.ts` + tests | vitest en verde; la prueba «sin ningún extra» da tres `null` | RF-02, RF-03, RF-04, RF-12 |
| **T03** | **Lógica pura: destacado, vehículo, solicitar y estados de sección.** `servicioDestacado` (`floor((n-1)/2)`, ninguno si sin precio válido, sin mutar), `resolverVehiculoSeleccionado`, `decidirSolicitud` (usa `tipoSeleccionable` y `construirSeleccion`), reductor de `EstadoSeccion` (un error no borra datos previos). | `domain/destacado.ts`, `vehiculo.ts`, `solicitar.ts`, `seccion.ts` + tests | vitest en verde (n = 0…5; id inexistente → primero) | RF-05, RF-07, RF-08, RF-10 |
| **T04** | **Hooks.** `useSeccion(cargador)`: estado propio, recarga sin parpadeo si ya hay datos, descarta respuestas fuera de orden (contador por sección), `reintentar`. `useHomeCliente`: tres secciones (servicios activos, vehículos, catálogo) con `listarServicios('activos')`, `getVehiculosSeleccionables`, `getCatalogo`; `useFocusEffect` para recargar; `recargarTodo`; id de vehículo elegido en estado local. Sin `Date`, sin `console`. | `application/useSeccion.ts`, `useHomeCliente.ts` | `npx tsc --noEmit` sin errores; prueba del reductor ya cubierta en T03 | RF-05, RF-10, RNF-06 |
| **T05** | **Encabezado y contenedor de sección.** `EncabezadoHome` (marca «LavaCarTi», campana ≥ 44 dp con `accessibilityLabel`, indicador solo si `indicadorNotificaciones` ≠ `null`, avatar con iniciales o ícono, saludo recortado con `numberOfLines`); `SeccionConEstado` (esqueleto de altura fija, error con `Aviso` + «Reintentar», vacío, contenido). Todo con tokens de `tema`. | `presentation/EncabezadoHome.tsx`, `SeccionConEstado.tsx` | `npx tsc --noEmit`; `npx expo lint` sin errores nuevos | RF-01, RF-02, RF-10, RF-14 |
| **T06** | **Banner superior.** `BannerBienvenida` (degradado, texto neutro propio, «Solicitar un lavado» → `/reservar-lavado`); `TarjetaServicioActiva` (estado en español, tipo, vehículo, hora con `formatearFechaHora`, barra con «Paso N de 10» visible y `accessibilityLabel`, slots opcionales solo dentro de condicionales del modelo, «Ver los N servicios activos» → `/servicios`; toca → `/servicios/[id]`); `BannerSuperior` elige entre ambos. | `presentation/BannerBienvenida.tsx`, `TarjetaServicioActiva.tsx`, `BannerSuperior.tsx` | tsc + lint; los slots no tienen literales fuera de sus condicionales (se prueba en T10) | RF-03, RF-04, RF-12 |
| **T07** | **Selector de vehículo.** `SelectorVehiculo` (tarjeta «Vehículo seleccionado»: marca y línea con respaldo «Vehículo», placa; botón «Cambiar»; vacío con «Agregar vehículo» → `/escanear-tarjeta`); `ListaVehiculos` (`Modal` + `FlatList`, cierra con X, tocar fuera y Atrás de Android; seleccionado con ícono de verificación y `accessibilityState`). Reutiliza `tituloVehiculo`/`detalleVehiculo`. | `presentation/SelectorVehiculo.tsx`, `ListaVehiculos.tsx` | tsc + lint | RF-05, RF-15 |
| **T08** | **Carrusel de servicios.** `CarruselServicios` (`FlatList` horizontal, `snapToInterval`, tarjetas de ancho fijo con tope, asoma la siguiente, «Ver todos» → `/reservar-lavado`); `TarjetaTipoLavado` (nombre, descripción si existe, `formatearCop`, «Solicitar servicio», deshabilitada sin precio válido; destacada en azul con «Recomendado» según `servicioDestacado`; `onSolicitar` por prop). | `presentation/CarruselServicios.tsx`, `TarjetaTipoLavado.tsx` | tsc + lint | RF-06, RF-07, RF-15 |
| **T09** | **Composición e integración (solo cliente).** `HomeCliente` (ScrollView + `RefreshControl`, ancho máximo 560 centrado, `paddingBottom` propio, `StatusBar`). `app/(app)/index.tsx`: `role === 'cliente'` → `<HomeCliente/>`; conductor y administrador conservan **sin cambios** su contenido y el enrutamiento por estado. Hasta T12 el botón «Solicitar servicio» queda deshabilitado (estado intermedio solo dentro de la rama; no se publica así). | `presentation/HomeCliente.tsx`, `app/(app)/index.tsx` | tsc + lint; vitest; `git diff` del `index.tsx` muestra que el código de conductor/admin no cambió | RF-13, RF-01…RF-10 |
| **T10** | **Contratos de fuente de E1 y medición.** `home.fuente.test.ts`: tokens y `tipografia`, sin hexadecimales sueltos ni `fontFamily`, sin textos de ejemplo (`Alejandro`, `ABC-123`, `XYZ-789`, `Carlos`, `ETA: 15`, `Garantía`, `Más popular`, `20% OFF`, `Aprovechar oferta`, `menos de 2 minutos`, `Valets`, `Rápido ·`, `Medellín`, `Mazda`, `Toyota`), **estrellas con límites de palabra y nombres exactos de ícono (`star`, `star-outline`), no `start`/`restart`**, sin rol ni correo, sin `Date`/`console`, `formatearCop` y sin `toLocaleString`, accesibilidad y 44 dp, slots dentro de condicionales, `index.tsx` conserva `POR_ROL`/«Cerrar sesión»/«Probar acceso admin». **Medir línea base:** tsc, vitest, `expo lint`, `expo export --platform android`. Anotar el resultado en `tasks.md`. | `features/home/presentation/home.fuente.test.ts`, `specs/.../tasks.md` | las 4 mediciones no peor que la línea base | RF-11, RNF-01, RNF-07 |
| **T11** | 👤 **Pruebas manuales de E1 en Expo Go** (iPhone y Android): §9 puntos 2, 5 (cambiar y conservar), 8 (carrusel), 10, 12, 13, 15, 16 con cuenta normal. **Los puntos 4 (sin vehículos) y 11 (nombre largo o sin nombre) necesitan cuentas especiales que se crean en la base compartida: 👤 con cuenta desechable que crea Sofía (como 1, 3 y 7).** Nota: la limpieza de esas cuentas la hace ella con «Eliminar mi cuenta» de la app, solo con cuentas que creó para estas pruebas. Yo no creo cuentas ni servicios. Cualquier hallazgo se corrige antes de E2. | — | Sofía marca cada punto en `tasks.md` | RF-01…RF-07, RF-10, RF-15 |

**Fin de E1:** push de la rama y aviso: «E1 lista».

## Entrega 2 — Solicitud preseleccionada y campana

| ID | Tarea | Archivos | Verificación | Cubre |
|---|---|---|---|---|
| **T12** | **Solicitar con vehículo y servicio elegidos.** En `useHomeCliente`: `decidirSolicitud` → `continuar`: `limpiar()`, `guardar(seleccion)`, `router.push('/solicitar/direccion')`; `sinVehiculo`: `Alert` «Primero agrega tu vehículo» con un único botón «Continuar» → `/escanear-tarjeta`; botón deshabilitado mientras los vehículos cargan o fallan. **No** se llama a `getReglas` ni se mira `maxActivas` (igual que `reservar-lavado`). Pruebas de contrato: usa `construirSeleccion`, `tipoSeleccionable`, `useSeleccionLavado`; sin `getReglas`/`maxActivas`. | `application/useHomeCliente.ts`, `presentation/HomeCliente.tsx`, `features/home/application/solicitar.fuente.test.ts` | tsc, vitest, lint | RF-08 |
| **T13** | **Campana y pantalla de notificaciones.** `app/notificaciones.tsx` con `FondoLavado encabezadoFijo`, flecha (`canGoBack() ? back() : replace('/')`) y «Aún no tienes notificaciones». Declararla en `app/_layout.tsx` dentro del bloque `conSesion` (cambio mínimo y aditivo en un compartido → aviso al equipo). Campana → `/notificaciones`; avatar → `/perfil`. | `app/notificaciones.tsx`, `app/_layout.tsx`, `EncabezadoHome.tsx` | tsc + lint; prueba de contrato (§8.2: `notificaciones` declarada, sin punto rojo, texto exacto) | RF-02 |
| **T14** | **Contratos de E2 y medición.** Ampliar los contratos (navegaciones, `notificaciones`, sin `getReglas`); medir tsc, vitest, lint y export. Anotar. | tests, `tasks.md` | no peor que la línea base | RF-02, RF-08, RNF-07 |
| **T15** | 👤 **Pruebas manuales de E2 en Expo Go.** Punto 6 (solicitar con ese tipo y ese vehículo), 9 (campana). **Puntos 1, 3 y 7 requieren servicios activos reales y escriben en la base compartida:** hacerlos con **una cuenta desechable que crea Sofía**, creando 1, luego 2 o más servicios para el punto 3 y llegando al máximo de activos para el punto 7 (ver que el servidor rechace en el resumen, igual que desde «Reservar lavado»), y **cancelando todo lo creado al terminar** (desde «Mis servicios» → Cancelar). Yo no creo servicios. | — | Sofía marca cada punto; confirma que no quedan servicios activos de prueba | RF-03, RF-04, RF-08 |

**Fin de E2:** push y aviso.

## Entrega 3 — Barra inferior y pulido

| ID | Tarea | Archivos | Verificación | Cubre |
|---|---|---|---|---|
| **T16** | 🚧 **Mover `servicios` a `(app)` y agregar la pestaña «Mis servicios» (puerta de aprobación).** Antes de empezar me detengo y espero tu «adelante». Pasos: (1) **medir línea base justo antes** (tsc, vitest, lint, export android) y anotarla; (2) `git mv app/servicios app/(app)/servicios` (URLs sin cambio); (3) `app/_layout.tsx`: quitar `<Stack.Screen name="servicios" />` del bloque `conSesion`; (4) `(app)/_layout.tsx`: arreglo `PESTANAS` (Inicio, Mis servicios, Perfil) fácil de ampliar, `tabBarHideOnKeyboard: true`, `reservar-lavado` con `href: null` intacto; (5) **actualizar `sin-reloj-del-telefono.test.ts`** a `app/(app)/servicios/...` y hacer que **falle** si faltan esos archivos (hoy se salta en silencio); (6) **medir línea base justo después** y comparar; (7) `expo export --platform android` para comprobar que el router resuelve las rutas. Un solo commit. | `app/_layout.tsx`, `app/(app)/_layout.tsx`, `app/(app)/servicios/*` (movidos), `features/servicios/presentation/sin-reloj-del-telefono.test.ts` | Mediciones antes y después en `tasks.md`, no peor que la línea base; la prueba modificada falla si se borra un archivo (se comprueba renombrando uno temporalmente y revirtiendo) | RF-09, RNF-07, RNF-08 |
| **T17** | **Pulido de responsive, texto grande y accesibilidad.** Revisar con `fontScale` grande y ~320 dp: `flexShrink`/`numberOfLines`, alturas mínimas, ancho máximo en tarjetas y contenedor, objetivos ≥ 44 dp, `accessibilityLabel`/`State` en campana, «Cambiar», tarjetas y botones; esqueletos sin saltos. Solo ajustes de estilo en `features/home/`. | `features/home/presentation/*` | tsc + lint + vitest | RF-14, RF-15 |
| **T18** | **Contratos de rutas y medición final de E3.** `rutas.fuente.test.ts`: `(app)/_layout.tsx` declara `index`, `servicios`, `perfil`, `reservar-lavado` con `href: null` y `tabBarHideOnKeyboard`; `app/_layout.tsx` ya no declara `servicios` en el bloque raíz y declara `notificaciones`; existen los cuatro archivos bajo `app/(app)/servicios/`. Medir línea base completa. | `features/home/presentation/rutas.fuente.test.ts`, `tasks.md` | no peor que la línea base | RF-09, RNF-07 |
| **T19** | 👤 **Pruebas manuales de E3 en Expo Go.** Puntos 12, 13, 14 (barra: 3 pestañas, activa distinta, teclado en «editar servicio», tocar «Mis servicios» estando en un detalle) y 17 (entrada a `/servicios` desde «Eliminar mi cuenta» y «Revocar»), más una pasada completa de 1 a 17 en un iPhone y un Android. Si se repite el punto 3 o 7, mismas reglas de la T15 (cuenta desechable y cancelar lo creado). | — | Sofía marca cada punto | RF-09, RF-15 |

**Fin de E3:** push y aviso.

## Cierre

| ID | Tarea | Archivos | Verificación |
|---|---|---|---|
| **T20** | **README de la HU36.** Qué cambió; qué datos son reales y de dónde (tabla); qué se omitió del diseño y por qué; cómo probar. **Sección «Puntos de extensión»** con, para cada espacio, la prop que lo recibe y qué falta en backend para encenderlo: **conductor** (prop `conductor: { nombre; fotoUrl? }`; falta un endpoint o campo que entregue solo nombre de pila y foto del conductor asignado, con RLS que no exponga cédula, teléfono ni licencia), **ETA** (prop `eta` en minutos; falta un dato de tiempo estimado en el servicio), **rastreo en vivo** (prop `rastreo.onPress`; falta una pantalla y una fuente de ubicación del conductor), **contador de notificaciones** (prop `pendientes`; falta modelo de notificaciones y endpoint de pendientes), **ubicaciones guardadas** (selector no implementado; falta la HU «Mis direcciones» con su tabla y RLS, y debe entrar al inventario de la HU33 al anonimizar), **columna de destacado** (hoy `servicioDestacado` toma `floor((n-1)/2)`; reemplazar la función por una columna en `tipos_lavado`, con migración que aprueba Sofía, sin tocar la pantalla). Incluye cómo agregar una pestaña (arreglo `PESTANAS`). | `specs/HU36-home-cliente/README.md` | Revisión de Sofía |
| **T21** | **Revisión final.** (1) Repetir las 4 mediciones y comparar con `develop`; (2) buscar llaves/secretos y `console.` en lo nuevo; (3) confirmar que no cambió `legal/`, backend, esquema ni `package.json`; (4) lista de **avisos al equipo**: `app/(app)/_layout.tsx` (pestaña «Mis servicios» y `PESTANAS`, `tabBarHideOnKeyboard`), `app/_layout.tsx` (se quita `servicios`, se agrega `notificaciones`), **movimiento de `app/servicios` a `app/(app)/servicios`** (URLs iguales) y **cambio de `sin-reloj-del-telefono.test.ts` (HU06)** para que falle si faltan archivos, `app/(app)/index.tsx` (cliente → `HomeCliente`; conductor y admin intactos); (5) **descripción sugerida del PR** (no lo abro yo). **El PR se abre al final, después de E3** (no al cerrar E1 ni E2), porque hasta T12 el botón «Solicitar servicio» está deshabilitado en la rama; (6) actualizar el backlog y la memoria del proyecto. | `README.md`, `tasks.md` | Checklist de la definición de terminado (§6 del prompt) completo |

---

## Orden y dependencias

```
T01 → T02 → T03 → T04 → T05 → T06 → T07 → T08 → T09 → T10 → T11 👤
  → T12 → T13 → T14 → T15 👤
  → T16 🚧 → T17 → T18 → T19 👤
  → T20 → T21
```

## Trazabilidad requisito → tarea

| Requisito | Tareas |
|---|---|
| RF-01 | T01, T05, T09 |
| RF-02 | T02, T05, T13 |
| RF-03 | T02, T06 |
| RF-04 | T01, T02, T06 |
| RF-05 | T03, T04, T07 |
| RF-06 | T08 |
| RF-07 | T03, T08 |
| RF-08 | T03, T12 |
| RF-09 | T16, T18 |
| RF-10 | T03, T04, T05 |
| RF-11 | T10 |
| RF-12 | T02, T06, T20 |
| RF-13 | T09, T10 |
| RF-14, RF-15 | T05, T07, T08, T17 |
| RNF-01…RNF-09 | T10, T14, T18, T21 |

## Registro de mediciones (se completa durante la implementación)

| Momento | tsc | vitest | expo lint | export android |
|---|---|---|---|---|
| Línea base (`develop`, 36df3b7) | 0 errores | 412 pasan | 3 errores, 7 advertencias | no medido |
| T10 (fin E1) | 0 errores | 631 pasan (412 + 219 nuevas) | 3 errores, 7 advertencias | sin errores |
| T14 (fin E2) | 0 errores | 639 pasan | 3 errores, 7 advertencias | sin errores |
| T16 antes | 0 errores | 639 pasan | 3 errores, 7 advertencias | sin errores |
| T16 después | 0 errores | 639 pasan | 3 errores, 7 advertencias | sin errores |
| T18 (fin E3) | 0 errores | 648 pasan | 3 errores, 7 advertencias | sin errores |
| T21 (final) | 0 errores | 648 pasan | 3 errores, 7 advertencias | sin errores |

## Registro de pruebas manuales 👤

| Punto (design §9) | Entrega | Cuenta | Resultado |
|---|---|---|---|
| 2, 5, 8, 10, 12, 13, 15, 16 | E1 (T11) | normal | iPhone: aprobado por Sofía («super»). Android: no se pudo probar (sin dispositivo); validado solo con export y revisión de código |
| 4 (sin vehículos), 11 (nombre largo o sin nombre) | E1 (T11) | **desechable** (la limpia Sofía con «Eliminar mi cuenta») | |
| 6, 9 | E2 (T15) | normal | |
| 1, 3, 7 | E2 (T15) | **desechable**; cancelar lo creado | |
| 12, 13, 14, 17 y pasada 1–17 | E3 (T19) | normal / desechable | |
