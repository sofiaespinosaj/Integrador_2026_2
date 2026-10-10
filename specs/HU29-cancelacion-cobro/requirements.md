# HU29 · Cancelación y cobro de la tarifa de desplazamiento — Requisitos (Fase 1)

Rama `feature/HU29-cancelacion-cobro` · Base `develop` `ff2b1d4` · Parte de `diagnostico.md` (aprobado con las respuestas P1–P9 y las decisiones D1–D10).
**Estado de cada requisito:** ✅ implementado · 🟡 parcial · ❌ falta. Hoy casi todo es ❌; el ✅/🟡 indica lo que **ya existe y se reutiliza o se ajusta**.

---

## 0. Historia, alcance y definiciones

**HU29 (Must Have).** Como cliente, quiero cancelar un servicio solicitado y conocer si se me cobrará la tarifa de desplazamiento, para decidir con claridad.

Criterios del backlog y dónde se cubren:

| Criterio del backlog | Requisitos |
|---|---|
| Con ≥ 2 h de anticipación no se cobra; con < 2 h sí | RF-01 a RF-06 (**con la regla de la política HU28: solo si hay conductor asignado**; difiere del texto del backlog, ver diagnóstico X1) |
| Antes de confirmar se muestra el tiempo restante y el valor | RF-10 a RF-14, RF-40 a RF-45 |
| Pasa a «Cancelado» con fecha y hora | RF-20 a RF-24 |
| Se notifica al conductor y queda liberado | RF-30 a RF-34 (notificación: solo gancho; liberar: nada que escribir) |
| El cobro se procesa por la pasarela (HU21) | RF-50 a RF-52 (**solo se calcula y registra; no se cobra**) |

**Fuera de alcance (solo ganchos o notas):** pasarela y cobro real (HU21), reembolsos, push (HU23), asignación automática y disponibilidad fina (HU08), cancelación por el conductor, cancelación una vez iniciada la inspección, cambios a la matriz de la HU09 o a `transiciones_estado`, precios, textos de `legal/`, pantalla de admin. La nota «que pague el desplazamiento si el cliente no aprueba el reporte» es de la **HU15**.

**Definiciones**
- **faltan** = `fecha_hora_recogida − now()` calculado **por la base** (hora del servidor, en la transacción). El reloj del teléfono y el del backend no intervienen.
- **umbral** = `parametros_cancelacion.umbral_minutos` (hoy 120). Una sola fila de configuración; **no** es `plazoMinimoMinutos` (el de pedir y editar).
- **con conductor** = `servicios.conductor_id` no nulo.
- **Aplica cobro** ⇔ `faltan < umbral` **y** con conductor, dentro de los estados cancelables. Exactamente `umbral` minutos o más ⇒ sin cobro.
- **Estados cancelables:** `solicitado`, `conductor_asignado`, `en_camino_recogida`. Los demás **no** se pueden cancelar (la discusión «hasta dónde» es la dependencia de negocio (g)).
- **monto** = `parametros_cancelacion.tarifa_desplazamiento` vigente al cancelar; **`NULL` = sin definir**.
- **cotización** = lectura de solo lectura del resultado que tendría cancelar ahora.

---

## 1. Requisitos funcionales (EARS)

### 1.1 Regla de cobro (en la base)

| ID | Requisito | Estado |
|---|---|---|
| **RF-01** | **El sistema debe** calcular en **una sola función de la base** (la misma para cotizar y para cancelar) si la cancelación aplica cobro, con la hora del servidor. | ❌ (hoy: la RPC `cancelar_servicio` la calcula con otra regla de estados y el backend la bloquea) |
| **RF-02** | **Cuando** faltan **umbral minutos o más** (incluido exactamente 120:00), **el sistema no debe** aplicar cobro. | 🟡 (RPC: `< 2 h`; el backend lo bloquea en lugar de cobrar) |
| **RF-03** | **Cuando** faltan **menos de** umbral minutos (119:59 incluido) **y** hay conductor, **el sistema debe** aplicar cobro. | 🟡 (la RPC lo hace como `boolean`) |
| **RF-04** | **Cuando** no hay conductor, **el sistema no debe** aplicar cobro, **sea cual sea** el tiempo restante (incluida la hora ya vencida). | 🟡 (la RPC igual; el backend bloquea entre 0 y 2 h) |
| **RF-05** | **Cuando** la hora de recogida ya pasó **y** hay conductor, **el sistema debe** aplicar cobro (dependencia (h)). | 🟡 (RPC) |
| **RF-06** | **El sistema debe** tener el umbral en un solo lugar de la base (`parametros_cancelacion`), separado de `plazoMinimoMinutos`; cambiarlo afecta solo a cancelaciones futuras. | ❌ |
| **RF-07** | **El sistema debe** comparar con precisión de intervalo completo (no con minutos redondeados): 119 min 59 s cobra aunque se muestre «119 min»; 120 min 00 s y 120 min 01 s no cobran. | ❌ |

