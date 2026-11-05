-- ============================================================
-- REVERSA HU22 — Finalización de Servicio y Liquidaciones
-- ============================================================

begin;

-- 1. Eliminar regla de conductor en la matriz de transiciones (si fue aplicada)
-- NOTA CRÍTICA: NO borrar el rol 'sistema', pues dicha transición pertenece a HU09.
delete from public.transiciones_estado
where origen = 'vehiculo_entregado'
  and destino = 'servicio_finalizado'
  and rol = 'conductor';

-- 2. Eliminar columnas de auditoría en public.servicios
alter table public.servicios
  drop column if exists finalizado_at,
  drop column if exists latitud_entrega_real,
  drop column if exists longitud_entrega_real;

-- 3. Eliminar tabla public.liquidaciones_servicio con sus índices y políticas RLS
drop table if exists public.liquidaciones_servicio cascade;

commit;
