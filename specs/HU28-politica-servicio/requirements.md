# HU28 — Política de servicio: aceptación previa a solicitar el lavado · Requisitos

- **Historia:** Como cliente, quiero leer y aceptar la política del servicio antes de solicitar el lavado, para conocer mis compromisos durante el proceso.
- **Prioridad:** Must Have. IA: N/A.
- **Criterios del backlog (v2):** la política se muestra **antes de confirmar la solicitud**; el botón «Solicitar servicio» permanece **deshabilitado hasta aceptarla** (casilla **no premarcada**); la política aclara que, después de solicitar, el cliente **debe verificar, corregir y aceptar el reporte de estado inicial** para que el conductor lleve el vehículo al lavadero; **incluye la política de cancelación** (HU29); se registra la **versión aceptada, la fecha y la hora**; **si la política cambia, se solicita de nuevo la aceptación**.
- **Estado:** Aprobado (Fase 1 SDD) el 2026-10-05, con ajustes: S-1, S-2, S-4, S-5, S-6 y S-7 confirmados; **S-3 cambia** (línea propia de cancelación, RF-26); la carrera de la versión se resuelve con la opción (b): `POST /aceptaciones` acepta un `version` opcional y responde 409 si no es la vigente (D-4, RF-03, RF-07, RF-28); los flujos que llaman sin `version` siguen igual (RF-27); y RF-12 exige una prueba de que los demás errores conservan su cuerpo.
- **Rama:** `feature/HU28-politica-servicio` (desde `develop` @ `3768440`).
- **Insumos:** [diagnostico.md](diagnostico.md) (hallazgos y resultado de la consulta a la base), `specs/HU06-solicitud-servicio/` (contrato para la HU28 y riesgos), `specs/HU32-politicas/` (infraestructura de aceptaciones) y `legal/politica-servicio-cancelacion.md` (v1.0, **no se modifica**).
- **Alcance:** exigir y registrar la aceptación de la política de servicio al **crear** una solicitud: casilla y enlace a la política en el resumen, puerta en el backend, y las pruebas que lo demuestran.
- **Fuera de alcance (no se implementa):** el comportamiento de cancelar con o sin cobro (HU29), el reporte de estado inicial y su aceptación (HU15), pagos, asignación de lavadero y conductor, cambios a los textos de `legal/`, la corrección de «cédula duplicada» y los mensajes de la HU05 (van en su propio mini-SDD), y mostrar la versión aceptada dentro de «Mis servicios».

Estado de cada requisito según el diagnóstico: ✅ ya implementado · 🟡 parcial · ❌ falta. **Solo 🟡 y ❌ generan tareas.**

## 0. Decisiones y supuestos de partida

### 0.1 Decisiones ya tomadas

| ID | Decisión | Origen |
|---|---|---|
| D-1 | **La puerta va solo en `POST /servicios` (crear).** Editar, consultar y cancelar **no** exigen aceptación: un cliente con un servicio debe poder cancelarlo aunque la política haya cambiado. | Equipo |
| D-2 | **La aceptación se valida en el backend**, no solo en la app. Sin aceptación vigente, `POST /servicios` responde **403 con un código** distinguible de otros 403 (por ejemplo, «identidad no verificada»). La app deshabilita el botón por comodidad, no por seguridad. | Equipo |
| D-3 | **Se reutiliza la HU32** (`aceptaciones_politica` con `tipo = 'servicio'`, el versionado de documentos y los endpoints existentes). **No se crea un mecanismo paralelo.** | Equipo; verificado: **no hace falta migración** |
| D-4 | **La app nunca decide cuál es la versión vigente:** la consulta al backend y, al aceptar, envía `{ tipo, version }` con **la versión que mostró** (cambio del 2026-10-05); **el servidor sigue decidiendo la vigente**: registra solo si coincide (si no, 409) y guarda la versión vigente, la fecha y la hora. El `version` es opcional: quien no lo envía (registro, biometría, conductor) se comporta como siempre. | Equipo (ajustado 2026-10-05) |
| D-5 | **El texto de la política sale del endpoint** `GET /legal/politica-servicio-cancelacion`, no copiado en la app. | Equipo |
| D-6 | **La re-aceptación por cambio de versión ocurre al solicitar**, no al iniciar sesión (los documentos generales sí, como definió la HU32). | Equipo |
| D-7 | **La idempotencia de la HU06 queda intacta** (UUID del servicio, huella, reglas de reintento). La interacción con la puerta se resuelve en RF-20. | Equipo |
| D-8 | **`legal/` no se modifica.** Lo que el texto diga o deje de decir (marcadores sin completar, tensión con la HU06) se reporta, no se cambia. | Equipo |
| D-9 | **No hace falta migración.** `tipo = 'servicio'` es válido en ambas tablas, la política RLS de `aceptaciones_politica` ya existe y el documento `servicio` v1.0 está activo (resultado de la consulta del diagnóstico). | Resultado de la consulta |

