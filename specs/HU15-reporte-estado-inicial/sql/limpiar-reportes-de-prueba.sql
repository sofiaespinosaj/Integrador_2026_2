-- HU15 · LIMPIAR los reportes (y, si quieres, los servicios) de PRUEBA de tus cuentas (NO es una migración; lo ejecuta Sofía en el SQL Editor, rol postgres).
--
-- Qué pasa si se intenta borrar un reporte «a pelo» (revisado en las migraciones, sin ejecutar nada):
--   · reportes_estado_inicial y reporte_hallazgos NO tienen DELETE para service_role (migración A) y además llevan triggers de borrado (migración B):
--       hu15_reporte_del   → «Los reportes no se borran» (H1502) mientras existan A LA VEZ la inspección y el servicio del reporte;
--       hu15_hallazgo_del  → «Los hallazgos no se borran» (H1502) mientras existan A LA VEZ el reporte y la foto del hallazgo;
--       hu15_*_trunc       → TRUNCATE siempre bloqueado.
--     Como postgres eres dueño de las tablas, el REVOKE no te frena, pero los triggers SÍ: por eso hay dos caminos.
--   · Las FK son todas ON DELETE CASCADE: servicios → inspecciones → inspeccion_fotos; servicios → reportes_estado_inicial → reporte_hallazgos
--     (y hallazgos → inspeccion_fotos). Borrar el SERVICIO arrastra todo en cascada y los triggers lo permiten (en la cascada el padre ya no existe),
--     que es lo que usa HU33 y lo que hace la limpieza de test:hu15.
--   · Camino B1 (solo reportes y hallazgos; el servicio y su inspección cerrada quedan, y desde la app se puede «Elaborar reporte» otra vez):
--     hay que desactivar los dos triggers de borrado DENTRO de la transacción (ALTER TABLE … DISABLE TRIGGER: solo esos dos nombres, y el ROLLBACK
--     los deja como estaban; si haces COMMIT se vuelven a activar antes, en el mismo bloque).
--   · Camino B2 (servicio completo): DELETE FROM servicios; cascada sin tocar triggers.
--
-- STORAGE (importante): borrar filas NO borra los archivos del bucket «inspecciones-fotos» (los objetos quedan huérfanos con fotos reales). Además:
--   · Supabase no deja borrar objetos con SQL (hay que usar el panel de Storage o la API); por eso la consulta A2 te lista las rutas.
--   · LOS CLONES COMPARTEN ARCHIVOS: un servicio creado con clonar-inspeccion-para-prueba.sql apunta a los MISMOS objetos que la inspección de
--     origen. Borrar de Storage una ruta que usa otra inspección rompe esas fotos. La columna «usada_por_otras» de A2 te dice cuáles NO tocar.
--   · Por eso, por defecto, se CONSERVAN los dos servicios de origen de los clones (PEGA-AQUI-EL-ID-DEL-SERVICIO-ORIGEN-1 y PEGA-AQUI-EL-ID-DEL-SERVICIO-ORIGEN-2, las dos inspecciones del carro de prueba PEGA-AQUI-LA-PLACA).
--
-- CÓMO SE IDENTIFICAN «TUS» SERVICIOS DE PRUEBA (los tres criterios a la vez):
--   1. por CORREO de tus cuentas (cliente y conductor de prueba): auth.users.email → clientes.user_id / conductores.user_id → servicios;
--   2. solo los MARCADOS: direccion_recogida que empieza por «Servicio de prueba HU15» (los dos scripts de siembra la escriben así; el de test:hu15
--      usa otra cuenta desechable y otro texto, así que no entra aquí); pon solo_marcados = false solo si lo revisaste servicio por servicio;
--   3. menos los de la lista «conservar».
--
-- USO: cambia los CORREOS en los parámetros (los tres bloques los repiten), corre A0, A1 y A2 por separado (el editor muestra el último resultado),
-- revisa, y solo entonces mira la parte B. La parte B termina en ROLLBACK: nada se borra hasta que tú cambies esa última línea por COMMIT.