### 1.2 Estados que permiten cancelar

| ID | Requisito | Estado |
|---|---|---|
| **RF-08** | **El sistema debe** permitir cancelar solo en `solicitado`, `conductor_asignado` y `en_camino_recogida`. | 🟡 (RPC: sí; backend: solo `solicitado`) |
| **RF-09** | **Si** el servicio está en cualquier otro estado (`inspeccion_inicial` … `servicio_finalizado`), **el sistema debe** rechazar con 409 «El servicio ya avanzó y no se puede cancelar» sin cambiar nada. `acciones.puedeCancelar` (lista y detalle) depende **solo del estado**; el plazo y el cobro salen solo de la cotización. | 🟡 (hoy `puedeCancelar` incluye el plazo) |

### 1.3 Cotización (solo lectura)

| ID | Requisito | Estado |
|---|---|---|
| **RF-10** | **El sistema debe** exponer `GET /servicios/:id/cancelacion` (solo cliente dueño) que devuelve `{ estadoPermiteCancelar, aplicaCobro, monto, minutosRestantes, limiteSinCobro, ahora }`, todo calculado por la base. | ❌ |
| **RF-11** | **La cotización no debe** escribir nada (ni servicio, ni historial, ni logs con datos personales). | ❌ |
| **RF-12** | **`monto`** es el número vigente (**estrictamente mayor que 0**) o `null` si la tarifa no está definida; **nunca** se inventa un valor ni se devuelve `0` en su lugar. Una tarifa `0` no existe: haría ambiguo qué significa «con cobro». | ❌ |
| **RF-13** | **`minutosRestantes`** es un entero ≥ 0 (parte entera de los minutos; 0 si la hora ya pasó); **`limiteSinCobro`** es `fecha_hora_recogida − umbral` (instante UTC); **`ahora`** es la hora del servidor. | ❌ |
| **RF-14** | **El sistema debe** declarar si la hora ya pasó (para que la pantalla no muestre un tiempo negativo ni «0 min» ambiguo). | ❌ |

### 1.4 Confirmación y 409 por cambio

| ID | Requisito | Estado |
|---|---|---|
| **RF-15** | **El sistema debe** aceptar en `POST /servicios/:id/cancelar` lo que el cliente vio: `{ aplicaCobro, monto }`. | ❌ |
| **RF-16** | **Si** el resultado actual **difiere** de lo enviado en la bandera **o** en el monto (incluido `null` ↔ número: la tarifa cambió entre cotizar y confirmar), **el sistema no debe** cancelar y debe responder **409 con un código propio** (no el de «ya avanzó») y la **cotización nueva** en el cuerpo. | ❌ |
| **RF-17** | La tolerancia es **bandera + monto**; los segundos y minutos restantes **no** se comparan. Un cambio a «más barato» también da 409 (regla única; P4). | ❌ |
| **RF-18** | **Si** la confirmación **no trae** lo cotizado: si el resultado actual es **sin cobro**, cancela (compatibilidad con la app actual durante la entrega 1); si **aplica cobro**, responde 409 con la cotización y **no** cancela. *Nunca se cobra algo que la pantalla no mostró.* | ❌ |
| **RF-19** | **El sistema debe** devolver en la respuesta de cancelar el resultado guardado (`aplicoCobro`, `monto`) para que la pantalla lo muestre; `GET /servicios` y `GET /servicios/:id` **no** exponen cobro ni monto (se mantiene `servicios-detalle-contrato.e2e-spec.ts`). | ❌ |

### 1.5 Registro de la cancelación