### 0.2 Supuestos (S-1, S-2, S-4, S-5, S-6 y S-7 confirmados el 2026-10-05; S-3 cambió)

| ID | Supuesto | Dónde se refleja |
|---|---|---|
| S-1 | **La casilla se exige solo por versión**, no en cada solicitud: si ya aceptó la versión vigente, el resumen muestra «Aceptaste la política de servicio v1.0 el {fecha legible, p. ej. 5 de octubre de 2026}» con un enlace para releerla y el botón queda habilitado. | RF-03, RF-04, RF-18 |
| S-2 | **No se obliga a abrir ni desplazar el texto** antes de marcar la casilla: basta con que el enlace sea visible junto a ella. | RF-01, RF-02 |
| S-3 | **Presentación (CAMBIÓ):** casilla con la etiqueta «Acepto la política de servicio y cancelación» y el enlace «Leer la política completa» al visor existente (que muestra el texto del endpoint) **y una línea propia, fija y siempre visible en el resumen** (también cuando ya aceptó): «Puedes cancelar sin cargo hasta 2 horas antes de la recogida.» Es **texto de la app, no del documento legal**; vive en una constante fácil de cambiar; la cambiará la HU29 y está **pendiente de Credilondon**. | RF-01, RF-26 |
| S-4 | **Evidencia:** no se agrega columna a `servicios`; la versión aceptada al solicitar se deduce de `aceptaciones_politica` (usuario, tipo, versión, fecha). | RF-17 |
| S-5 | **El botón pasa a decir «Solicitar servicio»** (hoy «Confirmar solicitud»), como el backlog. | RF-24 |
| S-6 | **`GET /aceptaciones/estado` agrega `aceptadoAt`** (compatible: un campo nuevo) para mostrar la fecha de S-1. | RF-18 |
| S-7 | **La política se publica tal cual está activa en la base**, con el aviso de borrador y sus marcadores sin completar: es un pendiente del equipo con Credilondon y el responsable legal, no de esta HU. | Nota en el README |

## 1. Requisitos funcionales (EARS)

### 1.1 Lo que ve y hace el cliente (app)

