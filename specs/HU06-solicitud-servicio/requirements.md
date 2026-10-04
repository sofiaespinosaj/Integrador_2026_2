# HU06 — Solicitud del servicio (dirección, hora e instrucciones) · Requisitos

- **Historia:** Como cliente, quiero ingresar dirección, hora e instrucciones de acceso para coordinar la recogida sin contratiempos.
- **Prioridad:** Must Have (backlog). **Criterios del backlog:** campo amplio para indicaciones de acceso (ej. «llaves en portería»); selección de fecha y hora. IA: N/A.
- **Estado:** Borrador para aprobación (Fase 1 SDD), 2026-10-04.
- **Rama:** `feature/HU06-solicitud-servicio` (desde `feature/HU05-tipo-lavado` @ `6fb4762`). **Se une a `develop` después de la HU05.**
- **Insumos:** [diagnostico.md](diagnostico.md) (hallazgos verificados de la base), `specs/HU05-tipo-lavado/` (contrato de la selección), `specs/HU32-politicas/README.md` (contrato de HU28) y `legal/`.
- **Alcance:** pedir dirección, fecha y hora e instrucciones; mostrar un resumen de confirmación; **crear el servicio en estado `solicitado`** a partir de la selección de la HU05.
- **Fuera de alcance (no se implementa):** política de servicio y su aceptación previa (HU28), cancelación y tarifa de desplazamiento (HU29), lavadero (HU07), conductor (HU08), pagos, chat, seguimiento GPS, reporte de estado inicial (HU15), eliminación de cuenta (HU33), entrega en otra dirección, lista «Mis servicios».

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
| RF-15 | **El sistema debe** validar en el backend que la hora de recogida cumpla el plazo mínimo, el horario de atención y el horizonte; **si** no, **entonces debe** responder 400 con un mensaje claro («La hora elegida ya no está disponible. Elige otra»). | ❌ | |
| RF-16 | **El sistema no debe** aceptar precio, monto ni descuento del cliente; **si** el cuerpo trae un campo no permitido (por ejemplo `precio`), **entonces debe** responder 400 con `El campo "precio" no está permitido`. Aunque llegara un precio, el servicio queda con el del catálogo. | 🟡 | `ValidationPipe` global con `whitelist` + `forbidNonWhitelisted` ✅ y trigger ✅; falta el endpoint y la prueba (la HU05 la dejó pendiente). |
| RF-17 | **Si** el vehículo no existe o **no es del cliente**, **entonces el sistema debe** responder con un error claro en español sin revelar si pertenece a otra persona, y no crear nada. | ❌ | La base no tiene llave foránea de `vehiculo_id`: lo asegura el backend. |
| RF-18 | **Si** el tipo de lavado no existe o está inactivo, **entonces el sistema debe** responder con un error claro («El tipo de lavado no existe o no está disponible») y no crear nada. | 🟡 | La base lo impide con el trigger (`El tipo de lavado no existe o no está activo`); el backend se anticipa con un mensaje propio. |
| RF-19 | **Si** el cliente no tiene la identidad verificada, **entonces el sistema debe** responder 403 «Verifica tu identidad para solicitar un servicio». La verificación se lee de `clientes` (nunca de `user_metadata`). | ❌ | Pendiente de la HU05. |
| RF-20 | **Si** quien llama es conductor o administrador, **entonces el sistema debe** responder 403 «No tienes permiso para esta acción»; **si** no tiene rol, 403; **si** tiene políticas pendientes, 403 «Debes aceptar la nueva versión de nuestras políticas»; **si** no hay sesión válida, 401. | 🟡 | Guards globales ✅ (JWT, rol, políticas); falta aplicarlos a la ruta nueva y probarlos. |
| RF-21 | **Si** el cliente ya tiene 3 solicitudes activas, **entonces el sistema debe** rechazar la nueva con un mensaje claro («Ya tienes 3 solicitudes activas…») sin crear nada. | ❌ | Estados activos: D-7. |
| RF-22 | **Cuando** se envíe la misma solicitud más de una vez (mismo identificador), **el sistema debe** devolver el **mismo servicio** si es del mismo cliente, sin crear otro ni duplicar el historial; **si** el identificador pertenece a otro cliente, **entonces debe** responder un error genérico sin revelar que existe. | ❌ | `servicios_pkey` garantiza unicidad (D-6). |
| RF-23 | **El sistema debe** crear el servicio **solo desde el backend con la llave de servicio**; **un cliente con su token no debe** poder insertar, actualizar ni borrar filas de `servicios` por la API de Supabase, y solo debe ver las suyas. | 🟡 | Hoy no existe política INSERT/UPDATE/DELETE para clientes y sí `cliente_ve_sus_servicios` ✅; falta demostrarlo en `test:rls`. |
| RF-24 | **El sistema debe** dejar la ruta preparada para la HU28: que se pueda agregar `@RequiereAceptacion('servicio')` (backend) y la casilla de aceptación (app) **sin rediseñar** el endpoint ni la pantalla. La HU06 **no** exige ni pide esa aceptación. | ❌ | Contrato de HU28 en `specs/HU32-politicas/README.md`. |
| RF-25 | **Si** ocurre un error inesperado al crear, **entonces el sistema debe** responder 500 con un mensaje fijo en español, sin detalles de la base. | ❌ | Filtro global ✅. |

