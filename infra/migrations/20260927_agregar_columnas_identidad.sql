-- ============================================================
-- Migración: Agregar columnas de identidad en clientes y conductores
-- Ejecutar en el SQL Editor de Supabase
-- ============================================================

-- 1. Columnas en la tabla public.clientes
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS fecha_nacimiento VARCHAR(50),
  ADD COLUMN IF NOT EXISTS fecha_expedicion VARCHAR(50),
  ADD COLUMN IF NOT EXISTS lugar_expedicion VARCHAR(100),
  ADD COLUMN IF NOT EXISTS tipo_sangre VARCHAR(10),
  ADD COLUMN IF NOT EXISTS sexo VARCHAR(20);

-- 2. Columnas en la tabla public.conductores
ALTER TABLE public.conductores
  ADD COLUMN IF NOT EXISTS fecha_nacimiento VARCHAR(50),
  ADD COLUMN IF NOT EXISTS fecha_expedicion VARCHAR(50),
  ADD COLUMN IF NOT EXISTS lugar_expedicion VARCHAR(100),
  ADD COLUMN IF NOT EXISTS tipo_sangre VARCHAR(10),
  ADD COLUMN IF NOT EXISTS sexo VARCHAR(20);

-- 3. Recargar el schema cache de PostgREST
NOTIFY pgrst, 'reload schema';