| ID | Requisito | Estado | Notas |
|---|---|---|---|
| RF-01 | **Cuando** el cliente llegue al resumen y **no** haya aceptado la versión vigente de la política de servicio, **el sistema debe** mostrar, antes del botón de solicitar, una casilla con la etiqueta «Acepto la política de servicio y cancelación» y un enlace visible «Leer la política completa» que abra el texto vigente (D-5). | ❌ | Marcado en `resumen.tsx` (comentario de la HU06). Reutiliza `Casilla` y el visor `app/legal/[doc].tsx`. |
| RF-02 | **El sistema debe** mostrar la casilla **sin marcar** al entrar y **mantener deshabilitado** el botón «Solicitar servicio» mientras no esté marcada. Una casilla marcada **no** se recuerda de una visita a otra del resumen si la versión cambió. | ❌ | `puedeConfirmar` es donde se suma su estado. |
| RF-03 | **Cuando** el cliente pulse «Solicitar servicio» con la casilla marcada y la versión vigente **no** estaba aceptada, **el sistema debe** registrar la aceptación enviando `POST /aceptaciones { tipo: 'servicio', version }` con **la versión que la app mostró** y, **solo si se registró**, enviar la solicitud. La aceptación se registra al solicitar, **no** al marcar la casilla. | ❌ | D-4 (ajustado): la app envía `{ tipo, version }`. |
| RF-04 | **Cuando** el cliente ya haya aceptado la versión vigente, **el sistema debe** mostrar «Aceptaste la política de servicio v{versión} el {fecha legible, p. ej. 5 de octubre de 2026}» con el enlace «Leer la política completa», sin casilla, y **dejar habilitado** el botón (sujeto a las demás condiciones de la HU06). | ❌ | S-1. |
| RF-05 | **Cuando** el cliente llegue al resumen (y al volver a él), **el sistema debe** consultar el estado de la aceptación (`GET /aceptaciones/estado?tipo=servicio`). **Si** la consulta falla, **entonces no debe** permitir solicitar y debe mostrar un mensaje claro con «Reintentar», sin tapar los datos del resumen. | ❌ | Lección de la HU06: un error de conexión no debe esconder los datos ya cargados. |
| RF-06 | **Cuando** el cliente toque «Leer la política completa», **el sistema debe** mostrar el texto vigente tomado del endpoint, con su versión. **Si** el texto no carga, **entonces debe** mostrar un mensaje y «Reintentar», y **no debe** permitir marcar la casilla para solicitar mientras no se conozca la versión vigente. | 🟡 | El visor ya existe y reintenta; falta amarrar la casilla al estado de la consulta (RF-05). |
| RF-07 | **El sistema debe** garantizar que la política que el cliente puede leer y la versión que se registra al aceptar son **la misma**: el servidor **solo** registra la aceptación si la versión enviada es la vigente. **Si** el servidor responde 409 (la versión mostrada ya no es la vigente), **entonces la app no debe** enviar la solicitud, debe volver a consultar la versión vigente, mostrarla, **desmarcar** la casilla, avisar y pedir aceptar de nuevo, conservando lo escrito. | ❌ | Opción (b) elegida: no queda ninguna aceptación de una versión que la persona no vio (RF-28). |
| RF-08 | **Cuando** el servidor rechace la solicitud con el código de política pendiente (RF-12), **el sistema debe** volver a consultar el estado y el texto, desmarcar la casilla, mostrar «La política de servicio se actualizó (versión X). Léela y acéptala para continuar» y **conservar** todo lo escrito en la solicitud y la selección. | ❌ | Cambio de versión entre abrir el resumen y confirmar. |
| RF-09 | **Si** falla la red al registrar la aceptación, **entonces el sistema debe** mostrar un mensaje en español y «Reintentar», **sin enviar la solicitud** y **sin perder** lo escrito en la solicitud ni el estado de la casilla. | ❌ | `mensajeDeError` ya traduce errores de red. |
| RF-24 | **El sistema debe** rotular el botón de confirmar «**Solicitar servicio**» (y «Reintentar» tras un fallo, como hoy). | ❌ | S-5. Hoy dice «Confirmar solicitud». |
| RF-25 | **Mientras** se registra la aceptación y se envía la solicitud, **el sistema debe** deshabilitar el botón y mostrar un indicador, de modo que un doble toque no registre dos veces ni envíe dos solicitudes. | 🟡 | La HU06 ya impide el doble envío; hay que cubrir también la aceptación. |

### 1.2 Reglas del backend (el cliente no puede saltárselas)

