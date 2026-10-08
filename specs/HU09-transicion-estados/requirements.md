# HU09 — Transición en tiempo real de los 10 hitos · Requisitos (Fase 1)

Base: `diagnostico.md` con las decisiones de Sofía del 2026-10-07 (P1–P9). Requisitos en EARS; cada uno con criterios Dado/Cuando/Entonces.

**Marcas** (frente a `develop` en `c8fc428`): ✅ ya implementado · 🟡 parcial (hay base que se reutiliza) · ⬜ falta.
**Entregas** (P8): **E1** motor + matriz + historial + cierre de rutas (con migraciones) · **E2** lectura por rol + línea de tiempo del cliente · **E3** tiempo real + respaldo + endpoint de admin.

**HU:** como cliente o administrador, quiero ver la transición en tiempo real de los 10 hitos para garantizar la trazabilidad. Criterios: transición fluida entre los 10 estados operativos; timestamp automático por cambio.

---

## 0. Decisiones incorporadas y puntos por confirmar

**Decisiones fijas:** P1 función `cambiar_estado_servicio` (SECURITY DEFINER, solo `service_role`, `search_path` fijo) llamada por un caso de uso del backend · P2 `proteger_campos_servicio` bloquea `estado` y `conductor_id` a todo usuario de la app (incluido admin), sin marca de transacción · P3 matriz (§2) · P4 asignación solo por admin · P5 Realtime sobre `servicios` por `id`, solo como disparador, sin migración · P6 historial inmutable con columnas `actor`, `rol` y `motivo` · P7 dos endpoints de lectura con DTO distinto · P8 tres entregas · P9 BPMN ya contrastado.

**Lo que verifiqué leyendo las definiciones reales (consulta del 2026-10-07):**
- `es_usuario_app()` es `current_user in ('authenticated','anon')`. Dentro de una función `SECURITY DEFINER`, `current_user` es el dueño, así que da falso. `cancelar_servicio` ya funciona así hoy. **No hace falta marca de transacción para el candado**; falta confirmar el dueño real de las funciones (segunda consulta, `duenos_de_funciones`).
- ⚠ **Una precisión sobre el mecanismo de actor/rol/motivo.** `registrar_cambio_estado` también es `SECURITY DEFINER`, así que dentro del trigger `es_usuario_app()` **siempre** da falso: el trigger no puede distinguir «vengo del motor» de «un usuario fijó la variable». Lo que lo protege es otra cosa: (1) `set_config(..., true)` vale solo en esa transacción, y cada llamada de la API de Supabase es su propia transacción; (2) el candado impide que un usuario de la app cambie `estado`; (3) las únicas rutas que sí cambian `estado` y no son el motor (`cancelar_servicio`, llave de servicio) son de confianza. **Entonces el riesgo real es que una función pública fije variables con datos del usuario y luego cambie el estado en la misma transacción.** La segunda consulta lista las funciones públicas que usan `set_config` (`funciones_publicas_que_usan_set_config`). Si sale vacía, el mecanismo es seguro; si no, propongo en `design.md` que el motor inserte él mismo la fila del historial y el trigger la omita.
- `anonimizar_cuenta` **no toca `historial_estados`** (la migración 1 solo lista `cambiado_por` en una comprobación de FKs, y `test:hu33` S8 prueba que no crea filas). El historial se conserva.
- El enum `estado_conductor` (columna `estado_disponibilidad`) tiene `disponible`, `ocupado` e `inactivo`. El enum `estado_verificacion` tiene `pendiente`, `verificado` y `rechazado` (**no** `aprobado`). Falta confirmar qué columna de `conductores` lo usa y si existe `es_conductor_verificado()` con ese criterio.
- `historial_estados` solo tiene la FK a `servicios`; ninguna función de la API ni política de otra tabla depende de `admin_todo` sobre el historial (el código de la app y del backend **no** menciona `historial_estados`; solo los scripts de prueba). Falta confirmar funciones y políticas en la base (`funciones_que_mencionan_historial_estados`, `politicas_de_otras_tablas…`).
- **`DELETE` sobre `servicios`:** `admin_todo` es `ALL`, así que **un admin con su token puede borrar un servicio y, por el `ON DELETE CASCADE`, todo su historial**. Ningún código de la app o del backend borra servicios con token de usuario (solo scripts con llave de servicio). Propongo revocar `DELETE` y `TRUNCATE` de `authenticated` y `anon` sobre `servicios` **en una migración aparte**, con tu aprobación (ver RF-18). Falta confirmar los privilegios reales (`privilegios_tablas`).

