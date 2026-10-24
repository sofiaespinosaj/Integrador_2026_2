-- ============================================================
-- HU19 · REVERSA de la migración D   (NO EJECUTADA — la ejecuta Sofía)
-- Quita las cuatro funciones de la D y devuelve el CHECK de notificaciones.tipo a los tres tipos de HU15. Reviértela ANTES que la B y DESPUÉS de la E.
-- Se detiene si ya existe el bloque ES426 en cambiar_estado_servicio (reviértela antes: sin las funciones de la D el candado no puede consultar la señal)
-- o si hay notificaciones de tipo comparativo_*: bórralas a mano (decide Sofía) y repite.
-- ============================================================
begin;

do $$
begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio' and p.prosrc like '%ES426%') then
    raise exception 'cambiar_estado_servicio ya tiene el bloque ES426 (migración E): reviértela antes';
  end if;
  if exists (select 1 from public.notificaciones n where n.tipo like 'comparativo\_%') then
    raise exception 'Hay notificaciones de HU19 (comparativo_*): bórralas a mano antes de revertir el CHECK';
  end if;
end $$;

drop function if exists public.hu19_metricas_servicio(uuid);
drop function if exists public.hu19_senal_cobro(uuid);
drop function if exists public.hu19_resolver_desacuerdo(uuid, uuid, text);
drop function if exists public.hu19_responder_reporte(uuid, uuid, text, text, jsonb);

alter table public.notificaciones drop constraint if exists notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check
  check (tipo in ('reporte_enviado', 'reporte_no_aceptado', 'reporte_aceptado'));

notify pgrst, 'reload schema';

commit;