| ID | Requisito | Estado | Notas |
|---|---|---|---|
| RF-10 | **El sistema debe** exigir en `POST /servicios` que el cliente haya aceptado la **versión vigente** de la política de servicio (`@RequiereAceptacion('servicio')`). **Si** no la aceptó, **entonces debe** responder 403 y no crear nada, aunque la llamada no venga de la app. | ❌ | D-2. El guard corre **antes** del caso de uso. |
| RF-11 | **Cuando** el cliente haya aceptado la versión vigente, **el sistema debe** crear el servicio como hoy (201; 200 en el reintento idempotente), sin cambios en las demás reglas de la HU06. | ✅ | Ya funciona sin la puerta; hay que demostrar que con ella no cambia. |
| RF-12 | **El sistema debe** devolver, en ese 403, un cuerpo con el mensaje «Debes aceptar la política de servicio y cancelación» y un **código** (`POLITICA_SERVICIO_PENDIENTE`) que la app distinga de los demás 403. **Los demás errores no cambian de forma** (sin `code`): una **prueba** debe fijar que los errores existentes conservan **exactamente** el cuerpo `{ statusCode, message }` (sin campos extra). | ❌ | Hallazgo 1 del diagnóstico: hoy el filtro descarta cualquier campo salvo `message`. |
| RF-13 | **Cuando** la política cambie de versión, **el sistema debe** tratar como no vigente la aceptación de la versión anterior y exigir la nueva en la siguiente solicitud (RF-10), **sin** pedirla al iniciar sesión ni bloquear otras acciones. | 🟡 | `aceptoVigente` ya compara con la versión vigente; falta la ruta con la puerta y su prueba. |
| RF-14 | **El sistema no debe** exigir aceptación de la política de servicio en `GET /servicios`, `GET /servicios/:id`, `PATCH /servicios/:id`, `POST /servicios/:id/cancelar`, `GET /servicios/reglas`, `/catalogo` ni `/vehiculos`. | ✅ | Hoy ninguna la tiene; se agrega una prueba que lo fije. |
| RF-15 | **El sistema debe** conservar los controles de acceso de la HU06 en `POST /servicios`: 401 sin sesión; 403 para conductor, administrador o sin rol (con **su** mensaje de rol, no el de aceptación); 403 con políticas generales pendientes («Debes aceptar la nueva versión de nuestras políticas»); 403 por identidad no verificada. **No debe** confundirse ninguno de ellos con el de aceptación. | 🟡 | El orden de los guards es JWT → rol → políticas pendientes → aceptación; la identidad se evalúa después, en el caso de uso (diagnóstico, hallazgo 3). |
| RF-16 | **Si** el documento de la política no tiene versión vigente en la base, **entonces el sistema debe** rechazar la creación (403, como RF-10) y la app debe explicar que no se puede solicitar por ahora, sin ofrecer la casilla. | 🟡 | `aceptoVigente` ya devuelve falso sin versión vigente; `POST /aceptaciones` responde 404. Falta el manejo en la app. |
| RF-20 | **Cuando** el servidor rechace una solicitud con el código de política pendiente, **el sistema debe** **conservar el identificador de la solicitud** (no renovarlo), de modo que tras aceptar el reintento use el mismo `id`: si el primer envío sí se había creado, el backend devuelve el **mismo servicio** (200) y **no se duplica**. Los demás rechazos 4xx siguen renovando el `id`. | ❌ | Hallazgo 4 (riesgo de duplicado) y D-7. Cambia `debeReutilizarId`/`idTrasError` solo para este código. |

### 1.3 Registro de la aceptación

| ID | Requisito | Estado | Notas |
|---|---|---|---|
| RF-17 | **Cuando** el cliente acepte, **el sistema debe** registrar en `aceptaciones_politica`, con el token de ese cliente, el tipo `servicio`, la **versión vigente en ese momento** (la pone el servidor), y la **fecha y hora** de la aceptación. Aceptar dos veces la misma versión no duplica ni falla. | ✅ | HU32 (RF-31 y RF-33). La versión mostrada y la registrada coinciden por RF-07. |
| RF-18 | **El sistema debe** devolver en `GET /aceptaciones/estado` también la **fecha y hora de aceptación** (`aceptadoAt`) de la versión vigente (nulo si no la aceptó), sin cambiar los campos que ya devuelve. | ❌ | Hallazgo 2. Necesario para RF-04. |
| RF-19 | **El sistema debe** impedir que un cliente registre una aceptación a nombre de **otro usuario** o de una versión **inactiva**, y que **modifique o borre** una aceptación ya registrada. | 🟡 | RLS ya lo cumple por política (INSERT con `user_id = auth.uid()` y versión activa; sin UPDATE ni DELETE para usuarios); falta **demostrarlo** en `test:rls` (extensión, solo el archivo; la corrida la confirmas tú). |
| RF-21 | **El sistema no debe** modificar los servicios ya creados antes de la HU28 (sin aceptación registrada) ni exigirles nada: siguen visibles, editables y cancelables. | ✅ | Sin migración de datos. |

### 1.4 Contenido de la política

| ID | Requisito | Estado | Notas |
|---|---|---|---|
| RF-22 | **El sistema debe** mostrar al cliente la política **completa** vigente, que incluye el aviso del reporte de estado inicial obligatorio y la política de cancelación. | ✅ | El documento `servicio` v1.0 activo menciona ambos (resultado de la consulta). No se modifica `legal/`. |
| RF-23 | **El sistema debe** mostrar la versión de la política **tal como esté en la base**; los marcadores sin completar y el aviso de borrador son un pendiente del equipo con Credilondon y el responsable legal. | ✅ | S-7, D-8. |

