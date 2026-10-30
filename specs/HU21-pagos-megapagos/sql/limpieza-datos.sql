-- ============================================================
-- HU21 · Limpieza de los datos que dejó la VERSIÓN ANTERIOR de la migración 20261029000000 (se corre UNA vez).
-- Requiere la migración revisada ya aplicada (pagos_intentos existe). Se puede repetir: la segunda vez no cambia nada.
--
-- Qué corrige (medido el 2026-10-30 en la base del equipo):
--   A. Servicios con estado_pago = 'pagado' SIN un pago aprobado que lo respalde (la versión anterior marcó como pagado
--      todo servicio que no estuviera en solicitado/cancelado). Vuelven a 'pendiente': no hay evidencia de pago.
--      Esperado: 10 (9 servicio_finalizado, 1 en_camino_regreso). Fuera de 'solicitado' la app muestra el estado del
--      servicio, no el del pago, así que el cliente no ve ningún cambio.
--   B. Pagos 'pendiente' de concepto servicio de servicios CANCELADOS: pasan a 'fallido'. Si no, HU33 (bloqueo_cuenta →
--      PAGO_PENDIENTE) impide que esos clientes eliminen su cuenta. Esperado: 4.
--   C. Pagos 'pendiente' del flujo anterior en servicios 'solicitado', con transacción en Megapagos pero sin intento:
--      se les crea su intento para que el cron de conciliación lo consulte (lo confirma si Megapagos lo aprobó o lo
--      vence). Esperado: 1.
-- No toca: pagos aprobados, pagos de concepto tarifa_desplazamiento, ni servicios cancelados con pago aprobado (esos son
-- devoluciones de HU42).
--
-- CÓMO SE CORRE (SQL Editor de Supabase):
--   1. Ejecuta SOLO el PASO 1 y revisa que los números coincidan con los «esperado» de arriba.
--   2. Si coinciden, ejecuta el PASO 2 completo (begin … commit). Si el chequeo final encuentra algo, lanza un error y
--      la transacción no deja nada escrito.
--   3. Vuelve a ejecutar el PASO 1: los tres números deben quedar en 0.
-- ============================================================

-- PASO 1 · Solo lectura ---------------------------------------------------------
select 'A · servicios pagados sin pago aprobado' as caso, count(*) as filas
  from public.servicios s
 where s.estado_pago = 'pagado'
   and not exists (select 1 from public.pagos p
                    where p.servicio_id = s.id and p.concepto = 'servicio' and p.estado = 'pagado')
union all
select 'B · pagos pendientes de servicios cancelados', count(*)
  from public.pagos p join public.servicios s on s.id = p.servicio_id
 where s.estado = 'cancelado' and p.concepto = 'servicio' and p.estado = 'pendiente'
union all
select 'C · pagos pendientes sin intento en servicios solicitados', count(*)
  from public.pagos p join public.servicios s on s.id = p.servicio_id
 where s.estado = 'solicitado' and p.concepto = 'servicio' and p.estado = 'pendiente'
   and p.transaccion_id is not null
   and not exists (select 1 from public.pagos_intentos i where i.pago_id = p.id);

-- PASO 2 · Corrección (en una transacción) ---------------------------------------
begin;

-- A. Como postgres (SQL Editor) el candado de estado_pago no actúa: es_usuario_app() es falso.
update public.servicios s
   set estado_pago = 'pendiente'
 where s.estado_pago = 'pagado'
   and not exists (select 1 from public.pagos p
                    where p.servicio_id = s.id and p.concepto = 'servicio' and p.estado = 'pagado');

-- B.
update public.pagos p
   set estado = 'fallido', updated_at = now()
  from public.servicios s
 where s.id = p.servicio_id and s.estado = 'cancelado' and p.concepto = 'servicio' and p.estado = 'pendiente';

-- C. Se conserva la fecha original: si Megapagos no lo aprobó, el cron lo vence en su primera pasada (más de 24 h).
insert into public.pagos_intentos (pago_id, metodo_pago, transaccion_id, idempotency_key, created_at, updated_at)
select p.id, coalesce(p.metodo_pago, 'pse'), p.transaccion_id, gen_random_uuid(), p.created_at, now()
  from public.pagos p join public.servicios s on s.id = p.servicio_id
 where s.estado = 'solicitado' and p.concepto = 'servicio' and p.estado = 'pendiente'
   and p.transaccion_id is not null
   and not exists (select 1 from public.pagos_intentos i where i.pago_id = p.id);

-- Chequeo: si queda algo de A, B o C, no se escribe nada.
do $$
begin
  if exists (select 1 from public.servicios s
              where s.estado_pago = 'pagado'
                and not exists (select 1 from public.pagos p
                                 where p.servicio_id = s.id and p.concepto = 'servicio' and p.estado = 'pagado'))
     or exists (select 1 from public.pagos p join public.servicios s on s.id = p.servicio_id
                 where s.estado = 'cancelado' and p.concepto = 'servicio' and p.estado = 'pendiente')
     or exists (select 1 from public.pagos p join public.servicios s on s.id = p.servicio_id
                 where s.estado = 'solicitado' and p.concepto = 'servicio' and p.estado = 'pendiente'
                   and p.transaccion_id is not null
                   and not exists (select 1 from public.pagos_intentos i where i.pago_id = p.id)) then
    raise exception 'HU21 limpieza: quedaron filas sin corregir; no se aplicó nada';
  end if;
  raise notice 'HU21 limpieza: OK';
end $$;

commit;
