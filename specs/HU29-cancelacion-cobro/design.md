# HU29 · Cancelación y cobro de la tarifa de desplazamiento — Diseño (Fase 2)

Rama `feature/HU29-cancelacion-cobro` · Parte de `requirements.md` (aprobado con Q1–Q4 y las 5 correcciones) y `diagnostico.md`.
**Nada de esto está ejecutado.** Las migraciones están escritas como archivos; las ejecuta Sofía, una por una, con puerta de aprobación.

---

## 1. Principios del diseño

1. **Una sola puerta y una sola regla, en la base.** La regla (estados, umbral, conductor, tarifa) vive en `cancelacion_evaluar`; la cotización (lectura) y la cancelación (escritura) la llaman. El backend **no** la recalcula: solo traduce. Así el umbral y la tarifa están en **un solo lugar** (`parametros_cancelacion`) y no hay un segundo umbral en TypeScript.
2. **Lo cobrado = lo mostrado.** La confirmación lleva lo que el cliente vio (`aplicaCobro`, `monto`); si el resultado actual difiere, la base **no escribe** y devuelve la cotización nueva (409 `CANCELACION_CAMBIO`).
3. **Hora del servidor.** `now()` de la base decide y fija `cancelado_at`; la app solo muestra lo que viene en la cotización. Ni el reloj del teléfono ni el del backend intervienen.
4. **Cambios mínimos y compatibles.** No se modifican `proteger_campos_servicio`, `registrar_cambio_estado`, `cambiar_estado_servicio` ni `transiciones_estado` (se verifica su md5 sin `\r`). La RPC vieja se cierra al final, no se borra.
5. **Nada que no esté en la spec.** Sin pagos, sin push, sin pantalla de admin, sin dependencias nuevas.

## 2. Mapa de cambios

| Capa | Archivos | Tipo |
|---|---|---|
| Base (E1) | `supabase/migrations/20261011000000_hu29_a_parametros_y_monto.sql` (M1) · `…000100_hu29_b_cancelacion.sql` (M2) | **nuevos**, no ejecutados |
| Base (E3) | `specs/HU29-cancelacion-cobro/sql/pendientes/M3-cerrar-rpc-vieja.sql` | nuevo, no ejecutado; al ejecutarse se mueve con `git mv` a `supabase/migrations/` |
| Verificación y reversa | `specs/HU29-cancelacion-cobro/sql/pendientes/M1-verificar.sql`, `M1-reversa.sql`, `M2-verificar.sql`, `M2-prueba-bordes.sql`, `M2-reversa.sql`, `M3-verificar.sql`, `M3-reversa.sql` · `consultas/C1-control-salida-produccion.sql` | nuevos |
| Backend (E1) | `servicios/domain/cancelacion.ts` (nuevo) · `servicios/application/cancelacion.repositorio.ts`, `notificador-cancelacion.ts`, `cotizar-cancelacion.use-case.ts` (nuevos) · `cancelar-servicio.use-case.ts` (reescrito) · `servicios/infrastructure/supabase-cancelacion.repositorio.ts`, `notificador-cancelacion-registro.ts` (nuevos) · `servicios/presentation/cancelacion-servicio.controller.ts` + `dto/cancelar-servicio.dto.ts` (nuevos) · `servicios.controller.ts` (se **quita** `POST :id/cancelar`) · `servicios.module.ts` · `domain/reglas-acciones.ts` y `application/acciones-servicio.ts` (`evaluarCancelacion` solo por estado) · `domain/servicios.repositorio.ts` y `infrastructure/supabase-servicios.repositorio.ts` (se **quita** `cancelar()` y `DatosCancelacion`, que quedan huérfanos) | cambios |
| Backend (E1, mensajes HU33) | `cuenta/domain/codigos.ts` (`SERVICIOS_SOLICITADOS`, `SERVICIO_EN_CURSO` y su comentario) y `codigos.spec.ts` | cambios de texto |
| Backend (HU11, aviso) | `didit/application/didit-licencia.service.ts` (`registrarUbicacion`) y su `.spec` | cambio pequeño |
| App (E2) | `features/servicios/domain/cancelacion.ts` (+ test) · `application/useCotizacionCancelacion.ts` · `presentation/HojaCancelacion.tsx` · `infrastructure/servicios.api.ts` · `app/(app)/servicios/[id]/index.tsx` · `domain/acciones-ui.ts` · `domain/politica-servicio.ts` (`TEXTO_CANCELACION`) y `PoliticaServicio.fuente.test.ts` · `sin-reloj-del-telefono.test.ts` | cambios y nuevos |
| App (HU11/HU25, aviso) | `features/conductor/infrastructure/canalConductor.ts` · `application/usePanelConductor.ts` · `domain/conductor.ts` (+ tests) | cambio pequeño |
| Scripts (E3) | `backend/scripts/probar-flujo-hu09.mjs:730` · `probar-rls-hu06.mjs:274-289` · `probar-flujo-hu33.mjs:573` · **nuevos** `probar-flujo-hu29.mjs`, `hu29-seguridad.mjs/.d.mts/.spec.ts`, `npm run test:hu29` | cambios y nuevos |

---

## 3. Base de datos

### 3.1 Dónde vive la regla y por qué

`cancelacion_evaluar(estado, conductor_id, fecha_hora_recogida, ahora) → jsonb` (auxiliar, sin `EXECUTE` para nadie; la llaman las dos funciones públicas, que son `SECURITY DEFINER` y corren como `postgres`):

```
faltan   = fecha_hora_recogida − ahora
permite  = estado ∈ {solicitado, conductor_asignado, en_camino_recogida}
bajo     = faltan < umbral_minutos            -- exactamente el umbral NO es «bajo»
aplica   = permite ∧ conductor_id no nulo ∧ bajo
monto    = tarifa vigente si aplica (NULL si la tarifa no está definida), si no NULL
```