**Supuestos míos que necesito que confirmes (no los inventé: son lo que dejó sin definir tu respuesta):**
- **S1.** Una acción del admin que **no** sea la asignación ni la finalización lleva motivo, **incluido el avance de un solo paso** hecho en nombre del conductor (es una intervención).
- **S2.** El admin **no** puede dejar un servicio en `solicitado` (volver atrás hasta ahí) ni saltar desde `solicitado` a un hito posterior: desasignar y reasignar es de la HU08. Las correcciones se mueven solo entre los hitos 2 a 10.
- **S3.** `servicio_finalizado` solo se alcanza desde `vehiculo_entregado`, por admin o sistema; ningún salto de corrección llega a él.
- **S4.** Motivo: mínimo 10 y máximo 500 caracteres, sin contar espacios de los extremos.
- **S5.** La cancelación del admin por el motor deja `cancelado_at = now()` y `cancelado_por = actor`, y **no** calcula `cobro_desplazamiento` (queda como está): el cobro es de la HU29. **¿Confirmas?** El admin ya puede cancelar con la RPC `cancelar_servicio`, que sí lo calcula; esta ruta queda sin tocar.
- **S6.** Hora «en America/Bogota»: Colombia no tiene horario de verano, así que se calcula con el desfase fijo UTC−5, sin `Intl` ni dependencias (hoy la app no formatea con zona horaria).
- **S7.** `actor` se conserva aunque la cuenta se elimine (el `id` queda huérfano; sin FK, y los datos personales se anonimizan en `clientes`/`conductores`). **¿Prefieres anular `actor` al anonimizar?** Recomiendo conservarlo.

---

## 1. Actores y términos

- **Actores válidos en el registro:** `cliente`, `conductor`, `admin`, `sistema`. Quien llama es siempre el backend con la llave de servicio; el backend pasa a la función el actor (id), su rol y el motivo.
- **Conductor asignado:** el conductor cuyo `id` es `servicios.conductor_id`.
- **Hitos:** los 10 estados operativos en el orden del enum: 1 `solicitado`, 2 `conductor_asignado`, 3 `en_camino_recogida`, 4 `inspeccion_inicial`, 5 `en_camino_lavadero`, 6 `en_lavadero`, 7 `lavado_en_proceso`, 8 `lavado_terminado`, 9 `en_camino_regreso`, 10 `vehiculo_entregado`. **Terminales:** `servicio_finalizado` (F) y `cancelado` (X); no son un hito 11.

## 2. Matriz de transiciones (origen × destino × rol)

Clave de cada celda — **C**: conductor asignado a ese servicio · **A**: admin sin motivo · **M**: admin con motivo obligatorio · **S**: sistema · **—**: prohibido para todos · **=**: mismo estado (no es transición: respuesta idempotente, sin fila nueva). **El cliente no figura en ninguna celda**: no avanza ni cancela por el motor (cancela por sus rutas actuales).

| Origen \ Destino | 1 sol | 2 asig | 3 recog | 4 insp | 5 lav | 6 enLav | 7 proc | 8 term | 9 regr | 10 entr | F fin | X canc |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **1 solicitado** | = | A | — | — | — | — | — | — | — | — | — | M |
| **2 conductor_asignado** | — | = | C·M | M | M | M | M | M | M | M | — | M |
| **3 en_camino_recogida** | — | M | = | C·M | M | M | M | M | M | M | — | M |
| **4 inspeccion_inicial** | — | M | M | = | C·M | M | M | M | M | M | — | — |
| **5 en_camino_lavadero** | — | M | M | M | = | C·M | M | M | M | M | — | — |
| **6 en_lavadero** | — | M | M | M | M | = | C·M | M | M | M | — | — |
| **7 lavado_en_proceso** | — | M | M | M | M | M | = | C·M | M | M | — | — |
| **8 lavado_terminado** | — | M | M | M | M | M | M | = | C·M | M | — | — |
| **9 en_camino_regreso** | — | M | M | M | M | M | M | M | = | C·M | — | — |
| **10 vehiculo_entregado** | — | M | M | M | M | M | M | M | M | = | A·S | — |
| **F servicio_finalizado** | — | — | — | — | — | — | — | — | — | — | = | — |
| **X cancelado** | — | — | — | — | — | — | — | — | — | — | — | = |

