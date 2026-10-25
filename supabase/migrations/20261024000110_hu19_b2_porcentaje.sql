-- ============================================================
-- HU19 · MIGRACIÓN B2 (19-A) · la fórmula del porcentaje en UNA función de la base   (EJECUTADA por Sofía el 2026-10-23)
--
-- Por qué: la prueba ejecutable comparaba la fórmula escrita en la propia prueba, no la que usa la base. Ahora existe public.hu19_porcentaje(c, n), la ÚNICA
-- definición de «(comparables − con cambios) / comparables × 100, a un decimal»; la usan hu19_confirmar_reporte (porcentaje final) y hu19_terminar_analisis
-- (porcentaje crudo de la IA), y la prueba la llama con la MISMA tabla de casos de domain/porcentaje.spec.ts (que también comprueba la prueba SQL).
-- Qué hace (aditivo; NO se edita la migración B, ya aplicada):
--   · crea hu19_porcentaje(c integer, n integer) → numeric, IMMUTABLE, solo service_role: nulo si no hay comparables o los datos no son coherentes;
--   · create or replace de hu19_confirmar_reporte y hu19_terminar_analisis: idénticas a las de B salvo la línea del porcentaje.
-- Qué NO toca: tablas, triggers, permisos de tablas ni otras funciones.
-- Guardia: se detiene si falta la migración B. Se puede repetir.
-- Verificación: sql/B2-verificar.sql · Reversa: sql/B2-reversa.sql (restaura las dos funciones de B y quita hu19_porcentaje)
-- ============================================================
begin;

do $$
begin
  if to_regprocedure('public.hu19_confirmar_reporte(uuid, uuid)') is null or to_regprocedure('public.hu19_terminar_analisis(uuid, text, text, text, text)') is null then
    raise exception 'Ejecuta primero la migración B';
  end if;
end $$;

create or replace function public.hu19_porcentaje(p_comparables integer, p_con_cambios integer)
 returns numeric
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  select case when p_comparables is null or p_con_cambios is null or p_comparables <= 0 or p_con_cambios < 0 or p_con_cambios > p_comparables then null
              else round(100.0 * (p_comparables - p_con_cambios) / p_comparables, 1) end;
$function$;

