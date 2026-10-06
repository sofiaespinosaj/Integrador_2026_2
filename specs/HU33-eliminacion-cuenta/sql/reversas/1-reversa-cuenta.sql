-- HU33 · Reversa de la migración 1. OJO: borra estado_cuenta y solicitudes_eliminacion (pierde la evidencia de
-- eliminaciones, revocaciones y reactivaciones). Solo antes de usarse con datos reales. NO está en supabase/migrations/.
begin;
drop function if exists public.reactivar_cuenta(uuid);
drop function if exists public.registrar_reaceptacion(uuid, text);
drop function if exists public.revocar_biometria(uuid, text, text);
drop function if exists public.purgar_cuentas_eliminadas(integer);
drop function if exists public.cerrar_eliminacion(uuid, uuid);
drop function if exists public.anonimizar_cuenta(uuid, uuid);
drop function if exists public.iniciar_eliminacion(uuid, text, text);
drop function if exists public.fallo_didit(uuid, text);
drop function if exists public.confirmar_sesion_didit(uuid, text);
drop function if exists public.registrar_sesiones_didit(uuid, uuid, boolean);
drop function if exists public.sesiones_didit_de(uuid, boolean);
drop function if exists public.fk_que_bloquean_auth();
drop function if exists public.bloqueo_cuenta(uuid);
drop sequence if exists public.seq_placa_anonima;
drop table if exists public.solicitudes_eliminacion;
drop table if exists public.estado_cuenta;
commit;
