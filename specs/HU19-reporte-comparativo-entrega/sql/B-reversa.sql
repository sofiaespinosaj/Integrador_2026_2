-- ============================================================
-- HU19 · REVERSA de la migración B   (NO EJECUTADA — la ejecuta Sofía)
-- Quita las funciones hu19_* de la migración B (no las de la A: triggers y ayudante). Reviértela antes que la A. Se detiene si ya existen funciones de la
-- migración D (hu19_responder_reporte…): reviértelas antes.
-- ============================================================
begin;

do $$
begin
  if to_regprocedure('public.hu19_senal_cobro(uuid)') is not null or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('hu19_responder_reporte', 'hu19_resolver_desacuerdo', 'hu19_metricas_servicio')) then
    raise exception 'Existen funciones de la migración D: reviértela antes';
  end if;
end $$;

drop function if exists public.hu19_pendientes_de_creacion(integer);
drop function if exists public.hu19_pares_reporte(uuid);
drop function if exists public.hu19_sugerir_preexistentes(uuid);
drop function if exists public.hu19_confirmar_reporte(uuid, uuid);
drop function if exists public.hu19_marcar_angulos_sin_diferencias(uuid, uuid);
drop function if exists public.hu19_marcar_angulo(uuid, text, uuid, text);
drop function if exists public.hu19_agregar_diferencia(uuid, text, uuid, text, uuid, text);
drop function if exists public.hu19_auditar_diferencia(uuid, uuid, text, text, uuid, text);
drop function if exists public.hu19_recalcular_marca(uuid, uuid);
drop function if exists public.hu19_hallazgo_enlazable(uuid, text, uuid);
drop function if exists public.hu19_terminar_analisis(uuid, text, text, text, text);
drop function if exists public.hu19_fallar_angulo(uuid, text, integer, integer);
drop function if exists public.hu19_registrar_angulo(uuid, text, jsonb, integer, integer, text);
drop function if exists public.hu19_sumar_consumo(uuid, integer, integer);
drop function if exists public.hu19_liberar_reclamo(uuid);
drop function if exists public.hu19_reclamar_reporte(uuid, integer, integer);
drop function if exists public.hu19_crear_reporte(uuid, text[], boolean);
drop function if exists public.hu19_es_conductor_del(uuid, uuid);

notify pgrst, 'reload schema';

commit;
