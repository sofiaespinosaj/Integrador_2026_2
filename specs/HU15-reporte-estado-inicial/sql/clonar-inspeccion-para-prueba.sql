-- HU15 · CLONAR una inspección ya hecha en un servicio de PRUEBA (NO es una migración; lo ejecuta Sofía).
--
-- Para qué: probar otro modelo de visión con las MISMAS fotos sin tener que volver a tomarlas. Crea un servicio nuevo en «inspeccion_inicial», una
-- inspección nueva y copia las FILAS de las fotos confirmadas de otra inspección, apuntando a los MISMOS archivos del bucket (no copia ni mueve archivos).
-- La inspección nueva queda CERRADA: al conductor le aparece el botón «Elaborar reporte de estado inicial» en ese servicio.
--
-- Seguridad:
--   · Solo INSERTA filas nuevas. No modifica ni borra nada de la inspección original ni de sus fotos.
--   · Los archivos del bucket quedan compartidos entre la inspección original y la copia. Borrar el servicio de prueba (PASO 3) borra solo las FILAS
--     de la copia (por cascada); los archivos del bucket no se tocan desde SQL, así que la inspección original sigue viéndose.
--     NO borres los archivos del bucket desde el panel de Storage mientras exista la original.
--   · Se corre en el SQL Editor (rol postgres). Si el resultado final no cuadra, usa rollback en vez de commit.
--
-- Cómo usarlo:
--   1. PASO 1 (solo lectura): confirma que la inspección origen es la del carro de prueba (placa PEGA-AQUI-LA-PLACA) y cuántas fotos confirmadas tiene.
--   2. PASO 2: crea el servicio, la inspección y copia las fotos. Revisa la tabla que devuelve al final; si todo cuadra, commit.
--   3. Limpieza al terminar: PASO 3.

-- ───────────── PASO 1 · la inspección origen (solo lectura) ─────────────
-- Debe salir placa PEGA-AQUI-LA-PLACA y 12 fotos confirmadas (una por ángulo).
select i.id as inspeccion_id, i.servicio_id, i.estado, v.placa,
       count(f.id) filter (where f.estado = 'confirmada') as fotos_confirmadas
  from inspecciones i
  join servicios s on s.id = i.servicio_id
  join vehiculos v on v.id = s.vehiculo_id
  left join inspeccion_fotos f on f.inspeccion_id = i.id
 where i.id = 'PEGA-AQUI-EL-ID-DE-LA-INSPECCION-ORIGEN'
 group by i.id, i.servicio_id, i.estado, v.placa;

-- ───────────── PASO 2 · crear servicio + inspección + fotos (cambia los uuid solo si hace falta) ─────────────
begin;

create temp table _clon (servicio_id uuid, inspeccion_id uuid) on commit drop;

do $$
declare
  c_origen    constant uuid := 'PEGA-AQUI-EL-ID-DE-LA-INSPECCION-ORIGEN';  -- inspección con las fotos del carro de prueba (PEGA-AQUI-LA-PLACA)
  c_cliente   constant uuid := 'PEGA-AQUI-EL-ID-DEL-CLIENTE';  -- cliente del vehículo PEGA-AQUI-LA-PLACA
  c_conductor constant uuid := 'PEGA-AQUI-EL-ID-DEL-CONDUCTOR';  -- PEGA-AQUI-EL-CORREO-DEL-CONDUCTOR-DE-PRUEBA
  v_usuario   uuid;
  v_servicio  uuid;
  v_inspeccion uuid;
  v_version   integer;
  v_fotos     integer;
begin
  select d.user_id into v_usuario from conductores d where d.id = c_conductor;
  if v_usuario is null then raise exception 'No existe el conductor %', c_conductor; end if;

  select i.version_plantilla into v_version from inspecciones i where i.id = c_origen;
  if not found then raise exception 'No existe la inspección origen %', c_origen; end if;

  select count(*) into v_fotos from inspeccion_fotos f where f.inspeccion_id = c_origen and f.estado = 'confirmada';
  if v_fotos = 0 then raise exception 'La inspección origen no tiene fotos confirmadas'; end if;

  -- Servicio de prueba, ya en inspección inicial, asignado al conductor (como el script crear-servicio-prueba-inspeccion.sql).
  insert into servicios (
    cliente_id, vehiculo_id, tipo_lavado_id, conductor_id, estado,
    fecha_hora_recogida, direccion_recogida, latitud_recogida, longitud_recogida,
    direccion_entrega, latitud_entrega, longitud_entrega
  )
  values (
    c_cliente,
    (select v.id from vehiculos v where v.cliente_id = c_cliente and v.placa = 'PEGA-AQUI-LA-PLACA' limit 1),
    (select t.id from tipos_lavado t where t.activo order by t.id limit 1),
    c_conductor,
    'inspeccion_inicial',
    now(),
    'Servicio de prueba HU15 (clon)', 5.0689, -75.5174,
    'Servicio de prueba HU15 (clon)', 5.0689, -75.5174
  )
  returning id into v_servicio;

  -- Inspección nueva (empieza en curso; el trigger lo exige).
  insert into inspecciones (servicio_id, tipo) values (v_servicio, 'inicial') returning id into v_inspeccion;

  -- Las fotos confirmadas de la original, como filas nuevas apuntando a los MISMOS archivos del bucket.
  insert into inspeccion_fotos (inspeccion_id, angulo, intento, estado, foto_url, metricas, aceptable, problemas, con_advertencias)
  select v_inspeccion, f.angulo, 1, 'subida', f.foto_url, f.metricas, f.aceptable, f.problemas, f.con_advertencias
    from inspeccion_fotos f
   where f.inspeccion_id = c_origen and f.estado = 'confirmada';

  -- Confirmarlas (la hora la pone el servidor) y cerrar la inspección.
  update inspeccion_fotos set estado = 'confirmada', confirmada_por = v_usuario where inspeccion_id = v_inspeccion;
  update inspecciones set estado = 'cerrada', cerrada_por = v_usuario, version_plantilla = v_version where id = v_inspeccion;

  insert into _clon values (v_servicio, v_inspeccion);
end $$;

-- Revisa esta tabla: 12 fotos confirmadas, inspección cerrada, servicio en inspeccion_inicial. Copia el servicio_id para el PASO 3.
select c.servicio_id, c.inspeccion_id, s.estado as estado_servicio, i.estado as estado_inspeccion,
       (select count(*) from inspeccion_fotos f where f.inspeccion_id = c.inspeccion_id and f.estado = 'confirmada') as fotos_confirmadas
  from _clon c
  join servicios s on s.id = c.servicio_id
  join inspecciones i on i.id = c.inspeccion_id;

-- Si todo cuadra: commit;   Si algo falla o no te convence: rollback;
commit;

-- ───────────── PASO 3 · limpieza (cambia el uuid del servicio de prueba) ─────────────
-- Borra solo las filas de la copia (servicio, inspección, fotos y, si lo hubo, su reporte). No toca la inspección original ni los archivos del bucket.
-- delete from servicios where id = 'PEGA-AQUI-EL-SERVICIO_ID-DEL-PASO-2' and direccion_recogida = 'Servicio de prueba HU15 (clon)';