**Resumen por rol (lo que debe probar la tabla completa de pruebas, 12×12×4 = 576 casos):**
- **Conductor asignado:** solo 8 pares, de a un paso: 2→3, 3→4, 4→5, 5→6, 6→7, 7→8, 8→9, 9→10. Nunca asigna, cancela ni finaliza. Un conductor que **no** es el asignado no puede nada.
- **Admin:** asignar (1→2, sin motivo, con el conductor como parámetro) · finalizar (10→F, sin motivo) · cancelar (1, 2 o 3 → X, con motivo) · corregir entre los hitos 2 a 10 (retroceder, saltar o avanzar un paso, con motivo).
- **Sistema:** solo 10→F.
- **Cliente:** ninguno.
- **Terminales:** ninguna salida para nadie, tampoco para el admin (HU22: sin modificaciones posteriores).

**Ganchos (registrados, NO implementados):** HU15 sobre el destino `en_camino_lavadero` (exigirá reporte inicial aceptado) y HU22 sobre `servicio_finalizado` (exigirá pago y entrega). Mientras no existan, esas reglas **no se aplican**; el README lo dirá.

---

## 3. Requisitos funcionales

### RF-01 Una sola puerta para cambiar de estado — E1 — ⬜
**EARS:** El sistema SHALL cambiar `servicios.estado` únicamente mediante la función `cambiar_estado_servicio` (SECURITY DEFINER, `search_path` fijo), con `EXECUTE` solo para `service_role` y revocado de forma explícita a `public`, `anon` y `authenticated`, invocada por un único caso de uso del backend.
- **Dado** un usuario de la app, **cuando** intenta llamar la función por la API de Supabase, **entonces** recibe «permission denied».
- **Dado** que el backend es el único autorizado, **cuando** llama a la función, **entonces** pasa servicio, estado esperado, estado destino, actor (id), rol, motivo y, solo en la asignación, el conductor.
- **Hoy:** la única ruta del backend es `cancelar()` (solo `solicitado`); `cancelar_servicio` y `cancelar()` **siguen siendo dos rutas de cancelación con reglas distintas** (HU29) y no se tocan.

### RF-02 Matriz de transiciones — E1 — 🟡
**EARS:** La función SHALL aceptar solo los pares de la matriz de §2 para el rol recibido y rechazar cualquier otro sin cambiar datos.
- **Dado** un par prohibido, **cuando** se pide, **entonces** responde un conflicto 409 con mensaje en español («No se puede pasar de X a Y»), no cambia `servicios` ni crea fila de historial.
- **Dado** un estado desconocido para el enum, **cuando** se pide, **entonces** responde 400.
- **Dado** la matriz, **entonces** vive como **un solo dato** (una tabla en la base y una constante en el backend/app) y una prueba **compara que las dos coinciden** (la app solo necesita el orden de los hitos).
- **Hoy:** `SECUENCIA_ACTIVA` y `ESTADOS_NO_ACTIVOS` ya existen en la app y el backend; falta la matriz con roles.

### RF-03 Rol y vínculo del actor — E1 — ⬜
**EARS:** El caso de uso SHALL validar el rol del actor con el JWT; la función SHALL validar además el vínculo con el servicio.
- **Dado** un conductor que **no** es el asignado a ese servicio, **cuando** intenta avanzarlo, **entonces** recibe 404 (no revela que existe).
- **Dado** un cliente, **cuando** intenta cualquier transición por el motor, **entonces** recibe 403.
- **Dado** un admin, **entonces** la acción queda registrada con `rol = admin`.
- **Dado** el actor `sistema`, **entonces** solo puede pedir 10→F y no lo puede fijar ningún cliente HTTP.

