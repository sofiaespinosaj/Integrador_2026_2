# HU06 — Solicitud del servicio (dirección, hora e instrucciones) · Requisitos

- **Historia:** Como cliente, quiero ingresar dirección, hora e instrucciones de acceso para coordinar la recogida sin contratiempos.
- **Prioridad:** Must Have (backlog). **Criterios del backlog:** campo amplio para indicaciones de acceso (ej. «llaves en portería»); selección de fecha y hora. IA: N/A.
- **Estado:** Aprobado (Fase 1 SDD) el 2026-10-04, con ajustes: RF-22 reformulado (el identificador existente se resuelve primero y devuelve 200 sin otras validaciones), RF-27 afinado y RF-31 nuevo (P-13). Decisiones de diseño en §5.
- **Rama:** `feature/HU06-solicitud-servicio` (desde `feature/HU05-tipo-lavado` @ `6fb4762`). **Se une a `develop` después de la HU05.**
- **Insumos:** [diagnostico.md](diagnostico.md) (hallazgos verificados de la base), `specs/HU05-tipo-lavado/` (contrato de la selección), `specs/HU32-politicas/README.md` (contrato de HU28) y `legal/`.
- **Ampliación (2026-10-05, §6 aprobada con ajustes):** el equipo añadió consultar, editar y cancelar solicitudes. Ver §6; sustituye las exclusiones de cancelación y de «Mis servicios» de abajo. Ajustes de la aprobación: editar también exige 2 h o más hasta la recogida; solicitud vencida cancelable (RF-47); la regla vive en funciones puras y el backend informa las acciones permitidas (RF-48, RF-49); orden del historial.
- **Alcance:** pedir dirección, fecha y hora e instrucciones; mostrar un resumen de confirmación; **crear el servicio en estado `solicitado`** a partir de la selección de la HU05.
- **Fuera de alcance (no se implementa):** política de servicio y su aceptación previa (HU28), **cobro** de la tarifa de desplazamiento y su política (HU29; la cancelación en sí entra por §6), lavadero (HU07), conductor (HU08), pagos, chat, seguimiento GPS, reporte de estado inicial (HU15), eliminación de cuenta (HU33), entrega en otra dirección.

Estado de cada requisito según el diagnóstico: ✅ ya implementado · 🟡 parcial · ❌ falta. **Solo 🟡 y ❌ generan tareas.**

## 0. Decisiones y supuestos de partida

| # | Decisión | Origen |
|---|---|---|
| D-1 | El servicio se crea **solo desde el backend con la llave de servicio**. No se restaura ninguna política INSERT para clientes (la antigua `cliente_solicita_servicio` no vuelve). | Equipo |
| D-2 | **El precio lo fija la base** (trigger `servicios_precio`). El cliente y el backend no envían precio. | Equipo; verificado en la base |
| D-3 | El backend recibe: identificador de la solicitud, `tipoLavadoId`, `vehiculoId`, dirección, coordenadas, fecha y hora, instrucciones. Verifica vehículo propio, tipo activo y `identidadVerificada = true`. | Equipo |
| D-4 | **Dirección de entrega = dirección de recogida** (supuesto provisional; el esquema exige ambas). | Equipo |
| D-5 | **Coordenadas por «Usar mi ubicación actual»** (una sola lectura, sin seguimiento; opción A). Las coordenadas son `NOT NULL`: sin permiso de ubicación no se crea la solicitud. | Equipo; legal/ |
| D-6 | **Idempotencia:** el `id` del servicio lo genera la app (UUID) y es el del `INSERT`. | Equipo (P-7) |
| D-7 | Solicitudes **activas** = todos los estados menos `servicio_finalizado` y `cancelado`. | Equipo (P-5) |
| D-8 | **Zona horaria:** Colombia (UTC-5, sin horario de verano). Se guarda en UTC (`timestamptz`) y se muestra en hora local. | Equipo |
| D-9 | **Valores provisionales, pendientes de Credilondon**, como constantes configurables: plazo mínimo **2 horas**; horario **lunes a sábado 7:00 a 17:00** (última recogida 17:00, franjas de 30 min); horizonte **14 días**; máximo **3 solicitudes activas** por cliente; dirección **5 a 200** caracteres; instrucciones hasta **500**. Sin restricción de zona geográfica. | Propuesta; el equipo confirma o cambia |
| D-10 | La HU28 agregará después la aceptación previa (`@RequiereAceptacion('servicio')` y su casilla) **sin reescribir esta HU**. | Equipo |
| D-11 | `cambiado_por` queda nulo en el primer registro del historial (creación con llave de servicio): aceptado, sin migración. | Equipo |

## 1. Requisitos funcionales (EARS)

### 1.1 Datos que pide la pantalla

