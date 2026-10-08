# HU09 — Transición en tiempo real de los 10 hitos

Cada servicio recorre 10 hitos (más los cierres «Finalizado» y «Cancelado»). Esta HU deja **una sola puerta** para cambiar el estado, guarda **quién, cuándo y por qué** en el historial, y muestra el avance al cliente **en tiempo real**.

Documentos de la HU: [requirements.md](requirements.md) · [design.md](design.md) · [tasks.md](tasks.md) (con las mediciones y los registros de ejecución) · [diagnostico.md](diagnostico.md) · [revision-final.md](revision-final.md) (checklist, avisos al equipo y descripción del PR).

## Qué cambió

| Capa | Qué hay ahora |
|---|---|
| **Base** (4 migraciones, en `supabase/migrations/`) | **M1** `historial_estados` con `actor`, `rol` y `motivo` y sin escritura para la app. **M2** tabla `transiciones_estado` (86 filas) y función `cambiar_estado_servicio`. **M4a** `servicios` sin `DELETE` ni `TRUNCATE` para la app. **M3** el candado: nadie, ni el admin, cambia `estado`, `conductor_id`, `cancelado_at` ni `cancelado_por` desde la API de Supabase, ni crea un servicio con estado o conductor. |
| **Backend** | `POST /servicios/:id/transicion` (conductor y admin), `GET /servicios/:id/trazabilidad` (cliente) y `GET /admin/servicios/:id/trazabilidad` (admin). Matriz en `servicios/domain/matriz-transiciones.ts`. |
| **App** | `features/trazabilidad/`: línea de tiempo de los 10 hitos, tiempo real con respaldo, y sección «Seguimiento» en el detalle del servicio. La tarjeta del servicio activo de Inicio también se actualiza en vivo. |

## La matriz de transiciones

86 transiciones permitidas. **C** = el conductor asignado, de a un paso y sin motivo · **A** = el admin, sin motivo · **M** = el admin, **con motivo** (10 a 500 caracteres) · **S** = el sistema (solo finaliza) · «—» es el mismo estado · «·» está prohibido para todos. Los números son la posición del estado en el enum.

| origen ↓ / destino → | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1. `solicitado` | — | A | · | · | · | · | · | · | · | · | · | M |
| 2. `conductor_asignado` | · | — | C+M | M | M | M | M | M | M | M | · | M |
| 3. `en_camino_recogida` | · | M | — | C+M | M | M | M | M | M | M | · | M |
| 4. `inspeccion_inicial` | · | M | M | — | C+M | M | M | M | M | M | · | · |
| 5. `en_camino_lavadero` | · | M | M | M | — | C+M | M | M | M | M | · | · |
| 6. `en_lavadero` | · | M | M | M | M | — | C+M | M | M | M | · | · |
| 7. `lavado_en_proceso` | · | M | M | M | M | M | — | C+M | M | M | · | · |
| 8. `lavado_terminado` | · | M | M | M | M | M | M | — | C+M | M | · | · |
| 9. `en_camino_regreso` | · | M | M | M | M | M | M | M | — | C+M | · | · |
| 10. `vehiculo_entregado` | · | M | M | M | M | M | M | M | M | — | A+S | · |
| 11. `servicio_finalizado` | · | · | · | · | · | · | · | · | · | · | — | · |
| 12. `cancelado` | · | · | · | · | · | · | · | · | · | · | · | — |

- **No sale nadie** de `servicio_finalizado` ni de `cancelado`, ni siquiera el admin.
- **Admin:** asigna (1→2) y finaliza (10→11) sin motivo; cancela desde los hitos 1, 2 y 3, y corrige (retrocede, salta o avanza entre los hitos 2 a 10) siempre con motivo.
- **Cliente:** no está en la matriz; cancela por sus rutas actuales (ver «Dos rutas de cancelación»).

### Cómo se genera y cómo no diverge
La verdad está repetida en **tres sitios** y ninguno se edita a mano sin prueba:
1. **Base:** la tabla `transiciones_estado`, sembrada por M2 a partir de reglas por posición en el enum.
2. **Backend:** `generarMatriz()` en `matriz-transiciones.ts`, con las mismas reglas.
3. **App:** solo el orden de los 10 hitos (`SECUENCIA_ACTIVA` en `features/home/domain/progreso.ts`). La app no decide transiciones.

La paridad se comprueba así:
- `matriz-transiciones.spec.ts` compara las 86 filas con una cuadrícula literal 12×12 (576 casos).
- El **hash** `md5` de la forma canónica (`origen>destino:rol:requiereMotivo`, ordenada) es `b4ec1fd26c3f510886b1175a90ef7af2`. La prueba exige que `M2-verificar.sql` contenga ese mismo hash.
- `test:hu09` relee la tabla real y la compara con la constante.

## Cómo se registran los tiempos
- La hora es la **del servidor** (`clock_timestamp()` dentro del trigger `registrar_cambio_estado`), no la del teléfono ni la de la petición.
- Hay **una fila por cambio real** de estado. Repetir la misma transición responde «idempotente» y no escribe nada.
- Cada fila guarda `actor` (id del usuario), `rol` (`admin`, `conductor` o `sistema`) y `motivo` (solo si el admin lo escribió).
- El orden final se calcula en código: por hora, luego por posición del estado en el enum y por último por id. Dos cambios en el mismo instante quedan siempre igual.
- `actor` es un id sin llave foránea: si la cuenta se elimina (HU33), el historial se conserva con un id huérfano.

## Cómo se usa el motor
**Endpoint:** `POST /servicios/:id/transicion` con `{ estadoEsperado, estadoDestino, motivo?, conductorId? }`. El actor y el rol salen del token; el cliente HTTP no puede enviarlos, y el rol `sistema` no llega nunca por HTTP. Responde `200 { resultado: 'cambiado' | 'idempotente', estado }`.

