-- ============================================================
-- HU18 · CONSULTAS DE TELEMETRÍA (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- T04 · RH18-37 (número de excepciones por inspección) y RH18-89 (tiempo entre la entrada a en_camino_regreso y el cierre, D19).
-- Se ejecutan DESPUÉS de la migración A. No escriben nada y no devuelven datos personales (solo ids internos, conteos y horas).
-- ============================================================

-- 1. Excepciones por inspección final (activas y retiradas).
select i.id as inspeccion,
       i.servicio_id as servicio,
       i.estado,
       count(e.id) filter (where e.estado = 'activa')   as excepciones_activas,
       count(e.id) filter (where e.estado = 'retirada') as excepciones_retiradas
  from public.inspecciones i
  left join public.inspeccion_excepciones e on e.inspeccion_id = i.id
 where i.tipo::text = 'final'
 group by i.id, i.servicio_id, i.estado
 order by i.cerrada_at desc nulls last;

-- 2. Tiempo entre la entrada del servicio a en_camino_regreso y el cierre de la inspección final (riesgo aceptado D19).
--    Toma la última entrada al estado ANTERIOR al cierre (el admin pudo mover el estado hacia atrás y adelante).
select s.id as servicio,
       h.entro_en_camino_regreso,
       i.cerrada_at,
       i.cerrada_at - h.entro_en_camino_regreso as diferencia
  from public.inspecciones i
  join public.servicios s on s.id = i.servicio_id
 cross join lateral (
        select max(hs.created_at) as entro_en_camino_regreso
          from public.historial_estados hs
         where hs.servicio_id = s.id
           and hs.estado::text = 'en_camino_regreso'
           and hs.created_at <= i.cerrada_at) h
 where i.tipo::text = 'final' and i.estado = 'cerrada'
 order by diferencia asc nulls last;