| ID | Requisito | Estado | Base |
|---|---|---|---|
| RF-01 | **Cuando** el cliente llega al paso de dirección, **el sistema debe** pedir una dirección de recogida en texto, obligatoria, de 5 a 200 caracteres (sin contar espacios sobrantes al inicio y al final). **Si** falta o no cumple, **entonces el sistema debe** mostrar «La dirección es obligatoria» o «La dirección debe tener entre 5 y 200 caracteres» y no dejar continuar. | ❌ | La base exige `direccion_recogida` (`NOT NULL`, sin límite de largo: lo pone el backend). |
| RF-02 | **El sistema debe** ofrecer un campo amplio (varias líneas) y **opcional** para las indicaciones de acceso (ej. «llaves en portería»), con un límite de 500 caracteres y un contador visible; **si** el texto lo supera, **entonces no debe** dejar continuar. Una indicación vacía se guarda como ausente. | ❌ | `indicaciones_acceso` admite nulo. |
| RF-03 | **Cuando** el cliente pulse «Usar mi ubicación actual», **el sistema debe** pedir el permiso de ubicación en primer plano, leer **una sola vez** la posición y guardarla como coordenadas de recogida, mostrando «Usaremos tu ubicación actual como punto de recogida. Confirma que estás en esa dirección». **El sistema no debe** seguir la ubicación ni leerla en segundo plano ni sin que la persona lo pida. | ❌ | `legal/` solo prevé ubicación continua del conductor. |
| RF-04 | **Si** el permiso de ubicación se niega, el GPS está apagado o la lectura tarda demasiado, **entonces el sistema debe** mostrar un mensaje claro en español con la acción posible («Activar ubicación», «Reintentar») y **no debe** dejar crear la solicitud sin coordenadas. | ❌ | Coordenadas `NOT NULL`. |
| RF-05 | **El sistema debe** pedir la fecha y la hora de recogida con un selector que **solo ofrezca opciones válidas**: días dentro del horizonte (14 días), franjas de 30 min dentro del horario (lunes a sábado, 7:00 a 17:00, hora de Colombia) y que cumplan el plazo mínimo (2 horas desde ahora). | ❌ | `fecha_hora_recogida` `NOT NULL`, sin `CHECK` en la base. |
| RF-06 | **El sistema debe** mostrar y enviar la hora en hora de Colombia (UTC-5) y transmitirla al backend como un instante UTC (ISO 8601 con `Z`), sin depender de la zona horaria del celular. | ❌ | Base en UTC, `timestamptz`. |

### 1.2 Resumen de confirmación y creación

| ID | Requisito | Estado | Base |
|---|---|---|---|
| RF-07 | **Cuando** el cliente haya completado los datos, **el sistema debe** mostrar un resumen de confirmación con: tipo de lavado, precio en pesos colombianos, vehículo, dirección, fecha y hora (hora local), instrucciones (si hay) y la nota «El vehículo se devolverá en la misma dirección». | ❌ | Reutiliza `formatearCop`, `etiquetaVehiculo` y `useSeleccionLavado` (HU05). |
| RF-08 | **Cuando** el cliente llegue al resumen, **el sistema debe** volver a pedir el catálogo y mostrar el precio vigente; **si** el precio cambió respecto al de la selección, **entonces debe** avisarlo («El precio de este lavado cambió») antes de permitir confirmar. **Si** el precio no es un número válido, **entonces debe** mostrar «Precio no disponible» y no dejar confirmar. El cliente nunca envía el precio. | ❌ | `esPrecioValido` y `tipoSeleccionable` (HU05). |
| RF-09 | **Cuando** el cliente confirme, **el sistema debe** crear un servicio en estado `solicitado`, sin conductor ni lavadero, con el cliente de la sesión, el precio de `tipos_lavado` fijado por la base, y la dirección y coordenadas de recogida **copiadas** a la entrega, y devolver sus datos (incluido el precio guardado). | ❌ | Trigger `servicios_precio` ✅ en la base; falta el endpoint. |
| RF-10 | **Cuando** se cree el servicio, **el sistema debe** dejar su primer registro en `historial_estados` con estado `solicitado` (lo crea el trigger de la base). | ✅ | Trigger `servicios_historial`; `cambiado_por` queda nulo (D-11). |
| RF-11 | **Cuando** el servicio se haya creado, **el sistema debe** mostrar una pantalla «Solicitud creada» con el resumen **tomado de la respuesta del servidor** (incluido el precio guardado), el aviso «Aún no hay un conductor asignado; te avisaremos cuando lo haya» y un botón «Volver al inicio»; y **debe** descartar la selección de la HU05 y los datos escritos. | ❌ | |
| RF-12 | **Cuando** el cliente pulse «Continuar» en la pantalla de selección de la HU05, **el sistema debe** llevarlo al paso de dirección en lugar de mostrar «Siguiente paso: dirección y hora (próximamente)». | ❌ | Reemplaza el texto de la HU05. |
| RF-13 | **Si** no hay una selección de la HU05 (`useSeleccionLavado().seleccion` es `null`), **entonces el sistema debe** llevar al cliente a `reservar-lavado` para que elija. | ❌ | Contrato de la HU05. |

### 1.3 Reglas del backend (el cliente no puede saltárselas)

