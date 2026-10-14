-- HU09 · M4a y M4b · VERIFICACIÓN (solo lectura, un JSON).
-- Tras M4a: servicios_authenticated debe ser ["INSERT","SELECT","UPDATE"] y "servicios_anon_borra_o_trunca" false.
-- Tras M4b: anon_privilegios debe ser [] y authenticated no cambia.
select jsonb_build_object(
  'servicios_authenticated',
    (select coalesce(jsonb_agg(p order by p), '[]'::jsonb)
       from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
      where has_table_privilege('authenticated', 'public.servicios', p)),
  'servicios_anon_borra_o_trunca',
    has_table_privilege('anon', 'public.servicios', 'DELETE') or has_table_privilege('anon', 'public.servicios', 'TRUNCATE'),
  'anon_privilegios',
    (select coalesce(jsonb_agg(t.tabla || ':' || p order by t.tabla, p), '[]'::jsonb)
       from (values ('servicios'), ('historial_estados')) t(tabla)
       cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
      where has_table_privilege('anon', 'public.' || t.tabla, p)),
  'historial_authenticated',
    (select coalesce(jsonb_agg(p order by p), '[]'::jsonb)
       from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
      where has_table_privilege('authenticated', 'public.historial_estados', p))
) as verificacion_m4;
