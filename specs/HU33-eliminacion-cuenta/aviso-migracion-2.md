# Aviso al equipo — Migración 2 de la HU33 (eliminación de cuenta)

> Texto listo para pegar en el canal del equipo. Lo envía Sofía **antes** de ejecutar la migración 2 (puerta T17). Está escrito para quienes desarrollan y prueban contra la base compartida de Supabase.

---

**📢 Cambio en la base de datos compartida: dejamos de borrar el perfil en cascada al borrar un usuario de Auth**

**Cuándo:** [FECHA Y HORA, la fija Sofía]. Dura menos de un minuto. No hay caída del servicio.

**Qué cambia**
Hoy, si se borra un usuario de Supabase Auth, la base borra en cascada su fila de `clientes` o `conductores`. La HU33 (eliminar cuenta) necesita **conservar el historial de servicios sin datos personales**, y eso es incompatible con ese borrado en cascada (los servicios apuntan al cliente). Por eso la migración 2 **quita las claves foráneas hacia `auth.users`** de estas 7 columnas:

`clientes.user_id` · `conductores.user_id` · `servicios.cancelado_por` · `historial_estados.cambiado_por` · `mensajes.remitente_id` · `pqrs.usuario_id` · `evidencias_lavado.subido_por`

Las columnas siguen ahí; solo dejan de tener la clave foránea. **No se tocan** las claves foráneas entre tablas de `public` (`servicios → clientes`, `vehiculos → clientes`…), así que los joins de la app y de PostgREST siguen igual. Tampoco se toca `aceptaciones_politica` (eso queda para una decisión de legal).

**Lo que deben saber**
1. **Borrar un usuario desde el panel de Supabase ya no borra su perfil.** La fila de `clientes`/`conductores` (con nombre, cédula, correo…) **se queda** con un `user_id` que ya no existe. Para eliminar a una persona de verdad usen la función de la app («Eliminar mi cuenta») o limpien a mano por `id`.
2. **Sus scripts de prueba deben limpiar por id.** Si un script crea un cliente o un conductor, debe borrar **él mismo** sus filas (`servicios`, `vehiculos`, `clientes`/`conductores` y lo que cuelgue) **antes** de borrar el usuario de Auth, filtrando por los ids que creó. Ya no se puede confiar en que el borrado del usuario limpie el resto. (Los scripts `test:rls` de HU05 y HU06 y `test:hu28` ya lo hacen así; lo revisé uno por uno.)
3. **Esas 7 columnas dejan de validar que el usuario exista**: la base ya no rechaza un `user_id` o un `cancelado_por` que no esté en Auth. El backend sigue tomando el id del token, así que no hay cambio para la app.
4. **No hay cambios en la app ni en la API** por esta migración. La eliminación de cuenta se activa cuando se despliegue el backend de la HU33.

**Cómo se revierte:** hay una reversa lista (`specs/HU33-eliminacion-cuenta/sql/pendientes/2-reversa-fk-auth.sql`). Vuelve a crear las 7 claves foráneas sin revisar las filas que ya quedaron con un `user_id` huérfano. Solo tiene sentido **antes** de que alguien elimine una cuenta real.

**Qué necesitamos de ustedes:** que no borren usuarios de Auth desde el panel durante la ventana, y que cualquier script suyo que cree perfiles limpie por id. Si algo les falla después de la migración, avísenme con el mensaje de error.

— Sofía (HU33)