### RF-04 Asignación del conductor (1→2) — E1 — ⬜
**EARS:** WHEN un admin asigna, el sistema SHALL recibir el conductor como parámetro, fijar `conductor_id` y `estado = conductor_asignado` en el mismo `UPDATE`, y NO SHALL cambiar la disponibilidad del conductor (HU08).
- **Dado** un conductor inexistente, **cuando** el admin asigna, **entonces** 404 con mensaje claro y sin cambios.
- **Dado** un conductor con verificación distinta de `verificado` (la columna real y el valor se confirman con la segunda consulta; **no** `aprobado`), **entonces** 409 «El conductor no está verificado».
- **Dado** un conductor con `estado_disponibilidad = 'inactivo'` (por ejemplo, el anonimizado por la HU33), **entonces** 409 «El conductor no está disponible».
- **Dado** un conductor `ocupado`, **entonces** se permite (la regla fina de ocupación es de la HU08).
- Recomendación (a confirmar): rechazar también cuentas de conductor que no estén `activa` en `estado_cuenta` (HU33).

### RF-05 Avance del conductor — E1 — ⬜
**EARS:** WHEN el conductor asignado pide el siguiente hito, el sistema SHALL avanzar un solo paso.
- **Dado** `en_camino_recogida`, **cuando** el conductor pide `inspeccion_inicial`, **entonces** el servicio queda en `inspeccion_inicial` y hay una fila nueva.
- **Dado** que pide un salto (p. ej. `en_camino_recogida` → `lavado_en_proceso`), **entonces** 409 sin cambios.
- **Dado** que pide `servicio_finalizado` o `cancelado`, **entonces** 403/409 sin cambios.

### RF-06 Intervención del admin — E1 — ⬜
**EARS:** WHEN un admin corrige, cancela por el motor o interviene, el sistema SHALL exigir un motivo (S4) y registrarlo junto con su `id` y rol.
- **Dado** una corrección sin motivo o con motivo de menos de 10 caracteres, **entonces** 400 «Escribe el motivo (mínimo 10 caracteres)» y sin cambios.
- **Dado** una corrección válida (p. ej. de `en_lavadero` a `en_camino_lavadero`), **entonces** el servicio cambia y la fila guarda `actor`, `rol = admin` y `motivo`.
- **Dado** una cancelación del admin desde `solicitado`, `conductor_asignado` o `en_camino_recogida`, **entonces** queda `cancelado` con `cancelado_at`, `cancelado_por` y motivo (S5); desde cualquier otro estado, 409.
- **Dado** un servicio terminal, **entonces** ni el admin lo modifica.

### RF-07 Finalización — E1 — ⬜
**EARS:** WHEN el admin o el sistema piden `servicio_finalizado`, el sistema SHALL permitirlo solo desde `vehiculo_entregado`.
- **Dado** `vehiculo_entregado`, **cuando** admin o sistema piden finalizar, **entonces** queda `servicio_finalizado` con su fila.
- **Dado** un conductor, **cuando** pide finalizar, **entonces** se rechaza.
- **Dado** cualquier otro origen, **entonces** 409.
- Gancho HU22 documentado, **sin implementar**.

### RF-08 Atomicidad e idempotencia — E1 — ⬜
**EARS:** La función SHALL aplicar el cambio con `UPDATE … WHERE id = $1 AND estado = $esperado`; si no afecta fila, SHALL distinguir entre «ya estaba en el destino» y «estado inesperado».
- **Dado** dos peticiones simultáneas con el mismo origen y destino, **entonces** una cambia el estado y la otra recibe éxito idempotente, y **solo hay una fila nueva** en el historial.
- **Dado** dos peticiones simultáneas con el mismo origen y destinos distintos, **entonces** una gana y la otra recibe 409 «El servicio cambió de estado; vuelve a cargarlo».
- **Dado** una repetición de una transición ya aplicada (reintento por red), **entonces** éxito sin error ni fila nueva.
- **Dado** que el servicio no existe, **entonces** 404.
- **Hoy:** `cancelar()` ya compara el estado y es idempotente (✅ para esa ruta).

