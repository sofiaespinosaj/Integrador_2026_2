-- HU29 · Reversa de la migración 2: quita las tres funciones nuevas. Si la migración 3 ya se ejecutó, ejecuta ANTES M3-reversa.sql.
-- El backend de la entrega 1 dejaría de poder cancelar: vuelve a desplegar el backend anterior antes de ejecutarla.
begin;
drop function if exists public.cancelar_servicio_cliente(uuid, uuid, boolean, boolean, numeric);
drop function if exists public.cotizar_cancelacion_servicio(uuid, uuid);
drop function if exists public.cancelacion_evaluar(estado_servicio, uuid, timestamptz, timestamptz);
notify pgrst, 'reload schema';
commit;
