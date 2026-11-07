-- ================================================================================================
-- HU42: Verificación de migración
-- ================================================================================================

select table_name, column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'solicitudes_devolucion'
 order by ordinal_position;

select column_name, data_type, column_default
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'parametros_cancelacion'
   and column_name = 'porcentaje_penalizacion_tardia';

select conname, pg_get_constraintdef(oid)
  from pg_constraint
 where conrelid = 'public.datos_bancarios'::regclass
   and conname = 'datos_bancarios_rol_check';

