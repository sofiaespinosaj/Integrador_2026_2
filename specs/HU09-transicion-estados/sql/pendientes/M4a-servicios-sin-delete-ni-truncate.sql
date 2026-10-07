-- ============================================================
-- HU09 · MIGRACIÓN 4a de 4 · servicios sin DELETE ni TRUNCATE para la app (RF-13)   (NO EJECUTADA — la ejecuta Sofía)
-- Independiente de las otras: puede ir en cualquier momento después de la migración 1.
-- Motivo: admin_todo es ALL; un admin con su token podría borrar un servicio y, por el ON DELETE CASCADE, todo su historial.
-- Ningún código de la app ni del backend borra servicios con token de usuario (el backend y los scripts usan la llave de servicio).
-- Se quedan INSERT y UPDATE de authenticated sobre servicios (HU06) y el SELECT de todos como hoy.
-- Verificación: M4-verificar.sql · Reversa: M4-reversa.sql
-- ============================================================
begin;
revoke delete, truncate on table public.servicios from authenticated, anon;
commit;
