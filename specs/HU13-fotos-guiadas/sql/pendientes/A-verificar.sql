-- HU13 · A · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
select jsonb_build_object(
  'columnas_inspecciones', (
    select coalesce(jsonb_agg(jsonb_build_object('c', a.attname, 'tipo', format_type(a.atttypid, a.atttypmod),
        'not_null', a.attnotnull, 'default', pg_get_expr(d.adbin, d.adrelid)) order by a.attname), '[]'::jsonb)
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = 'public.inspecciones'::regclass and not a.attisdropped
      and a.attname in ('estado', 'cerrada_por', 'cerrada_at', 'version_plantilla')),
  'columnas_fotos', (
    select coalesce(jsonb_agg(jsonb_build_object('c', a.attname, 'tipo', format_type(a.atttypid, a.atttypmod),
        'not_null', a.attnotnull, 'default', pg_get_expr(d.adbin, d.adrelid)) order by a.attname), '[]'::jsonb)
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = 'public.inspeccion_fotos'::regclass and not a.attisdropped
      and a.attname in ('id', 'intento', 'estado', 'clave_toma', 'metricas', 'aceptable', 'problemas',
                        'con_advertencias', 'confirmada_por', 'confirmada_at')),
  'checks', (
    select coalesce(jsonb_agg(k.conname order by k.conname), '[]'::jsonb)
    from pg_constraint k
    where k.contype = 'c' and k.conrelid in ('public.inspecciones'::regclass, 'public.inspeccion_fotos'::regclass)
      and k.conname like any (array['inspecciones\_%', 'inspeccion\_fotos\_%'])),
  'sin_check_en_angulo', not exists (
    select 1 from pg_constraint k
    where k.contype = 'c' and k.conrelid = 'public.inspeccion_fotos'::regclass
      and pg_get_constraintdef(k.oid) ilike '%angulo%'),
  'indices_unicos', (
    select coalesce(jsonb_agg(i.indexname order by i.indexname), '[]'::jsonb)
    from pg_indexes i
    where i.schemaname = 'public' and i.tablename = 'inspeccion_fotos'
      and i.indexname in ('inspeccion_fotos_vigente_uq', 'inspeccion_fotos_intento_uq', 'inspeccion_fotos_clave_toma_uq')),
  'foto_url_sigue_text_not_null', (
    select a.attnotnull and format_type(a.atttypid, a.atttypmod) = 'text'
    from pg_attribute a where a.attrelid = 'public.inspeccion_fotos'::regclass and a.attname = 'foto_url'),
  'comentario_foto_url', (
    select col_description('public.inspeccion_fotos'::regclass, a.attnum) like 'HU13: RUTA opaca%'
    from pg_attribute a where a.attrelid = 'public.inspeccion_fotos'::regclass and a.attname = 'foto_url'),
  'tiene_pk_fotos', exists (select 1 from pg_constraint where conrelid = 'public.inspeccion_fotos'::regclass and contype = 'p'),
  'cascadas_intactas', (
    select count(*) = 2 from pg_constraint k
    where k.contype = 'f' and k.confdeltype = 'c'
      and ((k.conrelid = 'public.inspecciones'::regclass and k.confrelid = 'public.servicios'::regclass)
        or (k.conrelid = 'public.inspeccion_fotos'::regclass and k.confrelid = 'public.inspecciones'::regclass))),
  'unique_servicio_tipo_intacto', exists (
    select 1 from pg_constraint k
    where k.contype = 'u' and k.conrelid = 'public.inspecciones'::regclass
      and pg_get_constraintdef(k.oid) ilike '%servicio_id%tipo%'),
  'todo_ok',
      (select count(*) = 4 from pg_attribute where attrelid = 'public.inspecciones'::regclass and not attisdropped
         and attname in ('estado', 'cerrada_por', 'cerrada_at', 'version_plantilla'))
  and (select count(*) = 10 from pg_attribute where attrelid = 'public.inspeccion_fotos'::regclass and not attisdropped
         and attname in ('id', 'intento', 'estado', 'clave_toma', 'metricas', 'aceptable', 'problemas',
                         'con_advertencias', 'confirmada_por', 'confirmada_at'))
  and (select count(*) = 3 from pg_indexes where schemaname = 'public' and tablename = 'inspeccion_fotos'
         and indexname in ('inspeccion_fotos_vigente_uq', 'inspeccion_fotos_intento_uq', 'inspeccion_fotos_clave_toma_uq'))
  and (select count(*) = 8 from pg_constraint where conrelid in ('public.inspecciones'::regclass, 'public.inspeccion_fotos'::regclass)
         and conname in ('inspecciones_estado_check', 'inspecciones_cierre_check', 'inspecciones_version_plantilla_check',
                         'inspeccion_fotos_intento_check', 'inspeccion_fotos_estado_check', 'inspeccion_fotos_confirmada_check',
                         'inspeccion_fotos_problemas_check', 'inspeccion_fotos_metricas_check'))
  and not exists (select 1 from pg_constraint k where k.contype = 'c' and k.conrelid = 'public.inspeccion_fotos'::regclass
                    and pg_get_constraintdef(k.oid) ilike '%angulo%')
  and (select a.attnotnull and format_type(a.atttypid, a.atttypmod) = 'text'
         from pg_attribute a where a.attrelid = 'public.inspeccion_fotos'::regclass and a.attname = 'foto_url')
  and exists (select 1 from pg_constraint where conrelid = 'public.inspeccion_fotos'::regclass and contype = 'p')
  and (select count(*) = 2 from pg_constraint k
        where k.contype = 'f' and k.confdeltype = 'c'
          and ((k.conrelid = 'public.inspecciones'::regclass and k.confrelid = 'public.servicios'::regclass)
            or (k.conrelid = 'public.inspeccion_fotos'::regclass and k.confrelid = 'public.inspecciones'::regclass)))
) as verificacion_a;
