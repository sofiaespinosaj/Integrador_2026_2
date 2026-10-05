-- ============================================================
-- HU05 — Lectura de los vehículos propios del cliente (RLS)
--
-- Contexto: public.vehiculos tiene RLS activo y ninguna política
-- (ver specs/HU05-tipo-lavado/investigacion-rls-vehiculos.md).
--
-- Qué hace: crea UNA política de solo lectura. Un cliente autenticado
-- ve únicamente las filas cuyo cliente_id es el suyo.
--
-- Qué NO hace:
--   - No concede insert, update ni delete por token. La escritura de
--     vehículos sigue haciéndose solo desde el backend (llave de servicio).
--   - No crea la lectura del conductor (conductor_ve_vehiculos_asignados)
--     ni el INSERT en servicios (cliente_solicita_servicio): son de la HU06.
--
-- Usa public.mi_cliente_id(), función que ya existe en la base y que usan
-- las políticas de servicios. (select ...) hace que se evalúe una vez por
-- consulta y no por fila.
--
-- Idempotente: se puede ejecutar más de una vez.
-- ============================================================

begin;

drop policy if exists cliente_ve_sus_vehiculos on public.vehiculos;

create policy cliente_ve_sus_vehiculos on public.vehiculos
  for select to authenticated
  using (cliente_id = (select public.mi_cliente_id()));

commit;