-- ───────────── PARTE A0 · ¿encuentra tus cuentas? (solo lectura) ─────────────
select u.id as user_id, u.email,
       (select count(*) from clientes c where c.user_id = u.id) as perfil_cliente,
       (select count(*) from conductores d where d.user_id = u.id) as perfil_conductor
  from auth.users u
 where lower(u.email) = any (array['PEGA-AQUI-EL-CORREO-DE-TU-CUENTA-CLIENTE-DE-PRUEBA', 'PEGA-AQUI-EL-CORREO-DEL-CONDUCTOR-DE-PRUEBA']);

-- ───────────── PARTE A1 · qué se borraría, servicio por servicio, con conteos (solo lectura) ─────────────
with parametros as (
  select array['PEGA-AQUI-EL-CORREO-DE-TU-CUENTA-CLIENTE-DE-PRUEBA', 'PEGA-AQUI-EL-CORREO-DEL-CONDUCTOR-DE-PRUEBA']::text[] as correos,
         array['PEGA-AQUI-EL-ID-DEL-SERVICIO-ORIGEN-1', 'PEGA-AQUI-EL-ID-DEL-SERVICIO-ORIGEN-2']::uuid[] as conservar,
         true as solo_marcados
),
cuentas as (
  select u.id from auth.users u, parametros p where lower(u.email) = any (select lower(x) from unnest(p.correos) x)
),
mios as (
  select s.* from servicios s, parametros p
   where (s.cliente_id in (select c.id from clientes c where c.user_id in (select id from cuentas))
       or s.conductor_id in (select d.id from conductores d where d.user_id in (select id from cuentas)))
     and (not p.solo_marcados or s.direccion_recogida like 'Servicio de prueba HU15%')
     and s.id <> all (p.conservar)
)
select m.id as servicio_id, m.estado, m.direccion_recogida, m.fecha_hora_recogida,
       (select count(*) from inspecciones i where i.servicio_id = m.id) as inspecciones,
       (select count(*) from inspeccion_fotos f join inspecciones i on i.id = f.inspeccion_id where i.servicio_id = m.id) as fotos_filas,
       (select count(*) from reportes_estado_inicial r where r.servicio_id = m.id) as reportes,
       (select string_agg('v' || r.version || ':' || r.estado, ', ' order by r.version) from reportes_estado_inicial r where r.servicio_id = m.id) as estado_de_los_reportes,
       (select count(*) from reporte_hallazgos h join reportes_estado_inicial r on r.id = h.reporte_id where r.servicio_id = m.id) as hallazgos
  from mios m
 order by m.fecha_hora_recogida;
-- Totales: la suma de cada columna es lo que borraría el camino B2; el camino B1 solo borra las columnas «reportes» y «hallazgos».

-- ───────────── PARTE A2 · archivos del bucket que quedarían huérfanos (solo lectura) ─────────────
-- «usada_por_otras» > 0 = esa misma ruta la usa una inspección que NO se borra (p. ej. el servicio de origen de un clon): NO la borres de Storage.
with parametros as (
  select array['PEGA-AQUI-EL-CORREO-DE-TU-CUENTA-CLIENTE-DE-PRUEBA', 'PEGA-AQUI-EL-CORREO-DEL-CONDUCTOR-DE-PRUEBA']::text[] as correos,
         array['PEGA-AQUI-EL-ID-DEL-SERVICIO-ORIGEN-1', 'PEGA-AQUI-EL-ID-DEL-SERVICIO-ORIGEN-2']::uuid[] as conservar,
         true as solo_marcados
),
cuentas as (
  select u.id from auth.users u, parametros p where lower(u.email) = any (select lower(x) from unnest(p.correos) x)
),
mios as (
  select s.* from servicios s, parametros p
   where (s.cliente_id in (select c.id from clientes c where c.user_id in (select id from cuentas))
       or s.conductor_id in (select d.id from conductores d where d.user_id in (select id from cuentas)))
     and (not p.solo_marcados or s.direccion_recogida like 'Servicio de prueba HU15%')
     and s.id <> all (p.conservar)
)
select i.id as inspeccion_id, i.servicio_id, f.angulo, f.estado, f.foto_url as ruta,
       (select count(*) from inspeccion_fotos g join inspecciones j on j.id = g.inspeccion_id
         where g.foto_url = f.foto_url and j.servicio_id not in (select id from mios)) as usada_por_otras
  from inspeccion_fotos f
  join inspecciones i on i.id = f.inspeccion_id
 where i.servicio_id in (select id from mios)
 order by i.id, f.angulo, f.intento;