### RF-09 Timestamp del servidor, una fila por cambio real — E1 — ✅
**EARS:** WHEN el estado cambia de verdad, el sistema SHALL guardar una fila con la fecha y hora del servidor (`now()`); WHEN no cambia, NO SHALL guardar ninguna.
- **Hoy:** `created_at` es `timestamptz` con default `now()`; el trigger compara con `is distinct from`; 0 duplicados y 0 huecos medidos. **Sin corrección.**
- **Dado** que la app o el backend envíen una hora, **entonces** se ignora: la hora la pone la base.
- **Dado** el orden, **entonces** se define por `created_at` y, en empate, por el orden del enum de `estado` (y por `id` solo como último recurso).

### RF-10 Actor, rol y motivo en el historial — E1 — ⬜
**EARS:** El historial SHALL tener tres columnas **nulables**: `actor` (uuid, **sin FK** a `auth.users`), `rol` (CHECK contra `cliente`, `conductor`, `admin`, `sistema`) y `motivo` (texto).
- **Dado** un cambio del motor, **entonces** la fila trae actor, rol y, si aplica, motivo; las filas antiguas conservan los tres en nulo (no se rellenan).
- **Dado** una cancelación por `cancelar_servicio` o por `cancelar()`, **entonces** la fila **no cambia de comportamiento** (HU29): `cambiado_por` como hoy; el rol queda nulo salvo que `design.md` proponga un relleno compatible.
- **Dado** el mecanismo de transmisión (variables de transacción), **entonces** el trigger las lee solo si el motor las fijó para ese mismo servicio, y se verifica que ninguna función pública las pueda fijar (ver §0).

### RF-11 Cierre de las rutas que esquivan el motor — E1 — ⬜
**EARS:** `proteger_campos_servicio` SHALL rechazar, para todo usuario de la app (`es_usuario_app()`), incluido el admin, cualquier cambio de `estado` y de `conductor_id`.
- **Dado** un conductor con su token, **cuando** hace `UPDATE servicios SET estado = 'servicio_finalizado'`, **entonces** la base responde con error.
- **Dado** un conductor con su token, **cuando** intenta tomar un servicio `solicitado` (poner su `conductor_id`), **entonces** error.
- **Dado** un admin con su token, **cuando** cambia `estado` directo, **entonces** error; debe usar el endpoint.
- **Dado** `cancelar_servicio` (SECURITY DEFINER), **entonces** sigue funcionando sin cambios.
- **Dado** el backend con la llave de servicio, **entonces** no se afecta.
- Los demás campos (p. ej. `indicaciones_acceso`, `kilometraje_reportado`) siguen editables como hoy.
- **Aviso obligatorio al equipo:** la HU08 deberá pasar por el motor; y HU15/HU22 también.

### RF-12 Historial inmutable — E1 — ⬜
**EARS:** Los usuarios de la app NO SHALL poder insertar, actualizar, borrar ni truncar filas de `historial_estados`.
- **Dado** un token de usuario (incluido admin), **cuando** hace `INSERT`, `UPDATE` o `DELETE`, **entonces** permiso denegado.
- **Dado** `admin_todo`, **entonces** se reemplaza por una política solo de `SELECT` para admin; `participantes_ven_historial` se conserva.
- **Dado** el trigger (SECURITY DEFINER), **entonces** sigue escribiendo.
- **Dado** otra HU, **entonces** ninguna depende de `admin_todo` sobre esa tabla (a confirmar con la segunda consulta).

### RF-13 Servicios no borrables desde la app — E1 — ⬜ (migración aparte, con tu aprobación)
**EARS:** Los usuarios de la app NO SHALL poder borrar ni truncar `servicios` (el `ON DELETE CASCADE` borraría el historial).
- **Dado** un admin con su token, **cuando** hace `DELETE` sobre `servicios`, **entonces** permiso denegado.
- **Dado** los scripts de prueba, **entonces** usan la llave de servicio y no se afectan.
- Sujeto a los privilegios reales (`privilegios_tablas` de la segunda consulta).

