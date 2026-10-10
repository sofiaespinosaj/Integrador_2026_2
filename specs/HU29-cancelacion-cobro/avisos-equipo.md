# HU29 · Avisos al equipo (textos para enviar)

Los envía Sofía. Orden y momento: cada aviso **antes** del paso que lo necesita. Ninguno menciona datos personales ni llaves.

| # | Aviso | Cuándo | Para quién |
|---|---|---|---|
| 1 | Migración 1 (esquema) | antes de ejecutar M1 (T02) | todo el equipo |
| 2 | Migración 2 (funciones) | antes de ejecutar M2 (T03) | todo el equipo, en especial HU08, HU09, HU15 y HU22 |
| 3 | Migración 3 (RPC vieja cerrada) | antes de ejecutar M3 (T26) | todo el equipo |
| 4 | Cambio en código de HU11/HU25 | antes de fusionar la rama (T22 y T12) | equipo de HU11/HU25 |
| 5 | Cambio de comportamiento de HU06/HU32 | antes de desplegar el backend (T16) | HU06, HU32 |
| 6 | Mensajes de HU33 | antes de desplegar el backend (T16) | HU33 |
| 7 | Errores de lint que no son de la HU29 | cuando Sofía quiera (T30) | HU25/HU11, HU03, HU32 |

---

## Aviso 1 · Migración 1 (cambio de esquema)

**Asunto:** HU29 · Migración 1: tabla `parametros_cancelacion` y columna `servicios.monto_cobro_desplazamiento`

HU29 va a ejecutar una migración que **cambia el esquema** de la base compartida (archivo `supabase/migrations/20261011000000_hu29_a_parametros_y_monto.sql`, en la rama `feature/HU29-cancelacion-cobro`):

- **Tabla nueva `parametros_cancelacion`**: una sola fila con el umbral de cancelación (minutos) y la tarifa de desplazamiento. La tarifa queda **sin definir** (`NULL`) hasta que Credilondon la fije. Sin políticas de RLS: solo la lee `service_role`.
- **Columna nueva `servicios.monto_cobro_desplazamiento`** (numeric, nulable): el monto cobrado al cancelar. `cobro_desplazamiento` (boolean) **sigue igual**.
- **Trigger nuevo `servicios_proteger_monto`** (función `proteger_monto_cobro`): ningún usuario de la app, administrador incluido, puede escribir esa columna por la API (hace falta porque el conductor tiene una política de `UPDATE` sobre sus servicios).

**No cambia** ninguna función, política ni trigger existente. Es compatible hacia atrás: nada la usa todavía. Tiene verificación y reversa. Si alguien está haciendo `ALTER` sobre `servicios` en este momento, avísenme antes de que la ejecute.

---

## Aviso 2 · Migración 2 (funciones)

**Asunto:** HU29 · Migración 2: funciones de cotización y cancelación del cliente (importante para HU08, HU09, HU15 y HU22)

HU29 agrega tres funciones (archivo `supabase/migrations/20261011000100_hu29_b_cancelacion.sql`):

- `cancelacion_evaluar(...)`: la regla (estados, umbral, conductor, tarifa). Interna, sin `EXECUTE` para nadie.
- `cotizar_cancelacion_servicio(...)`: solo lectura.
- `cancelar_servicio_cliente(...)`: regla + cancelación atómica + registro. Solo `service_role` (`EXECUTE` revocado a `public`, `anon` y `authenticated`).