### 1.5 Línea de cancelación y compatibilidad de `POST /aceptaciones`

| ID | Requisito | Estado | Notas |
|---|---|---|---|
| RF-26 | **El sistema debe** mostrar en el resumen, **siempre** (haya aceptado o no), la línea fija «**Puedes cancelar sin cargo hasta 2 horas antes de la recogida.**», definida en **una constante** de la app fácil de cambiar. Es texto de la app, no del documento legal; **no** promete nada para menos de 2 horas. | ❌ | S-3. Pendiente de Credilondon; la cambiará la HU29 (cobro de la tarifa en lugar de bloqueo). |
| RF-27 | **El sistema debe** seguir aceptando `POST /aceptaciones { tipo }` **sin** `version` con el mismo comportamiento de hoy (registra la versión vigente), de modo que los flujos que ya lo usan —**registro**, **autorización biométrica**, **re-aceptación de políticas** y **conductor**— sigan igual. Una **prueba** debe fijarlo (backend y app: sin `version`, el cuerpo es exactamente `{ tipo }`). | 🟡 | Compatibilidad de D-4. |
| RF-28 | **Cuando** `POST /aceptaciones` reciba un `version` que **no sea la vigente**, **el sistema debe** responder **409** con un mensaje en español y un código (`VERSION_NO_VIGENTE`), **sin registrar nada**. **Si** `version` coincide con la vigente, registra como siempre. Un `version` con formato inválido responde 400. | ❌ | Opción (b). El `version` es opcional (RF-27). |

## 2. Criterios de aceptación (Dado / Cuando / Entonces)

- *Dado* un cliente que **no** ha aceptado la versión vigente, *cuando* abre el resumen, *entonces* ve la casilla **sin marcar** con el enlace «Leer la política completa» y el botón «Solicitar servicio» **deshabilitado**.
- *Dado* ese cliente, *cuando* marca la casilla y pulsa «Solicitar servicio», *entonces* se registra la aceptación (versión vigente, fecha y hora) y después se crea el servicio; el botón nunca se habilitó antes de marcar.
- *Dado* un cliente que **ya aceptó** la versión vigente, *cuando* abre el resumen, *entonces* ve «Aceptaste la política de servicio v1.0 el {fecha legible, p. ej. 5 de octubre de 2026}», sin casilla, y el botón está habilitado.
- *Dado* un cliente que llama directo a `POST /servicios` **sin** haber aceptado la versión vigente, *entonces* recibe **403** con el mensaje «Debes aceptar la política de servicio y cancelación» y el código `POLITICA_SERVICIO_PENDIENTE`, y no se crea ningún servicio.
- *Dado* un cliente que **aceptó** la versión vigente, *cuando* llama a `POST /servicios`, *entonces* el servicio se crea (201) y un reintento idempotente devuelve el mismo servicio (200).
- *Dado* un cliente que aceptó la versión 1.0, *cuando* la política pasa a 1.1, *entonces* su siguiente `POST /servicios` responde 403 con el código, y tras aceptar la 1.1 se crea; **no** se le pide nada al iniciar sesión.
- *Dado* un cliente con el resumen abierto, *cuando* la política cambia de versión antes de que confirme, *entonces* al solicitar ve «La política de servicio se actualizó (versión X)…», la casilla vuelve a aparecer **sin marcar**, y **no pierde** lo escrito ni la selección.
- *Dado* un servicio cuyo primer envío se creó pero la respuesta se perdió, *cuando* la política cambia y el reintento recibe el 403 de aceptación, *entonces* tras aceptar el reintento **usa el mismo `id`** y devuelve el mismo servicio: **no** hay dos servicios.
- *Dado* un cliente sin aceptación vigente, *cuando* consulta «Mis servicios», abre un detalle, edita o cancela, *entonces* todo funciona como antes (sin 403 de aceptación).
- *Dado* un conductor o un administrador, *cuando* llama a `POST /servicios`, *entonces* recibe 403 con el mensaje de rol (no el de aceptación); sin sesión, 401.
- *Dado* un cliente con políticas generales pendientes, *cuando* llama a `POST /servicios`, *entonces* recibe el 403 de «nueva versión de nuestras políticas», distinto del de aceptación.
- *Dado* un fallo de red al registrar la aceptación, *entonces* ve un mensaje en español y «Reintentar», la solicitud **no** se envía y conserva todo lo escrito.
- *Dado* que el texto de la política no carga, *entonces* no se puede solicitar y se explica por qué, con «Reintentar».
- *Dado* un cliente cualquiera, *cuando* intenta (con su token, por la API de Supabase) registrar una aceptación a nombre de otra persona o de una versión inactiva, o modificar o borrar la suya, *entonces* se rechaza o no afecta ninguna fila.
- *Dado* un doble toque en «Solicitar servicio», *entonces* se registra **una** aceptación y se envía **una** solicitud.
- *Dado* cualquier resumen (haya aceptado o no), *entonces* se ve la línea «Puedes cancelar sin cargo hasta 2 horas antes de la recogida.».
- *Dado* un cliente que leyó la versión 1.0, *cuando* la política pasa a 1.1 justo antes de que acepte, *entonces* `POST /aceptaciones` con `version: '1.0'` responde **409** sin registrar nada; la app muestra la 1.1, desmarca la casilla y pide aceptarla de nuevo.
- *Dado* el registro, la autorización biométrica o la re-aceptación de políticas, *cuando* llaman a `POST /aceptaciones { tipo }` sin `version`, *entonces* funcionan igual que antes (201, versión vigente).
- *Dado* cualquier error existente de la API (por ejemplo 401, 403 de rol, 404, 400 de validación, 409 de límite, 500), *entonces* su cuerpo sigue siendo exactamente `{ statusCode, message }`.

