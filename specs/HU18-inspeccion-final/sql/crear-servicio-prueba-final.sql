-- HU18 · Servicio de PRUEBA para la inspección FINAL (NO es una migración; lo ejecuta Sofía)   (NO EJECUTADA — la ejecuta Sofía)
--
-- Deja listo UN servicio nuevo, de un cliente de prueba, asignado al conductor de prueba, ya en «en_camino_regreso» y con una inspección
-- INICIAL CERRADA con fotos reales: copia las FILAS de las fotos confirmadas de otra inspección que ya existe, apuntando a los MISMOS
-- archivos del bucket «inspecciones-fotos» (no copia ni mueve archivos). Es la «opción A» de pruebas-manuales.md (T39b): sirve para M-01 a M-18.
--
-- Por qué así (y no avanzando los estados con el motor): el servicio se INSERTA directamente en «en_camino_regreso», así que no pasa por
-- cambiar_estado_servicio y NO choca con el candado ES424 (reporte aceptado) ni, después de la migración C, con ES425. El historial de estados
-- queda con una sola fila (la del alta, sin actor): así se ve que fue un alta de prueba.
--
-- Seguridad:
--   · Solo INSERTA filas nuevas. No modifica ni borra nada de la inspección origen, de sus fotos ni del bucket.
--   · Los archivos del bucket quedan COMPARTIDOS entre la inspección origen y la copia. Borrar el servicio de prueba (limpiar-pruebas-hu18.sql)
--     borra solo las FILAS de la copia (cascada). NO borres archivos del bucket desde el panel de Storage mientras exista la original.
--   · Se corre en el SQL Editor (rol postgres): el candado de HU09 solo frena a los usuarios de la app, no a esta sesión.
--   · El servicio queda marcado con la dirección «Servicio de prueba HU18» (así lo reconoce la limpieza).
--
-- Columnas que usa el INSERT y dónde constan (verificado contra el repo; las tablas base `servicios`, `tipos_lavado` y `vehiculos` NO las crea
-- ninguna migración del repo: vienen de antes y las migraciones solo las alteran, así que el esquema base consta en el diagnóstico de HU06,
-- verificado contra la base el 2026-10-04):
--   · servicios.cliente_id, vehiculo_id, tipo_lavado_id, fecha_hora_recogida, direccion_recogida, latitud_recogida, longitud_recogida,
--     direccion_entrega, latitud_entrega, longitud_entrega: NOT NULL sin valor por defecto (specs/HU06-solicitud-servicio/diagnostico.md:149-160;
--     lat/long double precision, fecha timestamptz). Por eso el INSERT las da todas. Ningún CHECK sobre ellas (ídem:179).
--   · servicios.conductor_id y lavadero_id: NULL permitidos, FK a conductores y lavaderos (ídem:151-152). lavadero_id NO lo crea ninguna migración
--     del repo (la `lavadero_id` de supabase/migrations/20261015000000_hu37_catalogo_lavaderos.sql:30 es de tipos_lavado); si faltara, quita esa columna.
--   · servicios.estado: tipo estado_servicio de 12 valores, con 'en_camino_regreso' en la posición 9
--     (supabase/migrations/20261007130100_hu09_b_transicion.sql:31-35); por defecto 'solicitado'.
--   · servicios.precio: NOT NULL sin default, lo fija el trigger BEFORE INSERT fijar_precio_servicio con el precio del tipo de lavado ACTIVO
--     (ídem:161 y 176): por eso el INSERT elige `tipos_lavado.activo` (columna usada en supabase/migrations/20261005000100_hu05_tipos_lavado_pruebas.sql:28
--     y 20261015000000_hu37_catalogo_lavaderos.sql:84). Un tipo inactivo haría fallar el INSERT.
--   · Triggers BEFORE INSERT de servicios que SÍ intervienen: servicios_proteger_alta (HU09-C, supabase/migrations/20261007130300_hu09_c_candado.sql:94-95;
--     prohíbe estado distinto de «solicitado» o conductor_id SOLO a usuarios de la app: la sesión del SQL Editor, rol postgres, no está sujeta) y
--     servicios_proteger_monto (HU29-A, 20261011000000_hu29_a_parametros_y_monto.sql:94-96; el INSERT deja monto_cobro_desplazamiento en NULL, que sí admite).
--   · vehiculos.cliente_id y vehiculos.placa: la política de lectura usa cliente_id (supabase/migrations/20261005000000_hu05_vehiculos_select.sql:29) y la
--     lista de columnas de HU33 lo confirma (20261006000000_hu33_a_cuenta.sql:36); placa es varchar(7) NOT NULL (20261003000000_hu03_vehiculos.sql:29).
--     (El create table de HU03 solo trae user_id: la columna cliente_id llegó después, fuera de ese archivo.)
--   · inspecciones (servicio_id, tipo; estado por defecto 'en_curso') e inspeccion_fotos (inspeccion_id, angulo, intento, estado, foto_url, metricas,
--     aceptable, problemas, con_advertencias): supabase/migrations/20261013000000_hu13_a_esquema_inspeccion.sql:36-75; al confirmar exige confirmada_por
--     (ídem:89-92) y al cerrar exige cerrada_por (ídem:48-51); version_plantilla es NULL o >= 1 (ídem:52-55).
--
-- Cómo usarlo:
--   1. PASO 1 (solo lectura): elige la inspección ORIGEN (cerrada, con las 10 obligatorias confirmadas, ojalá también «asientos») y el cliente
--      y el conductor de prueba. Pega los uuid donde dice PEGA-AQUI-…
--   2. PASO 2: crea el servicio, la inspección inicial cerrada y copia las fotos. Revisa la tabla final; si cuadra, commit; si no, rollback.
--   3. Limpieza al terminar: limpiar-pruebas-hu18.sql.
--   Nota: si en tu servicio de origen no hay fotos de «baul» o «habitaculo», esos ángulos quedan SIN foto inicial a propósito (prueba M-04).

