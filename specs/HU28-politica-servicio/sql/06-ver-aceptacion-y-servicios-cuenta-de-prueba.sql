-- HU28 · 06 · SOLO LECTURA: la aceptación de la política de servicio y los servicios de UNA cuenta de prueba (T18).
--
-- No escribe nada. Devuelve un único JSON. El correo aparece UNA SOLA VEZ (la línea `param`).
-- Sirve para comprobar, después de aceptar y solicitar desde la app: (1) la fila de aceptaciones_politica de tipo
-- «servicio» con su versión, fecha y hora; (2) que la aceptación es ANTERIOR (o igual) a la creación del servicio; y
-- (3) que quedó UN solo servicio por intento (sin duplicados). No muestra direcciones ni identificadores de personas.
-- La cuenta se resuelve por correo (clientes c join auth.users u on u.id = c.user_id); si no es exactamente una,
-- `cuentas_resueltas` lo dice y el resto sale vacío.

with
param as (
  select 'cuenta-de-prueba@ejemplo.com'::text as correo   -- ← cambia el correo AQUÍ (único lugar)
),
cuenta as (
  select u.id as user_id, c.id as cliente_id
  from param p
  join auth.users u on lower(u.email) = lower(p.correo)
  join public.clientes c on c.user_id = u.id
)
select jsonb_build_object(
  'cuentas_resueltas', (select count(*) from cuenta),
  'politica_servicio_activa', (
    select coalesce(jsonb_agg(jsonb_build_object('version', d.version, 'vigente_desde', d.vigente_desde)), '[]'::jsonb)
    from public.documentos_legales d
    where d.tipo = 'servicio' and d.activo
  ),
  'aceptaciones_servicio', (
    select coalesce(jsonb_agg(jsonb_build_object('version', a.version, 'aceptado_at', a.aceptado_at) order by a.aceptado_at), '[]'::jsonb)
    from public.aceptaciones_politica a
    join cuenta c on c.user_id = a.user_id
    where a.tipo = 'servicio'
  ),
  'servicios_recientes', (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.creado desc), '[]'::jsonb)
    from (
      select s.id, s.estado, s.created_at as creado, s.fecha_hora_recogida as recogida,
             t.nombre as tipo_lavado, s.precio
      from public.servicios s
      join cuenta c on c.cliente_id = s.cliente_id
      left join public.tipos_lavado t on t.id = s.tipo_lavado_id
      order by s.created_at desc
      limit 10
    ) x
  )
) as resultado;