| ID | Requisito | Estado |
|---|---|---|
| **RF-20** | **Al** cancelar, **el sistema debe** fijar `estado = 'cancelado'`, `cancelado_at` (hora de la base, la misma que decidió el cobro) y `cancelado_por` (el usuario cliente). | 🟡 (R1 fija el reloj del backend) |
| **RF-21** | **El sistema debe** guardar `cobro_desplazamiento` (boolean) y la columna nueva nulable `monto_cobro_desplazamiento` = tarifa vigente **en ese instante** (o `NULL` si no hay tarifa o no hubo cobro), con `CHECK (monto_cobro_desplazamiento IS NULL OR monto_cobro_desplazamiento > 0)` y un `CHECK` que solo permite monto cuando `cobro_desplazamiento` es verdadero. Un cambio posterior de tarifa no altera lo ya guardado. Ningún usuario de la app (admin incluido) puede escribir esa columna por la API (trigger propio, ver `design.md`). | ❌ |
| **RF-22** | **El sistema debe** dejar **una** fila en `historial_estados` (la crea el trigger) con `rol = 'cliente'`, `actor` = el usuario y `motivo` con un código que explique el resultado **sin cifras del umbral escritas a mano en el código** (el umbral es configurable): `cobro:bajo_umbral;minutos=95;umbral=120` (cobro), `sin_cobro:sobre_umbral;minutos=130;umbral=120` (faltaban `umbral` minutos o más) y `sin_cobro:sin_conductor;minutos=45;umbral=120` (menos del umbral pero sin conductor: es un caso distinto de «sobre el umbral» y por eso lleva su propio código). Los valores salen de la fila de configuración; ≤ 500 caracteres; sin datos personales. | ❌ (verificado en el diagnóstico: el CHECK de rol admite `cliente`; el trigger lee `motor.*`) |
| **RF-23** | **El sistema no debe** guardar direcciones, nombres, correos ni teléfonos en logs ni en mensajes de error. | 🟡 (el repositorio actual ya registra solo códigos) |
| **RF-24** | **El sistema no debe** escribir `updated_at` desde el backend (lo hace el trigger existente). | ✅ |

### 1.6 Idempotencia y concurrencia

| ID | Requisito | Estado |
|---|---|---|
| **RF-25** | **Si** el servicio ya está `cancelado`, **el sistema debe** devolver 200 con el resultado **guardado**, sin cambiar `cancelado_at`, `cobro_desplazamiento` ni monto, sin segunda fila de historial y **sin comparar** con la cotización enviada. | 🟡 (R1: sí para el servicio; no para el cobro) |
| **RF-26** | **El sistema debe** bloquear la fila (`select … for update`) **antes** de decidir el cobro y cancelar con `UPDATE … WHERE id AND estado IN (3 estados)`, para que una asignación o un avance concurrente no cambie «con conductor» o el estado entre la lectura y la escritura. | ❌ |
| **RF-27** | **Si** la cancelación choca con un avance del conductor (`en_camino_recogida → inspeccion_inicial`), **debe** haber **un solo ganador**; el perdedor recibe 409 «El servicio ya avanzó y no se puede cancelar» (o, si el perdedor es el avance, el 409 que ya da el motor). | ❌ |
| **RF-28** | **Una sola puerta:** **el sistema debe** tener **una** función de cancelación del cliente (nombre nuevo, `SECURITY DEFINER`, `search_path = public, pg_temp`, `EXECUTE` solo `service_role`) que hace regla + cancelación + registro; el backend es su único llamador. | ❌ |

### 1.7 Conductor: notificar y liberar

| ID | Requisito | Estado |
|---|---|---|
| **RF-30** | **El sistema debe** definir un puerto `NotificadorCancelacion` en el backend, llamado **después** de cancelar con éxito cuando había conductor, con una implementación que **solo registra el evento** (sin datos personales) y deja el gancho para push (HU23). Un fallo del notificador **no** debe deshacer la cancelación. | ❌ |
| **RF-31** | **El sistema no debe** escribir `estado_disponibilidad` del conductor: nada lo pone en `ocupado` (verificado) y un conductor `inactivo` (p. ej. el anonimizado por HU33) no se toca. «Liberar» se cumple porque el servicio `cancelado` deja de contar como activo. Queda documentado. | ✅ (nada que implementar; se documenta) |
| **RF-32** | **El sistema debe** garantizar que un servicio `cancelado` **no** se devuelve como servicio activo del conductor. | ✅ (`obtenerServicioActivo` filtra por estados sin `cancelado`; se agrega prueba) |
| **RF-33** | **La pantalla del conductor (HU25) no debe** pintar un servicio `cancelado` como activo: tras cancelar, en la siguiente carga o recuperación del panel desaparece. | 🟡 (la carga ya lo excluye) |
| **RF-34** | **REQUISITO (aprobado, Q1):** **la app del conductor debe** suscribirse en solo lectura a los cambios de `servicios` filtrados por su `conductor_id` (`conductores.id`, que ya devuelve la consulta de servicio activo), **solo para recargar** el servicio activo. **El contenido del evento no se usa ni se registra** (trae la dirección). Si el canal falla, la pantalla sigue funcionando y se actualiza en la siguiente carga. | ❌ |
| **RF-35** | **Cuando** el servicio activo del conductor pase a `cancelado`, **el panel debe** quitarlo **y** dejar de asociar ubicaciones a ese servicio: tras la recarga `servicio_id` deja de enviarse. **Además el backend no debe** aceptar `servicio_id` de un servicio que no esté en un estado «en curso» (lo ignora y guarda la posición sin servicio, sin devolver error), para que una posición enviada justo antes de que el panel se entere no quede ligada a un servicio cancelado. *Cómo decide hoy la HU11:* transmite cada 5 s **mientras el conductor está «en línea» (`gpsActivo`)**, con o sin servicio; **no hay tramos por etapa del servicio** y el cierre del interruptor «en línea» solo se bloquea mientras hay un servicio en curso. Por eso «detener el rastreo» se interpreta como **dejar de ligarlo al servicio cancelado**; el conductor sigue en línea y disponible para otro servicio (supuesto a confirmar). Prueba con **canal simulado**. | ❌ |
| **RF-36** | **Aviso al equipo:** el cambio toca código de HU11/HU25: `frontend/src/features/conductor/infrastructure/canalConductor.ts`, `application/usePanelConductor.ts` (más un módulo puro nuevo y sus pruebas) y, en el backend, `backend/src/didit/application/didit-licencia.service.ts` (`registrarUbicacion`) y su `.spec`. | ❌ |