- **Por qué en la base y no en TypeScript:** la decisión debe ser atómica con la cancelación (se evalúa con la fila **bloqueada**), usa el reloj de la base y es la única que ve la tarifa. Una regla en dos lugares (TS para la pantalla, SQL para la cancelación) se desincroniza justo en el borde de las 2 h.
- **`now()` y no `clock_timestamp()`:** `now()` es la hora de inicio de la transacción; dentro de `BEGIN … ROLLBACK` `now() + 120 min` da **exactamente** 120:00 de diferencia y los bordes se prueban sin deriva. A cambio, si la transacción esperó un bloqueo de fila unos milisegundos, la hora usada es la de su inicio (favorece al cliente por milisegundos; inocuo).
- **Redondeo:** la decisión usa el intervalo completo; `minutosRestantes` es solo para mostrar (`floor`, mínimo 0). 119:59 se muestra «119 min» y **cobra**; 120:00 y 120:01 muestran «120 min» y **no** cobran.
- **Hora vencida** (`faltan ≤ 0`): `horaVencida = true`, `minutosRestantes = 0`; con conductor cobra (dependencia (h)); sin conductor no.

### 3.2 Configuración y monto (M1)

| Objeto | Detalle |
|---|---|
| `parametros_cancelacion` | `id boolean PK default true CHECK (id)` (fila única), `umbral_minutos integer NOT NULL CHECK (> 0)`, `tarifa_desplazamiento numeric CHECK (> 0)` (NULL = sin definir), `updated_at`. RLS activa **sin políticas**; `SELECT` solo `service_role`. Se siembra `umbral = 120` y **tarifa NULL** (no se inventa ninguna cifra). |
| `servicios.monto_cobro_desplazamiento numeric NULL` | Monto cobrado en el instante de cancelar. CHECK `NULL o > 0`; CHECK «solo con `cobro_desplazamiento`». `cobro_desplazamiento` (boolean, NOT NULL, default false) se conserva. |
| Trigger `servicios_proteger_monto` (función `proteger_monto_cobro`) | **Nuevo y aparte.** Ningún usuario de la app (`es_usuario_app()`, admin incluido) crea ni cambia la columna por la API. **Por qué hace falta:** `proteger_campos_servicio` no conoce la columna nueva y el conductor tiene una política de `UPDATE` sobre sus servicios; sin este trigger podría escribir un monto. Se evita tocar `proteger_campos_servicio` (RNF-03). La función es `SECURITY INVOKER` con `search_path = public, pg_temp`. |

Cambiar tarifa o umbral (lo hace Sofía en el editor SQL como `postgres`): `update parametros_cancelacion set tarifa_desplazamiento = <valor > 0>, updated_at = now();`. Solo afecta a cancelaciones **futuras**: el monto se guarda al cancelar.

### 3.3 Las funciones (M2)

| Función | Atributos | Quién | Qué hace |
|---|---|---|---|
| `cotizar_cancelacion_servicio(p_servicio_id, p_user_id)` | `STABLE`, `SECURITY DEFINER`, `search_path = public, pg_temp` | solo `service_role` | Busca el servicio **del cliente de ese usuario** (ajeno = inexistente → `ES404`) y devuelve la evaluación. No escribe. |
| `cancelar_servicio_cliente(p_servicio_id, p_user_id, p_cotizo, p_aplica_visto, p_monto_visto)` | `SECURITY DEFINER`, `search_path = public, pg_temp` | solo `service_role` | Ver §3.4. |
| `cancelacion_evaluar(...)` | `STABLE`, `SECURITY INVOKER` | nadie (llamada interna) | La regla. |

Códigos de error (clase «ES», como la HU09): `ES400` datos · `ES404` no encontrado o ajeno · `ES409` ya no cancelable (hint: estado actual) · `ES500` faltan los parámetros. El caso «cambió la cotización» **no es un error**: la función devuelve `{resultado: 'cambio_cotizacion', cotizacion}` sin haber escrito nada.

### 3.4 `cancelar_servicio_cliente` paso a paso

1. Valida parámetros (`ES400`); resuelve `clientes.id` por `user_id` (sin perfil → `ES404`).
2. `select … for update` del servicio **del cliente** (ajeno/inexistente → `ES404`). **Bloquea la fila antes de decidir:** si una asignación (HU08/admin) o un avance (HU09) llega a la vez, espera o ya terminó, y aquí se ve el estado real.
3. Ya `cancelado` → `{resultado: 'idempotente', aplicoCobro, monto, canceladoAt}` con lo **guardado**; no escribe ni compara con la cotización enviada.
4. Evalúa con `now()`. Estado no cancelable → `ES409` (hint = estado).
5. **Comparación:** si `p_cotizo` y (`p_aplica_visto` ≠ aplica **o** `p_monto_visto` ≠ monto), **o** si no se cotizó y aplica cobro → devuelve `cambio_cotizacion` (sin escribir). Sin cotización y sin cobro → cancela (compatibilidad con la app anterior a E2).
6. Fija las variables `motor.servicio/actor/rol/motivo` (rol `'cliente'`, actor = el usuario, motivo con código; valen solo en la transacción) y hace `UPDATE … WHERE id AND estado IN (3 estados)` con `estado='cancelado'`, `cancelado_at = now()`, `cancelado_por`, `cobro_desplazamiento = aplica`, `monto_cobro_desplazamiento = monto`. Limpia las variables. Cero filas → `ES409`.
7. Devuelve `{resultado:'cancelado', aplicoCobro, monto, canceladoAt, conductorId}` (el `conductorId` es para el notificador).

**Motivo del historial** (≤ 500 caracteres; los valores salen de la configuración, no del código; sin datos personales):

| Caso | Motivo |
|---|---|
| cobro | `cobro:bajo_umbral;minutos=95;umbral=120` |
| `faltan ≥ umbral` | `sin_cobro:sobre_umbral;minutos=130;umbral=120` |
| `faltan < umbral` y sin conductor | `sin_cobro:sin_conductor;minutos=45;umbral=120` |

(El tercero es un código propio: «sobre el umbral» sería falso para un servicio sin conductor a 45 minutos.) El trigger de la HU09 deja **una** fila en `historial_estados` con `rol = 'cliente'`, `actor`, `motivo` y `cambiado_por` nulo (llave de servicio).

**Por qué no hay carrera con el motor.** `cambiar_estado_servicio` hace `UPDATE … WHERE estado = esperado`. Si gana la cancelación, el avance ve `cancelado` y devuelve su `ES409` de siempre; si gana el avance, esta función, al obtener el bloqueo, relee la fila ya cambiada y devuelve `ES409` (`SERVICIO_YA_AVANZO`).

### 3.5 Compatibilidad con la HU09

