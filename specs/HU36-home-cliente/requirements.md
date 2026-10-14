# HU36 — Pantalla de inicio del cliente · Requisitos (Fase 1)

Base: `diagnostico.md` (con las decisiones de Sofía del 2026-10-07). Los requisitos se escriben en EARS; cada uno trae sus criterios Dado/Cuando/Entonces.

**Marcas de estado** (frente a `develop` en `36df3b7`): ✅ ya implementado · 🟡 parcial (hay base que se reutiliza) · ⬜ falta.
**Entrega:** E1 estructura y datos reales · E2 solicitud preseleccionada y campana · E3 barra inferior y pulido.

**Alcance:** solo el rol `cliente`. Conductor y administrador conservan el Home actual sin cambios. Todo dato en pantalla viene de datos reales o no se muestra.

---

## 1. Requisitos funcionales

### RF-01 Saludo y encabezado — E1 — 🟡
**EARS:** La pantalla de inicio SHALL mostrar el nombre de la marca «LavaCarTi», un saludo con el primer nombre del cliente, un avatar con sus iniciales y la campana de notificaciones.
- **Dado** un cliente con nombre «María José», **cuando** abre Inicio, **entonces** ve «¡Hola, María!».
- **Dado** un cliente sin nombre (vacío o solo espacios), **cuando** abre Inicio, **entonces** ve «¡Hola!» (nunca `undefined`, `null` ni espacios sobrantes).
- **Dado** un nombre muy largo, **cuando** se pinta el saludo, **entonces** se recorta con «…» en su casilla y no empuja ni tapa la campana.
- **Dado** el avatar, **cuando** hay nombre y apellido, **entonces** muestra hasta dos iniciales en mayúscula; **sin** nombre, un ícono de persona. No hay foto ni punto de estado.
- No se muestra el correo ni el rol.

### RF-02 Campana de notificaciones — E2 — ⬜
**EARS:** La campana SHALL llevar a una pantalla mínima de notificaciones. WHERE exista un contador real de pendientes, la campana SHALL mostrar el indicador; de lo contrario NO SHALL mostrar ningún punto.
- **Dado** que no hay fuente de notificaciones, **cuando** el cliente toca la campana, **entonces** abre una pantalla con «Aún no tienes notificaciones» y una flecha para volver.
- **Dado** la campana sin contador, **entonces** no hay punto rojo ni número.
- **Dado** el espacio opcional `pendientes` con un número mayor que 0, **entonces** se muestra el indicador (con tope «9+»); con 0, `undefined` o un valor no válido, no se muestra.
- La campana tiene etiqueta de accesibilidad «Notificaciones» y área táctil ≥ 44 dp.

### RF-03 Banner superior con dos estados — E1 — ⬜
**EARS:** La pantalla SHALL tener un único espacio superior con dos estados: IF el cliente no tiene servicios activos THEN muestra un banner de bienvenida; IF tiene al menos uno THEN muestra la tarjeta del servicio activo.
- **Dado** que no hay servicios activos, **cuando** carga Inicio, **entonces** ve un banner con texto neutro propio (sin promesas comerciales, descuentos ni tiempos) y el botón «Solicitar un lavado», que abre el flujo existente (`/reservar-lavado`).
- **Dado** que hay un servicio activo (todo estado salvo `servicio_finalizado` y `cancelado`; `solicitado` cuenta), **cuando** carga Inicio, **entonces** ve la tarjeta con el estado en español (el de `nombreEstado`), el tipo de lavado, el vehículo y la fecha y hora de recogida.
- **Cuando** el cliente toca la tarjeta, **entonces** abre `/servicios/[id]` de ese servicio.
- **Dado** varios servicios activos, **entonces** se muestra el de fecha de recogida más próxima y debajo el enlace «Ver los N servicios activos» a `/servicios`. Con uno solo, el enlace no aparece.
- **Dado** que falla la carga de servicios, **entonces** el espacio muestra el error con «Reintentar» y no el banner de bienvenida (no se afirma «sin servicios» sin saberlo).