### 1.8 Pantalla del cliente

| ID | Requisito | Estado |
|---|---|---|
| **RF-40** | **Al** tocar «Cancelar servicio» en un servicio cancelable, **la app debe** pedir la cotización (estados de **carga** y de **error** con «Reintentar») **antes** de mostrar la confirmación. | ❌ (hoy: alerta fija «¿Seguro que quieres cancelar?») |
| **RF-41** | **La confirmación debe** mostrar el tiempo restante («Faltan 3 h 20 min para tu servicio», o «La hora de recogida ya pasó») y el costo: «Cancelar ahora no tiene costo» **o** «Cancelar ahora tiene un costo de $ X por desplazamiento» (con `formatearCop`). Con monto `null` y cobro: **«Se cobrará una tarifa de desplazamiento (valor por definir)»**, sin ningún número. | ❌ |
| **RF-42** | **Cuando** hay conductor y aún no aplica cobro, **debería** mostrar «Sin costo hasta las 3:45 p. m.» (`limiteSinCobro` con `formatearFechaHora` y `UTC_OFFSET_COLOMBIA_MINUTOS`). | ❌ |
| **RF-43** | **Los botones** son «Volver» (la opción preferida/predeterminada) y «Sí, cancelar» (estilo destructivo, no predeterminado). Un doble toque **no** envía dos cancelaciones. | 🟡 (hoy «Volver»/«Cancelar servicio»; el doble toque ya está controlado) |
| **RF-44** | **Si** la confirmación recibe el 409 por cambio, **la app debe** mostrar la cotización nueva y pedir confirmar otra vez (nunca reintentar sola). **Si** recibe el 409 de «ya avanzó», debe mostrar «El servicio ya avanzó y no se puede cancelar» y refrescar. **Si** recibe 404, «Servicio no encontrado». | 🟡 (`clasificarErrorAccion` ya separa 404/409) |
| **RF-45** | **La app debe** volver a cotizar al confirmar y al volver a primer plano; el tiempo mostrado es el de la cotización (hora del servidor). **No** hay cuenta regresiva viva ni `Date.now`/`new Date`/`Date.parse` en los archivos de estas pantallas (prueba `sin-reloj-del-telefono`, ampliada con los archivos nuevos). | 🟡 (la prueba existe; faltan archivos nuevos) |
| **RF-46** | **Tras** cancelar, **la pantalla debe** mostrar el resultado guardado («Servicio cancelado» y, si hubo cobro, el monto o «valor por definir»), sin `NaN`/`undefined`/`null` en pantalla. | ❌ |
| **RF-47** | **La interfaz debe** cumplir: `tipografia` y tokens de `core/ui/tema.ts` (sin hexadecimales), safe area, ningún texto desbordado, objetivos táctiles ≥ 44 dp, texto grande y ~320 dp, todo en español, sin mostrar el rol. | ❌ (la prueba de contrato de fuente al estilo HU28 lo verifica) |
| **RF-48** | **El texto de la app** `TEXTO_CANCELACION` (de la política de servicio, no `legal/`) debe describir la regla real (cancelar sin costo con ≥ 2 h; con menos de 2 h y conductor asignado hay tarifa) **sin cifras** mientras no haya tarifa; su prueba (`PoliticaServicio.fuente.test.ts:36`) se ajusta. | ❌ |
| **RF-49** | **Home (HU36) y la lista** no deben cambiar salvo lo que `puedeCancelar` ya no incluya del plazo; un servicio cancelado no cuenta como activo (ya cubierto). | ✅/🟡 |