- No se toca ningún objeto de la HU09. Las migraciones comprueban por md5 sin `\r`: `registrar_cambio_estado = ed8f3653…` (M2 depende de que lea `motor.*`), y en M1-verificar/M2-verificar que `proteger_campos_servicio = 2caa074a…`, `cambiar_estado_servicio = 61bc7d81…` siguen intactas; M3 comprueba `cancelar_servicio = 246ceac2…`.
- El candado de M3 (HU09) no actúa: las funciones nuevas son `SECURITY DEFINER` (dueño `postgres`) y `es_usuario_app()` da falso.
- El admin sigue cancelando por el motor (con motivo, sin cobro): el motor no toca `cobro_desplazamiento` ni el monto.
- La RPC vieja sigue funcionando hasta M3 (E3); su `UPDATE` solo escribe el boolean y deja el monto en NULL, y el CHECK lo permite.

### 3.6 Verificación y reversa (todo en `specs/HU29-cancelacion-cobro/sql/pendientes/`)

| Migración | Verificar | Reversa | Notas |
|---|---|---|---|
| M1 | `M1-verificar.sql`: tabla, RLS, 0 políticas, 1 fila, permisos, columna `numeric NULL`, los 2 CHECK, el trigger y su función `INVOKER`, md5 de `proteger_campos_servicio` y `cancelar_servicio`; y (en `BEGIN…ROLLBACK`) que se **rechazan** una 2.ª fila, tarifa 0, umbral 0 y un monto sin cobro | `M1-reversa.sql` (se detiene si hay montos guardados o si M2 sigue instalada) | idempotente: `if not exists` en todo |
| M2 | `M2-verificar.sql`: 3 funciones, `SECURITY DEFINER`/`STABLE`, `search_path`, dueño, `EXECUTE` solo `service_role` (y la auxiliar para nadie), md5 intactos de las funciones de la HU09 · **`M2-prueba-bordes.sql`**: ver §3.7 | `M2-reversa.sql` | no cambia ningún dato |
| M3 | `M3-verificar.sql`: `authenticated` sin `EXECUTE`; la función existe y su md5 no cambió; las nuevas siguen para `service_role` | `M3-reversa.sql` (`GRANT` de nuevo) | guarda por md5 `246ceac2…` |

### 3.7 Prueba SQL ejecutable (`M2-prueba-bordes.sql`, `BEGIN … ROLLBACK`)

26 escenarios (B01–B14 cotizaciones, C01–C12 cancelaciones). Cada uno crea **un servicio temporal** (`fecha_hora_recogida = now() + desfase`), toma los ids de cliente, vehículo, tipo de lavado y conductor de filas ya existentes (solo lectura; no los devuelve) y corre en un subbloque que **siempre se revierte** (error centinela), dentro de un `ROLLBACK` general. Realtime solo publica lo confirmado, así que nadie ve nada. Cubre: bordes 120:01 / **120:00** / **119:59**, 0 min, −1 min, solicitado sin conductor (119:59 y vencido), en_camino_recogida, inspeccion_inicial (no cancelable), estado ya cancelado, ajeno (`ES404`); confirmación sin cotización con cobro (`cambio_cotizacion`), con cobro y monto sin definir (cancela, `monto` NULL), sin cobro, cotización vieja, tarifa cambiada entre cotizar y confirmar (valor **de prueba** 1234.5 dentro de la transacción), idempotencia (misma `canceladoAt`, **una** fila de historial), `ES409` en `servicio_finalizado` e `inspeccion_inicial`, **historial con rol `cliente`, actor y motivo**, y que **`pagos` no cambia**.

---

## 4. Backend (Clean Architecture con puertos)

### 4.1 Piezas

| Capa | Pieza | Responsabilidad |
|---|---|---|
| dominio | `domain/cancelacion.ts` | Tipos `CotizacionCancelacion`, `ResultadoCancelacion`, `LoVisto`, constantes `CODIGO_CANCELACION_CAMBIO`, `CODIGO_SERVICIO_YA_AVANZO`, mensajes. `ESTADOS_CANCELABLES` (la lista de estados; el contrato de fuente la compara con la de la migración). |
| aplicación | `CancelacionRepositorio` (puerto) | `cotizar(userId, servicioId)` y `cancelar(userId, servicioId, visto \| null)` |
| aplicación | `NotificadorCancelacion` (puerto) | `servicioCancelado({ servicioId, conductorId })` |
| aplicación | `CotizarCancelacionUseCase` | perfil de cliente (403 sin perfil) → `repositorio.cotizar` |
| aplicación | `CancelarServicioUseCase` (reescrito) | perfil → `repositorio.cancelar` → si `cambio_cotizacion`: 409 `CANCELACION_CAMBIO` con la cotización; si `cancelado` y había conductor: `notificador` (un fallo se registra y **no** deshace nada); arma la respuesta |
| infraestructura | `SupabaseCancelacionRepositorio` | `rpc('cotizar_cancelacion_servicio' / 'cancelar_servicio_cliente')` con la llave de servicio; traduce `ES404/ES409/ES400/ES500` a excepciones HTTP **solo con el código de la base** en el log (patrón de `SupabaseMotorEstadosGateway`) |
| infraestructura | `NotificadorCancelacionRegistro` | `logger.log('Cancelación con conductor: servicio <id>, conductor <id>')`; sin dirección, nombre, correo ni teléfono. Gancho para push (HU23). |
| presentación | `CancelacionServicioController` (nuevo) | `GET /servicios/:id/cancelacion` y `POST /servicios/:id/cancelar` |

**Por qué un controlador nuevo:** `guards-globales.fuente.spec.ts` (HU09) exige que `servicios.controller.ts` **no** use `@PermitePoliticasPendientes` (la ruta de trazabilidad de ese archivo no debe saltarse guards). Los dos endpoints de la HU29 **sí** llevan esa exención (§10); en un controlador aparte, con una prueba propia, no hay que debilitar la prueba existente.

### 4.2 Contratos

**`GET /servicios/:id/cancelacion`** (solo cliente; `@PermitePoliticasPendientes()`; sin `@RequiereAceptacion`)

```json
{ "estadoPermiteCancelar": true, "aplicaCobro": true, "monto": null,
  "minutosRestantes": 95, "horaVencida": false,
  "limiteSinCobro": "2026-10-12T19:45:00.000Z", "conductorAsignado": true,
  "ahora": "2026-10-12T21:10:00.000Z" }
```
El backend arma ese objeto con una lista blanca de campos (no filtra `bajoUmbral` ni `umbralMinutos`) y normaliza las fechas con `toISOString()`.

