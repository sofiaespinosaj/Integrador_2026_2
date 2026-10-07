-- ============================================================
-- HU36 — Quitar el campo «declaración de importación» de vehículos
--
-- El OCR de la tarjeta de propiedad, el backend y la app dejaron de leer,
-- enviar y mostrar este dato. Esta migración elimina la columna.
--
-- ⚠ IRREVERSIBLE: borra los valores guardados en `vehiculos.declaracion_importacion`.
--   Antes de ejecutarla, si se quiere saber cuántos datos hay (consulta de
--   solo lectura, sin datos personales):
--     select count(*) as total,
--            count(declaracion_importacion) as con_valor
--     from public.vehiculos;
--
-- ORDEN DE DESPLIEGUE (importante):
--   1. Primero el backend nuevo (npm run build + reinicio del contenedor) y el
--      servicio OCR nuevo. El backend viejo todavía inserta y lee esta columna:
--      si se borra antes, guardar o listar vehículos fallaría.
--   2. Después esta migración.
--
-- Idempotente: no falla si la columna ya no existe. La columna no tiene
-- índices, restricciones ni políticas RLS propias (se creó en
-- 20261003000000_hu03_vehiculos.sql como varchar(40) opcional).
-- ============================================================

begin;

alter table public.vehiculos
  drop column if exists declaracion_importacion;

commit;
