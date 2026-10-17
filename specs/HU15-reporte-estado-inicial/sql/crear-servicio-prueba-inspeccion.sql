-- HU15 · Servicio de PRUEBA para repetir la inspección inicial (NO es una migración; lo ejecuta Sofía).
--
-- Crea UN servicio nuevo, de OTRO cliente, ya en «inspeccion_inicial» y asignado al conductor, para que le
-- aparezca en «Servicios asignados» con el botón de inspección. Se corre en el SQL Editor (rol postgres):
-- el candado de HU09 solo frena a los usuarios de la app, no a esta sesión. El historial de estados queda con
-- actor vacío (así se ve que fue un alta de prueba).
--
-- Cómo usarlo:
--   1. Corre el PASO 1 (solo lectura) y elige el cliente y el conductor.
--   2. Pega los dos uuid en el PASO 2 y córrelo. Devuelve el servicio creado.
--   3. Limpieza al terminar: el PASO 3 (borra el servicio y, por cascada, su inspección y fotos).

-- ───────────── PASO 1 · candidatos (solo lectura) ─────────────
-- Clientes con al menos un vehículo, y conductores. Elige un cliente distinto del que ya usaste.
select 'cliente' as tipo, v.cliente_id as id, string_agg(v.placa, ', ') as detalle, count(v.id) as vehiculos
  from vehiculos v
 group by v.cliente_id
union all
select 'conductor', d.id, d.user_id::text, null from conductores d;

-- ───────────── PASO 2 · crear el servicio (cambia los dos uuid) ─────────────
begin;

with datos as (
  select
    'PEGA-AQUI-EL-ID-DEL-CLIENTE'::uuid as cliente_id,    -- vehículo PEGA-AQUI-LA-PLACA
    'PEGA-AQUI-EL-ID-DEL-CONDUCTOR'::uuid as conductor_id   -- PEGA-AQUI-EL-CORREO-DEL-CONDUCTOR-DE-PRUEBA
)
insert into servicios (
  cliente_id, vehiculo_id, tipo_lavado_id, conductor_id, estado,
  fecha_hora_recogida, direccion_recogida, latitud_recogida, longitud_recogida,
  direccion_entrega, latitud_entrega, longitud_entrega
)
select
  d.cliente_id,
  (select v.id from vehiculos v where v.cliente_id = d.cliente_id order by v.id limit 1),
  (select t.id from tipos_lavado t where t.activo order by t.id limit 1),
  d.conductor_id,
  'inspeccion_inicial',
  now(),
  'Servicio de prueba HU15', 5.0689, -75.5174,   -- Manizales; cámbialo si quieres
  'Servicio de prueba HU15', 5.0689, -75.5174
from datos d
returning id, cliente_id, vehiculo_id, conductor_id, estado, precio;

-- Si el resultado sale bien: commit;   Si algo falla o no te convence: rollback;
commit;

-- ───────────── PASO 3 · limpieza (cambia el uuid del servicio creado) ─────────────
-- delete from servicios where id = 'PEGA-AQUI-EL-UUID-DEL-SERVICIO' and direccion_recogida = 'Servicio de prueba HU15';