### RF-04 Tarjeta de servicio activo: espacios opcionales — E1 — ⬜
**EARS:** La tarjeta del servicio activo SHALL incluir una barra de progreso según el estado real y SHALL mostrar el conductor asignado, el ETA y «Rastrear en vivo» solo WHERE reciban datos reales.
- **Dado** un estado conocido, **entonces** la barra refleja su posición en la secuencia real de estados (no un valor fijo); con un estado desconocido, la barra no se muestra.
- **Dado** que la tarjeta no recibe `conductor`, `eta` ni `rastreo`, **entonces** no hay hueco, texto de relleno ni botón muerto.
- **Dado** `conductor` con `nombre` (y opcionalmente `fotoUrl`), **entonces** se muestra el nombre (y la foto o, si falta, sus iniciales). El tipo no admite cédula, teléfono, licencia ni calificación.
- **Dado** `eta` con un valor válido, **entonces** se muestra; con valor no válido (`NaN`, negativo, ausente), no se muestra.
- **Dado** `rastreo` con una acción (`onPress`), **entonces** aparece «Rastrear en vivo»; sin acción, no aparece.
- Nunca hay estrellas ni puntajes.
- Hoy ninguna HU entrega estos datos: en producción estos tres espacios quedan ocultos y se documentan en «Puntos de extensión».

### RF-05 Selector de vehículo — E1 (visual) y E2 (llega a la solicitud) — 🟡
**EARS:** La pantalla SHALL mostrar una tarjeta «Vehículo seleccionado» con marca, línea y placa, y un botón «Cambiar» que abre la lista de los vehículos del cliente para alternar el seleccionado.
- **Dado** vehículos registrados y ninguna elección previa, **entonces** el seleccionado es el primero de la lista.
- **Cuando** toca «Cambiar», **entonces** se abre una lista con una tarjeta por vehículo (marca y línea, placa, y modelo y color si existen); el seleccionado aparece resaltado; al elegir otro, la lista se cierra y la tarjeta se actualiza.
- **Dado** que se eligió un vehículo, **entonces** la elección se conserva mientras la app esté abierta (incluso al cambiar de pestaña) y se descarta al cerrar sesión o cambiar de usuario. No se guarda en el teléfono.
- **Dado** que el vehículo elegido ya no existe tras recargar, **entonces** vuelve al primero de la lista, sin error.
- **Dado** que faltan marca y línea, **entonces** se ve «Vehículo» y la placa; nunca texto vacío ni «null».
- **Dado** que no hay vehículos, **entonces** estado vacío con el texto «Aún no tienes vehículos registrados» y el botón «Agregar vehículo» hacia `/escanear-tarjeta`.
- **Dado** que el cliente vuelve de registrar un vehículo, **entonces** la lista se recarga.
- **Dado** una lista de vehículos larga, **entonces** la lista se desplaza (virtualizada) y los textos se recortan sin salirse.

### RF-06 Carrusel horizontal de servicios — E1 — 🟡
**EARS:** La pantalla SHALL mostrar los tipos de lavado en un carrusel horizontal de tarjetas de ancho fijo que deja asomar la siguiente, cada una con nombre, descripción, precio y el botón «Solicitar servicio».
- **Dado** el catálogo (`GET /servicios/catalogo`), **entonces** hay una tarjeta por tipo, en el orden del catálogo (precio ascendente), con nombre, descripción (si existe; si es nula no hay hueco) y precio con `formatearCop`.
- **Dado** un tipo sin precio válido, **entonces** muestra «Precio no disponible» y su botón queda deshabilitado (igual que en `reservar-lavado`).
- Las tarjetas no muestran viñetas de características, duración, descuentos ni «Más popular».
- **Cuando** toca «Ver todos», **entonces** abre `/reservar-lavado`.
- **Dado** un ancho de ~320 dp, un teléfono mediano o una tableta, **entonces** las tarjetas tienen ancho fijo con tope máximo y asoma la siguiente cuando hay más de una.
- **Dado** texto grande del sistema, **entonces** nombre y descripción saltan de línea o se recortan con criterio, sin salirse de la tarjeta.

### RF-07 Servicio destacado — E1 — ⬜
**EARS:** El carrusel SHALL resaltar visualmente un tipo de lavado con la etiqueta neutra «Recomendado», elegido por la función pura `servicioDestacado`.
- **Dado** una lista ordenada por precio de `n` tipos, **entonces** `servicioDestacado` devuelve el de índice `floor((n-1)/2)` (con 4 tipos, el segundo; con 1, el único; con 0, ninguno).
- **Dado** el tipo destacado, **entonces** su tarjeta va en azul con la etiqueta «Recomendado»; nunca «Más popular» ni texto que afirme popularidad.
- La regla vive solo en `servicioDestacado`; la pantalla no la repite. Es provisional hasta que Credilondon defina el principal (se reemplazará por una columna sin tocar la pantalla).
- **Dado** un tipo destacado sin precio válido, **entonces** no se destaca ninguno (no se recomienda lo que no se puede pedir).