| ID | Requisito | Estado | Base |
|---|---|---|---|
| RF-14 | **El sistema debe** validar en el backend todos los datos de entrada: UUID válidos, dirección (5 a 200), instrucciones (hasta 500), latitud entre −90 y 90 y longitud entre −180 y 180 (números finitos), y fecha y hora (instante válido) con los mensajes en español. | ❌ | La base no tiene `CHECK`. |
| RF-15 | **El sistema debe** validar en el backend que la hora de recogida cumpla el plazo mínimo, el horario de atención y el horizonte, y que sea una franja exacta (minutos múltiplos de 30 y segundos y milisegundos en cero); **si** no, **entonces debe** responder 400 con un mensaje claro («La hora elegida ya no está disponible. Elige otra»). | ❌ | |
| RF-16 | **El sistema no debe** aceptar precio, monto ni descuento del cliente; **si** el cuerpo trae un campo no permitido (por ejemplo `precio`), **entonces debe** responder 400 con `El campo "precio" no está permitido`. Aunque llegara un precio, el servicio queda con el del catálogo. | 🟡 | `ValidationPipe` global con `whitelist` + `forbidNonWhitelisted` ✅ y trigger ✅; falta el endpoint y la prueba (la HU05 la dejó pendiente). |
| RF-17 | **Si** el vehículo no existe o **no es del cliente**, **entonces el sistema debe** responder con un error claro en español sin revelar si pertenece a otra persona, y no crear nada. | ❌ | La base no tiene llave foránea de `vehiculo_id`: lo asegura el backend. |
| RF-18 | **Si** el tipo de lavado no existe o está inactivo, **entonces el sistema debe** responder con un error claro («El tipo de lavado no existe o no está disponible») y no crear nada. | 🟡 | La base lo impide con el trigger (`El tipo de lavado no existe o no está activo`); el backend se anticipa con un mensaje propio. |
| RF-19 | **Si** el cliente no tiene la identidad verificada, **entonces el sistema debe** responder 403 «Verifica tu identidad para solicitar un servicio». La verificación se lee de `clientes` (nunca de `user_metadata`). | ❌ | Pendiente de la HU05. |
| RF-20 | **Si** quien llama es conductor o administrador, **entonces el sistema debe** responder 403 «No tienes permiso para esta acción»; **si** no tiene rol, 403; **si** tiene políticas pendientes, 403 «Debes aceptar la nueva versión de nuestras políticas»; **si** no hay sesión válida, 401. | 🟡 | Guards globales ✅ (JWT, rol, políticas); falta aplicarlos a la ruta nueva y probarlos. |
| RF-21 | **Si** el cliente ya tiene 3 solicitudes activas, **entonces el sistema debe** rechazar la nueva con un mensaje claro («Ya tienes 3 solicitudes activas…») sin crear nada. | ❌ | Estados activos: D-7. |
| RF-22 | **Cuando** llegue una solicitud, **el sistema debe buscar primero si el identificador ya existe**. **Si** existe y es del **mismo cliente**, **entonces debe** devolver ese mismo servicio con 200, **sin aplicar ninguna otra validación** (límite de activas, plazo, horario, vehículo ni tipo), sin crear otro y sin duplicar el historial: el reintento de la tercera solicitud o uno tardío no debe fallar. **Si** existe y es de **otro cliente**, **entonces debe** responder un error genérico sin revelar que existe. **Solo si no existe** aplica el resto de las reglas y crea el servicio (201). | ❌ | `servicios_pkey` garantiza unicidad (D-6). |
| RF-23 | **El sistema debe** crear el servicio **solo desde el backend con la llave de servicio**; **un cliente con su token no debe** poder insertar, actualizar ni borrar filas de `servicios` por la API de Supabase, y solo debe ver las suyas. | 🟡 | Hoy no existe política INSERT/UPDATE/DELETE para clientes y sí `cliente_ve_sus_servicios` ✅; falta demostrarlo en `test:rls`. |
| RF-24 | **El sistema debe** dejar la ruta preparada para la HU28: que se pueda agregar `@RequiereAceptacion('servicio')` (backend) y la casilla de aceptación (app) **sin rediseñar** el endpoint ni la pantalla. La HU06 **no** exige ni pide esa aceptación. | ❌ | Contrato de HU28 en `specs/HU32-politicas/README.md`. |
| RF-25 | **Si** ocurre un error inesperado al crear, **entonces el sistema debe** responder 500 con un mensaje fijo en español, sin detalles de la base. | ❌ | Filtro global ✅. |

### 1.4 Doble envío y fallas

| ID | Requisito | Estado | Base |
|---|---|---|---|
| RF-26 | **Mientras** se envía la confirmación, **el sistema debe** deshabilitar el botón «Confirmar solicitud» y mostrar un indicador, de modo que un doble toque no envíe dos solicitudes. | ❌ | |
| RF-27 | **El sistema debe** generar el identificador de la solicitud (UUID) **una vez por intento de confirmación** y reutilizarlo en cada reintento cuyo resultado sea incierto (sin respuesta, tiempo agotado o error 5xx), de modo que repetir el envío devuelva el mismo servicio. Se genera uno nuevo cuando cambia **cualquier dato de la solicitud** (dirección, indicaciones, coordenadas, fecha y hora) **o de la selección** (`tipoLavadoId`, `vehiculoId`) después de haberse generado, cuando empieza otra solicitud o cuando el servidor **rechaza** la solicitud (respuesta 4xx, que garantiza que no se creó nada). Si no cambió nada, se reutiliza en los reintentos de resultado incierto. Se decide con una huella de los campos que viajan al backend. | ❌ | D-6. |
| RF-28 | **Si** falla la red al confirmar (sin conexión, tiempo agotado, error del servidor), **entonces el sistema debe** mostrar un mensaje en español y un botón «Reintentar» **sin perder** lo que la persona escribió ni la selección. | ❌ | `mensajeDeError` ya traduce errores de red (HU01). |
| RF-29 | **Si** el servidor rechaza la hora (RF-15), **entonces el sistema debe** volver al paso de fecha y hora con el mensaje y los demás datos intactos. | ❌ | |
| RF-30 | **Si** el servidor responde 401 (sesión vencida), **entonces el sistema debe** llevar al inicio de sesión como en el resto de la app. | ✅ | Interceptor del cliente HTTP (HU01). |
| RF-31 | **Cuando** se intente eliminar un vehículo que tiene servicios asociados, `DELETE /vehiculos/:id` (HU03) **debe** responder 409 «Este vehículo tiene servicios asociados y no se puede eliminar». El caso se detecta por el **código de Postgres `23503`** (violación de llave foránea), no por el texto del error. Cambio mínimo en el repositorio de vehículos, con prueba, en un commit propio. | ❌ | Consecuencia de la llave foránea `servicios_vehiculo_id_fkey` (P-13, aprobada). Si la base no entrega ese código por `supabase-js`, se informa qué devuelve antes de implementarlo. |