-- ───────────── PASO 1 · candidatos (solo lectura) ─────────────
-- Inspecciones INICIALES cerradas con sus fotos confirmadas (una fila por inspección).
select i.id as inspeccion_id, i.servicio_id, i.estado, v.placa,
       count(f.id) filter (where f.estado = 'confirmada') as fotos_confirmadas,
       array_agg(f.angulo order by f.angulo) filter (where f.estado = 'confirmada') as angulos
  from inspecciones i
  join servicios s on s.id = i.servicio_id
  join vehiculos v on v.id = s.vehiculo_id
  left join inspeccion_fotos f on f.inspeccion_id = i.id
 where i.tipo::text = 'inicial' and i.estado = 'cerrada'
 group by i.id, i.servicio_id, i.estado, v.placa
 order by fotos_confirmadas desc;

-- Clientes con al menos un vehículo, y conductores.
select 'cliente' as tipo, v.cliente_id as id, string_agg(v.placa, ', ') as detalle, count(v.id) as vehiculos
  from vehiculos v group by v.cliente_id
union all
select 'conductor', d.id, d.user_id::text, null from conductores d;

-- Un lavadero activo (el servicio en camino de regreso lo usa para el rastreo).
select l.id as lavadero_id from lavaderos l order by l.id limit 5;

-- ───────────── PASO 2 · crear servicio + inspección inicial cerrada + fotos ─────────────
begin;

create temp table _prueba_final (servicio_id uuid, inspeccion_inicial_id uuid) on commit drop;

do $$
declare
  c_origen    constant uuid := 'PEGA-AQUI-EL-ID-DE-LA-INSPECCION-ORIGEN';   -- inspección inicial CERRADA con las fotos del carro de prueba
  c_cliente   constant uuid := 'PEGA-AQUI-EL-ID-DEL-CLIENTE';               -- cliente de prueba (con un vehículo)
  c_conductor constant uuid := 'PEGA-AQUI-EL-ID-DEL-CONDUCTOR';             -- conductor de prueba
  v_usuario    uuid;
  v_servicio   uuid;
  v_inspeccion uuid;
  v_version    integer;
  v_fotos      integer;
  v_lavadero   uuid;