### RF-14 Cuentas eliminadas (HU33) — E1 — 🟡
**EARS:** El historial SHALL conservarse íntegro al anonimizar una cuenta, y el motor NO SHALL fallar por un `actor` huérfano.
- **Dado** que el actor fue anonimizado y eliminado de Auth, **cuando** se consulta la trazabilidad, **entonces** el cliente no ve actor y el admin ve un id huérfano sin datos personales.
- **Dado** que `anonimizar_cuenta` no toca el historial, **entonces** no se modifica (S7).
- **Dado** un servicio de un cliente anonimizado, **entonces** el motor lo trata igual (no hay FK que bloquee).

### RF-15 Línea de tiempo del cliente (backend) — E2 — ⬜
**EARS:** WHEN el cliente consulta `GET /servicios/:id/trazabilidad`, el sistema SHALL devolver solo la trazabilidad de **su** servicio.
- **Dado** un servicio de otro cliente o inexistente, **entonces** 404 (nunca 403).
- **Dado** el DTO del cliente, **entonces** contiene por hito: `estado`, `fechaHora` (ISO UTC) y su situación (completado/actual/pendiente); **no** contiene `actor`, `id` internos, motivo, conductor, cédula, teléfono ni licencia. Como máximo, si aporta valor, el rol visible («Conductor», «Sistema»).
- **Dado** el orden, **entonces** lo fija el servidor (RF-09).
- **Dado** un conductor, **entonces** esta HU **no** crea endpoint propio para él (queda fuera, con nota: sus pantallas son de las HU13/14/16/18; la RLS actual `participantes_ven_historial` ya le permite leer lo suyo).

### RF-16 Línea de tiempo del cliente (app) — E2 — ⬜
**EARS:** El detalle del servicio SHALL mostrar una línea de tiempo vertical con los 10 hitos.
- **Dado** un servicio en `lavado_en_proceso`, **entonces** los hitos 1–6 salen completados con su hora, el 7 resaltado como actual y 8–10 atenuados **sin hora**.
- **Dado** que la hora viene en UTC, **entonces** se muestra en **America/Bogota** (S6), con formato legible y el mismo 12/24 h que usa la app.
- **Dado** un hito pendiente, **entonces** no hay hora ni «estimada».
- **Dado** un servicio cancelado, **entonces** la línea muestra hasta donde llegó más el cierre «Cancelado» con su hora; **dado** un servicio finalizado, los 10 completados más «Finalizado».
- **Dado** que falte la hora de un hito completado (historial viejo o dato ausente), **entonces** se muestra el nombre sin hora, nunca `NaN`, `undefined` ni `null`.
- Se reutilizan `NOMBRES_ESTADO`, `SECUENCIA_ACTIVA` y los tokens; sin hexadecimales sueltos.
- Se integra en el detalle que ya existe (`(app)/servicios/[id]`), no en una pantalla nueva.

### RF-17 Coherencia con la tarjeta de Home — E2 — 🟡
**EARS:** La tarjeta de Home («Paso N de 10») y el detalle SHALL calcular el progreso con la misma función (`progresoServicio`) y la misma fuente.
- **Dado** un cambio de estado, **cuando** el cliente vuelve a Home, **entonces** la tarjeta y el detalle muestran el mismo paso.
- **Dado** que ya existe `progresoServicio`, **entonces** no se crea una segunda lógica paralela.

### RF-18 Transición fluida — E2 — ⬜
**EARS:** WHEN llega un cambio, la línea de tiempo SHALL animarse de forma breve y sin saltos de diseño.
- **Dado** la opción «reducir movimiento» del teléfono, **entonces** no hay animación.
- **Dado** un cambio, **entonces** el diseño no se desplaza (cada hito reserva su alto) y la animación usa `Animated`/`LayoutAnimation` de React Native, sin dependencias.
- **Dado** «actualizado hace …», **entonces** solo se muestra si hay una lectura real y su hora viene del último dato recibido.