**`POST /servicios/:id/cancelar`** (200; cuerpo **opcional**)

```json
{ "cotizacion": { "aplicaCobro": true, "monto": null } }
```
`CancelarServicioDto`: `cotizacion` opcional; `aplicaCobro` booleano; `monto` número `> 0` o `null`; el pipe global rechaza campos extra. **Sin cuerpo** = «no cotizó» (compatibilidad E1).

Respuesta 200: el `ServicioDetalle` de siempre (`conAcciones`) **más** `cancelacion: { aplicoCobro, monto }` con lo **guardado** (también en el reintento idempotente). `GET /servicios` y `GET /servicios/:id` **no** cambian ni exponen cobro.

| Situación | HTTP | Cuerpo |
|---|---|---|
| servicio ajeno o inexistente | 404 | «Servicio no encontrado» |
| cambió la bandera o el monto, o sin cotización y con cobro | **409** | `{ message: 'El costo de cancelar cambió. Revísalo y confirma de nuevo', code: 'CANCELACION_CAMBIO', cotizacion: {…} }` |
| el servicio ya no está en un estado cancelable | **409** | `{ message: 'El servicio ya avanzó y no se puede cancelar', code: 'SERVICIO_YA_AVANZO' }` |
| ya cancelado | 200 | lo guardado |
| sin perfil de cliente | 403 | «No tienes permiso para esta acción» |
| fallo de la base | 500 | «No se pudo cancelar el servicio» (sin detalles) |

(El campo se llama `code`, como en los errores de la HU33.)

### 4.3 `puedeCancelar` y mensajes

`evaluarCancelacion(servicio)` (sin `ahora`): permitido si el estado ∈ `ESTADOS_CANCELABLES`; si no, `MSG_NO_CANCELABLE_ESTADO`. Se elimina `MSG_NO_CANCELABLE_PLAZO`. `conAcciones` deja de depender de la hora para la cancelación (sigue usándola para editar). `limiteEdicion` y la edición **no cambian** (siguen con `plazoMinimoMinutos`).

Mensajes HU33 (`cuenta/domain/codigos.ts`):

| Código | Antes | Después (propuesta) |
|---|---|---|
| `SERVICIOS_SOLICITADOS` | «Cancela tus servicios solicitados antes de continuar. Si alguno está a menos de 2 horas de la recogida, podrás cancelarlo cuando pase la hora de recogida» | «Cancela tus servicios solicitados antes de continuar» |
| `SERVICIO_EN_CURSO` | «Tienes un servicio en curso. Podrás continuar cuando termine» | «Tienes un servicio en curso. Si el conductor aún no llegó por tu vehículo, puedes cancelarlo; si no, podrás continuar cuando termine» (texto final aprobado por Sofía) |

(Y el comentario de `codigos.ts:26-27`.) El texto de `SERVICIO_EN_CURSO` (aprobado, Q-D) se revisa porque `conductor_asignado` y `en_camino_recogida` cuentan como «en curso» en `bloqueo_cuenta` y ahora **sí** se pueden cancelar. Pruebas: `codigos.spec.ts` (se actualiza con el texto final) y `probar-flujo-hu33.mjs:573`.

### 4.4 Ubicaciones del conductor (HU11, aviso)

`registrarUbicacion` hoy acepta cualquier `servicio_id` del conductor (comprueba solo que sea suyo). Cambio: la consulta de verificación lee también `estado`; si el servicio es suyo pero **no** está en un estado «en curso» (`conductor_asignado` … `en_camino_regreso`), **se ignora el `servicio_id`** y la posición se guarda sin servicio (no se devuelve error). Un `servicio_id` ajeno o inexistente sigue dando 403 como hoy. Así una posición enviada justo antes de que el panel se entere de la cancelación no queda ligada a un servicio cancelado.

---

## 5. App del cliente

### 5.1 Piezas

| Pieza | Responsabilidad |
|---|---|
| `features/servicios/domain/cancelacion.ts` (**puro**, con test) | Tipos y funciones de texto: `textoTiempoRestante(c)`, `textoCosto(c)`, `textoLimiteSinCobro(c)`, `textoResultado(cancelacion)`, `hayCobro(c)`. Usa `formatearCop`, `formatearFechaHora` y `UTC_OFFSET_COLOMBIA_MINUTOS`. Nunca produce `NaN`/`undefined`/`null`; sin `Date`. |
| `infrastructure/servicios.api.ts` | `cotizarCancelacion(id)`; `cancelarServicio(id, visto?)` devuelve el detalle + `cancelacion`; un 409 se expone con su `code` y `cotizacion`. |
| `application/useCotizacionCancelacion.ts` | Estados `cargando / listo / error`; pide la cotización al abrir, `recotizar()` a demanda, y de nuevo al **volver a primer plano** (`AppState`, no es un reloj) mientras la hoja está abierta. |
| `presentation/HojaCancelacion.tsx` | Hoja modal de confirmación (ver §5.2). |
| `app/(app)/servicios/[id]/index.tsx` | `pedirCancelacion` abre la hoja en lugar del `Alert` fijo; `cancelar` pasa lo cotizado y muestra el resultado. |

### 5.2 La hoja de confirmación

- **Cargando:** indicador y «Calculando el costo de cancelar…». **Error:** mensaje y botón **«Reintentar»**; «Volver» siempre disponible.
- **Listo:** título «Cancelar servicio»; línea de tiempo («Faltan 3 h 20 min para tu servicio» / «Faltan 45 min para tu servicio» / «La hora de recogida ya pasó»); línea de costo:
  - sin cobro → «Cancelar ahora no tiene costo»
  - cobro con monto → «Cancelar ahora tiene un costo de $ 8.000 por desplazamiento» (con `formatearCop`; la cifra sale de la cotización)
  - cobro sin monto → **«Se cobrará una tarifa de desplazamiento (valor por definir)»** (ningún número)
  - con conductor y aún sin cobro → «Sin costo hasta las 3:45 p. m.» (`limiteSinCobro` en hora de Colombia)