begin
  select d.user_id into v_usuario from conductores d where d.id = c_conductor;
  if v_usuario is null then raise exception 'No existe el conductor %', c_conductor; end if;

  select i.version_plantilla into v_version from inspecciones i
   where i.id = c_origen and i.tipo::text = 'inicial' and i.estado = 'cerrada';
  if not found then raise exception 'La inspección origen % no existe, no es inicial o no está cerrada', c_origen; end if;

  select count(*) into v_fotos from inspeccion_fotos f where f.inspeccion_id = c_origen and f.estado = 'confirmada';
  if v_fotos < 10 then raise exception 'La inspección origen solo tiene % fotos confirmadas (hacen falta las 10 obligatorias)', v_fotos; end if;

  select l.id into v_lavadero from lavaderos l order by l.id limit 1;

  -- Servicio de prueba, YA en camino de regreso, asignado al conductor (insert directo: no pasa por el motor de estados).
  insert into servicios (
    cliente_id, vehiculo_id, tipo_lavado_id, conductor_id, estado, lavadero_id,
    fecha_hora_recogida, direccion_recogida, latitud_recogida, longitud_recogida,
    direccion_entrega, latitud_entrega, longitud_entrega
  )
  values (
    c_cliente,
    (select v.id from vehiculos v where v.cliente_id = c_cliente order by v.id limit 1),
    (select t.id from tipos_lavado t where t.activo order by t.id limit 1),
    c_conductor,
    'en_camino_regreso',
    v_lavadero,
    now(),
    'Servicio de prueba HU18', 5.0689, -75.5174,
    'Servicio de prueba HU18', 5.0689, -75.5174
  )
  returning id into v_servicio;

  -- Inspección inicial nueva (nace en curso; el trigger lo exige) con las fotos confirmadas de la original, y se cierra.
  insert into inspecciones (servicio_id, tipo) values (v_servicio, 'inicial') returning id into v_inspeccion;

  insert into inspeccion_fotos (inspeccion_id, angulo, intento, estado, foto_url, metricas, aceptable, problemas, con_advertencias)
  select v_inspeccion, f.angulo, 1, 'subida', f.foto_url, f.metricas, f.aceptable, f.problemas, f.con_advertencias
    from inspeccion_fotos f
   where f.inspeccion_id = c_origen and f.estado = 'confirmada';

  update inspeccion_fotos set estado = 'confirmada', confirmada_por = v_usuario where inspeccion_id = v_inspeccion;
  update inspecciones set estado = 'cerrada', cerrada_por = v_usuario, version_plantilla = v_version where id = v_inspeccion;

  insert into _prueba_final values (v_servicio, v_inspeccion);
end $$;

-- Revisa: servicio en en_camino_regreso, inicial cerrada, N fotos confirmadas. Copia servicio_id para la limpieza.
select p.servicio_id, p.inspeccion_inicial_id, s.estado as estado_servicio, i.estado as estado_inicial,
       (select count(*) from inspeccion_fotos f where f.inspeccion_id = p.inspeccion_inicial_id and f.estado = 'confirmada') as fotos_iniciales,
       (select count(*) from inspecciones x where x.servicio_id = p.servicio_id and x.tipo::text = 'final') as finales_existentes
  from _prueba_final p
  join servicios s on s.id = p.servicio_id
  join inspecciones i on i.id = p.inspeccion_inicial_id;

-- Si todo cuadra: commit;   Si algo falla o no te convence: rollback;
commit;

-- ───────────── Después, en la app ─────────────
-- Entra con el conductor de prueba: el servicio aparece en «Servicios asignados» en «En camino de regreso» con «Iniciar inspección final».
-- No hay que avanzar ningún estado ni aceptar ningún reporte: el servicio nace en en_camino_regreso. (El candado ES424 no interviene.)