### RF-19 Actualización en tiempo real — E3 — ⬜
**EARS:** WHILE el detalle del servicio esté abierto, la app SHALL suscribirse a `servicios` filtrada por `id` con la sesión del usuario (RLS) y, WHEN llegue un evento, SHALL volver a leer la trazabilidad.
- **Dado** que el evento trae la fila completa, **entonces** su contenido **no se usa ni se registra en logs** (trae la dirección); solo dispara la relectura.
- **Dado** que se pierde y recupera el canal, **entonces** al volver a `SUBSCRIBED` se relee siempre (reconciliación).
- **Dado** el estado del canal `CHANNEL_ERROR`, `TIMED_OUT` o `CLOSED`, **entonces** la app empieza un polling de respaldo (~15 s) y lo detiene al volver a `SUBSCRIBED`.
- **Dado** que la app vuelve a primer plano, **entonces** relee.
- **Dado** que se sale de la pantalla, **entonces** se cierra el canal y se detiene el polling (cero canales abiertos).
- **Dado** que la app refresca su sesión, **entonces** se renueva el token del canal con `setAuth`.
- **Dado** eventos duplicados o fuera de orden, **entonces** la pantalla nunca retrocede: cada respuesta lleva un número de secuencia y se descarta la más vieja que la ya aplicada.
- **Dado** el indicador de conexión, **entonces** solo aparece si se sabe con certeza (canal caído → la pantalla lo dice y usa el respaldo).
- **Sin migración**: `servicios` ya está en `supabase_realtime`.

### RF-20 Trazabilidad del administrador — E3 — ⬜
**EARS:** WHEN un admin consulta `GET /admin/servicios/:id/trazabilidad` (`@Roles('admin')`), el sistema SHALL devolver la trazabilidad de **cualquier** servicio con actor (rol e id interno) y motivo.
- **Dado** un token que no es de admin, **entonces** 403; **dado** un servicio inexistente, 404.
- **Dado** el DTO del admin, **entonces** es distinto del del cliente y **no** incluye datos personales del conductor (cédula, teléfono, licencia).
- **Sin pantalla de admin** (HU26).

### RF-21 Endpoint del motor — E1 — ⬜
**EARS:** El backend SHALL exponer el caso de uso para conductor y admin (ruta por definir en `design.md`) sin que el cliente envíe actor, rol ni hora.
- **Dado** el cuerpo, **entonces** solo lleva servicio, destino, estado esperado, motivo y (en la asignación) conductor; el actor y el rol salen del JWT.
- **Dado** `@Roles('cliente')` en la clase `ServiciosController`, **entonces** el nuevo controlador es aparte.

### RF-22 Observabilidad — E1 — ⬜
**EARS:** El motor SHALL registrar en log cada rechazo con servicio, origen, destino, rol y código del motivo.
- **Dado** el log, **entonces** no contiene direcciones, nombres, correos ni teléfonos, y **tampoco el texto libre del motivo del admin**.
- **Dado** un evento de Realtime, **entonces** no se registra su contenido (RF-19).

### RF-23 Ganchos documentados — E1 — ⬜
**EARS:** El motor SHALL admitir precondiciones por destino sin reescribirse (HU15 → `en_camino_lavadero`; HU22 → `servicio_finalizado`), sin implementarlas.
- **Dado** el README, **entonces** explica cómo enchufarlas y que mientras HU15/HU22 no existan **no se aplican**.

---

## 4. Requisitos no funcionales

| # | Requisito | Entrega |
|---|---|---|
| RNF-01 | Nada inventado: ningún `NaN`, `undefined` ni `null` en pantalla; sin hora para hitos pendientes. | E2 |
| RNF-02 | El cliente no ve actor, ids internos, motivo ni datos del conductor; no se muestra su rol propio. | E2 |
| RNF-03 | Mensajes en español; objetivos táctiles ≥ 44 dp; funciona con texto grande y ~320 dp; ningún texto desbordado; `tipografia` y tokens de `core/ui/tema.ts`; safe area. | E2 |
| RNF-04 | Sin dependencias nuevas; funciona en Expo Go con `supabase-js` ya instalado. | E3 |
| RNF-05 | Sin canales ni temporizadores abiertos al salir de la pantalla. | E3 |
| RNF-06 | Migraciones **compatibles hacia atrás**: columnas nuevas nulables; sin tocar FKs entre tablas públicas; cada una con su verificación y su reversa; **las ejecuta Sofía, antes de lo que dependa de ellas**, tras avisar al equipo. | E1 |
| RNF-07 | Cambios mínimos en funciones y triggers compartidos con HU06, HU08, HU15, HU22, HU28, HU29 y HU33. | E1 |
| RNF-08 | Línea base a no empeorar: tsc 0 errores; pruebas de la app ≥ 648 y del backend ≥ 691; `expo lint` 3 errores y 7 advertencias; backend lint 3 advertencias; e2e con 1 fallo previo (429). | todas |
| RNF-09 | Rendimiento razonable: la relectura es una consulta por servicio con el índice existente; el polling solo corre con el canal caído. | E3 |
| RNF-10 | Sin llaves en el repositorio; sin cambios en `legal/`; ninguna escritura en la base compartida por parte de Claude. | todas |