### RF-08 Solicitar con vehículo y servicio elegidos — E2 — ⬜
**EARS:** WHEN el cliente toque «Solicitar servicio» en una tarjeta, la app SHALL iniciar la solicitud con ese tipo de lavado y el vehículo seleccionado.
- **Dado** un vehículo seleccionado y un tipo con precio válido, **cuando** toca «Solicitar servicio», **entonces** se guarda la selección con `SeleccionLavadoContext.guardar(construirSeleccion(tipo, vehiculo))` y se navega a `/solicitar/direccion`.
- **Dado** que no hay vehículo seleccionado (no hay vehículos), **cuando** toca «Solicitar servicio», **entonces** se le lleva a `/escanear-tarjeta` o se le indica que primero agregue un vehículo, y no se llega a la dirección con una selección incompleta.
- El precio no viaja como verdad: la selección conserva solo IDs y el precio mostrado es informativo (lo fija la base).
- No cambia ninguna regla de la HU06 (máximo de servicios activos, horario, plazos) ni sus pantallas.

### RF-09 Barra inferior fija — E3 — 🟡
**EARS:** La app SHALL mostrar una barra inferior fija con las pestañas Inicio, Mis servicios y Perfil, resaltando la activa.
- **Dado** el layout actual (Inicio y Perfil), **entonces** se agrega «Mis servicios» moviendo `servicios` bajo `(app)` **sin cambiar las URLs** (`/servicios`, `/servicios/[id]`, `/servicios/[id]/editar`).
- **Dado** la pestaña activa, **entonces** se distingue por color e ícono relleno, y tiene `accessibilityLabel`.
- **Dado** que se abre el detalle de un servicio, **entonces** el botón «Volver» y la navegación existentes siguen funcionando.
- La barra respeta el safe area inferior y no se tapa con el teclado.
- La lista de pestañas es un arreglo fácil de ampliar; no se crea «Vehículos» ni pantallas vacías.
- La barra sigue oculta mientras el perfil no esté completo (comportamiento actual).
- Es un cambio en un layout compartido: se mide la línea base y se anota como aviso al equipo.

### RF-10 Estados de la pantalla — E1 — 🟡
**EARS:** Cada sección SHALL resolver sus propios estados de carga, error y vacío sin afectar a las demás.
- **Dado** la carga inicial, **entonces** cada sección muestra un esqueleto o indicador de altura estable (sin saltos de diseño).
- **Dado** que falla una sección (servicios, vehículos o catálogo), **entonces** esa sección muestra su mensaje en español con «Reintentar» y las otras se muestran con normalidad.
- **Dado** que no hay conexión, **entonces** el error de red usa el mensaje de `mensajeDeError` y el «Reintentar» recarga solo esa sección.
- **Dado** el catálogo vacío, **entonces** «Por ahora no hay servicios disponibles».
- **Cuando** el cliente arrastra hacia abajo, **entonces** se recargan las tres secciones (pull-to-refresh).
- **Dado** que vuelve a Inicio (por ejemplo, tras crear o cancelar un servicio), **entonces** los datos se actualizan sin spinner si ya había datos.

### RF-11 Datos solo reales — E1 — ⬜
**EARS:** La pantalla NO SHALL contener datos del diseño de Stitch ni valores inventados.
- **Dado** el código de Inicio, **entonces** no contiene «Alejandro», «ABC-123», «Carlos M.», «ETA: 15 min», «Garantía Total», «Más popular», «20% OFF», calificaciones ni estrellas, ni precios escritos a mano.
- **Dado** un dato ausente, **entonces** el bloque se adapta u oculta; no se rellena.

### RF-12 Puntos de extensión — E1 — ⬜
**EARS:** Home SHALL componerse de secciones independientes con props tipadas y SHALL prever espacios opcionales que aparecen solo si reciben datos reales.
- Espacios previstos: conductor asignado, ETA, rastreo en vivo, contador de notificaciones y selector de ubicación (este último solo documentado, sin implementar: opción A; la futura HU «Mis direcciones» deberá entrar al inventario de la HU33).
- **Dado** cada espacio **con** dato real, **entonces** aparece; **sin** él, no deja hueco ni botón muerto (probado con y sin cada dato).
- El README incluye la sección «Puntos de extensión» con qué prop recibe cada espacio y qué falta en backend para encenderlo.