## 2. Criterios de aceptación (Dado / Cuando / Entonces)

**CA-01 · Dirección e instrucciones (RF-01, RF-02)**
- *Dado* el paso de dirección, *cuando* el cliente deja la dirección vacía o con menos de 5 caracteres, *entonces* ve «La dirección debe tener entre 5 y 200 caracteres» o «La dirección es obligatoria» y «Continuar» está deshabilitado.
- *Dado* un texto de 501 caracteres en las instrucciones, *entonces* el contador lo marca y no deja continuar; con 0 caracteres (vacío) sí deja continuar y la solicitud se crea sin instrucciones.
- *Dado* una instrucción de «Llaves en portería, torre 2, apto 502», *cuando* se crea el servicio, *entonces* queda guardada sin cambios.

**CA-02 · Coordenadas (RF-03, RF-04)**
- *Dado* un cliente que pulsa «Usar mi ubicación actual» y concede el permiso, *entonces* se toma una sola lectura, se muestra el aviso de confirmación y se habilita continuar; la app no vuelve a leer la ubicación.
- *Dado* que niega el permiso, *entonces* ve un mensaje claro y la opción de reintentar, y no puede crear la solicitud.
- *Dado* un GPS apagado o una lectura que no responde, *entonces* ve un mensaje y puede reintentar.

**CA-03 · Fecha y hora (RF-05, RF-06, RF-15)**
- *Dado* las 14:10 de un martes, *cuando* abre el selector, *entonces* la primera franja de hoy es 16:30 (plazo de 2 h) y no aparecen domingos ni horas fuera de 7:00 a 17:00.
- *Dado* un día a 15 días, *entonces* no se puede elegir.
- *Dado* que la API recibe una hora que no cumple el plazo, el horario o el horizonte, *entonces* responde 400 «La hora elegida ya no está disponible. Elige otra».
- *Dado* un celular con otra zona horaria, *entonces* la hora mostrada y la enviada siguen siendo la de Colombia.

**CA-04 · Resumen (RF-07, RF-08)**
- *Dado* los datos completos, *entonces* el resumen muestra tipo, precio (`$ 45.000`), vehículo, dirección, fecha y hora local, instrucciones y la nota de entrega en la misma dirección.
- *Dado* que el catálogo cambió el precio de `$ 45.000` a `$ 50.000` mientras tanto, *entonces* al entrar al resumen se avisa del cambio y se muestra `$ 50.000`.
- *Dado* un precio inválido en la respuesta, *entonces* se ve «Precio no disponible», no se puede confirmar y nunca aparece «NaN».

**CA-05 · Creación (RF-09, RF-10, RF-11)**
- *Dado* un cliente con identidad verificada y datos válidos, *cuando* confirma, *entonces* se crea un servicio con estado `solicitado`, sin conductor ni lavadero, con el precio del catálogo, con entrega igual a recogida y con un registro `solicitado` en el historial.
- *Entonces* ve «Solicitud creada» con el resumen del servidor, el aviso de que aún no hay conductor y «Volver al inicio»; al volver, la selección de la HU05 y los datos escritos se descartaron.

**CA-06 · Sin precio del cliente (RF-16)**
- *Dado* un cuerpo con `precio: 1`, *entonces* la API responde 400 `El campo "precio" no está permitido` y no crea nada.
- *Dado* un servicio creado por el backend (que no envía precio), *entonces* queda con el precio de `tipos_lavado` (verificado con una consulta de solo lectura).

**CA-07 · Vehículo y tipo (RF-17, RF-18)**
- *Dado* el `vehiculoId` de otro cliente o inexistente, *entonces* se responde el mismo error claro y no se crea nada.
- *Dado* un tipo inactivo o inexistente, *entonces* se responde «El tipo de lavado no existe o no está disponible» y no se crea nada.

**CA-08 · Identidad, rol y sesión (RF-19, RF-20, RF-30)**
- *Dado* un cliente sin identidad verificada, *entonces* 403 «Verifica tu identidad para solicitar un servicio».
- *Dado* un conductor o un administrador, *entonces* 403 «No tienes permiso para esta acción»; *dado* un cliente con políticas pendientes, 403 «Debes aceptar la nueva versión de nuestras políticas»; *dado* sin token, 401 y la app lleva al inicio de sesión.

**CA-09 · Límite de solicitudes activas (RF-21)**
- *Dado* un cliente con 3 servicios en estados distintos de `servicio_finalizado` y `cancelado`, *cuando* intenta crear otro, *entonces* se rechaza con un mensaje claro; con 2 activas sí puede crear.

