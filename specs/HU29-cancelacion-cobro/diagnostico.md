# HU29 · Cancelación y cobro de la tarifa de desplazamiento — Diagnóstico (Fase 0)

Fecha: 2026-10-09 · Rama: `feature/HU29-cancelacion-cobro` (desde `develop` en `ff2b1d4`) · Consulta de base: `consultas/C0-diagnostico.sql`, ejecutada por Sofía el 2026-10-10 00:43 UTC.
Nada de código ni de base se ha cambiado. Este documento incorpora las decisiones de Sofía tras la Fase 0 (D1–D10 de su mensaje).

---

## 1. Estado de la rama y de la HU09

- La HU09 **no está en curso: está fusionada en `develop`** (PR #17, 2026-10-08). No quedan commits suyos fuera de `develop`. Las migraciones M1, M2, M3 (candado) y M4a **están ejecutadas**; lo confirma la base: `proteger_campos_servicio` = md5 `2caa074a…` (el «ya aplicada» de M3), `registrar_cambio_estado` = `ed8f3653…` (el «ya aplicada» de M1), `cambiar_estado_servicio` existe con `EXECUTE` solo para `service_role`, y la tabla `transiciones_estado` existe. M4b (revocar `anon`) sigue opcional y pendiente.
- Ninguna rama remota tiene trabajo de cancelación o cobro sin integrar. Desde la HU09 entraron HU35 (SIMIT), HU11 (GPS del conductor) y HU27 (RUNT); no tocan estos objetos (HU11 agrega una migración de `ubicaciones_conductor` y publica tablas en realtime).
- **Archivos y objetos que tocan HU29 y HU09 a la vez:**

| Objeto | HU09 | HU29 |
|---|---|---|
| `cancelar_servicio(uuid)` | M3 la dejó intacta a propósito (SECURITY DEFINER esquiva el candado) | se **cierra a `authenticated`** (no se borra) |
| `registrar_cambio_estado` (trigger del historial) | M1 le agregó actor/rol/motivo vía `motor.*` | **no se modifica**: la función nueva fija las mismas variables `motor.*` |
| `proteger_campos_servicio` | M3 | **no se modifica** (ver §5, D7) |
| `cambiar_estado_servicio` / `transiciones_estado` | M2 | no se modifican; el admin sigue cancelando por aquí (con motivo, sin cobro) |
| `backend/scripts/probar-flujo-hu09.mjs:730` | prueba «el admin cancela con la RPC» | se adapta (el admin cancela por el motor) |
| `backend/scripts/probar-rls-hu06.mjs:274-289` | comprobación informativa con la RPC y token de cliente | se adapta (ahora debe fallar por permisos) |

---

## 2. Mapa de las rutas de cancelación hoy

| | R1 · Backend `POST /servicios/:id/cancelar` | R2 · RPC `cancelar_servicio(uuid)` | R3 · Motor HU09 `POST /servicios/:id/transicion` | R4 · App |
|---|---|---|---|---|
| Quién | Cliente dueño (llave de servicio) | Cliente dueño **o admin**, por `auth.uid()` (`es_cliente_de`/`es_admin`); **`authenticated` tiene EXECUTE** | Admin, con motivo ≥ 10 caracteres | Solo usa R1 (`cancelarServicio`, `servicios.api.ts`) |
| Estados | solo `solicitado` | `solicitado`, `conductor_asignado`, `en_camino_recogida` | los mismos tres | muestra el botón mientras el servicio esté activo |
| Plazo | **bloquea entre 0 y 2 h (409)**; ≥ 2 h y hora vencida sí ([reglas-acciones.ts:46-53](../../backend/src/servicios/domain/reglas-acciones.ts#L46-L53)) | **no hay plazo**: cancela siempre | sin plazo | recibe `acciones.puedeCancelar`/`motivoNoCancelar` del backend |
| Cobro | nunca escribe cobro | `cobro_desplazamiento = (conductor_id is not null and recogida − now() < 2 h)` (boolean); con la hora vencida **y** conductor → `true` | no calcula cobro (queda `false`) | ninguno |
| `cancelado_at` | reloj del backend | `now()` | `now()` | — |
| `cancelado_por` | userId | `auth.uid()` | actor | — |
| Historial (`rol`, `cambiado_por`) | rol nulo, `cambiado_por` nulo | rol nulo, `cambiado_por = auth.uid()` | rol `admin`, motivo | — |
| Idempotencia | sí (200 si ya estaba cancelado) | **no**: la segunda vez lanza «ya no se puede cancelar (estado: cancelado)» | sí (`idempotente`) | doble toque bloqueado con una bandera |
| Ajeno/inexistente | 404 | «No autorizado» / «El servicio no existe» (excepción, no 404) | 404 | — |
| Concurrencia | `UPDATE … WHERE estado='solicitado'` | `select … for update` + update | `UPDATE … WHERE estado = esperado` | — |

App ([servicios/[id]/index.tsx:95-136, 198-204](../../frontend/src/app/(app)/servicios/%5Bid%5D/index.tsx)): el botón «Cancelar servicio» abre una alerta «¿Seguro que quieres cancelar?» con «Volver» / «Cancelar servicio» (destructivo); si el backend dice que no se puede, la alerta muestra el motivo sin llamar al servidor. **La app no llama nunca a la RPC** (solo la usan los dos scripts de prueba citados): cerrarla a `authenticated` no rompe la app.

## 3. La regla de las 2 h hoy

- **Constante:** `REGLAS_SOLICITUD.plazoMinimoMinutos = 120` ([reglas-solicitud.ts:27](../../backend/src/servicios/domain/reglas-solicitud.ts#L27)). Es **el mismo valor** que usan pedir (mínimo de anticipación), editar (`limiteEdicion`) y cancelar. Marcado «provisional, pendiente de Credilondon».
- **Se puede pedir con ≥ 120 min de anticipación** y franjas de 30 min, así que la ventana de cobro (< 120 min) **solo se alcanza dejando pasar el tiempo**: nadie pide «para dentro de 30 min».
- **Hora guardada:** `servicios.fecha_hora_recogida`, `timestamptz` NOT NULL (el prompt la llamaba `fecha_hora_programada`). La base trabaja en UTC; la zona de Colombia (−300 min) solo se aplica al validar franjas y al mostrar.
- **Cambio de significado:** la HU06 (D-14) **bloquea** entre 0 y 2 h; la HU29 lo reemplaza por cobro. `evaluarCancelacion` ya está diseñada para esto (RF-49 de la HU06).
- **Consecuencia importante de la regla de Sofía (D1):** `conductor_id` solo se llena al asignar (motor), de modo que `solicitado` **nunca** tiene conductor. Por tanto el cobro se da **solo en `conductor_asignado` y `en_camino_recogida` con < 120 min**. En `solicitado` siempre es gratis (incluida la hora vencida). Hoy no existe HU08, así que en la práctica **ningún servicio real llega a cobrarse** hasta que haya asignación.

## 4. De dónde sale el monto

**No existe.** `servicios.cobro_desplazamiento` es `boolean NOT NULL DEFAULT false`. C0 confirma: ninguna columna con `tarifa`/`desplaz`/`cobro`/`penal`/`umbral`/`plazo` salvo esa; `tipos_lavado` solo tiene `precio_base`; no hay tabla de configuración; `legal/` dice `[TARIFA DE DESPLAZAMIENTO]`. En `pagos` hay concepto `tarifa_desplazamiento` y `monto numeric NOT NULL CHECK (≥ 0)`, pero la tabla tiene **0 filas**. La HU33 usó 8000 solo en un script de prueba (cifra inventada, no es la tarifa).

**Propuesta de diseño (para `design.md`, con puerta de migración):**
1. **Un solo lugar de configuración en la base:** tabla de **una sola fila** `parametros_cancelacion` (`umbral_minutos integer NOT NULL CHECK (> 0)`, `tarifa_desplazamiento numeric NULL CHECK (≥ 0)`, restricción de fila única), RLS activa **sin políticas**, `SELECT` solo `service_role`. Umbral inicial 120 (sale del backlog); tarifa inicial **`NULL` = sin definir**. Cambiar la tarifa o el umbral es un `UPDATE` de una fila, sin migración de código.
2. **Monto cobrado guardado en el servicio:** columna nueva nulable `servicios.monto_cobro_desplazamiento numeric NULL CHECK (≥ 0)`, fijada al cancelar con la tarifa vigente en ese instante (un cambio posterior de tarifa no altera lo ya cobrado). `cobro_desplazamiento` (boolean) se conserva como «se aplicó cobro»; así es compatible hacia atrás.
3. **Tarifa `NULL`:** la cotización devuelve `aplicaCobro: true` y `monto: null` («valor por definir»); la pantalla **nunca lo muestra como número**. Ver pregunta P1 sobre si se permite cancelar con cobro mientras el monto no exista.
4. **La cifra la define Credilondon**; no se inventa ninguna. **Dependencia de negocio bloqueante para cerrar la HU.**

## 5. Decisiones de Sofía y verificación contra el código

| # | Decisión | Verificación / matiz |
|---|---|---|
| D1 | Cobro ⇔ `< 120 min` **y** conductor asignado; ≥ 120 min → no; sin conductor → no; vencida sin conductor → sin cobro | Coincide con la política HU28 §3 (filas 1–3) y con `cancelar_servicio`. **Difiere del backlog** (HU29: «menos de 2 h → sí se cobra», sin mencionar conductor): documentado, va a Credilondon. |
| D2 | Umbral propio de la cancelación, separado de `plazoMinimoMinutos` | Viable (§4.1). **Matiz:** hoy `conAcciones` (lista/detalle) llama a `evaluarCancelacion` en el backend. Para que el umbral viva en **un solo lugar** propongo que el backend **no** calcule plazo: `acciones.puedeCancelar` pasa a depender solo del estado, y el plazo/cobro lo da la cotización de la base. Así no hay un segundo umbral en TypeScript ni constante de «reflejo» que se desincronice. Para pruebas, el valor se lee de la misma fila. |
| D3 | Monto en columna nueva + tarifa en un lugar, sin inventar cifra | §4. |
| D4 | No crear filas en `pagos` | De acuerdo, y confirmado por la HU33: `bloqueo_cuenta` bloquea la eliminación con cualquier pago `pendiente` (`PAGO_PENDIENTE`) y sin HU21 no habría cómo pagarlo. La HU21 generará el pago desde `monto_cobro_desplazamiento`. Pregunta de negocio (e) abajo. |
| D5 | Conductor: nada que liberar | Confirmado: `estado_disponibilidad` tiene `disponible/ocupado/inactivo`, pero **ningún código escribe `ocupado`** (los únicos `update` son `disponible`/`inactivo` del interruptor de la HU11 y de la HU33/Didit). Hoy, 0 conductores en `ocupado` (2 disponibles, 5 inactivos). «Servicio activo» del conductor ([didit-licencia.service.ts:909-925](../../backend/src/didit/application/didit-licencia.service.ts#L909-L925)) filtra por estados que excluyen `cancelado`. El conductor conserva el `conductor_id` en la fila cancelada y la RLS `conductor_ve_asignados_y_disponibles` le sigue mostrando esa fila (historial), **sin contarla como activa**. `servicios` está en `supabase_realtime`: si la app del conductor se suscribe, recibe el cambio a `cancelado` (señal en la app, no push). Puerto `NotificadorCancelacion` solo registra el evento, sin datos personales. A verificar en `requirements.md`: que la pantalla del conductor (HU25) no pinte un `cancelado` como activo. |
| D6 | Historial por variables `motor.*`, `rol = 'cliente'`, motivo corto con código | **Cabe y se acepta:** `historial_estados_rol_check` permite `rol in ('cliente','conductor','admin','sistema')` y `historial_estados_motivo_check` permite hasta 500 caracteres; `registrar_cambio_estado` lee las variables solo si `motor.servicio = new.id`. Un motivo como `cobro:menos_de_2h;minutos=95` o `sin_cobro:2h_o_mas;minutos=130` mide ~40 caracteres. Sin datos personales. Con la llave de servicio `auth.uid()` es nulo: `cambiado_por` queda nulo y el actor en `actor`/`cancelado_por`, igual que en R1 hoy. |
| D7 | Función nueva con nombre nuevo, solo `service_role`; cerrar la RPC vieja | De acuerdo. **No hace falta tocar `proteger_campos_servicio`**: la función nueva es SECURITY DEFINER (dueño `postgres`), así `es_usuario_app()` da falso y el candado no actúa (lo dice el comentario de M3 y lo probó `test:hu09 --candado`). Cerrar = `REVOKE EXECUTE … FROM authenticated` sobre `cancelar_servicio(uuid)` (`anon`/`public` ya están sin permiso por C0); md5 vigente `246ceac2…` para la guarda. Reversa: `GRANT` de nuevo. |
| D8 | Admin cancela por el motor, sin cobro | Ya es así (R3: solo `admin` tiene filas hacia `cancelado`; con motivo). El motor no toca `cobro_desplazamiento`. Sin pantalla de admin. |
| D9 | Estados cancelables: `solicitado`, `conductor_asignado`, `en_camino_recogida` | Coincide con R2 y con las filas de R3. Contradice algo del código: (a) R1 solo `solicitado`; (b) mensaje `SERVICIOS_SOLICITADOS` de la HU33 y su prueba `probar-flujo-hu33.mjs:573` (`/cuando pase la hora de recogida/`); (c) `codigos.ts:26-27` (comentario sobre `SERVICIO_EN_CURSO`) y su mensaje «Podrás continuar cuando termine», que con conductor asignado deja de ser el único camino. Ver P6. |
| D10 | Cotizar y confirmar con 409 si cambió | Se mantiene (ver §8). |

## 6. Qué se reutiliza

- `Reloj` y `RelojSistema` (`domain/reloj.ts`): se siguen usando para editar. **La decisión de cancelar/cobrar usa el reloj de la base** (`now()`), no el del backend ni el del teléfono.
- El patrón de la HU09: función SECURITY DEFINER, `search_path = public, pg_temp`, `EXECUTE` solo `service_role`, variables `motor.*`, códigos `ES4xx` que el backend traduce a HTTP (`SupabaseMotorEstadosGateway`, `mensajes-transicion.ts`).
- `conAcciones`/`ServicioDetalle`/`acciones` (contrato de lista y detalle; **no** debe filtrar `cobro_desplazamiento` ni el monto: lo prueba `servicios-detalle-contrato.e2e-spec.ts:161`, que se mantiene).
- `EstadoCuentaGuard` (HU33) y el guard de políticas: la cancelación ya está exenta del de políticas (`servicios.controller.ts:73-74`); los endpoints nuevos heredan ambos.
- App: `formatearFechaHora` ([horario.ts:140](../../frontend/src/features/servicios/domain/horario.ts#L140)) y `UTC_OFFSET_COLOMBIA_MINUTOS` ([tarjeta.ts:8](../../frontend/src/features/servicios/domain/tarjeta.ts#L8)); `clasificarErrorAccion` (404/409); la prueba `sin-reloj-del-telefono.test.ts` (hay que agregar a su lista los archivos nuevos).
- Dato útil para el diseño: dentro de una transacción `now()` es fijo, así que **los bordes (119:59, 120:00, 120:01) se pueden probar de forma exacta en SQL con `BEGIN … ROLLBACK`** poniendo `fecha_hora_recogida = now() + interval '120 minutes' ± 1 s`, si la función usa `now()` (propongo `now()` y no `clock_timestamp()` para el cálculo, y el mismo valor para `cancelado_at`).

## 7. Discrepancias encontradas

| # | Dónde | Qué dice | Qué hay |
|---|---|---|---|
| X1 | Backlog HU29 vs política HU28 §3 vs base | «menos de 2 h → se cobra» | La política y `cancelar_servicio` cobran solo **con conductor asignado**. Se sigue la política (D1). |
| X2 | Notas del 18/09 | «máximo una hora antes» y «2 horas» | Rige el backlog v2 (2 h); umbral configurable en un solo lugar (D2). |
| X3 | Política §3 fila 4 («después de que el conductor **recogió** el vehículo no se puede cancelar») vs D9 | Recoger = llevarse el vehículo | La política §1 dice que el conductor solo lleva el vehículo **después de que el cliente acepte el reporte inicial**. Entre `inspeccion_inicial` y `en_camino_lavadero` el vehículo aún no se ha llevado, pero D9 ya no deja cancelar desde `inspeccion_inicial`. Es una **decisión de negocio** (¿se bloquea en `inspeccion_inicial` o en `en_camino_lavadero`?), y se cruza con la HU15 (desacuerdo sobre el reporte, sin cobro, §2). |
| X4 | Política §3 fila 1 y §6 | «Si ya pagaste, te devolvemos el valor total» | No hay pagos (HU21); los reembolsos quedan fuera. |
| X5 | App, `TEXTO_CANCELACION` ([politica-servicio.ts:20](../../frontend/src/features/servicios/domain/politica-servicio.ts#L20)) | «Puedes cancelar sin cargo hasta 2 horas antes de la recogida.» | Es texto **de la app**, no legal; la HU28 dejó escrito que la HU29 lo cambia. Su prueba (`PoliticaServicio.fuente.test.ts:36`) prohíbe hoy «tarifa de desplazamiento» en ese código, así que cambiarlo exige cambiar la prueba. Sin monto definido no debe prometer cifras. |
| X6 | HU33 `codigos.ts` | `SERVICIOS_SOLICITADOS`: «si alguno está a menos de 2 horas… podrás cancelarlo cuando pase la hora de recogida» | Dejará de ser cierto (D9): un `solicitado` siempre se puede cancelar. |
| X7 | HU06 README/diseño | «Cancelar solo en `solicitado`», 409 entre 0 y 2 h, MSG `MSG_NO_CANCELABLE_PLAZO` | Se reemplaza por cobro; se ajustan sus pruebas (`reglas-acciones.spec`, `cancelar-servicio.use-case.spec`, `servicios-cancelar.e2e-spec`, `acciones-ui.test`, `tarjeta.test`, `tarjetaActiva.test`). |
| X8 | Prompt | HU09 «en curso» | Ya fusionada. |
| X9 | Prompt | Línea base: app 648, backend 691, lint 3/7 | Medida real abajo (§10): difiere (más pruebas; lint y 3 fallos previos). |
| X10 | Datos reales (C0) | — | 9 cancelados, **ninguno con cobro**, todos con `cancelado_at` y con rol de historial nulo; 2 `solicitado` con hora vencida; **0 servicios en `conductor_asignado` o `en_camino_recogida`**: el caso con cobro **no se puede probar con datos existentes** (haría falta un servicio desechable con conductor, que crea Sofía). |
| X11 | HU33 `bloqueo_cuenta` | Un servicio en `conductor_asignado`/`en_camino_recogida` cuenta como «en curso» y bloquea eliminar la cuenta | Tras la HU29 el cliente puede cancelarlo; el mensaje `SERVICIO_EN_CURSO` ya no debe sugerir lo contrario (P6). |

## 8. Cotizar y confirmar (D10): puntos de diseño a resolver en `design.md`

- **Cotización de solo lectura** (`GET /servicios/:id/cancelacion`), calculada en la base con una función `STABLE` (misma lógica interna que la cancelación, para que no haya dos reglas). Devuelve `{ estadoPermiteCancelar, aplicaCobro, monto (null = sin definir), minutosRestantes, limiteSinCobro, ahora }`. `ahora` y `limiteSinCobro` son del servidor; la app no usa su reloj.
- **Confirmación** (`POST …/cancelar`) lleva `{ aplicaCobro, monto }` cotizados. Si el resultado actual **difiere** (bandera o monto), no cancela y responde **409 con la cotización nueva** y un código distinto del 409 de «el servicio ya avanzó». La tolerancia es **bandera + monto**, nunca segundos.
- **Matiz que propongo:** si el resultado cambió **a más barato** (p. ej. se desasignó el conductor), cancelar ya no perjudica al cliente; recomiendo aun así 409 para seguir la regla simple del prompt («lo mostrado = lo cobrado») y no abrir una excepción. Pregunta P4.
- **Concurrencia:** la función debe hacer `select … for update` **antes** de decidir el cobro (como la RPC vieja), de lo contrario una asignación concurrente (HU08 / admin 1→2) podría cambiar «con/sin conductor» entre la lectura y el `UPDATE`. Luego `UPDATE … WHERE id AND estado IN (3 estados)`; el ganador entre «cancelar» y «avanzar 3→4» lo decide el bloqueo de fila; el perdedor recibe 409 «El servicio ya avanzó y no se puede cancelar».
- **Idempotencia:** ya cancelado → mismo resultado (200) sin cambiar `cancelado_at` ni `cobro`, sin segunda fila de historial.

## 9. Riesgos

1. **Cobro sin monto definido** (P1): cancelar con cobro dejaría una deuda «por definir» que ninguna HU puede cobrar hasta que Credilondon fije la tarifa.
2. **Cobro y eliminación de cuenta** (P5/e): sin fila en `pagos`, `bloqueo_cuenta` no lo ve; un cliente podría cancelar con cobro y eliminar su cuenta (HU33 anonimiza y conserva el servicio) dejando una tarifa incobrable.
3. **Cerrar la RPC vieja** rompe `probar-flujo-hu09.mjs:730` y `probar-rls-hu06.mjs:282` (informativo). Se adaptan en la misma entrega; el orden de despliegue es: función nueva y backend **antes** que el `REVOKE`.
4. **Migración compartida:** la función nueva y la tabla/columna nuevas son cambios de esquema → aviso al equipo y puerta de aprobación; las guardas usan md5 sin `\r` (`cancelar_servicio` = `246ceac2…`; ya se conocen los de las demás funciones).
5. **Prefijo de migración repetido** (aviso de la HU09 con `20261007130000`): usar marcas de tiempo posteriores a `20261010000000_hu27…`, únicas.
6. **Pruebas sin datos reales del caso con cobro** (X10): la verificación SQL en `BEGIN … ROLLBACK` cubre la regla, pero un `test:hu29` contra la base exigirá cuentas y servicios desechables creados por Sofía.
7. **Hora vencida con conductor** cobra (< 2 h incluye negativos): es lo que hace hoy la RPC y la regla de Sofía; en la práctica es un no-show del cliente. Confirmar con Credilondon (P7).
8. **Texto de la app vs política legal:** la política vigente (versión 1.0, borrador con marcadores) promete cosas aún inexistentes (reembolsos, Mercado Pago); completar `[TARIFA DE DESPLAZAMIENTO]` crea una **versión nueva que exige nueva aceptación** (HU28): decisión de Sofía, no se toca `legal/`.
9. **Cumplimiento del criterio «notificar al conductor»:** sin push ni HU08 solo se registra el evento (puerto) y queda la señal de realtime; hay que decirlo con honestidad en la entrega.

## 10. Línea base medida (local, 2026-10-09, árbol de `develop` `ff2b1d4`; sin base, sin contenedores, sin build, sin e2e)

| Medición | Resultado | Referencia del prompt |
|---|---|---|
| App · `tsc --noEmit` | **1 error**: `MapaRealLeaflet.tsx` no encuentra `react-native-webview` (HU11) — el paquete **está en `package.json` pero no instalado** en este `node_modules` (problema del entorno local, no del código) | 0 |
| App · `vitest run` | **829/829** en 55 archivos | 648 |
| App · `expo lint` | **7 errores, 9 advertencias** (los errores que vi son `react/no-unescaped-entities`) | 3 errores, 7 advertencias |
| Backend · `vitest run` | **1833 pasan, 3 fallan** de 1836 | 691 |
| Backend · lint (`oxlint`) | **3 advertencias**, 0 errores | 3 |
| Backend · e2e, `expo export` | no medidos (sin autorización / sin build) | 1 fallo previo (429) |

Los **3 fallos del backend** son pruebas de «contrato de fuente» de `scripts/hu09-seguridad.spec.ts` sobre `probar-flujo-hu09.mjs` (`expected null not to be null`: no encuentran un fragmento esperado en el script); **ya fallan en `develop`**, no son de la HU29. Importa porque esta HU edita ese script (línea 730). **Esta es la línea base a no empeorar**, no las cifras del prompt (P8).

## 11. Pruebas existentes relacionadas

- Contrato de fuente (sin base): `hu09-seguridad.spec.ts`, `guards-globales.fuente.spec.ts`, `PoliticaServicio.fuente.test.ts`, `sin-reloj-del-telefono.test.ts`.
- Tocan cancelación con repositorio/cliente simulado (sin base): `cancelar-servicio.use-case.spec.ts`, `reglas-acciones.spec.ts`, `supabase-servicios.repositorio.escritura.spec.ts`, `servicios-cancelar.e2e-spec.ts`, `servicios-detalle-contrato.e2e-spec.ts`; en la app `acciones-ui.test.ts`, `tarjeta.test.ts`, `tarjetaActiva.test.ts`, `edicion.test.ts`.
- **Tocan la base y no se corren sin confirmación:** `probar-rls-hu06.mjs` (la RPC con token, informativo, `:274-289`), `probar-flujo-hu09.mjs:730` (`cancelar_servicio` del admin), `probar-flujo-hu33.mjs:573-577` (cancela y crea un pago de 8000 de prueba), `probar-flujo-hu28.mjs`.

---

## 12. Dependencias de negocio (Credilondon)

| | Dependencia | Estado | ¿Bloquea? |
|---|---|---|---|
| (a) | **Monto de la tarifa de desplazamiento** | No existe valor en ningún lado. Todo se diseña para `NULL = sin definir`. | **Sí, bloqueante para cerrar la HU** |
| (b) | **Regla con/sin conductor asignado** (política y base vs backlog) | Se implementa la de la política (D1); se sube a Credilondon como decisión. | No (se puede cambiar con un UPDATE de regla, pero la lógica «con conductor» está en la función) |
| (c) | **Umbral 2 h** frente a la nota del 18/09 («una hora antes») | Rige 2 h (backlog v2); valor único en `parametros_cancelacion`. | No (se cambia con un UPDATE) |
| (d) | **Texto de la política** y su nueva versión/aceptación (completar `[TARIFA DE DESPLAZAMIENTO]`, retracto RL-9, reembolsos) | Decisión de Sofía; no se toca `legal/`. | Para producción |
| (e) | **Cobro si el cliente elimina su cuenta con una tarifa debida** | Sin definir. Sin fila en `pagos` la HU33 no lo ve. | Para HU21/producción |
| (f) | **¿Se cobra distinto si el conductor ya va en camino?** (`en_camino_recogida`) | Hoy: misma regla de 2 h (D9). | No |
| (g) | **Hasta qué estado se puede cancelar** («recogió el vehículo» vs `inspeccion_inicial`) y relación con la HU15 | X3. Hoy: hasta `en_camino_recogida`. | No |
| (h) | **Hora vencida con conductor** (no-show del cliente): ¿cobro igual que < 2 h? y la política §5 (no encontrar al cliente) sigue `[DEFINIR]` | Hoy: cobra. | No |
| — | **Fuera de esta HU, solo anotado:** la nota «que pague el desplazamiento del conductor» si no aprueba el reporte inicial es la **HU15** (la política §2 dice lo contrario: no se cobra por desacuerdo). | | |

## 13. Preguntas abiertas con mi recomendación

- **P1 · Cancelar con cobro mientras la tarifa es `NULL`.** (A) Permitir, guardando `cobro_desplazamiento = true` y `monto = NULL` (la pantalla dice «se cobrará una tarifa de desplazamiento, valor por definir» y el cliente lo confirma). (B) Bloquear esa cancelación (409 «contacta a soporte»). **Recomiendo A**: hoy no se cobra nada de verdad (sin pasarela) y ningún servicio real llega a esa rama (sin HU08); B deja al cliente sin poder cancelar. Pero con la tarifa sin fijar **no se puede salir a producción** (a).
- **P2 · Dónde vive la configuración.** Recomiendo la tabla de una fila `parametros_cancelacion` (umbral + tarifa), sin políticas y solo `service_role` (§4.1). Alternativa: constantes dentro de la función SQL (más simple, pero cambiar la tarifa exige una migración).
- **P3 · Quién calcula `puedeCancelar` en lista/detalle.** Recomiendo que dependa solo del estado (D2), y que el plazo y el cobro salgan solo de la cotización de la base.
- **P4 · 409 cuando el cambio es a más barato.** Recomiendo 409 siempre que bandera o monto difieran (regla única, sin excepción).
- **P5 · Entregas.** Recomiendo **3 entregas**: **E1** migraciones (config + columna + función de cotizar y cancelar, con verificación y reversa) + backend (regla, endpoints, puerto de notificación, pruebas); **E2** app (hoja de confirmación, hook de cotización, ajustes de detalle/Home/texto de la política de la app); **E3** cierre: `REVOKE` de la RPC vieja (después de desplegar el backend), ajuste de scripts HU09/HU06/HU33 y de mensajes de la HU33, README. El `REVOKE` va al final por orden de despliegue.
- **P6 · Mensajes de la HU33.** Reescribir `SERVICIOS_SOLICITADOS` («Cancela tus servicios solicitados antes de continuar») y revisar `SERVICIO_EN_CURSO`/su comentario, con sus pruebas (`codigos.spec.ts`, `probar-flujo-hu33.mjs:573`). Es texto de app/backend, no `legal/`. Confirmar.
- **P7 · Hora vencida con conductor.** Mantener «cobra» (coincide con la RPC) hasta que Credilondon opine (h).
- **P8 · Línea base.** Usar la medida real (§10) como referencia, y decidir si instalo `react-native-webview` en local (`npx npm@11 install`, solo `node_modules`, sin tocar `package.json`) para que `tsc` mida 0 errores; **no lo he hecho** sin tu permiso.
- **P9 · Texto de la app** (`TEXTO_CANCELACION`): proponer en `design.md` el cambio (sin cifras mientras no haya tarifa) y ajustar la prueba que hoy prohíbe «tarifa de desplazamiento». Confirmar que es de esta HU.

---

## 14. Los 7 errores de `expo lint` de la línea base: de qué HU vienen (`git blame`)

Medidos en `develop` (`ff2b1d4`) tras instalar lo que ya declara `package.json`. La referencia del prompt decía 3; hoy son **7**, es decir **4 más**. **No se corrigen en la HU29**; esta lista es para avisar a cada responsable.

| # | Archivo y línea | Regla | Commit y autoría | HU |
|---|---|---|---|---|
| 1 | `frontend/src/app/(app)/perfil.tsx:282` | `setState` síncrono dentro de un efecto | `4748088` · Natalia Ceballos · 2026-10-07 | **HU25** (panel del conductor) |
| 2 | `frontend/src/features/conductor/application/usePanelConductor.ts:95` | `setState` síncrono dentro de un efecto | `9efa0b8` · Natalia Ceballos · 2026-10-08 | **HU11** (GPS del conductor) |
| 3 | `frontend/src/features/conductor/application/usePanelConductor.ts:151` | memoización no preservada (React Compiler) | `4748088` · Natalia Ceballos · 2026-10-07 | **HU25** |
| 4 | `frontend/src/features/conductor/presentation/MapaRealLeaflet.tsx:3` | `import/no-unresolved` de `react-native-webview` (declarado en `package.json`; el linter no lo resuelve aunque está instalado) | `e17342d` · Natalia Ceballos · 2026-10-08 | **HU11** (mapa Leaflet) |
| 5–6 | `frontend/src/features/vehiculos/presentation/PantallaEscanearTarjeta.tsx:396` (dos errores, columnas 165 y 177) | `react/no-unescaped-entities` | `06ee2b2` · Natalia Ceballos · 2026-10-03 | **HU03** (vehículos y tarjeta de propiedad) |
| 7 | `frontend/src/app/legal/[doc].tsx:96` | `react/display-name` | `05cb141` · sofiaespinosaj · 2026-10-01 | **HU32** (documentos legales) |

Resumen por equipo: **HU25/HU11** 4 errores (1 a 4, ambas de Natalia Ceballos), **HU03** 2 errores (5–6), **HU32** 1 error (7). Los 9 avisos (*warnings*) no se revisaron uno por uno.