### RF-13 Cuentas y roles — E1 — ✅
**EARS:** La HU36 NO SHALL cambiar el enrutamiento por estado de cuenta ni el contenido para conductor y administrador.
- **Dado** un conductor o administrador, **cuando** abre Inicio, **entonces** ve el Home actual sin cambios (incluido «Cerrar sesión» y «Probar acceso admin»).
- **Dado** cuentas sin rol, sin verificar identidad, sin políticas aceptadas, desactivadas o en eliminación, **entonces** siguen sus pantallas actuales (`Stack.Protected`).
- No se muestra el rol en ningún sitio.

### RF-14 Paleta, tipografía y estilo — E1/E3 — 🟡
**EARS:** La interfaz SHALL usar la paleta azul y blanco de `core/ui/tema.ts`, `tipografia` y `radio`.
- Sin hexadecimales sueltos si el tema tiene el token; los tokens que falten se agregan de forma aditiva en `tema.ts`.
- Sin fuentes nuevas. Fondo claro, tarjetas con radio y sombra suaves.

### RF-15 Responsive y accesibilidad — E3 — ⬜
**EARS:** La pantalla SHALL funcionar entre ~320 dp y una tableta pequeña, con texto grande del sistema.
- Objetivos táctiles ≥ 44 dp; etiquetas de accesibilidad en la campana, «Cambiar», las tarjetas y los botones; el seleccionado y el destacado se comunican también con `accessibilityState`/texto (no solo por color).
- Ningún texto se sale de su casilla (`flexShrink` y `numberOfLines` con criterio).
- En pantallas anchas, el contenido tiene ancho máximo y se centra.

---

## 2. Requisitos no funcionales

| ID | Requisito |
|---|---|
| RNF-01 | Ningún `NaN`, `undefined` ni `null` en pantalla; ningún dato inventado; sin rol visible. |
| RNF-02 | Todo en español. |
| RNF-03 | Rendimiento razonable en celulares modestos: listas con `FlatList`, tamaños fijos, sin imágenes remotas. |
| RNF-04 | Compatible con Expo Go (iPhone y Android); sin dependencias nuevas. |
| RNF-05 | Sin cambios de esquema ni de backend; sin tocar `legal/`. |
| RNF-06 | Datos personales: la selección de vehículo solo en memoria; nada en logs ni en el teléfono. |
| RNF-07 | Línea base a no empeorar: tsc sin errores; 412 pruebas de la app (más las nuevas) pasan; `expo lint` ≤ 3 errores y 7 advertencias; `expo export --platform android` sin errores. |
| RNF-08 | Cambios mínimos y aditivos en compartidos: `tema.ts`, `(app)/_layout.tsx`, `app/_layout.tsx` y las rutas de `servicios` se anotan como aviso al equipo. |
| RNF-09 | Lógica pura (estado del banner, destacado, progreso, iniciales, saludo, vehículo seleccionado) en `domain` con pruebas unitarias; pruebas de contrato de fuente al estilo de la HU28. |

---

## 3. Fuera de alcance

Selector de ubicaciones guardadas («Casa/Trabajo»), botón de destellos (IA), «Garantía Total», punto de estado del avatar, campana duplicada, ofertas y descuentos, viñetas de características y duración de los servicios, pestaña «Vehículos», centro de notificaciones con datos, rastreo en vivo funcional, datos reales del conductor (ETA, foto), pagos, cambios a la HU06, panel de administrador y cambios en `legal/`.

## 4. Trazabilidad con los criterios de la HU36

| Criterio de la HU | Requisitos |
|---|---|
| Paleta azul y blanco, responsive | RF-14, RF-15 |
| Encabezado: saludo y notificaciones | RF-01, RF-02 |
| Banner dinámico sin servicios activos | RF-03, RF-04 |
| Selector de vehículo | RF-05 |
| Despliegue horizontal de servicios | RF-06, RF-08 |
| Servicio destacado | RF-07 |
| Barra de navegación fija | RF-09 |
| (Transversales) estados, datos reales, extensión, roles | RF-10 a RF-13 |

## 5. Preguntas abiertas para la Fase 2

1. **Pestañas de la barra:** al mover `servicios` bajo `(app)`, las pantallas del flujo «solicitar» y «escanear-tarjeta» siguen fuera de `(app)` y sin barra. Propongo que así queden (flujos a pantalla completa). ¿De acuerdo?
2. **Banner con servicio activo:** propongo que el progreso se calcule sobre la secuencia de los 10 estados sin contar `cancelado` ni `servicio_finalizado`, y que `solicitado` se vea al 0 %. Lo detallo en `design.md`.
