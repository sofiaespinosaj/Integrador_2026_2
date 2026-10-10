-- ============================================================
-- HU29 · MIGRACIÓN 3 de 3 · cierra la RPC vieja cancelar_servicio(uuid)   (NO EJECUTADA — la ejecuta Sofía, DE ÚLTIMA)
-- ENTREGA E3. Vive en sql/pendientes/ (como M4b de la HU09) y NO en supabase/migrations/, para que ninguna herramienta que
-- aplique la carpeta la corra antes de tiempo. Cuando Sofía la ejecute, se mueve a supabase/migrations/ con `git mv`.
--
-- PRECONDICIONES (las comprueba Sofía, el SQL solo puede ver las de la base):
--   1. Las migraciones 1 y 2 están ejecutadas y verificadas.
--   2. El backend nuevo está DESPLEGADO (npm run build + docker restart) y cancela por cancelar_servicio_cliente.
--   3. La app de la entrega 2 está publicada, o se acepta que la app anterior sigue cancelando por el backend (no por la RPC:
--      la app no llama nunca a cancelar_servicio; la usaban solo dos scripts de prueba).
--   4. probar-flujo-hu09.mjs y probar-rls-hu06.mjs ya están adaptados (ya no usan la RPC con un token de usuario).
-- Qué hace: quita EXECUTE a authenticated (anon y public ya no lo tienen) sobre cancelar_servicio(uuid). NO la borra y NO la
-- cambia (md5 del cuerpo sin \r: 246ceac25c5869890fca9c8a2b2a97ac). Reversa: M3-reversa.sql (la vuelve a abrir).
-- Aviso obligatorio al equipo: después de esto, cancelar_servicio ya no se puede llamar con un token de usuario.
-- ============================================================
begin;

do $$
declare
  v_md5 text;
begin
  if to_regprocedure('public.cancelar_servicio_cliente(uuid, uuid, boolean, boolean, numeric)') is null
     or to_regprocedure('public.cotizar_cancelacion_servicio(uuid, uuid)') is null then
    raise exception 'Ejecuta primero la migración 2 (no existen las funciones nuevas)';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cancelar_servicio';
  if v_md5 is distinct from '246ceac25c5869890fca9c8a2b2a97ac' then
    raise exception 'cancelar_servicio no es la definición esperada (md5 %): no se continúa', v_md5;
  end if;
end $$;

revoke execute on function public.cancelar_servicio(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