## 3. Contrato (resumen; el detalle va en `design.md`)

| Pieza | Cambio |
|---|---|
| `POST /servicios` | Agrega `@RequiereAceptacion('servicio')`. Sin aceptación vigente: **403** `{ statusCode: 403, message: 'Debes aceptar la política de servicio y cancelación', code: 'POLITICA_SERVICIO_PENDIENTE' }`. |
| Filtro de errores | Deja pasar un `code` opcional cuando la excepción lo trae. Los demás errores conservan `{ statusCode, message }`. |
| `GET /aceptaciones/estado?tipo=servicio` | Agrega `aceptadoAt` (`string \| null`) a `{ aceptada, versionVigente, versionAceptada }`. |
| `POST /aceptaciones` | Acepta `{ tipo, version? }`. Con `version` distinto del vigente: **409** `{ statusCode: 409, message, code: 'VERSION_NO_VIGENTE' }`, sin registrar. Sin `version`: igual que hoy. |
| `GET /legal/politica-servicio-cancelacion` | Sin cambios. |
| App: `resumen.tsx` | Línea fija de cancelación (constante), casilla o línea «Aceptaste…», enlace a la política, estado de carga y error de la consulta, botón «Solicitar servicio», envío de `{ tipo, version }`, manejo del 403 y del 409 con `code`. |
| App: idempotencia | El 403 con `POLITICA_SERVICIO_PENDIENTE` no renueva el `id` de la solicitud. |
| Base de datos | **Sin migración.** |

## 4. Requisitos no funcionales