create or replace function public.hu19_terminar_analisis(p_reporte_id uuid, p_proveedor text, p_modelo text, p_version_prompt text, p_motivo_manual text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep       public.reportes_comparativos;
  v_analizados integer;
  v_sin_analizar integer;
  v_c         integer;
  v_n         integer;
  v_pct       numeric(5, 2);
  v_manual    text;
begin
  select * into v_rep from public.reportes_comparativos r where r.id = p_reporte_id for update;
  if not found then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if v_rep.estado <> 'generando' then
    return jsonb_build_object('estado', v_rep.estado, 'repetida', true);
  end if;
  if p_motivo_manual is not null and p_motivo_manual not in ('ia_apagada', 'fallo_proveedor', 'tiempo_agotado', 'tope_excedido', 'salida_invalida') then
    raise exception 'Motivo manual no válido' using errcode = 'H1904';
  end if;

  select count(*) filter (where a.estado_ia = 'analizado'), count(*) filter (where a.estado_ia in ('pendiente', 'fallido'))
    into v_analizados, v_sin_analizar
    from public.comparativo_angulos a where a.reporte_id = p_reporte_id and a.resultado = 'comparable';
  v_manual := coalesce(p_motivo_manual, case when v_analizados = 0 then 'fallo_proveedor' end);

  -- Lo que no se analizó queda «fallido» (el conductor lo resuelve a mano).
  update public.comparativo_angulos a set estado_ia = 'fallido'
   where a.reporte_id = p_reporte_id and a.resultado = 'comparable' and a.estado_ia = 'pendiente';

  if v_manual is not null then
    update public.reportes_comparativos r
       set estado = 'borrador_manual', generado_por = 'manual', motivo_manual = v_manual,
           analisis_parcial = (v_analizados > 0), proveedor = p_proveedor, modelo = p_modelo, version_prompt = p_version_prompt
     where r.id = p_reporte_id;
    return jsonb_build_object('estado', 'borrador_manual', 'repetida', false, 'motivo_manual', v_manual);
  end if;

  -- Porcentaje CRUDO de la IA: comparables sin ninguna diferencia propuesta / comparables.
  select count(*), count(*) filter (where exists (select 1 from public.comparativo_diferencias d where d.angulo_id = a.id and d.origen = 'ia'))
    into v_c, v_n from public.comparativo_angulos a where a.reporte_id = p_reporte_id and a.resultado = 'comparable';
  v_pct := public.hu19_porcentaje(v_c, v_n);
  update public.reportes_comparativos r
     set estado = 'borrador_ia', analisis_parcial = (v_sin_analizar > 0), porcentaje_ia = v_pct,
         proveedor = p_proveedor, modelo = p_modelo, version_prompt = p_version_prompt
   where r.id = p_reporte_id;
  return jsonb_build_object('estado', 'borrador_ia', 'repetida', false, 'analisis_parcial', v_sin_analizar > 0);
end $function$;

create or replace function public.hu19_confirmar_reporte(p_reporte_id uuid, p_usuario uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep        public.reportes_comparativos;
  v_propuestas integer;
  v_sin_marca  text[];
  v_exigidos   integer;
  v_comparables integer;
  v_cambios    integer;
  v_pct        numeric(5, 2);
begin
  select * into v_rep from public.reportes_comparativos r where r.id = p_reporte_id for update;
  if not found or not public.hu19_es_conductor_del(v_rep.servicio_id, p_usuario) then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if v_rep.estado = 'confirmado_conductor' and v_rep.confirmado_por is not distinct from p_usuario then
    return jsonb_build_object('estado', v_rep.estado, 'repetida', true, 'porcentaje', v_rep.porcentaje_final);
  end if;
  if v_rep.estado not in ('borrador_ia', 'borrador_manual') then
    raise exception 'El reporte no se puede confirmar en estado %', v_rep.estado using errcode = 'H1903';
  end if;

  select count(*) into v_propuestas from public.comparativo_diferencias d where d.reporte_id = p_reporte_id and d.estado = 'propuesta';
  select coalesce(array_agg(a.angulo order by a.angulo), '{}'::text[]) into v_sin_marca
    from public.comparativo_angulos a where a.reporte_id = p_reporte_id and a.resultado = 'comparable' and a.marca = 'pendiente';
  if v_propuestas > 0 or cardinality(v_sin_marca) > 0 then
    raise exception 'Quedan diferencias sin revisar o ángulos sin marca' using errcode = 'H1905',
      hint = jsonb_build_object('propuestas', v_propuestas, 'angulos_sin_marca', to_jsonb(v_sin_marca))::text;
  end if;

  select count(*) filter (where a.resultado in ('comparable', 'no_comparable')),
         count(*) filter (where a.resultado = 'comparable'),
         count(*) filter (where a.resultado = 'comparable' and exists (
           select 1 from public.comparativo_diferencias d
            where d.angulo_id = a.id and d.estado in ('confirmada', 'corregida', 'agregada_a_mano') and d.categoria in ('dano_nuevo', 'alteracion_pintura')))
    into v_exigidos, v_comparables, v_cambios
    from public.comparativo_angulos a where a.reporte_id = p_reporte_id;
  v_pct := public.hu19_porcentaje(v_comparables, v_cambios);

  update public.reportes_comparativos r
     set estado = 'confirmado_conductor', confirmado_por = p_usuario, angulos_exigidos = v_exigidos, angulos_comparables = v_comparables,
         angulos_con_cambios = v_cambios, porcentaje_final = v_pct
   where r.id = p_reporte_id;
  return jsonb_build_object('estado', 'confirmado_conductor', 'repetida', false, 'porcentaje', v_pct,
                            'exigidos', v_exigidos, 'comparables', v_comparables, 'con_cambios', v_cambios);
end $function$;

revoke all on function public.hu19_porcentaje(integer, integer) from public, anon, authenticated;
revoke all on function public.hu19_terminar_analisis(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.hu19_confirmar_reporte(uuid, uuid) from public, anon, authenticated;
grant execute on function public.hu19_porcentaje(integer, integer) to service_role;
grant execute on function public.hu19_terminar_analisis(uuid, text, text, text, text) to service_role;
grant execute on function public.hu19_confirmar_reporte(uuid, uuid) to service_role;

notify pgrst, 'reload schema';

commit;