**CA-10 · Doble envío e idempotencia (RF-22, RF-26, RF-27)**
- *Dado* un doble toque en «Confirmar solicitud», *entonces* el botón queda deshabilitado tras el primero y se crea un solo servicio.
- *Dado* un reenvío con el mismo identificador y el mismo cliente, *entonces* la API devuelve el mismo servicio con **200** y el historial no se duplica.
- *Dado* un cliente que ya tiene 3 solicitudes activas y reenvía el identificador de la tercera (ya creada), *entonces* recibe **200** con ese servicio, no el error de límite; igual con un reintento tardío cuya hora ya venció el plazo o salió del horario.
- *Dado* un identificador que no existe y un cliente con 3 solicitudes activas, *entonces* se aplica el límite y recibe 409 (solo si no existe se aplica el resto de las reglas).
- *Dado* el mismo identificador de otro cliente, *entonces* se responde un error genérico y no se revela que existe.

**CA-11 · Fallas de red (RF-28, RF-29)**
- *Dado* un cliente sin conexión al confirmar, *entonces* ve un mensaje y «Reintentar»; al reintentar usa el mismo identificador y conserva todo lo escrito y la selección.
- *Dado* que el servidor rechazó la hora, *entonces* vuelve al paso de fecha y hora con el mensaje y los demás datos intactos.

**CA-12 · Sin selección y continuar de la HU05 (RF-12, RF-13)**
- *Dado* que se abre el paso de dirección sin selección de la HU05, *entonces* se lleva a `reservar-lavado`.
- *Dado* una selección completa, *cuando* pulsa «Continuar», *entonces* pasa al paso de dirección (ya no ve «próximamente»).

**CA-13 · Solo backend y RLS (RF-23)**
- *Dado* un cliente con su token, *cuando* intenta insertar en `servicios` por la API de Supabase, *entonces* la base lo rechaza; *cuando* intenta actualizar o borrar sus servicios, *entonces* no se afecta ninguna fila; *cuando* lee, *entonces* solo ve los suyos.
- *Dado* un INSERT desde el backend que omite `precio` o manda uno distinto, *entonces* el servicio queda con el precio del catálogo.

**CA-14 · Gancho de la HU28 (RF-24)**
- *Dado* el código de la HU06, *entonces* agregar `@RequiereAceptacion('servicio')` al endpoint y una casilla en el paso de confirmación no exige cambiar su contrato ni la estructura de pantallas (se documenta en el README).

## 3. Contrato de la solicitud (resumen; el detalle va en `design.md`)

El cliente envía **solo**: identificador de la solicitud (UUID), `tipoLavadoId`, `vehiculoId`, dirección, latitud, longitud, fecha y hora de recogida (instante UTC) e instrucciones de acceso (opcional). **No** envía precio, monto, descuento, estado, cliente, conductor, lavadero ni dirección de entrega: los fija el backend o la base.

El backend responde con el servicio creado (identificador, estado, tipo y precio guardados, vehículo, dirección, coordenadas, fecha y hora, instrucciones, `creadoAt`) sin datos de otras personas.

## 4. Requisitos no funcionales

| ID | Requisito |
|---|---|
| RNF-01 | **Seguridad:** el servicio se crea solo desde el backend con la llave de servicio, que no sale del backend; ninguna política INSERT, UPDATE ni DELETE para clientes en `servicios`; las reglas (identidad verificada, vehículo propio, tipo activo, plazo, límite de activas) se aplican en el backend; un cliente solo ve sus servicios (RLS). Se demuestra en `npm run test:rls`. |
| RNF-02 | **Privacidad:** la dirección, las coordenadas y las instrucciones son datos personales: **no van a los registros del servidor** (ni en logs ni en mensajes de error; los registros solo llevan identificadores); el aviso de ubicación explica el uso; la ubicación se lee solo una vez, en primer plano y por acción de la persona; **ninguno de estos datos se guarda en el almacenamiento del teléfono** (viven en memoria mientras se arma la solicitud y se descartan al terminar o al cerrar sesión). |
| RNF-03 | **Integridad:** el precio y el estado no los decide el cliente; la entrega copia la recogida; el reintento nunca duplica servicios ni historial. |
| RNF-04 | **Idioma:** todo mensaje visible y todo error de la API en español. |
| RNF-05 | **Compatibilidad:** solo librerías compatibles con Expo Go; nada que requiera llaves de pago ni servicios de terceros de mapas o geocodificación (no declarados en `legal/`). |
| RNF-06 | **Interfaz** (acordada en la HU05): tipografía de `tipografia` (`core/ui/tema.ts`); encabezado `FondoLavado` con safe area, barra fija y flecha de volver; ningún texto que se salga de su casilla (probado en ~320 dp); ningún valor «NaN» ni «undefined» (un dato inválido muestra un mensaje y no deja continuar); sin mostrar el rol al cliente. Home y `FondoLavado` son compartidos: cambios mínimos. |
| RNF-07 | **Rendimiento:** crear la solicitud responde en menos de 3 s en red móvil normal; la app muestra un indicador mientras tanto. |
| RNF-08 | **Calidad:** pruebas unitarias y e2e del backend (incluido el 400 por campos extra y el 403 sin identidad verificada), ampliación de `npm run test:rls`, pruebas de las funciones puras de la app y lista de pruebas manuales en Expo Go; lint sin advertencias nuevas respecto a la HU05 (backend: 3 advertencias y 1 fallo e2e previo del 429; app: 3 errores y 7 advertencias previos de HU03/OCR). |
| RNF-09 | **Configurabilidad:** plazo mínimo, horario, horizonte, límite de activas y límites de texto son constantes de un solo lugar, marcadas como **provisionales pendientes de Credilondon**. |