| ID | Requisito |
|---|---|
| RNF-01 | **Seguridad:** la puerta no depende de la app (RF-10); la aceptación se registra con el token de **esa** persona y no puede hacerse a nombre de otra (RF-19); la versión la decide el servidor (D-4). |
| RNF-02 | **Integridad de la evidencia:** el usuario **no puede alterar su aceptación registrada**: no hay política de UPDATE ni de DELETE para usuarios en `aceptaciones_politica`, y `test:rls` ampliado lo comprueba (a nombre de otro, versión inactiva, modificar y borrar la propia). Una aceptación solo desaparece si desaparece la cuenta (ver nota de la HU33). |
| RNF-03 | **Privacidad:** los registros (logs) del backend llevan solo identificadores; nunca el contenido de la política ni datos personales. La aceptación guarda usuario, tipo, versión y fecha, nada más. |
| RNF-04 | **Idioma:** todo texto visible y todo mensaje de la API en español. |
| RNF-05 | **Accesibilidad básica de la casilla:** etiqueta clara que describe lo que se acepta, rol `checkbox` con su estado, y **área táctil suficiente** (al menos 44 × 44 dp en la fila completa). El enlace es visible y tocable sin acercarlo. |
| RNF-06 | **Compatibilidad:** solo librerías compatibles con Expo Go; nada que requiera llaves de pago. |
| RNF-07 | **Interfaz:** tipografía de `tipografia` (`core/ui/tema.ts`); `FondoLavado` con safe area; ningún texto que se salga de su casilla; nunca «NaN» ni «undefined»; sin mostrar el rol. `Casilla`, `Home` y `FondoLavado` son compartidos: cambios mínimos. |
| RNF-08 | **Rendimiento:** la consulta del estado no demora la pantalla más de lo que hoy demoran las reglas y el catálogo (se piden en paralelo). |
| RNF-09 | **Calidad:** pruebas unitarias y e2e del backend (403 sin aceptación; 201 con ella; 403 tras un cambio de versión; editar, consultar y cancelar sin aceptación), pruebas de las funciones puras de la app, una prueba de que los demás errores conservan su cuerpo y otra de que `POST /aceptaciones` sin `version` no cambia (RF-12, RF-27), extensión del script de `test:rls` (solo el archivo; **yo confirmo la corrida**) y lista de pruebas manuales en Expo Go, incluido el cambio de versión. |
| RNF-10 | **Datos y legal:** ningún cambio de esquema sin migración aprobada (no se espera ninguna) y ningún cambio en `legal/`. |

## 5. Decisiones para el diseño (preguntas que `design.md` debe resolver)

1. ~~Cómo garantizar RF-07 sin romper D-4~~ **Resuelta: opción (b)** (D-4, RF-03, RF-07, RF-28): `POST /aceptaciones` acepta un `version` opcional y responde 409 si no es la vigente.
2. **Cómo se agrega `aceptadoAt` a `estado` sin cambiar nada más** (campo nuevo en `EstadoAceptacion` y en el servicio de aceptaciones).
3. **Cómo se pasa `code` por el filtro** (excepción con cuerpo `{ message, code }`) y que **solo** el 403 de aceptación lo lleve.
4. **Dónde vive la lógica de la puerta en la app** (hook `usePoliticaServicio`: estado, consulta, aceptación, manejo del 403) para que `resumen.tsx` cambie lo mínimo y se pueda probar sin pantalla.
5. **Cómo se conserva el `id` con el 403 de aceptación** (cambio acotado en `debeReutilizarId`/`idTrasError` y sus pruebas) y qué muestra la app si, tras un reintento, el servidor devuelve 200 con el servicio que ya existía.
6. **Cómo se provoca un cambio de versión en las pruebas manuales sin tocar `legal/`** (por ejemplo, con una copia temporal del documento que tú sincronizas y luego desactivas).
7. **Área táctil de `Casilla`:** comprobar si la fila ya cumple 44 dp o si hace falta un cambio mínimo en el componente compartido.

## 6. Notas para el README (no cambian nada en esta HU)

- **La línea «Puedes cancelar sin cargo hasta 2 horas antes de la recogida.»** es **texto de la app, no del documento legal**; vive en una constante; la **cambiará la HU29**; y está **pendiente de Credilondon**.
- **La aceptación se registra antes de crear el servicio.** Si la creación falla después (por ejemplo, por el límite de activas), la aceptación **queda registrada**, y es correcto: la persona sí aceptó esa versión.
- **La regla de la huella de la HU06 sigue vigente:** si tras el 403 de aceptación la persona vuelve atrás y **cambia datos** de la solicitud, el `id` se **renueva** y, si el servicio anterior sí se había creado, **podría duplicarse** (límite que ya existía; RF-20 solo lo evita cuando no se cambia nada).

- **Para la HU33 y para legal:** `aceptaciones_politica.user_id` tiene **`ON DELETE CASCADE`**: al borrar una cuenta se borra también su evidencia de aceptación. Hay que decidir si esa evidencia debe conservarse (por ejemplo, anonimizada) antes de implementar la eliminación de cuenta. No se cambia nada ahora.
- **Para Credilondon y el responsable legal:** la política `servicio` v1.0 sigue con el aviso de borrador y marcadores sin completar, y describe funciones aún inexistentes (reporte de estado inicial, pagos, tarifa de desplazamiento); y la tensión del bloqueo de 2 h de la HU06 con lo que el texto promete para menos de 2 h (README de la HU06).
