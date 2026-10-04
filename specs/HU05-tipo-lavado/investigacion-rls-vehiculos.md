# HU05 — Investigación: políticas RLS de `vehiculos`

Pregunta: ¿qué migración o commit quitó `cliente_gestiona_sus_vehiculos`, `conductor_ve_vehiculos_asignados` y `cliente_solicita_servicio`, y por qué? ¿El repositorio de vehículos de HU03 usa la llave de servicio?

## Respuesta corta

1. **Ningún commit de ninguna rama quitó esas políticas.** Los tres nombres no aparecen nunca en el historial de git (`git log --all -S"<nombre>"` sin resultados). Ni la migración de HU32 (`20261001000000_hu32_politicas.sql`, que solo hace `drop policy` de `usuario_acepta_politica`) ni su spec ni su prueba de RLS tocan `vehiculos`. Esas políticas se crearon y se perdieron **fuera del repositorio** (SQL Editor / base compartida). Por eso el historial no puede explicar el porqué.
2. **Sí: el repositorio de vehículos de HU03 usa la llave de servicio**, desde su primer commit (`f75f99c`, 2026-10-02) y en todos sus métodos (`this.admin` con `SUPABASE_SERVICE_ROLE_KEY` en `supabase-vehiculos.repositorio.ts`). Con esa llave RLS no se aplica, así que HU03 funciona aunque `vehiculos` no tenga políticas, y es probable que nadie notara que faltaban. El aislamiento entre clientes depende hoy **solo del código** (`cliente_id` obtenido desde el `user_id` del JWT), no de la base.
3. **La migración de HU03 del repo no refleja la base.** Define `vehiculos.user_id` y las políticas `vehiculos_select/insert/update/delete`, pero la base real tiene `cliente_id`, no tiene `user_id` y no tiene políticas. El código ya usa `cliente_id` desde `06ee2b2` (2026-10-03), y esa migración nunca se actualizó. Además, como `vehiculos` ya existía, ejecutarla tal cual habría fallado en `create table` (la transacción se revierte), así que casi seguro **no se aplicó**.

## Hipótesis de por qué no hay políticas (no verificable desde git)

- Se recreó o alteró `vehiculos` a mano para pasar de `user_id` a `cliente_id`. Un `drop table … cascade` elimina también sus políticas, y las del modelo viejo habrían quedado obsoletas.
- Alguien las borró al depurar. HU03 ya usaba la llave de servicio, así que no se vio ningún error.

Ambas son suposiciones. Para confirmarlas:
- En Supabase: `select version, name from supabase_migrations.schema_migrations order by version;` (si se usó el CLI) y el visor de *Logs* de Postgres del 2–4 de octubre, buscando `DROP POLICY` / `DROP TABLE`.
- Preguntar a Natalia Ceballos (autora de HU03) si recreó la tabla.

## Consecuencias para HU05

- **Con las políticas actuales (ninguna), cualquier lectura con el token del usuario sobre `vehiculos` devuelve 0 filas sin error.** El gateway de Santiago (`GET /servicios/vehiculos`, token de usuario) devolvería siempre una lista vacía: confirma que no se debe usar y que debe reutilizarse el listado de HU03.
- Se propone en el diseño (Fase 3) una migración nueva que restaura **solo el SELECT** de los vehículos propios del cliente, sin escritura por token, y una prueba `test:rls` que la verifique. No se ejecuta sin aprobación.
- Lo de `servicios` (`cliente_solicita_servicio`, INSERT) queda anotado para la HU06.
- Deriva de esquema a corregir aparte (no en esta HU): la migración `20261003000000_hu03_vehiculos.sql` no coincide con la base.