## 5. Decisiones para el diseño (respuestas del equipo, 2026-10-04)

Las preguntas abiertas de la primera versión quedaron resueltas así (se desarrollan en `design.md`):

1. **Reglas de horario y plazo:** el **backend es la única fuente** y las expone en un `GET`, junto con la **hora actual del servidor (UTC)**, para que la app calcule las franjas sin depender del reloj del celular. Las constantes viven en **un solo archivo** marcado «provisional, pendiente de Credilondon».
2. **Llave foránea de `vehiculo_id`:** `servicios_vehiculo_id_fkey` → `vehiculos(id)` con **`NO ACTION`**, SQL completo e idempotente en `design.md`, **sin ejecutar** (puerta de aprobación). Verificado: `vehiculos.id` es llave primaria y `servicios` tiene 0 filas.
3. **Ruta y códigos:** `POST /servicios`; **201** al crear; **200** en el reintento idempotente; vehículo ajeno e inexistente con **la misma respuesta**; **409** para el límite de activas.
4. **App:** **varias rutas con un estado compartido en memoria**. **No se persiste nada en disco** (la dirección y las coordenadas son datos personales).
5. **P-13 (aprobada):** RF-31 (409 al eliminar un vehículo con servicios, detectado por el código `23503`).
6. **Para el README de la HU06:** (a) para la **HU33**: borrar un cliente elimina sus vehículos en cascada (`vehiculos_cliente_id_fkey ON DELETE CASCADE`), pero `servicios` no tiene cascada hacia clientes ni hacia vehículos, así que la eliminación de cuenta con servicios fallará hasta decidir qué pasa con ese historial; (b) el riesgo de `conductor_ve_asignados_y_disponibles`; (c) `cambiado_por` nulo en el primer registro del historial; (d) el contrato para la HU28.
7. **Permiso de ubicación:** al instalar `expo-location`, la configuración de la app (`app.json`) lleva el texto del permiso en español, explicando que se usa una sola vez para el punto de recogida.

## 6. Ampliación: consultar, editar y cancelar solicitudes (pedida el 2026-10-05)

Historia ampliada: «Como cliente quiero crear, consultar, editar y cancelar mis solicitudes de reserva de lavado (dirección, fecha/hora e instrucciones de acceso), para tener control total de mi agenda de servicios y coordinar la recogida sin contratiempos». Crear ya está hecho (RF-01 a RF-31); aquí solo lo nuevo.

### 6.1 Decisiones (respuestas del equipo, 2026-10-05)

| ID | Decisión | Origen |
|---|---|---|
| D-12 | La HU06 pasa a incluir **consultar, editar y cancelar**. La HU29 conserva solo el **cobro** de la tarifa de desplazamiento y la política. | Equipo |
| D-13 | **Editar solo en estado `solicitado`.** Con cualquier otro estado la edición se rechaza. | Equipo |
| D-14 | **Cancelar con menos de 2 h:** el botón solo muestra una alerta y **no cancela**. No se cobra nada en esta HU. | Equipo |
| D-16 | **Editar exige además 2 horas o más (inclusive) hasta la hora de recogida ACTUAL**, para que no se pueda eludir la regla de cancelación moviendo la hora y cancelando después. La hora nueva cumple las reglas de creación. | Equipo (2026-10-05) |
| D-17 | **Solicitud vencida:** si la hora de recogida ya pasó y el servicio sigue en `solicitado`, el cliente puede cancelarlo sin cobro (nunca hubo servicio) y así no queda atrapado en el límite de 3 activas. **Pendiente de confirmación de Credilondon.** | Equipo (2026-10-05) |
| D-15 | **Servicios activos** = los 10 estados distintos de `servicio_finalizado` y `cancelado` (D-7). Los cancelados y finalizados van a un historial aparte. | Equipo |

### 6.2 Requisitos funcionales (EARS)

Estado de todos: ❌ falta (nada de esto existe aún).

