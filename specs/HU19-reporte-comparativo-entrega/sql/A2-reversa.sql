-- ============================================================
-- HU19 · REVERSA de la migración A2   (NO EJECUTADA — la ejecuta Sofía)
-- Devuelve las dos FK a NO ACTION no diferible (el estado de la migración A).
-- ============================================================
begin;

alter table public.reportes_comparativos alter constraint reportes_comparativos_reporte_inicial_id_fkey not deferrable;
alter table public.comparativo_diferencias alter constraint comparativo_diferencias_hallazgo_inicial_id_fkey not deferrable;

commit;
