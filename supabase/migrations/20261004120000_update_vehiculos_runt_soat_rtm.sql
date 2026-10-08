-- ============================================================
-- Actualización de esquema de vehículos para RUNT:
-- 1. Elimina el campo potencia_hp (no utilizado ni estándar en RUNT)
-- 2. Agrega campos soat_info y rtm_info (JSONB) para almacenar
--    la información completa de póliza y revisión técnico mecánica
-- ============================================================

begin;

-- 1. Eliminar columnas no requeridas (potencia_hp, limitacion_propiedad, restricciones, capacidad_pasajeros)
alter table public.vehiculos 
  drop column if exists potencia_hp,
  drop column if exists limitacion_propiedad,
  drop column if exists restricciones,
  drop column if exists capacidad_pasajeros,
  drop column if exists declaracion_importacion;

-- 2. Agregar columnas para almacenar SOAT y RTM completos del RUNT
alter table public.vehiculos 
  add column if not exists soat_info jsonb default null,
  add column if not exists rtm_info jsonb default null;

comment on column public.vehiculos.soat_info is 'Detalle estructurado de la póliza SOAT extraída de RUNT';
comment on column public.vehiculos.rtm_info is 'Detalle estructurado de la revisión técnico-mecánica extraída de RUNT';

commit;
