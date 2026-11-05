-- ============================================================
-- REVERSA HU22 — Finalización de Servicio y Liquidaciones
-- ============================================================

begin;

-- 1. Eliminar filas insertadas en la matriz de transiciones
delete from public.transiciones_estado
where origen = 'vehiculo_entregado'
  and destino = 'servicio_finalizado'
  and rol in ('conductor', 'sistema');

-- 2. Eliminar columnas de auditoría en public.servicios
alter table public.servicios
  drop column if exists finalizado_at,
  drop column if exists latitud_entrega_real,
  drop column if exists longitud_entrega_real;

-- 3. Eliminar tabla public.liquidaciones_servicio con sus índices y políticas RLS
drop table if exists public.liquidaciones_servicio cascade;

commit;