**Función de la base:** `cambiar_estado_servicio(p_servicio_id, p_estado_esperado, p_estado_destino, p_actor, p_rol, p_motivo, p_conductor_id)`. Solo la ejecuta la llave de servicio. Es atómica: valida la matriz, el motivo, el rol y el vínculo del conductor, y cambia el estado con un solo `UPDATE` condicionado al estado esperado.

| Código | HTTP | Mensaje |
|---|---|---|
| `ES404` | 404 | No encontramos este servicio |
| `ES409` | 409 | El servicio cambió de estado; vuelve a cargarlo |
| `ES422` | 409 | No se puede pasar de «origen» a «destino» |
| `ES400` (motivo) | 400 | Escribe el motivo (mínimo 10 caracteres) |
| `ES400` (rol) | 403 | No tienes permiso para esta acción |
| `ES423` | 409 | El conductor no está verificado / disponible / activa su cuenta |

**Trazabilidad:**
- *Cliente:* `GET /servicios/:id/trazabilidad` → `{ servicioId, estado, generadoAt, eventos[{ estado, fechaHora }] }`. Ajeno o inexistente da **404**, nunca 403. Sin actor, rol, motivo ni datos del conductor.
- *Admin:* `GET /admin/servicios/:id/trazabilidad` → lo mismo más, por evento, `actor: { id, rol } | null` y `motivo`. Sin cédula, teléfono ni licencia. Sin pantalla.
- La línea de tiempo (los 10 hitos) se calcula **solo en la app** con `construirLineaDeTiempo(estado, eventos)`.

## Tiempo real
- La app abre un canal de Supabase Realtime por los `UPDATE` de `public.servicios` filtrados por el id. **El contenido del evento no se lee ni se registra** (trae la dirección): solo dispara una relectura por la API.
- Si el canal se cae, la pantalla relee cada ~15 s y avisa «Sin conexión en vivo; actualizando cada 15 s».
- En segundo plano se cierra todo; al volver se relee y se reabre. Al salir de la pantalla no queda canal, temporizador ni oyente.
- Funciona en el detalle del servicio y en la tarjeta del servicio activo de Inicio. **No hay migración de publicación**: `servicios` ya estaba en `supabase_realtime`.
- Requiere `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` en el `.env` de la app (hasta ahora solo servían para Google). En desarrollo, el detalle muestra `[dev] canal: …` para diagnosticar.

## Cómo engancharse desde otras HU
- **HU15 — «En camino al lavadero»:** implementar una `PrecondicionTransicion` con `destino = 'en_camino_lavadero'` y añadirla a `PRECONDICIONES_TRANSICION` en `servicios.module.ts` (hoy vacía). **Mientras no exista, esa regla no se aplica.**
- **HU22 — «Servicio finalizado»:** igual, con `destino = 'servicio_finalizado'`. Mientras no exista, no se aplica.
- **HU08 — asignación:** la asignación admin (`solicitado → conductor_asignado`) ya existe. Si la HU08 asigna automáticamente como rol `sistema`, hay que añadir **esa fila en los cuatro sitios**: la tabla `transiciones_estado` (migración nueva), `generarMatriz()`, la cuadrícula de `matriz-transiciones.spec.ts` y el hash de `M2-verificar.sql` / `HASH_MATRIZ` de `test:hu09`.
- **Límite conocido:** las precondiciones viven en el backend y **no son atómicas** con la transición. Si una HU futura necesita atomicidad estricta, debe moverlas a la función de la base.

## Cosas que quedan fuera o con reglas distintas
- **Dos rutas de cancelación** con reglas distintas: `POST /servicios/:id/cancelar` del backend (solo `solicitado`) y la RPC `cancelar_servicio` (hasta `en_camino_recogida`). Unificarlas es de la HU29.
- **Admin:** vive en `app_metadata` y en la tabla `administradores` (HU01 D-15); el motor exige las dos cosas.
- **Trazabilidad del conductor:** esta HU no crea endpoint para él (la RLS `participantes_ven_historial` ya le deja leer lo suyo).
- **Tiempo real en «Mis servicios» (la lista):** fuera de alcance; se actualiza al enfocar la pantalla.
- **M4b** (cerrar el acceso anónimo a las tablas) es opcional y **no se ejecutó**; ver `revision-final.md`.

## Avisos al equipo
Hay dos, redactados en [revision-final.md](revision-final.md): el 1 (antes de M1) y el 2 (antes de M3, el que cambia el comportamiento: HU08, HU15 y HU22 deben leerlo).

## Cómo probar
| Qué | Comando | Quién |
|---|---|---|
| Pruebas del backend (sin base) | `cd backend && npm test && npm run test:e2e` | cualquiera |
| Pruebas de la app | `cd frontend && npx vitest run && npx tsc --noEmit` | cualquiera |
| Validar variables y tablas sin escribir | `npm run test:hu09 -- --prueba-en-seco` | Sofía |
| Motor, historial, trazabilidad (sección por defecto) | `npm run test:hu09 -- --confirmo` | Sofía |
| Candado tras M3 | `npm run test:hu09 -- --candado --confirmo` | Sofía |
| Realtime con tokens reales | `npm run test:hu09 -- --realtime --confirmo` | Sofía |
| Prueba en el celular, paso a paso | `npm run test:hu09 -- --manual` | Sofía |
| Candado directo en SQL | `sql/pendientes/M3-verificar.sql` | Sofía |

Todos los `test:hu09` crean cuentas desechables en la base compartida y las borran al final (`limpieza en 0`). **Los corre Sofía, con su confirmación.**
