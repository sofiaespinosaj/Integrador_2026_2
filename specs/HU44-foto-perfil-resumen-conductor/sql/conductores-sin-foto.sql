-- HU44 · RF-15 · CONSULTAS DE SOLO LECTURA (NO EJECUTADAS — las ejecuta Sofía ANTES de encender FOTO_CONDUCTOR_OBLIGATORIA).
-- No escriben nada ni traen nombres, cédulas, rutas ni fotos: solo ids de conductor y conteos. Ejecuta cada consulta POR SEPARADO.
-- Pregunta: si la regla se encendiera hoy, ¿a cuántos conductores afectaría y cómo?
--   · no_podran_ponerse_en_linea     : verificados (pueden ponerse en línea hoy) y SIN foto.
--   · dejaran_de_recibir_ofertas     : hoy están `disponible` y SIN foto (siguen disponibles, pero no reciben ofertas NUEVAS).
--   · con_servicio_en_curso_sin_foto : informativo — NO se afectan: terminan su servicio y su estado no cambia.

-- ============================== CONSULTA 1 · CONTEOS (una fila) ==============================
with base as (
  select c.id as conductor_id,
         c.estado_verificacion::text   as estado_verificacion,
         c.estado_disponibilidad::text as estado_disponibilidad,
         exists (select 1 from public.fotos_perfil f where f.user_id = c.user_id) as tiene_foto,
         exists (select 1 from public.servicios s
                  where s.conductor_id = c.id
                    and s.estado::text in ('conductor_asignado','en_camino_recogida','inspeccion_inicial','en_camino_lavadero',
                                           'en_lavadero','lavado_en_proceso','lavado_terminado','en_camino_regreso')) as servicio_en_curso
    from public.conductores c
)
select count(*)                                                                                    as conductores_total,
       count(*) filter (where tiene_foto)                                                          as con_foto,
       count(*) filter (where estado_verificacion in ('verificado','aprobado') and not tiene_foto) as no_podran_ponerse_en_linea,
       count(*) filter (where estado_disponibilidad = 'disponible' and not tiene_foto)             as dejaran_de_recibir_ofertas,
       count(*) filter (where servicio_en_curso and not tiene_foto)                                as con_servicio_en_curso_sin_foto
  from base;

-- ============================== CONSULTA 2 · DETALLE (solo ids) ==============================
-- Quiénes serían los excluidos, para avisarles antes de encender la regla.
with base as (
  select c.id as conductor_id,
         c.estado_verificacion::text   as estado_verificacion,
         c.estado_disponibilidad::text as estado_disponibilidad,
         exists (select 1 from public.fotos_perfil f where f.user_id = c.user_id) as tiene_foto,
         exists (select 1 from public.servicios s
                  where s.conductor_id = c.id
                    and s.estado::text in ('conductor_asignado','en_camino_recogida','inspeccion_inicial','en_camino_lavadero',
                                           'en_lavadero','lavado_en_proceso','lavado_terminado','en_camino_regreso')) as servicio_en_curso
    from public.conductores c
)
select conductor_id, estado_verificacion, estado_disponibilidad, servicio_en_curso
  from base
 where not tiene_foto
   and (estado_verificacion in ('verificado','aprobado') or estado_disponibilidad = 'disponible')
 order by estado_disponibilidad, conductor_id;