| ID | Requisito |
|---|---|
| RF-32 | **El sistema debe** ofrecer la sección «Mis servicios» con dos pestañas: «Activos» e «Historial» (cancelados y finalizados), accesible desde el inicio de la app. Muestra un estado vacío con texto claro si no hay servicios, un indicador de carga y, si falla la red, un mensaje con «Reintentar». **Si** el historial trae 50 servicios (el tope), **entonces** muestra «Mostrando los últimos 50». |
| RF-33 | **El sistema debe** mostrar cada servicio como una **tarjeta de resumen** con: vehículo (placa, marca y línea), tipo de lavado, fecha y hora programada (hora de Colombia), dirección de recogida y estado actual con su nombre en español. Los **activos** se ordenan por hora de recogida, del más próximo al más lejano. El **historial** se ordena del más reciente al más antiguo (por hora de recogida descendente; a igualdad, por creación descendente). |
| RF-34 | **Cuando** el cliente toque una tarjeta, **el sistema debe** abrir el **detalle** con los datos de la tarjeta más el precio, las instrucciones de acceso (si hay) y los botones «Editar reserva» y «Cancelar servicio» según las reglas siguientes. |
| RF-35 | **El sistema debe** ofrecer `GET /servicios` (lista del cliente de la sesión, con filtro activos/historial) y `GET /servicios/:id`. **Solo** devuelve servicios del propio cliente; uno ajeno o inexistente responde 404 con el mismo mensaje. Sin datos de otras personas, ni del conductor ni del lavadero. |
| RF-36 | **Cuando** el servicio esté en `solicitado` **y falten 2 horas o más (inclusive) para su hora de recogida actual** (D-16), **el sistema debe** mostrar «Editar reserva» y dejar modificar **dirección, fecha y hora e instrucciones de acceso** con las **mismas reglas y pantallas de la creación** (RF-01 a RF-06, RF-14, RF-15). El vehículo y el tipo de lavado **no** se editan (para cambiarlos se cancela y se crea otra). **Si** el estado es otro o faltan menos de 2 horas (o la hora ya pasó), **entonces no debe** mostrar el botón. |
| RF-37 | **Cuando** el cliente cambie la dirección, **el sistema debe** exigir de nuevo «Usar mi ubicación actual» para actualizar las coordenadas; no se guarda una dirección nueva con coordenadas viejas. Si solo cambia la hora o las instrucciones, las coordenadas se conservan. |
| RF-38 | **El sistema debe** ofrecer `PATCH /servicios/:id` con los campos editables (todos opcionales, al menos uno). **Debe** rechazar con 400 cualquier otro campo (por ejemplo `precio`, `estado`, `vehiculoId`, `tipoLavadoId`), con el mismo mensaje que RF-16. La entrega se mantiene **igual a la recogida** (D-4). |
| RF-39 | **El sistema debe** aplicar la edición de forma **atómica** solo si el servicio es del cliente, sigue en `solicitado` y su hora de recogida actual está a 2 horas o más del reloj del servidor. **Si** alguna condición dejó de cumplirse (otro estado, plazo vencido), **entonces debe** responder 409 «Este servicio ya no se puede editar» sin modificar nada, y la app debe refrescar el detalle. |
| RF-40 | **El sistema debe** aplicar a la **nueva** fecha y hora las mismas reglas que a la creación (plazo de 2 h desde ahora, horario, horizonte, franja exacta; RF-15) y responder 400 «La hora elegida ya no está disponible. Elige otra» si no se cumplen. El permiso de editar se evalúa con la hora **actual** (RF-36, RF-39). Editar no cuenta contra el límite de activas. |
| RF-41 | **El sistema debe** mostrar «Cancelar servicio» de forma visible en el detalle mientras el servicio esté activo. **Cuando** falten **2 horas o más** para la hora de recogida y el estado sea `solicitado`, **entonces**, tras una confirmación («¿Seguro que quieres cancelar?»), **debe** cancelar de inmediato: estado `cancelado`, `cancelado_at` y `cancelado_por` (el usuario de la sesión), un registro en `historial_estados`, y el servicio pasa al historial. |
| RF-42 | **Cuando** falten **menos de 2 horas** para la hora de recogida **y esa hora aún no haya pasado**, **el botón debe** mostrar la alerta «No es posible cancelar sin penalización o cargo según la política del servicio» y **no cancelar**. El backend aplica la misma regla con su propio reloj y responde 409 con ese mensaje; la app no es la única barrera. |
| RF-43 | **El sistema debe** ofrecer `POST /servicios/:id/cancelar` (sin cuerpo). **Si** el servicio ya está cancelado y es del mismo cliente, **entonces debe** responder 200 con el mismo servicio (reintento seguro, sin duplicar el historial). **Si** está en otro estado distinto de `solicitado`, **entonces debe** responder 409 «Este servicio ya no se puede cancelar desde la app». |
| RF-44 | **Mientras** se envía la edición o la cancelación, **el sistema debe** deshabilitar el botón y mostrar un indicador; **si** falla la red, **debe** mostrar el mensaje y «Reintentar» sin perder lo escrito. |
| RF-45 | **El sistema debe** cumplir en editar y cancelar los controles de acceso de crear (RF-20, RF-23, RF-25): 401 sin sesión; 403 para conductor, administrador, sin rol y con políticas pendientes; escritura solo con la llave de servicio. **Editar exige identidad verificada** (RF-19, 403 «Verifica tu identidad para solicitar un servicio»). **Cancelar NO la exige** (basta el perfil de cliente): una persona siempre debe poder cancelar lo suyo. Las rutas de lectura (RF-35) piden sesión de cliente, pero no identidad verificada. |
| RF-47 | **Cuando** la hora de recogida **ya pasó** y el servicio sigue en `solicitado` (sin conductor), **el sistema debe** permitir cancelarlo, tras la misma confirmación, sin alerta de cargo y sin cobro (nunca hubo servicio). La alerta de RF-42 cubre solo el intervalo entre ahora y 2 h antes de la recogida. Supuesto **pendiente de confirmación de Credilondon** (D-17). |
| RF-48 | **El sistema debe** devolver, en el detalle y en cada elemento de la lista, qué acciones están permitidas, **calculado con el reloj del servidor**: `acciones: { puedeEditar, motivoNoEditar, puedeCancelar, motivoNoCancelar }` (el motivo es un texto en español, o nulo si se permite). La app **no decide con el reloj del celular**: muestra o esconde los botones y la alerta con lo que llega. |
| RF-49 | **El sistema debe** definir la regla de editar y la de cancelar **cada una en una sola función pura del backend** (reloj inyectado), usada por la lista, el detalle y las rutas `PATCH` y `cancelar`, de modo que la HU29 cambie la de cancelar (cobro de la tarifa en lugar de bloqueo) sin tocar las pantallas. |
| RF-46 | **El sistema debe** guardar una edición sin tocar `precio`, `estado` ni `created_at`; y **cuando** una cancelación libere un cupo, la nueva solicitud ya puede crearse (el límite de RF-21 no cuenta cancelados). |