### 1.9 Pago (HU21)

| ID | Requisito | Estado |
|---|---|---|
| **RF-50** | **El sistema debe** registrar el cobro **solo** en el servicio (`cobro_desplazamiento`, `monto_cobro_desplazamiento`, `cancelado_*`); la HU21 generará el pago a partir de ahí. | ❌ |
| **RF-51** | **El sistema no debe** crear filas en `pagos` por la cancelación (un pago `pendiente` bloquearía la eliminación de cuenta, HU33 `PAGO_PENDIENTE`, sin forma de pagarlo). | ✅ (por diseño; se prueba que no se crea) |
| **RF-52** | **Si** un servicio ya tuviera un pago aprobado (no existe aún), la cancelación **no** lo toca; el reembolso es de la HU21 y queda documentado. | ❌ (documentación) |

### 1.10 Admin, seguridad y guards

| ID | Requisito | Estado |
|---|---|---|
| **RF-60** | **El admin** cancela por el motor de la HU09 (`POST /servicios/:id/transicion`, con motivo ≥ 10 caracteres), **sin cobro** (`cobro_desplazamiento` y monto no cambian); sin pantalla de admin; **no** se modifica `transiciones_estado` ni la matriz. | ✅ (ya es así) |
| **RF-61** | **El conductor no debe** poder cancelar (ni por la ruta del cliente ni por el motor: la matriz no tiene filas de conductor hacia `cancelado`). | ✅ (se agrega prueba) |
| **RF-62** | **El cliente solo cotiza y cancela sus servicios:** uno ajeno o inexistente da **404** (mismo mensaje), nunca 403. | ✅ (R1) → se replica en la cotización |
| **RF-63** | **`GET /servicios/:id/cancelacion` y `POST /servicios/:id/cancelar` deben** (a) **no exigir** la aceptación de la política de servicio (`@RequiereAceptacion('servicio')`, HU28: solo se exige al **crear**), y (b) llevar `@PermitePoliticasPendientes()`: **un cliente con un documento pendiente de re-aceptar DEBE poder cotizar y cancelar** (hoy el guard global de HU32 sí bloquea `cancelar` con 403; ver la nota de corrección en `design.md` §10, que revierte esa decisión de la HU06). (c) El **`EstadoCuentaGuard` (HU33, global y fail-closed) aplica a ambas** rutas: una cuenta en eliminación o eliminada recibe su rechazo de siempre. **Prueba de contrato** (estilo `guards-globales.fuente.spec.ts`): ambas rutas tienen `PermitePoliticasPendientes`, no tienen `RequiereAceptacion` ni `PermiteCuenta`; y `GET/POST …` con cuenta no activa se rechaza (prueba con guards reales, sin base). | 🟡 (el guard de cuenta es global; la exención de políticas es nueva) |
| **RF-64** | **Si** el rol no es cliente, el endpoint responde lo que ya responde `ServiciosController` (solo clientes). | ✅ |

### 1.11 RPC vieja, mensajes y coherencia con la política

| ID | Requisito | Estado |
|---|---|---|
| **RF-70** | **La RPC `cancelar_servicio(uuid)` debe** quedar cerrada para `authenticated` (`REVOKE EXECUTE`; `anon` y `public` ya no tienen) **sin borrarla**, con guarda por md5 sin `\r` (`246ceac2…`), verificación y reversa; **como último paso** (entrega 3, tras desplegar el backend). | ❌ |
| **RF-71** | **Los scripts** `probar-flujo-hu09.mjs:730` (el admin cancela por el motor, con motivo, sin cobro) y `probar-rls-hu06.mjs:274-289` (la RPC con token del cliente ahora falla por permisos) deben adaptarse; no se corren sin confirmación. | ❌ |
| **RF-72** | **El mensaje HU33 `SERVICIOS_SOLICITADOS`** debe reescribirse («Cancela tus servicios solicitados antes de continuar»), **revisarse** `SERVICIO_EN_CURSO` (y su comentario en `codigos.ts:26-27`), y ajustarse `codigos.spec.ts` y `probar-flujo-hu33.mjs:573`. Texto de app/backend, nada de `legal/`. | ❌ |
| **RF-73** | **Los mensajes y pruebas de la HU06** (`MSG_NO_CANCELABLE_PLAZO`, el 409 entre 0 y 2 h, `reglas-acciones.spec`, `cancelar-servicio.use-case.spec`, `servicios-cancelar.e2e-spec`, `acciones-ui.test`, `tarjeta.test`, `tarjetaActiva.test`) se reescriben: el plazo ya no bloquea, cobra. | ❌ |
| **RF-74** | **La política de servicio (HU28, `legal/`)** no se toca. Se reporta: coincide con la regla en 2 h y con/sin conductor (§3 filas 1–3); difiere en la fila 4 («después de que el conductor recogió») frente a los estados cancelables (dependencia (g)); `[TARIFA DE DESPLAZAMIENTO]` sigue sin completar; completarlo crea una **versión nueva que exige nueva aceptación** (decisión de Sofía). | 🟡 (reportado en el diagnóstico) |