**Qué cambia para ustedes**
1. Quien cancele un servicio **como cliente** debe pasar por el backend (`POST /servicios/:id/cancelar`). El admin sigue cancelando por `POST /servicios/:id/transicion` (con motivo), **sin cobro**.
2. **`cancelar_servicio_cliente` también FIJA las variables de transacción `motor.*`** (`motor.servicio`, `motor.actor`, `motor.rol` = `cliente`, `motor.motivo`) que lee `registrar_cambio_estado`. Hasta ahora solo las fijaba `cambiar_estado_servicio`. **El comentario de la migración 1 de la HU09 y su diseño, que decían que ninguna otra función las fija (verificado el 2026-10-07), quedan desactualizados.** Cualquier verificación futura de «quién fija `motor.*`» debe incluir esta función.
3. Una cancelación del cliente deja en `historial_estados` una fila con `rol = 'cliente'` y un `motivo` con código (`cobro:bajo_umbral;minutos=…;umbral=…`, `sin_cobro:sobre_umbral;…` o `sin_cobro:sin_conductor;…`).
4. El cobro solo ocurre con **conductor asignado** y menos del umbral (hoy 120 min) para la recogida. HU08: al asignar conductor por el motor, ese servicio pasa a ser «con cobro» si el cliente cancela con menos de 2 h.

**No se modifican** `cambiar_estado_servicio`, `proteger_campos_servicio`, `registrar_cambio_estado` ni `transiciones_estado`. Tiene verificación (con huellas md5 de esas funciones, sin `\r`), una prueba con `BEGIN … ROLLBACK` y reversa.

---

## Aviso 3 · Migración 3 (la RPC vieja se cierra)

**Asunto:** HU29 · Migración 3: `cancelar_servicio(uuid)` deja de poder llamarse con un token de usuario

HU29 quita `EXECUTE` a `authenticated` sobre `cancelar_servicio(uuid)`. **No se borra ni se cambia** (su md5 sin `\r` se comprueba antes: `246ceac2…`). La app **no** la usa (solo la usaban dos scripts de prueba, que ya se adaptaron).

- Quien necesite cancelar como cliente: `POST /servicios/:id/cancelar`.
- Quien necesite cancelar como admin: `POST /servicios/:id/transicion` con motivo.
- Reversa: un `GRANT EXECUTE … TO authenticated`.

Se ejecuta **de última**, con el backend nuevo ya desplegado.

---

## Aviso 4 · Cambio en código de HU11/HU25

**Asunto:** HU29 toca código del panel del conductor y de la ubicación (HU11/HU25)

Cambios pequeños, sin cambiar el comportamiento actual:

- **App:**
  - `frontend/src/features/conductor/infrastructure/canalConductor.ts`: fábrica **nueva** de un canal en tiempo real de solo lectura sobre `servicios`, filtrado por `conductor_id` del conductor. La fábrica existente no cambia. **El contenido del evento no se usa ni se registra** (trae la dirección): solo dispara la recarga del servicio activo.
  - `frontend/src/features/conductor/application/usePanelConductor.ts`: guarda el `conductor_id` que ya devuelve la consulta de servicio activo, abre ese canal y recarga al recibir el evento; usa una función pura para decidir el `servicio_id` de la ubicación.
  - `frontend/src/features/conductor/domain/conductor.ts`: función pura `idServicioParaUbicacion` (solo devuelve el id si el servicio está en un estado en curso).
  - Pruebas nuevas con canal simulado.
- **Backend:** `backend/src/didit/application/didit-licencia.service.ts` (`registrarUbicacion`) y su `.spec`: si el `servicio_id` es del conductor pero ya **no está en curso** (p. ej. `cancelado`), se **ignora** y la posición se guarda sin servicio (sin error). Uno ajeno o inexistente sigue dando 403.

Motivo: cuando el cliente cancela, el panel debe quitar el servicio y el GPS no debe quedar ligado a un servicio cancelado. El conductor **sigue en línea y disponible**.

---

## Aviso 5 · Cambio de comportamiento para HU06 y HU32

**Asunto:** HU29 · Cotizar y cancelar un servicio ya no se bloquean por políticas pendientes ni por el plazo de 2 h

