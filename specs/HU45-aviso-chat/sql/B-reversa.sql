-- ============================================================
-- HU45 · B-reversa.sql — REVIERTE la migración B. NO EJECUTADA — la ejecuta Sofía.
-- Recrea las dos políticas INSERT que había el 2026-11-05 (B-verificar.sql).
-- ============================================================
begin;

-- HU23: copiada de supabase/migrations/20261015120000_hu23_chat_mensajes.sql
drop policy if exists "participantes_envian_mensajes_activos" on public.mensajes;
create policy "participantes_envian_mensajes_activos"
  on public.mensajes
  for insert
  to authenticated
  with check (
    remitente_id = auth.uid()
    and public.es_participante(servicio_id)
    and exists (
      select 1 from public.servicios s
      where s.id = servicio_id
        and s.estado in (
          'conductor_asignado',
          'en_camino_recogida',
          'inspeccion_inicial',
          'en_camino_lavadero',
          'en_lavadero',
          'lavado_en_proceso',
          'lavado_terminado',
          'en_camino_regreso',
          'vehiculo_entregado'
        )
    )
  );

-- Solo existía en la base (no está en el repositorio): expresión tomada de B-verificar.sql del 2026-11-05.
-- Requiere que exista la función public.servicio_activo(uuid) (no se toca en HU45).
drop policy if exists "participantes_escriben_si_servicio_activo" on public.mensajes;
create policy "participantes_escriben_si_servicio_activo"
  on public.mensajes
  for insert
  to authenticated
  with check (
    remitente_id = auth.uid()
    and public.es_participante(servicio_id)
    and public.servicio_activo(servicio_id)
  );

commit;