### 1.12 Configuración y salida a producción

| ID | Requisito | Estado |
|---|---|---|
| **RF-80** | **El sistema debe** tener la tabla `parametros_cancelacion` de **una sola fila** (`umbral_minutos integer NOT NULL CHECK (> 0)`, `tarifa_desplazamiento numeric` con **`CHECK (tarifa_desplazamiento > 0)` o `NULL`**, `updated_at timestamptz`), con restricción de fila única, RLS activa **sin políticas** y `SELECT` solo `service_role`. Valores iniciales: umbral 120; **tarifa `NULL`** (la cifra la define Credilondon; no se inventa). | ❌ |
| **RF-81** | **Salvaguarda de salida a producción:** el README y `revision-final.md` deben exigir, antes de salir, **`tarifa_desplazamiento NOT NULL`** y reportar **cuántos servicios tienen `cobro_desplazamiento = true` con `monto_cobro_desplazamiento` NULL** (un cobro sin monto no es cobrable después). Se entrega una consulta de solo lectura (`consultas/`, un único JSON) para ese control, que ejecuta Sofía. | ❌ |
| **RF-82** | **El README debe** listar las dependencias de negocio (a)–(h) con su estado y la nota de la HU15, y decir con honestidad que **«notificar al conductor» se cumple con el evento registrado más la señal en tiempo real del panel (RF-34); no hay push (HU23).** | ❌ |

---

## 2. Tabla de casos de cancelación (el resultado esperado)

Convenciones: **faltan** es el tiempo hasta `fecha_hora_recogida` según la base. «Sin cobro» = `aplicaCobro = false`, `monto = NULL`. «Con cobro» = `aplicaCobro = true`; `monto` = tarifa vigente (**`NULL` si no está definida**, la pantalla dice «valor por definir»). El umbral es 120 min.

### 2.1 Cliente dueño cancelando

| # | Estado | Conductor | faltan | Resultado |
|---|---|---|---|---|
| 1 | `solicitado` | no | ≥ 120:00 (p. ej. 120:00 y 120:01) | Cancela. **Sin cobro.** |
| 2 | `solicitado` | no | 119:59 | Cancela. **Sin cobro** (no hay conductor). |
| 3 | `solicitado` | no | hora vencida (< 0) | Cancela. **Sin cobro** (D-17 de la HU06). |
| 4 | `conductor_asignado` | sí | 120:01 | Cancela. **Sin cobro.** |
| 5 | `conductor_asignado` | sí | **120:00** (borde) | Cancela. **Sin cobro.** |
| 6 | `conductor_asignado` | sí | **119:59** (borde) | Cancela. **Con cobro.** |
| 7 | `conductor_asignado` | sí | hora vencida | Cancela. **Con cobro** (dependencia (h)). |
| 8 | `en_camino_recogida` | sí | ≥ 120:00 | Cancela. **Sin cobro.** |
| 9 | `en_camino_recogida` | sí | < 120:00 (incl. 119:59) | Cancela. **Con cobro.** (misma regla; dependencia (f)) |
| 10 | `en_camino_recogida` | sí | hora vencida | Cancela. **Con cobro.** |
| 11 | `inspeccion_inicial`, `en_camino_lavadero`, `en_lavadero`, `lavado_en_proceso`, `lavado_terminado`, `en_camino_regreso`, `vehiculo_entregado`, `servicio_finalizado` | — | cualquiera | **409** «El servicio ya avanzó y no se puede cancelar». Nada cambia. |
| 12 | `cancelado` | — | cualquiera | **200 idempotente:** resultado guardado; sin cambios ni nueva fila de historial. |
| 13 | ajeno o inexistente | — | — | **404** «Servicio no encontrado». |
| 14 | cuenta en eliminación o eliminada | — | — | Rechazo del `EstadoCuentaGuard`; no llega al caso de uso. |

### 2.2 Casos con la confirmación (cotizado vs actual)

