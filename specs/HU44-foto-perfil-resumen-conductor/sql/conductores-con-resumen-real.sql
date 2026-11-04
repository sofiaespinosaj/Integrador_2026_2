-- HU44 · D-14 · CONSULTA DE SOLO LECTURA (NO EJECUTADA — la ejecuta Sofía). No escribe nada ni trae nombres, cédulas ni evidencias.
-- Para M-14: ¿qué conductores `verificado` mostrarían el resumen REAL? Lo mostrarían los que tienen, por cada fuente (policia, simit, runt), la
-- ÚLTIMA consulta con resultado = 'aprobado'. Devuelve solo ids de conductor, el estado de la última consulta de cada fuente y la fecha más reciente.
with ultima as (
  select distinct on (conductor_id, fuente) conductor_id, fuente::text as fuente, resultado::text as resultado, consultado_at
    from public.verificaciones_conductor
   where fuente::text in ('policia', 'simit', 'runt')
   order by conductor_id, fuente, consultado_at desc nulls last
)
select c.id as conductor_id,
       c.estado_verificacion::text as estado_verificacion,
       max(u.resultado) filter (where u.fuente = 'policia') as policia,
       max(u.resultado) filter (where u.fuente = 'simit')   as simit,
       max(u.resultado) filter (where u.fuente = 'runt')    as runt,
       max(u.consultado_at) as consulta_mas_reciente,
       (c.estado_verificacion::text = 'verificado'
         and count(*) filter (where u.resultado = 'aprobado') = 3) as mostraria_resumen
  from public.conductores c
  left join ultima u on u.conductor_id = c.id
 group by c.id, c.estado_verificacion
 order by mostraria_resumen desc, c.id;
