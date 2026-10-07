-- ============================================================
-- HU36 — Restaurar la columna «declaración de importación» de vehículos
--
-- La migración 20261007000000_hu36_quitar_declaracion_importacion.sql borró
-- `vehiculos.declaracion_importacion`; luego se decidió revertir el cambio.
-- Esta migración vuelve a crear la columna con la MISMA definición de
-- 20261003000000_hu03_vehiculos.sql: varchar(40), opcional, sin valor por
-- defecto, sin índices ni restricciones propias.
--
-- ⚠ NO RECUPERA LOS DATOS: los valores que había en la columna se perdieron al
--   borrarla (solo se pueden recuperar desde una copia de seguridad de la base,
--   si existe). Los vehículos existentes quedan con la columna en null.
--
-- ORDEN: ejecutarla ANTES de desplegar el backend revertido (que vuelve a leer
-- y escribir esta columna). Con el backend actual (sin el campo) agregarla es
-- inofensivo.
--
-- Idempotente: no falla si la columna ya existe.
-- ============================================================

begin;

alter table public.vehiculos
  add column if not exists declaracion_importacion varchar(40);

commit;