| # | Cotizó | Al confirmar es… | Resultado |
|---|---|---|---|
| 15 | sin cobro | sin cobro | Cancela. |
| 16 | con cobro, monto M | con cobro, monto M | Cancela y guarda M. |
| 17 | sin cobro (faltaban 120:30) | con cobro (ya 119:59, con conductor) | **409 por cambio** + cotización nueva. No cancela. |
| 18 | con cobro, monto M | con cobro, monto M′ ≠ M (la tarifa cambió) | **409 por cambio** + cotización nueva. |
| 19 | con cobro, monto `null` | con cobro, monto M (se definió la tarifa) | **409 por cambio** + cotización nueva. |
| 20 | con cobro, monto `null` | con cobro, monto `null` | Cancela con `cobro_desplazamiento = true` y monto `NULL` (P1-A). |
| 21 | con cobro | sin cobro (se desasignó el conductor) | **409 por cambio** (P4: también «más barato»). |
| 22 | (sin cotización en el cuerpo) | sin cobro | Cancela (compatibilidad con la app actual). |
| 23 | (sin cotización en el cuerpo) | con cobro | **409** con la cotización; no cancela. |
| 24 | cualquiera | el servicio ya avanzó a `inspeccion_inicial` | **409 «ya avanzó»** (código distinto del 409 por cambio). |
| 25 | cualquiera | ya `cancelado` | **200** con lo guardado; no se compara. |

### 2.3 Otros roles

| # | Rol | Acción | Resultado |
|---|---|---|---|
| 26 | Admin | Cancela por el motor, en `solicitado` / `conductor_asignado` / `en_camino_recogida`, con motivo ≥ 10 | Cancela **sin cobro** (no toca `cobro_desplazamiento` ni monto); historial con rol `admin` y su motivo. |
| 27 | Admin | Igual, sin motivo | 400 «Motivo obligatorio» (HU09). |
| 28 | Admin | Estado fuera de los tres | 422 (la matriz no lo permite). |
| 29 | Conductor | Cancela (ruta del cliente o motor) | Rechazado (rol / matriz). |
| 30 | Cliente | Llama la RPC `cancelar_servicio` con su token (después del `REVOKE`) | Permiso denegado. |
| 31 | Cliente | Cotiza un servicio ya `cancelado` | `estadoPermiteCancelar = false`; sin escritura. |

### 2.4 Bordes de tiempo (verificación SQL exacta en `BEGIN … ROLLBACK`)

Con `fecha_hora_recogida = now() + X`, conductor asignado, estado `conductor_asignado`:

| X | Aplica cobro |
|---|---|
| 120 min + 1 s | no |
| **120 min exactos** | **no** |
| 120 min − 1 s | **sí** (se muestra «119 min») |
| 0 | sí |
| −1 min | sí |

Con `conductor_id` nulo, ninguna de las filas aplica cobro.

---