### 1.4 Doble envío y fallas

| ID | Requisito | Estado | Base |
|---|---|---|---|
| RF-26 | **Mientras** se envía la confirmación, **el sistema debe** deshabilitar el botón «Confirmar solicitud» y mostrar un indicador, de modo que un doble toque no envíe dos solicitudes. | ❌ | |
| RF-27 | **El sistema debe** generar el identificador de la solicitud (UUID) **una vez por intento de confirmación** y reutilizarlo en cada reintento, de modo que repetir el envío (por ejemplo, tras perder la respuesta) devuelva el mismo servicio. Se genera uno nuevo solo cuando la persona cambia los datos o empieza otra solicitud. | ❌ | D-6. |
| RF-28 | **Si** falla la red al confirmar (sin conexión, tiempo agotado, error del servidor), **entonces el sistema debe** mostrar un mensaje en español y un botón «Reintentar» **sin perder** lo que la persona escribió ni la selección. | ❌ | `mensajeDeError` ya traduce errores de red (HU01). |
| RF-29 | **Si** el servidor rechaza la hora (RF-15), **entonces el sistema debe** volver al paso de fecha y hora con el mensaje y los demás datos intactos. | ❌ | |
| RF-30 | **Si** el servidor responde 401 (sesión vencida), **entonces el sistema debe** llevar al inicio de sesión como en el resto de la app. | ✅ | Interceptor del cliente HTTP (HU01). |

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
- *Dado* un reenvío con el mismo identificador y el mismo cliente, *entonces* la API devuelve el mismo servicio y el historial no se duplica.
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
| RNF-02 | **Privacidad:** la dirección, las coordenadas y las instrucciones son datos personales: **no van a los registros del servidor** (ni en logs ni en mensajes de error; los registros solo llevan identificadores); el aviso de ubicación explica el uso; la ubicación se lee solo una vez, en primer plano y por acción de la persona. |
| RNF-03 | **Integridad:** el precio y el estado no los decide el cliente; la entrega copia la recogida; el reintento nunca duplica servicios ni historial. |
| RNF-04 | **Idioma:** todo mensaje visible y todo error de la API en español. |
| RNF-05 | **Compatibilidad:** solo librerías compatibles con Expo Go; nada que requiera llaves de pago ni servicios de terceros de mapas o geocodificación (no declarados en `legal/`). |
| RNF-06 | **Interfaz** (acordada en la HU05): tipografía de `tipografia` (`core/ui/tema.ts`); encabezado `FondoLavado` con safe area, barra fija y flecha de volver; ningún texto que se salga de su casilla (probado en ~320 dp); ningún valor «NaN» ni «undefined» (un dato inválido muestra un mensaje y no deja continuar); sin mostrar el rol al cliente. Home y `FondoLavado` son compartidos: cambios mínimos. |
| RNF-07 | **Rendimiento:** crear la solicitud responde en menos de 3 s en red móvil normal; la app muestra un indicador mientras tanto. |
| RNF-08 | **Calidad:** pruebas unitarias y e2e del backend (incluido el 400 por campos extra y el 403 sin identidad verificada), ampliación de `npm run test:rls`, pruebas de las funciones puras de la app y lista de pruebas manuales en Expo Go; lint sin advertencias nuevas respecto a la HU05 (backend: 3 advertencias y 1 fallo e2e previo del 429; app: 3 errores y 7 advertencias previos de HU03/OCR). |
| RNF-09 | **Configurabilidad:** plazo mínimo, horario, horizonte, límite de activas y límites de texto son constantes de un solo lugar, marcadas como **provisionales pendientes de Credilondon**. |

## 5. Preguntas abiertas para el diseño

1. **Una sola fuente de las reglas de horario y plazo:** el backend es la autoridad, pero la app necesita las mismas reglas para ofrecer solo opciones válidas. ¿Se duplican como constantes con una prueba que las compare, o el backend las expone (por ejemplo, un `GET` de reglas)? Propondré una opción en el diseño.
2. **Migración de la llave foránea** `servicios_vehiculo_id_fkey` → `vehiculos(id)` (puerta de aprobación): verificado que `vehiculos.id` es llave primaria y que `servicios` tiene 0 filas (`diagnostico.md` §4.3). Acción de borrado propuesta: sin acción (`NO ACTION`), para conservar el historial.
3. **Ruta y códigos HTTP exactos** (ruta de creación; 201 para creado y qué código para el reintento idempotente; 404 o 400 para vehículo ajeno; 409 o 400 para el límite de activas): se definen en el diseño.
4. **Dónde vive el paso a paso en la app** (una pantalla con pasos o varias rutas) y qué se conserva si la app se cierra (propuesta: nada; todo en memoria).
5. **P-13 · Borrado de un vehículo con servicios (efecto de la llave foránea sobre HU03):** con la llave, `DELETE /vehiculos/:id` de HU03 falla en la base si el vehículo tiene servicios y hoy respondería un 500 genérico. Propuesta: que HU03 responda 409 «Este vehículo tiene servicios asociados y no se puede eliminar» (cambio pequeño en `eliminar` del repositorio y su prueba). Si se aprueba, se agrega como requisito **RF-31** de esta HU; si no, queda anotado como riesgo en el README. Detalle en `diagnostico.md` §4.3.
