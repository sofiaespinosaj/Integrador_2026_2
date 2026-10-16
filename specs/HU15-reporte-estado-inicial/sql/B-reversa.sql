-- HU15 · B · REVERSA   (NO EJECUTADA — solo si hay que deshacer la migración B)
-- Quita triggers y funciones de HU15. Después de esto los reportes y hallazgos dejan de estar protegidos por la base:
-- ejecútala solo si además se revierten la C y la D, o si el backend de HU15 no está desplegado.
begin;

drop trigger if exists hu15_hallazgo_trunc on public.reporte_hallazgos;
drop trigger if exists hu15_hallazgo_del on public.reporte_hallazgos;
drop trigger if exists hu15_hallazgo_upd on public.reporte_hallazgos;
drop trigger if exists hu15_hallazgo_ins on public.reporte_hallazgos;
drop trigger if exists hu15_reporte_trunc on public.reportes_estado_inicial;
drop trigger if exists hu15_reporte_del on public.reportes_estado_inicial;
drop trigger if exists hu15_reporte_upd on public.reportes_estado_inicial;
drop trigger if exists hu15_reporte_ins on public.reportes_estado_inicial;

drop function if exists public.hu15_ajustar_reporte(uuid, uuid);
drop function if exists public.hu15_responder_reporte(uuid, uuid, boolean, text, jsonb, jsonb, integer);
drop function if exists public.hu15_enviar_reporte(uuid, uuid);
drop function if exists public.hu15_terminar_analisis(uuid, text, text, text, text, text, boolean);
drop function if exists public.hu15_agregar_hallazgos_ia(uuid, jsonb, integer, integer, integer);
drop function if exists public.hu15_reclamar_reporte(uuid, integer, integer);
drop function if exists public.hu15_crear_reporte(uuid, boolean);
drop function if exists public.hu15_bloquear_truncate();
drop function if exists public.hu15_hallazgo_antes_delete();
drop function if exists public.hu15_hallazgo_antes_update();
drop function if exists public.hu15_hallazgo_antes_insert();
drop function if exists public.hu15_reporte_antes_delete();
drop function if exists public.hu15_reporte_antes_update();
drop function if exists public.hu15_reporte_antes_insert();

notify pgrst, 'reload schema';

commit;