- **Botones:** **«Volver»** (acción preferida, estilo primario) y **«Sí, cancelar»** (destructivo: estilo propio con `colores.error`, sin `core/ui/Boton` para no tocar un componente compartido). Altura ≥ 44 dp, texto que no desborda (`numberOfLines` y envoltura), funciona a ~320 dp y con texto grande.
- **409 `CANCELACION_CAMBIO`:** la hoja **sustituye** la cotización por la del cuerpo, muestra «El costo de cancelar cambió. Revísalo y confirma de nuevo» y **no** reintenta sola. **409 `SERVICIO_YA_AVANZO`:** cierra la hoja, muestra «El servicio ya avanzó y no se puede cancelar» y recarga el detalle. **404:** «Servicio no encontrado».
- **Doble toque:** la bandera `enviando` existente impide dos envíos.
- **Resultado** tras cancelar (alerta, luego vuelve a la lista): «Tu servicio quedó cancelado. No se registró ningún cobro.» · «…Se registró una tarifa de desplazamiento de $ 8.000.» · «…Se registró una tarifa de desplazamiento (valor por definir).»

### 5.3 Otros ajustes

- `motivoSiNoPuedeCancelar` ya no habla del plazo: solo del estado (`acciones.motivoNoCancelar`).
- **Detalle y lista:** el botón se ve mientras el servicio esté activo, como hoy.
- **Home (HU36):** sin cambios de pantalla; solo se ajustan las pruebas que asumían `puedeCancelar = false` por plazo.
- **`TEXTO_CANCELACION`** (texto de la app, no `legal/`): «Puedes cancelar sin costo hasta 2 horas antes de la recogida. Con menos de 2 horas y un conductor ya asignado se cobra una tarifa de desplazamiento.» Sin cifra. Contiene «2 horas» como la política legal: **si Credilondon cambia el umbral hay que cambiar este texto y el legal**. `PoliticaServicio.fuente.test.ts:36` deja de prohibir «tarifa de desplazamiento» y pasa a prohibir cifras en pesos.
- `sin-reloj-del-telefono.test.ts` suma `cancelacion.ts`, `useCotizacionCancelacion.ts` y `HojaCancelacion.tsx`.

---

## 6. Panel del conductor (HU11/HU25) — Q1

1. **Canal:** en `canalConductor.ts`, una segunda fábrica `abrirCanalServiciosConductor(conductorId, onCambio)` (la existente no cambia): `postgres_changes`, `event: '*'`, `table: 'servicios'`, `filter: conductor_id=eq.<conductores.id>`. El callback **ignora el contenido del evento** (trae la dirección): llama `onCambio()` sin argumentos y no registra nada. La RLS `conductor_ve_asignados_y_disponibles` ya deja ver su fila, y `servicios` está en `supabase_realtime`.
2. **`conductor_id`:** `usePanelConductor` ya recibe `conductor_id` en la respuesta de servicio activo; lo guarda y abre el canal cuando existe. Si el canal falla se ignora (como el existente) y el panel se actualiza en la siguiente carga.
3. **Recarga:** al evento, `cargarServicioActivo()` → el servicio `cancelado` ya no viene (el backend filtra por estados en curso) → `servicioActivo = null`.
4. **GPS:** hoy transmite cada 5 s mientras el conductor está «en línea», con `servicio_id` si hay servicio activo. Se agrega una función pura `idServicioParaUbicacion(servicio)` (devuelve el id solo si el estado está en `ESTADOS_EN_CURSO_CONDUCTOR`) y el hook la usa; tras la recarga deja de enviar `servicio_id`. **El conductor sigue en línea y disponible** (HU11 transmite por disponibilidad, no por etapas; «detener el rastreo» = dejar de ligarlo al servicio cancelado, supuesto a confirmar). El backend (§4.4) cubre la ventana entre la cancelación y la recarga.
5. **Pruebas (canal simulado):** el test inyecta un cliente falso de Supabase y verifica la tabla, el filtro por `conductor_id`, que un evento con `direccion_recogida` dispara la recarga **sin pasar su contenido** y que no se llama a `console.*`; y `idServicioParaUbicacion` para cada estado, incluido `cancelado`. **Límite honesto:** no hay `@testing-library/react-native` ni se agregan dependencias, así que el efecto del hook no se prueba por renderizado; se prueba la lógica pura y la fábrica.

---

## 7. Diagramas

### 7.1 Flujo: cotizar → confirmar → (409 con cotización nueva) → cancelado

```mermaid
flowchart TD
    A["Cliente toca 'Cancelar servicio'"] --> B["App pide la cotización<br/>GET /servicios/:id/cancelacion"]
    B -->|"error de red"| B1["Hoja con 'Reintentar'"]
    B1 --> B
    B --> C{"estadoPermiteCancelar"}
    C -->|"no"| C1["Aviso: el servicio ya no se puede cancelar"]
    C -->|"sí"| D["Hoja: tiempo restante y costo<br/>Volver | Sí, cancelar"]
    D -->|"Volver"| Z["Sin cambios"]
    D -->|"Sí, cancelar"| E["POST /servicios/:id/cancelar<br/>con lo cotizado"]
    E --> F{"Función en la base:<br/>bloquea fila, evalúa con now()"}
    F -->|"servicio ya cancelado"| G["200 idempotente: lo guardado"]
    F -->|"estado no cancelable"| H["409 SERVICIO_YA_AVANZO"]
    F -->|"bandera o monto distintos de lo visto<br/>o sin cotización y con cobro"| I["409 CANCELACION_CAMBIO<br/>+ cotización nueva"]
    I --> J["La hoja muestra la cotización nueva<br/>y pide confirmar otra vez"]
    J --> D
    F -->|"igual a lo visto"| K["Cancela: estado, cancelado_at, cancelado_por,<br/>cobro, monto, historial"]
    K --> L["200 + cancelacion: aplicoCobro, monto"]
    L --> M["Backend notifica al conductor si había<br/>sin deshacer nada si falla"]
    G --> N["La app muestra el resultado y vuelve a la lista"]
    L --> N
    H --> O["App muestra el aviso y recarga el detalle"]
```

### 7.2 Secuencia cliente–backend–función–historial