- **Políticas pendientes:** hasta hoy, un cliente con un documento pendiente de re-aceptar recibía 403 «Debes aceptar la nueva versión de nuestras políticas» al cancelar (decisión de la HU06 del 2026-10-05: ninguna ruta de servicios usaba `@PermitePoliticasPendientes()`). Ahora **`GET /servicios/:id/cancelacion` y `POST /servicios/:id/cancelar` llevan `@PermitePoliticasPendientes()`**, en un controlador nuevo (`CancelacionServicioController`). El `EstadoCuentaGuard` (HU33) **sigue aplicando**. Cambia el «límite conocido» del README de la HU06.
- **Plazo de 2 h:** la HU06 bloqueaba la cancelación entre 0 y 2 h (409). Ahora **cobra** (si hay conductor asignado) o es **gratis** (si no lo hay). Se eliminan `MSG_NO_CANCELABLE_PLAZO` y la regla de plazo de `evaluarCancelacion`; `acciones.puedeCancelar` depende solo del estado. **Editar** no cambia (sigue con 2 h).
- Se puede cancelar en `solicitado`, `conductor_asignado` y `en_camino_recogida` (antes, desde la app, solo `solicitado`).
- `POST /servicios/:id/cancelar` pasa a aceptar un cuerpo **opcional** `{ cotizacion }` y su respuesta agrega `cancelacion: { aplicoCobro, monto }`. Lista y detalle **no** cambian.

---

## Aviso 6 · Mensajes de la HU33

**Asunto:** HU29 reescribe dos mensajes de bloqueo de la eliminación de cuenta

La cancelación ahora es posible hasta `en_camino_recogida`, así que dejan de ser ciertos dos textos (archivo `backend/src/cuenta/domain/codigos.ts` y sus pruebas):

- `SERVICIOS_SOLICITADOS`: «Cancela tus servicios solicitados antes de continuar».
- `SERVICIO_EN_CURSO`: «Tienes un servicio en curso. Si el conductor aún no llegó por tu vehículo, puedes cancelarlo; si no, podrás continuar cuando termine».

Los códigos, la lógica de `bloqueo_cuenta` y los estados que bloquean **no cambian**. Pregunta pendiente de negocio: qué pasa si el cliente elimina su cuenta teniendo una tarifa de desplazamiento registrada (HU21/Credilondon).

---

## Aviso 7 · Errores de lint que no son de la HU29

**Asunto:** `expo lint` en `develop` tiene 7 errores (referencia anterior: 3)

Medidos en `develop` (commit `ff2b1d4`), con `git blame`. **No se corrigen en la HU29.**

| Equipo | Archivo y línea | Regla |
|---|---|---|
| HU25 (panel del conductor) | `frontend/src/app/(app)/perfil.tsx:282` | `setState` síncrono dentro de un efecto |
| HU25 | `frontend/src/features/conductor/application/usePanelConductor.ts:151` | memoización no preservada (React Compiler) |
| HU11 (GPS del conductor) | `frontend/src/features/conductor/application/usePanelConductor.ts:95` | `setState` síncrono dentro de un efecto |
| HU11 (mapa Leaflet) | `frontend/src/features/conductor/presentation/MapaRealLeaflet.tsx:3` | `import/no-unresolved` de `react-native-webview` (declarado en `package.json`; el linter no lo resuelve aunque está instalado) |
| HU03 (vehículos) | `frontend/src/features/vehiculos/presentation/PantallaEscanearTarjeta.tsx:396` (×2) | `react/no-unescaped-entities` |
| HU32 (documentos legales) | `frontend/src/app/legal/[doc].tsx:96` | `react/display-name` |

Autoría: `perfil.tsx`, `usePanelConductor.ts`, `MapaRealLeaflet.tsx` y `PantallaEscanearTarjeta.tsx` son de Natalia Ceballos; `legal/[doc].tsx`, de Sofía.

(Aparte, ya corregido en la HU29 con un commit propio, `8daa08b`: tres pruebas de `backend/scripts/hu09-seguridad.spec.ts` fallaban en Windows por el CRLF del checkout con `core.autocrlf=true`.)