## 5. Inventario: pruebas y scripts que escriben `estado` con token de usuario

Leído del código, **sin ejecutar ninguno**. Los que usan la llave de servicio no se afectan; los de token de usuario se adaptan en las tareas.

| Script / prueba | Qué hace con token de usuario | Efecto de RF-11/12/13 |
|---|---|---|
| `probar-rls-hu06.mjs:152` | `update({estado:'cancelado'})` con token del cliente; **espera que falle** | Sigue fallando. Sin cambio. |
| `probar-rls-hu06.mjs:271` | intenta volver a `solicitado` con token; espera que falle | Sigue fallando. |
| `probar-rls-hu06.mjs:282` | `rpc('cancelar_servicio')` con token (informativo) | Sin cambio (`SECURITY DEFINER`). |
| `probar-rls-hu06.mjs:175,177,179` | `insert`/`update`/`delete` en `historial_estados` con token; espera 42501 o cero filas | Sigue fallando; **revisar que acepte `42501`** (permiso denegado) además de cero filas. |
| `probar-rls-hu06.mjs:157,159` | `delete` de `servicios` con token; espera que falle | Sigue fallando (con 42501 si se aprueba RF-13). |
| `probar-flujo-hu28.mjs`, `probar-flujo-hu33.mjs` | inician sesión para llamar a la API; el estado lo siembran con la llave de servicio | Sin cambio. |
| `probar-rls-hu05/28/32.mjs` | no escriben `estado` | Sin cambio. |
| Pruebas e2e y unitarias del backend | repositorio en memoria | Sin cambio. |

## 6. Fuera de alcance (con ganchos)

Asignación automática (HU08) · mapa y GPS (HU11/12) · reporte de estado inicial y su bloqueo (HU15) · pantallas del conductor (HU13/14/16/18) · pago y cierre automático (HU21/22) · push · panel de admin (HU26) · cambios de reglas de cancelación (HU29) · precios · desasignar o reasignar el conductor (HU08) · endpoint propio del conductor para ver su trazabilidad.

## 7. Resumen de estado

| Ya implementado ✅ | Parcial 🟡 | Falta ⬜ |
|---|---|---|
| RF-09 (hora del servidor, una fila por cambio real) | RF-02 (base de secuencia), RF-14 (historial conservado por la HU33), RF-17 (`progresoServicio`) | RF-01, 03–08, 10–13, 15, 16, 18–23 |

## 8. Avisos al equipo previstos

1. `proteger_campos_servicio` bloqueará `estado` y `conductor_id` a todo usuario de la app (HU08, HU15, HU22 deben pasar por el motor).
2. `registrar_cambio_estado` leerá actor, rol y motivo de variables de transacción (compatible: sin variables, se comporta como hoy).
3. `historial_estados`: tres columnas nuevas nulables; escritura revocada a la app; `admin_todo` solo lectura.
4. (Con aprobación) `DELETE` y `TRUNCATE` revocados sobre `servicios` a la app.
5. Dos rutas de cancelación siguen con reglas distintas (HU29).

## 9. Lo que necesito de ti para cerrar la Fase 1

1. **👤 Ejecutar** [01-consulta-verificaciones.sql](sql/01-consulta-verificaciones.sql) (solo lectura, un JSON, sin datos personales) y pasarme `diagnostico_hu09_b`. **No bloquea** aprobar este documento: sus resultados se incorporan en `design.md` y, si algo contradice un requisito, te lo diré antes.
2. Confirmar o corregir **S1 a S7**.