```mermaid
sequenceDiagram
    autonumber
    participant C as App del cliente
    participant B as Backend NestJS
    participant F as cancelar_servicio_cliente
    participant S as servicios
    participant H as historial_estados (trigger)
    participant N as NotificadorCancelacion

    C->>B: GET /servicios/:id/cancelacion
    B->>F: rpc cotizar_cancelacion_servicio(servicio, usuario)
    F-->>B: cotización (hora del servidor)
    B-->>C: tiempo restante, aplicaCobro, monto
    C->>B: POST /servicios/:id/cancelar con lo cotizado
    B->>F: rpc cancelar_servicio_cliente(servicio, usuario, cotizó, visto)
    F->>S: select for update (bloquea la fila)
    F->>F: cancelacion_evaluar con now()
    alt cambió la bandera o el monto
        F-->>B: cambio_cotizacion + cotización nueva (sin escribir)
        B-->>C: 409 CANCELACION_CAMBIO + cotización
    else coincide
        F->>S: update estado, cancelado_at, cancelado_por, cobro, monto
        S->>H: trigger: fila con rol cliente, actor y motivo
        F-->>B: cancelado, aplicoCobro, monto, conductorId
        opt había conductor
            B->>N: servicioCancelado(servicio, conductor)
        end
        B-->>C: 200 detalle + cancelacion
    end
```

### 7.3 Tabla de decisión estado × ventana (cliente dueño)

`faltan` = tiempo hasta la recogida. Umbral = 120 min.

| Estado | Conductor | `faltan ≥ 120:00` | `0 < faltan < 120:00` | `faltan ≤ 0` (vencida) |
|---|---|---|---|---|
| `solicitado` | no | cancela, **sin cobro** | cancela, **sin cobro** | cancela, **sin cobro** |
| `conductor_asignado` | sí | cancela, **sin cobro** | cancela, **con cobro** | cancela, **con cobro** (h) |
| `en_camino_recogida` | sí | cancela, **sin cobro** | cancela, **con cobro** | cancela, **con cobro** (h) |
| `inspeccion_inicial` … `servicio_finalizado` | — | 409 `SERVICIO_YA_AVANZO` | 409 | 409 |
| `cancelado` | — | 200 idempotente | 200 | 200 |

Monto con cobro: tarifa vigente; **`NULL` = «valor por definir»**. Admin: por el motor, siempre **sin cobro**, solo en los tres estados cancelables, con motivo.

```mermaid
flowchart LR
    S{"estado cancelable?"} -->|"no"| X["409 ya avanzó"]
    S -->|"sí"| K{"conductor asignado?"}
    K -->|"no"| N["sin cobro"]
    K -->|"sí"| U{"faltan menos que el umbral?"}
    U -->|"no: 120:00 o más"| N
    U -->|"sí: 119:59 o menos"| Y{"tarifa definida?"}
    Y -->|"sí"| M["con cobro: monto = tarifa"]
    Y -->|"no"| P["con cobro: monto nulo, valor por definir"]
```

---

## 8. Plan de pruebas

| Nivel | Qué | Cómo corre |
|---|---|---|
| **SQL** | `M1-verificar`, `M2-verificar`, `M2-prueba-bordes` (26 escenarios con bordes 119:59 / 120:00 / 120:01), `M3-verificar` | Las ejecuta Sofía (solo lectura o `BEGIN … ROLLBACK`; sin datos personales) |
| **Backend, unitarias** (sin base) | `CancelarServicioUseCase` y `CotizarCancelacionUseCase` con un `CancelacionRepositorio` en memoria: cancela sin cobro y con cobro, idempotencia (sin segundo aviso al notificador), 409 `CANCELACION_CAMBIO` con la cotización, 409 `SERVICIO_YA_AVANZO`, cliente ajeno 404, sin perfil 403, fallo del notificador **no** deshace, sin cuerpo (compatibilidad), concurrencia simulada (dos llamadas: una gana, la otra `ya avanzó`); `SupabaseCancelacionRepositorio` con cliente simulado (traducción de `ES404/ES409/ES400/ES500`, log solo con código); `evaluarCancelacion` por estado; DTO (monto `> 0` o `null`, campos extra rechazados); `conAcciones` sin plazo | `npx vitest run` |
| **Backend, e2e** (sin base) | las dos rutas con repositorio simulado: contratos de respuesta, **`EstadoCuentaGuard` real** rechaza una cuenta no activa en ambas, un cliente con documentos pendientes **sí** cotiza y cancela, un rol distinto de cliente recibe 403, lista y detalle **no** exponen cobro | `npm run test:e2e` (con la salvedad de la línea base: 1 fallo previo por 429) |
| **Contrato de fuente** (sin base) | `guards-globales` ampliado: el controlador de cancelación tiene `@Roles('cliente')`, `@PermitePoliticasPendientes`, no tiene `@RequiereAceptacion` ni `@PermiteCuenta`, y `servicios.controller.ts` sigue sin saltarse guards · la migración M2 y `ESTADOS_CANCELABLES` listan **los mismos tres estados**, `make_interval`/`<` y `for update` aparecen · M2 usa `now()` y no `clock_timestamp()` · ningún archivo de la app/backend de esta HU lleva cifras de tarifa en pesos · `hu29-seguridad.spec.ts` sobre el script de integración (como `hu09-seguridad.spec.ts`, normalizando CRLF) | `vitest` |
| **App** (sin base) | `cancelacion.ts` con tabla de textos: sin `NaN`/`undefined`/`null`, monto nulo → «valor por definir» sin número, `horaVencida`, minutos 0, horas y minutos, más de un día, hora límite con `formatearFechaHora`; `acciones-ui` y `tarjeta` ajustados; contrato de fuente al estilo HU28 (sin hexadecimales, `tipografia`, sin reloj del teléfono, «Volver»/«Sí, cancelar» presentes, el destructivo no es el predeterminado) | `vitest` |
| **HU11/HU25** | canal simulado, `idServicioParaUbicacion` y backend `registrarUbicacion` (ignora un servicio cancelado, 403 si es ajeno) | `vitest` |
| **Integración con la base** | **`npm run test:hu29`** — **lo ejecuta Sofía con `--confirmo`**, nunca Claude | ver §8.1 |
| **Manual en Expo Go** | servicio a más y a menos de 2 h (con y sin conductor), justo en el borde, cancelar y confirmar, cambio de ventana entre cotizar y confirmar (esperar a que cruce el umbral con la hoja abierta), servicio ya avanzado, doble toque, sin conexión (error y «Reintentar»), texto grande, ~320 dp; panel del conductor: el servicio cancelado desaparece solo | Sofía en celular |
| **Línea base** | `tsc` 0 errores · app 829+ · backend 1836+ · `expo lint` 7 errores / 9 advertencias · lint del backend 3 · `expo export --platform android` sin errores | local; ningún número peor |

