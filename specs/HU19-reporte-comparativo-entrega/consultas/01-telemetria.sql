-- ============================================================
-- HU19 · TELEMETRÍA (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- T36 · RH19-90, RH19-91 — Métricas del reporte comparativo para el administrador. No es un sistema de métricas en vivo (el repo no lo tiene): son consultas que
-- se corren a demanda. No devuelven datos personales ni texto libre: solo conteos, porcentajes, estados y tiempos. HU26 las consumirá desde estas columnas.
-- Secciones (cada una es un SELECT independiente; ejecuta la que necesites):
--   1. Por reporte: modo (ia | manual) y motivo, porcentaje CRUDO de la IA vs. FINAL auditado, diferencias por estado, tasa de correcciones del conductor.
--   2. Por día: reportes, % en modo manual, correcciones del conductor, confianza baja, desacuerdos (19-B) y tiempos de respuesta y de resolución (19-B).
--   3. Cola de desacuerdos pendientes de resolver (19-B): cuánto llevan esperando (riesgo operativo R2: el conductor espera al administrador).
--   4. Reportes confirmados que el cliente aún no responde (19-B): cuántas horas llevan sin respuesta (el silencio nunca valida; a las 24 h se avisa «sin respuesta»).
--   5. Cómo responden los clientes (19-B): validan, validan con observaciones o no están de acuerdo, y cuántas diferencias señalan.
-- «Tasa de correcciones del conductor» = diferencias de IA que el conductor corrigió, descartó o a las que agregó otra a mano, sobre las de IA.
-- ============================================================

-- 1. Por reporte -----------------------------------------------------------------------------------------------------------------------------
select r.id                                                         as reporte_id,
       r.estado,
       r.generado_por,
       r.motivo_manual,
       r.analisis_parcial,
       r.porcentaje_ia,
       r.porcentaje_final,
       r.porcentaje_ia - r.porcentaje_final                         as diferencia_ia_vs_final,
       r.angulos_exigidos, r.angulos_comparables, r.angulos_con_cambios,
       count(d.*) filter (where d.origen = 'ia')                    as dif_ia,
       count(d.*) filter (where d.origen = 'ia' and d.estado = 'confirmada')  as ia_confirmadas,
       count(d.*) filter (where d.origen = 'ia' and d.estado = 'corregida')   as ia_corregidas,
       count(d.*) filter (where d.origen = 'ia' and d.estado = 'descartada')  as ia_descartadas,
       count(d.*) filter (where d.origen = 'conductor')             as agregadas_a_mano,
       count(d.*) filter (where d.origen = 'ia' and d.confianza < 0.4)        as ia_confianza_baja,
       round(100.0 * count(d.*) filter (where d.origen = 'ia' and d.estado in ('corregida', 'descartada'))
             / nullif(count(d.*) filter (where d.origen = 'ia'), 0), 1)       as pct_correcciones_del_conductor,
       r.confirmado_at, r.respondido_at, r.escalado_at, r.resuelto_at,
       extract(epoch from (r.respondido_at - r.confirmado_at)) / 60.0         as minutos_hasta_respuesta_del_cliente,
       extract(epoch from (r.resuelto_at - r.escalado_at)) / 60.0             as minutos_hasta_resolucion
  from public.reportes_comparativos r
  left join public.comparativo_diferencias d on d.reporte_id = r.id
 group by r.id
 order by r.created_at desc
 limit 200;

-- 2. Por día --------------------------------------------------------------------------------------------------------------------------------
select date_trunc('day', r.created_at)::date                                                      as dia,
       count(*)                                                                                  as reportes,
       count(*) filter (where r.generado_por = 'manual')                                         as en_modo_manual,
       round(100.0 * count(*) filter (where r.generado_por = 'manual') / count(*), 1)           as pct_modo_manual,
       count(*) filter (where r.motivo_manual = 'fallo_proveedor')                               as manual_por_fallo,
       count(*) filter (where r.motivo_manual = 'tope_excedido')                                 as manual_por_tope,
       count(*) filter (where r.analisis_parcial)                                                as parciales,
       avg(r.porcentaje_ia)                                                                      as promedio_porcentaje_ia,
       avg(r.porcentaje_final)                                                                   as promedio_porcentaje_final,
       count(*) filter (where r.estado = 'con_desacuerdo')                                       as con_desacuerdo,
       count(*) filter (where r.estado = 'validado_cliente')                                     as validados,
       count(*) filter (where r.estado = 'resuelto_admin')                                       as resueltos_por_admin,
       round(avg(extract(epoch from (r.respondido_at - r.confirmado_at)) / 60.0)::numeric, 1)   as minutos_promedio_respuesta,
       round(avg(extract(epoch from (r.resuelto_at - r.escalado_at)) / 60.0)::numeric, 1)       as minutos_promedio_resolucion
  from public.reportes_comparativos r
 group by 1
 order by 1 desc
 limit 60;

-- 3. Cola de desacuerdos pendientes (19-B) ---------------------------------------------------------------------------------------------------
select r.id as reporte_id, r.servicio_id, r.escalado_at,
       round(extract(epoch from (now() - r.escalado_at)) / 3600.0, 1) as horas_esperando
  from public.reportes_comparativos r
 where r.estado = 'con_desacuerdo'
 order by r.escalado_at;

-- 4. Reportes confirmados que el cliente aún no responde (19-B) ----------------------------------------------------------------------------
select r.id as reporte_id, r.servicio_id, r.confirmado_at,
       round(extract(epoch from (now() - r.confirmado_at)) / 3600.0, 1) as horas_sin_respuesta,
       (now() - r.confirmado_at) > interval '24 hours'                  as ya_sin_respuesta
  from public.reportes_comparativos r
 where r.estado = 'confirmado_conductor'
 order by r.confirmado_at;

-- 5. Cómo responden los clientes (19-B) ------------------------------------------------------------------------------------------------------
select date_trunc('day', r.respondido_at)::date                                       as dia,
       count(*) filter (where r.estado = 'validado_cliente' and not r.con_observaciones) as validan_sin_observaciones,
       count(*) filter (where r.estado = 'validado_cliente' and r.con_observaciones)     as validan_con_observaciones,
       count(*) filter (where r.estado in ('con_desacuerdo', 'resuelto_admin'))          as desacuerdos,
       coalesce(sum((select count(*) from public.comparativo_diferencias d where d.reporte_id = r.id and d.marca_cliente)), 0) as diferencias_senaladas
  from public.reportes_comparativos r
 where r.respondido_at is not null
 group by 1
 order by 1 desc
 limit 60;