## 3. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| **RNF-01** | **Ningún cobro sin que la pantalla lo haya mostrado:** lo cobrado = lo cotizado (bandera y monto), calculado por el servidor con la hora del servidor (RF-15 a RF-18). | ❌ |
| **RNF-02** | **Migraciones** como archivos `.sql` en **LF**, con marcas de tiempo posteriores a `20261010000000_hu27…` y únicas, guardas por **md5 sin `\r`** (`replace(prosrc, E'\r', '')`), **verificación** (JSON; incluye NOT NULL/CHECK/enums reales) y **reversa**, compatibles hacia atrás. Nunca las ejecuta Claude: son 🚧 puertas de aprobación y cada una lleva su aviso al equipo. | ❌ |
| **RNF-03** | **Cambios mínimos** en objetos compartidos: no se modifican `proteger_campos_servicio`, `registrar_cambio_estado`, `cambiar_estado_servicio` ni `transiciones_estado` (la función nueva es `SECURITY DEFINER` y el candado no actúa); si hiciera falta tocar alguno, se justifica antes. | ❌ |
| **RNF-04** | **Sin dependencias nuevas** (la instalación de `react-native-webview` de P8 solo instala lo que ya declara `package.json`), compatible con Expo Go. | ✅ |
| **RNF-05** | **Sin datos personales** en logs ni errores; el puerto `NotificadorCancelacion` registra solo el evento. | ❌ |
| **RNF-06** | **No empeorar la línea base** real: `tsc` 0 errores; app **829**/829; backend **1836**/1836 (tras el commit `8daa08b`); `expo lint` **7 errores / 9 advertencias**; lint del backend **3 advertencias**; `expo export --platform android` sin errores. Los 7 errores de lint ya existentes **no son de la HU29** (detalle con `git blame` en `diagnostico.md` §14): `perfil.tsx:282`, `legal/[doc].tsx:96`, `usePanelConductor.ts:95` y `:151`, `MapaRealLeaflet.tsx:3` (`react-native-webview`, ahora instalado), y `PantallaEscanearTarjeta.tsx:396` (×2); por su ubicación parecen de otras HU (perfil y legal: HU32/HU33; panel y mapa del conductor: HU25/HU11; tarjeta de propiedad: HU03), sin verificarlo con `git blame`. | ✅ (medida) |
| **RNF-07** | **Pruebas con servicios reales:** `test:hu29` usa **solo cuentas y servicios desechables** (cliente, conductor verificado, admin que asigna por el motor), con las mismas protecciones que `probar-flujo-hu09.mjs` (prefijo y marca, huérfanos, «limpieza en 0»), requiere `--confirmo` y **no lo ejecuta Claude**. No se crean servicios, vehículos ni cuentas en la base compartida sin esa confirmación. | ❌ |
| **RNF-08** | **Pruebas sin base:** regla con tabla de bordes (119:59, 120:00, 120:01), repositorio en memoria (estados, idempotencia, concurrencia simulada, 409 por cambio de ventana y de monto, cliente ajeno 404, guard de cuenta), contrato de fuente al estilo HU28 (sin hexadecimales, `tipografia`, sin reloj del teléfono, sin cifras de ejemplo en el código de pantalla). | ❌ |
| **RNF-09** | **Despliegue del backend:** `npm run build` + `docker restart lavacarti-backend` solo cuando Sofía lo indique, y avisarlo. | ❌ |
| **RNF-10** | **Orden de despliegue:** E1 (config + columna + función + backend) → E2 (app) → E3 (`REVOKE` de la RPC vieja y limpieza). Nunca el `REVOKE` antes del backend nuevo. | ❌ |
| **RNF-11** | **Ninguna llave** en el repositorio; nada en `legal/`; no se confirman `.gitignore`, `.agents/` ni `skills-lock.json`; commits en Conventional Commits en español, uno por tarea. | ✅ |

---

## 4. Trazabilidad de decisiones

| Decisión | Requisitos |
|---|---|
| D1 regla con/sin conductor | RF-02…RF-05, §2.1 |
| D2 umbral propio | RF-06, RF-80, RF-09 |
| D3 monto y tarifa NULL | RF-12, RF-21, RF-41, RF-80, RF-81 |
| D4 sin filas en `pagos` | RF-50…RF-52 |
| D5 conductor | RF-30…RF-34 |
| D6 historial por `motor.*` | RF-22 |
| D7 función única, RPC cerrada | RF-28, RF-70, RF-71 |
| D8 admin | RF-60, §2.3 |
| D9 estados | RF-08, RF-09, RF-72, RF-73 |
| D10 cotizar y confirmar | RF-10…RF-19, RF-40…RF-46, §2.2 |
| P1-A salvaguarda | RF-81, caso 20 |
| P4 409 siempre | RF-16, RF-17, casos 17–21 |
| P5 entregas | RNF-10 |
| P6 mensajes HU33 | RF-72 |
| P9 texto de app | RF-48 |

## 5. Dependencias de negocio (resumen; detalle en el diagnóstico §12)

(a) **monto de la tarifa** — **bloqueante para cerrar la HU** · (b) regla con/sin conductor · (c) umbral 2 h vs «una hora antes» · (d) texto de la política y su nueva versión/aceptación · (e) cobro si se elimina la cuenta · (f) ¿distinto si el conductor va en camino? · (g) hasta qué estado se puede cancelar («recogió el vehículo») · (h) hora vencida con conductor.

## 6. Decisiones de Sofía sobre las preguntas del diseño (aprobadas)

- **Q1 · SÍ**: suscripción de solo lectura a `servicios` por `conductor_id` (RF-34); el evento solo dispara la recarga. Nuevo RF-35 (panel y GPS) y aviso al equipo (RF-36).
- **Q2 · SÍ**: la respuesta de `POST …/cancelar` lleva `cancelacion: { aplicoCobro, monto }`; lista y detalle no cambian (RF-19).
- **Q3 · SÍ**: códigos `CANCELACION_CAMBIO` (409 por cambio de bandera o monto) y `SERVICIO_YA_AVANZO` (409 por estado).
- **Q4 · SÍ**: confirmación sin cotización solo cancela si no hay cobro; si habría cobro, 409 con la cotización y no cancela (RF-18).
- **Corrección 1 (RF-63)**, **2 (RF-22)**, **3 (RF-12/21/80)**, **4 (RF-82)** y **5 (los 7 errores de lint, con `git blame`: ver `diagnostico.md` §14)** incorporadas.