### 8.1 `test:hu29` (se escribe, **no se ejecuta**)

- Mismas protecciones que `probar-flujo-hu09.mjs`: crea **solo cuentas desechables** (prefijo `hu29-<corrida>-<n>@example.com` y marca en `app_metadata`), no recibe correos ni ids de fuera, requiere `--confirmo`, modo `--prueba-en-seco` (no escribe nada), detecta **huérfanos** por prefijo y marca, y termina con «limpieza en 0» (servicios, historial, cuentas, filas de Auth).
- **Actores:** cliente desechable, conductor verificado desechable y **admin desechable que asigna por el motor** (`POST /servicios/:id/transicion`), porque no hay HU08 ni datos reales con conductor.
- **Secciones (cada una con sus pruebas):** `--e1` (cotizar y cancelar sin y con conductor; **409 por cambio de ventana**: un servicio a `120 min + 6 s`, cotiza, espera ~8 s y confirma → `CANCELACION_CAMBIO`; ajeno 404; idempotencia con una sola fila de historial con rol `cliente` y motivo; `ya avanzó` tras un avance del conductor; admin cancela por el motor sin cobro; el conductor no cancela; `pagos` sin filas nuevas; **el conductor y el admin no pueden escribir `monto_cobro_desplazamiento` por la API**); `--despues-de-m3` (un cliente con su token llamando `cancelar_servicio` recibe permiso denegado); `--manual` (siembra cliente, conductor y servicios para Expo Go e imprime **solo** las credenciales del cliente desechable, con contraseña aleatoria solo por terminal) y `--limpiar` (borra todo lo sembrado).
- **El script nunca escribe en `parametros_cancelacion`:** M1 le da a `service_role` solo `SELECT` y no se amplía ese permiso por una prueba. Por eso el **409 por cambio de monto** (tarifa que cambia entre cotizar y confirmar) se prueba **por SQL**, en `M2-prueba-bordes.sql` (escenarios C06 y C07, transacción con `ROLLBACK`); el README lo deja anotado. El contrato de fuente del script (`hu29-seguridad.spec.ts`) prohíbe cualquier escritura que nombre esa tabla.
- Los bordes **exactos** no se prueban por HTTP (el reloj avanza entre llamadas): los cubre `M2-prueba-bordes.sql`.

---

## 9. Migraciones: orden, puertas y qué se puede hacer entre una y otra

| Paso | Qué | Quién | Puerta |
|---|---|---|---|
| E1-1 | Aviso al equipo n.º 1 (M1) | Sofía | 👤 |
| E1-2 | Ejecutar **M1**; correr `M1-verificar.sql` (JSON, `todo_ok = true`) | Sofía | 🚧 |
| E1-3 | Aviso n.º 2 (M2); ejecutar **M2**; `M2-verificar.sql`; `M2-prueba-bordes.sql` (`todo_ok = true`) | Sofía | 🚧 |
| E1-4 | Backend: `npm run build` + `docker restart lavacarti-backend` (Claude lo hace **solo cuando Sofía lo indique** y lo avisa) | Claude/Sofía | 🚧 |
| E1-5 | `npm run test:hu29 -- --confirmo --e1` | Sofía | 🚧 |
| **Entre M2 y E2** | La app anterior sigue funcionando: la confirmación sin cotización cancela si no hay cobro; si habría cobro responde 409 con la cotización (hoy ningún servicio real llega a esa rama: no hay HU08) | — | — |
| E2 | App (hoja, texto, panel del conductor); pruebas manuales en Expo Go | Claude/Sofía | 👤 |
| E3-1 | Adaptar `probar-flujo-hu09.mjs:730`, `probar-rls-hu06.mjs:274-289`, `probar-flujo-hu33.mjs:573` | Claude | — |
| E3-2 | Aviso n.º 3; ejecutar **M3** (`sql/pendientes/M3-cerrar-rpc-vieja.sql`) **solo con el backend ya desplegado**; `M3-verificar.sql`; `test:hu29 --despues-de-m3`; `git mv` a `supabase/migrations/` | Sofía | 🚧 |
| E3-3 | `C1-control-salida-produccion.sql` → se pega en `revision-final.md`; README; PR | Sofía/Claude | 👤 |

**Reversas:** M3 → M2 → M1 en ese orden (cada reversa se detiene si el paso siguiente sigue instalado). Para volver atrás tras E1, primero se vuelve a desplegar el backend anterior.

**Salvaguarda de salida a producción (README y `revision-final.md`):** no se sale mientras `C1` diga `tarifa_definida = false`, `cobros_sin_monto > 0` o `rpc_vieja_cerrada = false`. `cobros_sin_monto` cuenta los servicios con `cobro_desplazamiento = true` y `monto_cobro_desplazamiento` NULL: un cobro sin monto no es cobrable después.

---

## 10. Hallazgos del diseño (para que Sofía los vea antes de aprobar)

1. **Corrección sobre RF-63: la «exención» no existe como se describió.** `servicios.controller.ts:73-74` dice que editar, consultar y cancelar no exigen `@RequiereAceptacion('servicio')` (HU28), y eso es cierto: esa exigencia solo está en **crear**. Pero el **guard global de políticas** (`PoliticasGuard`, HU32) bloquea con 403 «Debes aceptar la nueva versión de nuestras políticas» **toda** ruta sin `@PermitePoliticasPendientes()` cuando el usuario tiene documentos por re-aceptar, y la HU06 decidió (2026-10-05) **no** usar ese decorador en ninguna ruta de servicios («límite conocido» de su README). **Hoy un cliente con un documento pendiente no puede cancelar.** Tu corrección pide que sí pueda, así que **este diseño revierte esa decisión de la HU06 solo para cotizar y cancelar** (`@PermitePoliticasPendientes()` en el controlador nuevo). El `EstadoCuentaGuard` no se salta. Hay que **avisar a la HU06/HU32** y actualizar el «límite conocido» de su README. **Confírmame que es lo que querías.**
2. **El cobro de HU29 solo ocurre con conductor asignado, y hoy nada asigna** (HU08 no existe): en la práctica, hasta la HU08 ningún servicio real se cobra; por eso `test:hu29` crea el conductor y el admin desechables.
3. **El umbral «2 horas» aparece escrito** en `TEXTO_CANCELACION` y en la política legal. Cambiar el umbral en la base **no** actualiza esos textos (decisión (c)).
4. **`monto_cobro_desplazamiento` exige un trigger propio** (§3.2): sin él, un conductor podría escribir esa columna por la API (tiene política de `UPDATE`). No se modifica `proteger_campos_servicio`.
5. **No se puede probar por renderizado el efecto del hook del conductor** sin dependencias nuevas (§6.5).
6. **Línea base:** el `expo lint` de HU11 `MapaRealLeaflet.tsx:3` (`import/no-unresolved`) y los otros 6 errores no son de esta HU (`diagnostico.md` §14).