### 6.3 Criterios de aceptación

- *Dado* un servicio `solicitado` con recogida en más de 2 h, *cuando* el cliente pulsa «Cancelar servicio» y confirma, *entonces* queda `cancelado`, desaparece de «Activos», aparece en «Historial» y se registra el cambio de estado.
- *Dado* un servicio con recogida en menos de 2 h, *cuando* pulsa «Cancelar servicio», *entonces* ve la alerta y el estado no cambia; si se llama a la API directamente, responde 409.
- *Dado* un servicio con recogida exactamente en 2 h, *cuando* cancela, *entonces* se permite (la política dice «2 horas o más»).
- *Dado* un servicio `solicitado` cuya hora de recogida ya pasó, *cuando* el cliente cancela y confirma, *entonces* queda `cancelado` sin alerta de cargo y libera el cupo; no se puede editar.
- *Dado* un servicio `solicitado` con recogida en menos de 2 h, *cuando* se intenta editar, *entonces* no hay botón y la API responde 409 «Este servicio ya no se puede editar»; con recogida en exactamente 2 h sí se edita, y la nueva hora debe cumplir las reglas de creación.
- *Dado* el detalle o la lista, *entonces* cada servicio trae `acciones` calculadas con la hora del servidor, aunque el reloj del celular esté adelantado o atrasado.
- *Dado* el historial, *entonces* aparece del más reciente al más antiguo.
- *Dado* un servicio en `conductor_asignado` (u otro estado), *cuando* se intenta editarlo, *entonces* no hay botón y la API responde 409; ninguna fila cambia.
- *Dado* un cliente que edita la dirección, *cuando* no vuelve a pedir la ubicación, *entonces* no puede guardar.
- *Dado* un cliente que reintenta una cancelación ya aplicada, *entonces* recibe 200 y el historial no se duplica.
- *Dado* un cliente sin identidad verificada, *cuando* cancela un servicio suyo, *entonces* se permite; *cuando* intenta editarlo, *entonces* 403.
- *Dado* un servicio de otro cliente, *cuando* se consulta, edita o cancela, *entonces* 404 igual al de un identificador inexistente.
- *Dado* un cliente con 3 activas, *cuando* cancela una, *entonces* ya puede crear otra.

### 6.4 Supuestos que necesitan confirmación

1. **Cancelar solo en `solicitado`.** La política legal permite cancelar hasta que el conductor recoge el vehículo, pero hoy no hay conductor (HU08). Con otro estado la API responde 409 hasta que la HU29 lo defina.
2. **Límite de 2 h incluyente:** con 2 h exactas se cancela (política: «2 horas o más»); el texto nuevo decía «más de 2 horas».
3. **Editar exige 2 h o más (inclusive) hasta la hora de recogida actual** además del estado `solicitado` (decisión del equipo, D-16); la hora nueva cumple las reglas de creación.
4. **Vehículo y tipo de lavado no se editan.** El texto nuevo solo menciona dirección, fecha/hora e instrucciones.
5. **Conflicto con la política legal:** `legal/politica-servicio-cancelacion.md` dice que con menos de 2 h y **sin conductor asignado** no hay cobro. D-14 la contradice mientras no haya conductor. Evidencia: la función `cancelar_servicio` de la base ya marca `cobro_desplazamiento` **solo si hay conductor y faltan menos de 2 h**, igual que la política; D-14 es más estricto que la base y que el texto legal. Hay que avisar a Credilondon y al responsable legal antes de producción; no se modifica el texto legal aquí.
6. **No se notifica al conductor** de cambios o cancelaciones: en `solicitado` no hay conductor asignado.
7. **Entrada a «Mis servicios»:** un acceso desde el inicio; la HU09 (seguimiento) la usará de base.
8. **Solicitud vencida cancelable sin cobro** (RF-47, D-17): pendiente de confirmación de Credilondon.
9. **Riesgo (para el README y la HU29):** `cancelar_servicio` tiene `EXECUTE` para `authenticated`: un cliente con su token puede cancelar su servicio directo por la API de Supabase y **saltarse el bloqueo de 2 h**. La función permite cancelar en `solicitado`, `conductor_asignado` y `en_camino_recogida`. No se cambia ni se revoca ahora; la HU29 debe decidir si revoca el permiso a `authenticated` o si reutiliza la función. **RF-42 vale para la ruta del backend, no para la base.**
10. **Políticas pendientes (decidido 2026-10-05):** `POST /servicios/:id/cancelar` **no** se exime: el guard global de políticas lo bloquea con 403 «Debes aceptar la nueva versión de nuestras políticas», igual que editar. **No se usa `@PermitePoliticasPendientes()` en ninguna ruta de servicios.** Es la regla global de la HU32 y la app ya lleva a la pantalla de aceptación antes de cualquier acción. Límite conocido para el README: quien tenga políticas pendientes debe aceptarlas antes de cancelar o editar.
