-- HU18 · LIMPIAR los servicios de PRUEBA de la inspección final (NO es una migración; lo ejecuta Sofía en el SQL Editor, rol postgres)   (NO EJECUTADA — la ejecuta Sofía)
--
-- Qué borra: los servicios MARCADOS con la dirección «Servicio de prueba HU18» (los crea crear-servicio-prueba-final.sql) de TUS cuentas de
-- prueba, y por CASCADA todo lo que cuelga de ellos: inspección inicial y final, sus fotos y las excepciones (inspeccion_excepciones),
-- notificaciones y reportes. Es el camino que ya usa HU33 y que los triggers de HU13, HU15 y HU18 permiten (en la cascada el padre ya no existe).
-- Un DELETE directo sobre fotos, excepciones o inspecciones SÍ está bloqueado a propósito: son evidencia.
--
-- STORAGE (importante): borrar filas NO borra los archivos del bucket «inspecciones-fotos».
--   · Supabase no deja borrar objetos con SQL: usa el panel de Storage o la API. La consulta A2 lista las rutas y marca cuáles NO tocar.
--   · LOS CLONES COMPARTEN ARCHIVOS: la inspección inicial creada por crear-servicio-prueba-final.sql apunta a los MISMOS objetos que la inspección
--     de origen. Borra de Storage SOLO rutas con usada_por_otras = false (las fotos FINALES tomadas en la prueba suelen estarlo).
--   · Por defecto se CONSERVAN los servicios de origen de las fotos: ponlos en la lista «conservar».
--
-- CÓMO SE IDENTIFICAN «TUS» SERVICIOS DE PRUEBA (los tres criterios a la vez): (1) por CORREO de tus cuentas de prueba; (2) solo los marcados con
-- «Servicio de prueba HU18»; (3) menos los de la lista «conservar».
--
-- USO: cambia los correos y la lista «conservar» (las partes A0, A1 y A2 los repiten), corre A0, A1 y A2 por separado (el editor muestra el último
-- resultado), revisa, y solo entonces mira la parte B. La parte B termina en ROLLBACK: nada se borra hasta que cambies esa última línea por COMMIT.

-- ───────────── PARTE A0 · ¿encuentra tus cuentas? (solo lectura) ─────────────
select u.id as user_id, u.email,
       (select count(*) from clientes c where c.user_id = u.id) as perfil_cliente,
       (select count(*) from conductores d where d.user_id = u.id) as perfil_conductor
  from auth.users u
 where lower(u.email) = any (array['PEGA-AQUI-EL-CORREO-DE-TU-CUENTA-CLIENTE-DE-PRUEBA', 'PEGA-AQUI-EL-CORREO-DEL-CONDUCTOR-DE-PRUEBA']);

-- ───────────── PARTE A1 · qué se borraría, servicio por servicio, con conteos (solo lectura) ─────────────
with parametros as (
  select array['PEGA-AQUI-EL-CORREO-DE-TU-CUENTA-CLIENTE-DE-PRUEBA', 'PEGA-AQUI-EL-CORREO-DEL-CONDUCTOR-DE-PRUEBA']::text[] as correos,
         array[]::uuid[] as conservar                                   -- servicios que NO se tocan (por ejemplo, los de origen de las fotos)
), mios as (
  select s.id
    from servicios s, parametros p
   where s.direccion_recogida like 'Servicio de prueba HU18%'
     and not (s.id = any (p.conservar))
     and (s.cliente_id in (select c.id from clientes c join auth.users u on u.id = c.user_id where lower(u.email) = any (p.correos))
          or s.conductor_id in (select d.id from conductores d join auth.users u on u.id = d.user_id where lower(u.email) = any (p.correos)))
)
select s.id as servicio, s.estado,
       (select count(*) from inspecciones i where i.servicio_id = s.id and i.tipo::text = 'inicial') as inicial,
       (select count(*) from inspecciones i where i.servicio_id = s.id and i.tipo::text = 'final')   as final,
       (select count(*) from inspeccion_fotos f join inspecciones i on i.id = f.inspeccion_id where i.servicio_id = s.id) as fotos,
       (select count(*) from inspeccion_excepciones e join inspecciones i on i.id = e.inspeccion_id where i.servicio_id = s.id) as excepciones
  from servicios s join mios m on m.id = s.id
 order by s.id;

-- ───────────── PARTE A2 · rutas de Storage que quedarán huérfanas (solo lectura) ─────────────
with parametros as (
  select array['PEGA-AQUI-EL-CORREO-DE-TU-CUENTA-CLIENTE-DE-PRUEBA', 'PEGA-AQUI-EL-CORREO-DEL-CONDUCTOR-DE-PRUEBA']::text[] as correos,
         array[]::uuid[] as conservar
), mios as (
  select s.id
    from servicios s, parametros p
   where s.direccion_recogida like 'Servicio de prueba HU18%'
     and not (s.id = any (p.conservar))
     and (s.cliente_id in (select c.id from clientes c join auth.users u on u.id = c.user_id where lower(u.email) = any (p.correos))
          or s.conductor_id in (select d.id from conductores d join auth.users u on u.id = d.user_id where lower(u.email) = any (p.correos)))
)
select i.tipo::text as tipo_inspeccion, f.estado, f.foto_url as ruta,
       exists (select 1 from inspeccion_fotos o join inspecciones oi on oi.id = o.inspeccion_id
                where o.foto_url = f.foto_url and oi.servicio_id not in (select id from mios)) as usada_por_otras
  from inspeccion_fotos f
  join inspecciones i on i.id = f.inspeccion_id
  join mios m on m.id = i.servicio_id
 order by i.tipo::text, f.angulo, f.intento;

-- ───────────── PARTE B · borrar (termina en ROLLBACK) ─────────────
begin;

with parametros as (
  select array['PEGA-AQUI-EL-CORREO-DE-TU-CUENTA-CLIENTE-DE-PRUEBA', 'PEGA-AQUI-EL-CORREO-DEL-CONDUCTOR-DE-PRUEBA']::text[] as correos,
         array[]::uuid[] as conservar
), mios as (
  select s.id
    from servicios s, parametros p
   where s.direccion_recogida like 'Servicio de prueba HU18%'
     and not (s.id = any (p.conservar))
     and (s.cliente_id in (select c.id from clientes c join auth.users u on u.id = c.user_id where lower(u.email) = any (p.correos))
          or s.conductor_id in (select d.id from conductores d join auth.users u on u.id = d.user_id where lower(u.email) = any (p.correos)))
), borrados as (
  delete from servicios s using mios m where s.id = m.id returning s.id
)
select count(*) as servicios_borrados from borrados;

-- Comprobación: no debe quedar nada de HU18 colgando de un servicio inexistente (la cascada lo impide), ni excepciones sin inspección.
select (select count(*) from inspeccion_excepciones e where not exists (select 1 from inspecciones i where i.id = e.inspeccion_id)) as excepciones_huerfanas,
       (select count(*) from inspecciones i where not exists (select 1 from servicios s where s.id = i.servicio_id)) as inspecciones_huerfanas;

rollback;   -- cámbialo por «commit;» SOLO cuando el conteo de arriba sea el esperado