## 11. Avisos al equipo (textos para enviar)

1. **M1 (cambio de esquema):** «HU29 agrega la tabla `parametros_cancelacion` (una fila: umbral y tarifa de desplazamiento; sin políticas, solo `service_role`), la columna nulable `servicios.monto_cobro_desplazamiento` y un trigger nuevo `servicios_proteger_monto` que impide que cualquier usuario de la app (admin incluido) la escriba. No cambia ninguna función ni política existente. `cobro_desplazamiento` sigue igual.»
2. **M2:** «HU29 agrega tres funciones: `cancelacion_evaluar` (interna), `cotizar_cancelacion_servicio` y `cancelar_servicio_cliente` (solo `service_role`). Quien cancele un servicio **como cliente** debe pasar por el backend (`POST /servicios/:id/cancelar`). No se modifican `cambiar_estado_servicio`, `proteger_campos_servicio` ni `registrar_cambio_estado`. **Importante para la HU09:** `cancelar_servicio_cliente` **también FIJA las variables de transacción `motor.*`** (servicio, actor, rol `cliente`, motivo) que lee `registrar_cambio_estado`; hasta ahora solo las fijaba `cambiar_estado_servicio`. El comentario de la migración 1 de la HU09 y su diseño que dicen que ninguna otra función las fija (verificado el 2026-10-07) **quedan desactualizados**; cualquier verificación futura de «quién fija `motor.*`» debe incluir esta función.»
3. **M3:** «HU29 quita `EXECUTE` a `authenticated` sobre `cancelar_servicio(uuid)`: ya no se puede llamar con un token de usuario (la app no la usa). El admin cancela por `POST /servicios/:id/transicion` con motivo.»
4. **HU11/HU25:** «HU29 toca `canalConductor.ts`, `usePanelConductor.ts`, `domain/conductor.ts` y, en el backend, `registrarUbicacion` (`didit-licencia.service.ts`): el panel se suscribe (solo lectura, sin usar el contenido del evento) a los cambios de `servicios` del conductor, y el backend ignora el `servicio_id` de un servicio que ya no está en curso.»
5. **HU06/HU32:** «Cotizar y cancelar un servicio dejan de bloquearse cuando el cliente tiene documentos pendientes de re-aceptar (`@PermitePoliticasPendientes()` en el controlador nuevo). La cancelación ya no se bloquea entre 0 y 2 h: cobra (con conductor) o es gratis (sin conductor).»
6. **HU33:** «Se reescriben los mensajes `SERVICIOS_SOLICITADOS` y `SERVICIO_EN_CURSO` (la cancelación ahora es posible hasta `en_camino_recogida`).»
7. **Los 7 errores de lint** que no son de esta HU: ver `diagnostico.md` §14 (HU25/HU11, HU03, HU32).

## 12. Puntos a comprobar al ejecutar

- **md5 de `cambiar_estado_servicio` (`61bc7d81…`).** El valor sale del JSON de C0 (`61bc7d8169dbe53d675c8dc7a5ae5de6`), copiado a mano a `M2-verificar.sql`. Si `M2-verificar` muestra `cambiar_estado_servicio_intacta = false`, la causa más probable es un error al transcribirlo (o CRLF en la definición). **No se cambia la guarda sin comparar** con el md5 que dio la verificación de la HU09 (`specs/HU09-transicion-estados`, M2-verificar). Lo mismo para `proteger_campos_servicio` (`2caa074a…`), `registrar_cambio_estado` (`ed8f3653…`) y `cancelar_servicio` (`246ceac2…`).
- **Revisión de sintaxis hecha sin base.** Los 12 archivos `.sql` de la HU29 pasaron el analizador de PostgreSQL (`pglast`, en un entorno virtual temporal fuera del repositorio, sin base ni Docker), incluidos los cuerpos PL/pgSQL y los `DO`. Eso **no** prueba el comportamiento ni los nombres de objetos: lo hacen `M1-verificar`, `M2-verificar` y `M2-prueba-bordes` al ejecutarse.
- **`documentos_legales`** tiene las columnas `tipo`, `version` y `activo` (migración HU32, sin `ALTER` posterior): `C1` las usa.
- **Datos base de `M2-prueba-bordes`:** vehículo con su propio cliente (`vehiculos.cliente_id`), tipo de lavado **activo** y un conductor; si falta alguno, la prueba dice «omitida».

## 13. Riesgos y preguntas abiertas

- **Q-A · Hallazgo §10.1:** confirmar que cotizar y cancelar deben poder hacerse con documentos pendientes (revierte una decisión de la HU06).
- **Q-B · Supuesto de §6.4:** «detener el rastreo» = dejar de ligarlo al servicio cancelado; el conductor sigue en línea. ¿Correcto?
- **Q-C · Controlador nuevo:** recomiendo `CancelacionServicioController` (separado) por la prueba de la HU09; la alternativa es relajar `guards-globales.fuente.spec.ts`.
- **Q-D · Texto de `SERVICIO_EN_CURSO`:** la redacción propuesta (§4.3) es mía; ajústala si quieres.
- **Riesgo:** `now()` fija la hora al inicio de la transacción (ms de ventaja para el cliente, §3.1); el reloj de la base y el del servidor de aplicaciones no se comparan en ningún punto.
- **Riesgo:** M2 crea una función auxiliar sin `EXECUTE` para nadie; si Supabase cambia sus privilegios por defecto, `M2-verificar.sql` lo detecta.
- **Riesgo residual:** hasta que Credilondon defina la tarifa, un cliente puede cancelar con cobro de monto «por definir» (decisión P1-A); la salvaguarda de §9 impide salir a producción así.
