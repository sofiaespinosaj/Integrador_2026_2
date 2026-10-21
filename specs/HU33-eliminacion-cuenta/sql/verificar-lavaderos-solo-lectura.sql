-- HU33 · VERIFICACIÓN de la migración 4 (c) «quitar la FK lavaderos.usuario_id»   (SOLO LECTURA, un JSON)   (NO EJECUTADA — la ejecuta Sofía)
-- Se ejecuta DESPUÉS de supabase/migrations/20261021000150_hu33_c_quitar_fk_lavaderos.sql. Esperado: "todo_ok": true
-- «Datos intactos»: la migración no toca filas. Compara `filas_lavaderos` y `con_usuario_id` con los de antes (si no los anotaste, la consulta
-- 02-diagnostico-esquema-hu33.sql de HU18 no los trae: cuéntalos con `select count(*), count(usuario_id) from public.lavaderos` ANTES de migrar).
select jsonb_build_object(
  'fk_que_bloquean_auth', to_jsonb(public.fk_que_bloquean_auth()),
  'lavaderos_usuario_id_con_fk', (
    select coalesce(jsonb_agg(c.conname::text), '[]'::jsonb)
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
     where c.contype = 'f' and c.conrelid = 'public.lavaderos'::regclass and a.attname = 'usuario_id'),
  'columna_usuario_id', (
    select jsonb_build_object('tipo', format_type(a.atttypid, a.atttypmod), 'not_null', a.attnotnull)
      from pg_attribute a where a.attrelid = 'public.lavaderos'::regclass and a.attname = 'usuario_id' and not a.attisdropped),
  'filas_lavaderos', (select count(*) from public.lavaderos),
  'con_usuario_id', (select count(usuario_id) from public.lavaderos),
  -- Las demás FK hacia auth.users, tal como quedan (informativo: comparar con la lista de la consulta 02).
  'fk_hacia_auth_users', (
    select coalesce(jsonb_agg(jsonb_build_object('tabla', c.conrelid::regclass::text, 'columna', a.attname::text,
             'constraint', c.conname::text, 'on_delete', c.confdeltype::text) order by c.conrelid::regclass::text, a.attname::text), '[]'::jsonb)
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
     where c.contype = 'f' and c.confrelid = 'auth.users'::regclass),
  -- Las 7 columnas de la migración 2 de HU33 siguen SIN FK.
  'siete_columnas_hu33_con_fk', (
    select coalesce(jsonb_agg(v.t || '.' || v.col), '[]'::jsonb)
      from (values ('clientes','user_id'),('conductores','user_id'),('servicios','cancelado_por'),('historial_estados','cambiado_por'),
                   ('mensajes','remitente_id'),('pqrs','usuario_id'),('evidencias_lavado','subido_por')) v(t, col)
     where exists (select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
                    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
                      and c.conrelid = ('public.' || v.t)::regclass and a.attname = v.col)),
  'funciones_hu33_md5', (
    select coalesce(jsonb_object_agg(p.proname::text, md5(replace(p.prosrc, E'\r', ''))), '{}'::jsonb)
      from pg_proc p where p.pronamespace = 'public'::regnamespace
       and p.proname in ('iniciar_eliminacion', 'anonimizar_cuenta', 'fk_que_bloquean_auth', 'bloqueo_cuenta')),
  'todo_ok',
      public.fk_que_bloquean_auth() = '{}'::text[]
  and not exists (select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
                   where c.contype = 'f' and c.conrelid = 'public.lavaderos'::regclass and a.attname = 'usuario_id')
  and (select format_type(a.atttypid, a.atttypmod) = 'uuid' from pg_attribute a
        where a.attrelid = 'public.lavaderos'::regclass and a.attname = 'usuario_id' and not a.attisdropped)
  and not exists (
        select 1 from (values ('clientes','user_id'),('conductores','user_id'),('servicios','cancelado_por'),('historial_estados','cambiado_por'),
                              ('mensajes','remitente_id'),('pqrs','usuario_id'),('evidencias_lavado','subido_por')) v(t, col)
         where exists (select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
                        where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
                          and c.conrelid = ('public.' || v.t)::regclass and a.attname = v.col))
) as verificacion_hu33_lavaderos;
