# HU09 — Revisión final (borrador: por ahora solo los avisos al equipo)

> Se completa en T42 con la lista de verificación, las mediciones, el estado de cada migración y la descripción del PR.
> Los dos avisos los envía Sofía; aquí quedan redactados para que los copie.

---

## Aviso 1 al equipo — antes de ejecutar M1 (cambios compatibles hacia atrás)

**Asunto: HU09 (transición de estados) — voy a ejecutar 3 cambios en la base compartida; no deberían afectarles**

Hola equipo. Para la HU09 voy a ejecutar en Supabase tres migraciones **compatibles hacia atrás**. Si usan estas tablas o funciones, léanlo:

1. **`historial_estados`**
   - Tres columnas **nuevas y nulables**: `actor`, `rol`, `motivo`. Nada obligatorio.
   - Desde ahora **la app ya no puede insertar, actualizar, borrar ni truncar** esa tabla (la escribe solo el trigger). El admin pasa a tener **solo lectura** (la política `admin_todo` se reemplaza por `admin_ve_historial`, SELECT). El historial es evidencia de trazabilidad.
   - **`registrar_cambio_estado()`** (el trigger de `servicios`): sigue insertando una fila por cambio real de estado. Cambia que usa la hora del servidor al instante de insertar (`clock_timestamp()`) y que, **solo si el motor nuevo lo indica**, guarda actor, rol y motivo. Sin eso se comporta exactamente como hoy.
2. **Tabla `transiciones_estado` y función `cambiar_estado_servicio(...)`**: son nuevas. La tabla tiene RLS sin políticas y la función solo la puede ejecutar `service_role` (el backend). **Nadie las usa todavía.**
3. **`servicios`**: sin `DELETE` ni `TRUNCATE` para `authenticated` ni `anon` (el backend, que usa la llave de servicio, no se afecta; el `ON DELETE CASCADE` borraría el historial).

**Qué tienen que hacer:** en principio nada. Pero revisen sus pruebas y scripts:
- Si alguno **escribe en `historial_estados`** con un token de usuario, ahora fallará con `42501` (permiso denegado), que es lo esperado.
- Si alguno **borra servicios con el token de un usuario o de un admin** (por ejemplo scripts de limpieza que hacen `delete` sobre `servicios` con una sesión en vez de la llave de servicio), **ahora fallará con `42501`**. Los que usan la llave de servicio no se afectan; cámbienlos a esa llave o limpien con ella.
- **Si tienen cambios en curso que toquen `servicios`, `historial_estados`, el trigger `registrar_cambio_estado` o la política `admin_todo` del historial, avísenme antes de la fecha de abajo** para coordinar.

**Qué viene después (aviso aparte):** más adelante cerraré la puerta para que **nadie, ni siquiera el admin, cambie el estado de un servicio ni su conductor directamente por la API de Supabase**. Les escribo antes de hacerlo.

Cada migración tiene su verificación y su reversa en `specs/HU09-transicion-estados/sql/pendientes/`. Las ejecuto en este orden: `[fecha y hora]`. Si algo les falla justo después, avísenme.

---

## Aviso 2 al equipo — antes de ejecutar M3 (el candado; sí cambia el comportamiento)

**Asunto: HU09 — desde [fecha] el estado de un servicio y su conductor SOLO se cambian por el backend (HU08, HU15 y HU22: lean esto)**

Hola equipo. Voy a ejecutar la migración que cierra la puerta al estado de los servicios. **Esto sí cambia el comportamiento**:

**Qué cambia**
- Ningún usuario de la app (cliente, conductor ni **admin**) puede cambiar por la API de Supabase las columnas `estado`, `conductor_id`, `cancelado_at` ni `cancelado_por` de `servicios`. La base responde `Cambio no permitido (el estado y el conductor los cambia el sistema)`.
- Tampoco pueden **crear** un servicio con un estado distinto de `solicitado` ni con conductor.
- Hoy un conductor puede, con su propio token, ponerle a su servicio cualquier estado salvo `cancelado`, o asignárselo él mismo desde `solicitado`; y el admin cualquiera. Eso se cierra.

**Qué NO cambia**
- `cancelar_servicio(uuid)` (RPC) y el `cancelar()` del backend siguen igual, **con sus reglas distintas** (lo resuelve la HU29).
- El backend con la llave de servicio sigue creando y cancelando servicios como siempre.
- El resto de columnas conservan las mismas políticas.

**Cómo se cambia el estado ahora (para HU08, HU15 y HU22)**
- Una sola puerta: la función `cambiar_estado_servicio(...)`, que **solo ejecuta el backend** (`POST /servicios/:id/transicion`, o el caso de uso `CambiarEstadoServicioUseCase`). Valida la matriz de transiciones, el rol y el vínculo del conductor, es atómica e idempotente y deja la hora del servidor en el historial.
- **HU08:** la asignación (`solicitado → conductor_asignado`) ya existe, **solo para admin** y con el conductor como parámetro (valida que esté `verificado`, que no esté `inactivo` y que su cuenta esté `activa`). Si la HU08 asigna automáticamente como rol `sistema`, **hay que añadir esa fila a la tabla `transiciones_estado`, a la constante `matriz-transiciones.ts` y a la prueba de paridad** (hoy `sistema` solo puede 10→F). La HU09 **no** cambia la disponibilidad del conductor: eso es de la HU08.
- **HU15:** «En camino al lavadero» queda con un gancho de precondición (`PRECONDICIONES_TRANSICION`) **sin implementar**; hasta que exista, esa regla no se aplica.
- **HU22:** «Servicio finalizado» (solo admin o sistema, solo desde `vehiculo_entregado`) tiene el mismo gancho **sin implementar**. Las precondiciones viven en el backend y **no son atómicas con la transición**.

**Qué tienen que hacer**
- Si hay código, pruebas o scripts que cambien `estado` o `conductor_id` con un token de usuario, hay que pasarlos por el backend (los que usan la llave de servicio no se afectan).
- Si necesitan corregir un estado a mano, usen el endpoint con motivo o el SQL Editor (corre como `postgres`).

La reversa es inmediata (`specs/HU09-transicion-estados/sql/pendientes/M3-reversa.sql`) si algo falla. Lo ejecuto el `[fecha y hora]`.