-- ───────────── PARTE B · el borrado (TODO comentado; termina en ROLLBACK) ─────────────
-- Descomenta UNO de los dos caminos (B1 o B2), corre el bloque entero y mira el resultado de la verificación. Con ROLLBACK no queda nada.
-- Para que quede hecho, cambia la última línea a COMMIT y vuelve a correr el mismo bloque. Los parámetros son los mismos de la parte A.

begin;

create temp table _mios on commit drop as
with parametros as (
  select array['PEGA-AQUI-EL-CORREO-DE-TU-CUENTA-CLIENTE-DE-PRUEBA', 'PEGA-AQUI-EL-CORREO-DEL-CONDUCTOR-DE-PRUEBA']::text[] as correos,
         array['PEGA-AQUI-EL-ID-DEL-SERVICIO-ORIGEN-1', 'PEGA-AQUI-EL-ID-DEL-SERVICIO-ORIGEN-2']::uuid[] as conservar,
         true as solo_marcados
),
cuentas as (
  select u.id from auth.users u, parametros p where lower(u.email) = any (select lower(x) from unnest(p.correos) x)
)
select s.id from servicios s, parametros p
 where (s.cliente_id in (select c.id from clientes c where c.user_id in (select id from cuentas))
     or s.conductor_id in (select d.id from conductores d where d.user_id in (select id from cuentas)))
   and (not p.solo_marcados or s.direccion_recogida like 'Servicio de prueba HU15%')
   and s.id <> all (p.conservar);

-- Freno de seguridad: si no encontró nada, o encontró un número de servicios que no esperabas, mejor parar.
do $$
declare v_n integer;
begin
  select count(*) into v_n from _mios;
  if v_n = 0 then raise exception 'No hay servicios de prueba con esos criterios: revisa los correos'; end if;
  if v_n > 15 then raise exception 'Son % servicios: más de los 15 que se esperan; revisa la parte A antes de seguir', v_n; end if;
end $$;

-- ── B1 · SOLO los reportes y sus hallazgos (el servicio y la inspección cerrada se quedan; sirve para volver a generar el reporte) ──
-- Úsalo solo con servicios que sigan en «inspeccion_inicial»: si el servicio ya avanzó, quedaría sin reporte aceptado y el candado a «en_camino_lavadero» lo bloquearía.
-- alter table public.reporte_hallazgos disable trigger hu15_hallazgo_del;
-- alter table public.reportes_estado_inicial disable trigger hu15_reporte_del;
-- delete from public.reporte_hallazgos where reporte_id in (select id from public.reportes_estado_inicial where servicio_id in (select id from _mios));
-- delete from public.reportes_estado_inicial where servicio_id in (select id from _mios);
-- alter table public.reportes_estado_inicial enable trigger hu15_reporte_del;
-- alter table public.reporte_hallazgos enable trigger hu15_hallazgo_del;

-- ── B2 · el SERVICIO completo (cascada: inspección, filas de fotos, reportes y hallazgos; los archivos del bucket NO) ──
-- delete from public.servicios where id in (select id from _mios);

-- ── Verificación (corre siempre; se ve antes del ROLLBACK) ──
select
  (select count(*) from _mios) as servicios_de_prueba,
  (select count(*) from public.servicios where id in (select id from _mios)) as servicios_que_quedan,
  (select count(*) from public.inspecciones where servicio_id in (select id from _mios)) as inspecciones_que_quedan,
  (select count(*) from public.reportes_estado_inicial where servicio_id in (select id from _mios)) as reportes_que_quedan,
  (select count(*) from public.reporte_hallazgos h join public.reportes_estado_inicial r on r.id = h.reporte_id where r.servicio_id in (select id from _mios)) as hallazgos_que_quedan,
  (select string_agg(tgname || '=' || tgenabled, ', ') from pg_trigger where tgname in ('hu15_reporte_del', 'hu15_hallazgo_del')) as triggers_de_borrado; -- deben quedar en «O» (activos)

rollback;   -- ← cámbialo por COMMIT solo cuando la verificación sea la que esperas
