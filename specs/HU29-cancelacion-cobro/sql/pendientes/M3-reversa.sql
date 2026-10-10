-- HU29 · Reversa de la migración 3: vuelve a abrir cancelar_servicio(uuid) a authenticated (como estaba el 2026-10-10).
begin;
grant execute on function public.cancelar_servicio(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
