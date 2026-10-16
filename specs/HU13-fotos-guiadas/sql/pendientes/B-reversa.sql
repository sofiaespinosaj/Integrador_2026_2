-- HU13 · B · REVERSA   (NO EJECUTADA — solo si hay que deshacer la migración B)
-- Quita triggers y funciones de la HU13. Después de esto las fotos y las inspecciones dejan de estar protegidas por la base:
-- ejecútala solo si además se revierte la migración C o si el backend de la HU13 no está desplegado.
begin;

drop trigger if exists hu13_foto_trunc on public.inspeccion_fotos;
drop trigger if exists hu13_foto_del on public.inspeccion_fotos;
drop trigger if exists hu13_foto_upd on public.inspeccion_fotos;
drop trigger if exists hu13_foto_ins on public.inspeccion_fotos;
drop trigger if exists hu13_inspeccion_trunc on public.inspecciones;
drop trigger if exists hu13_inspeccion_del on public.inspecciones;
drop trigger if exists hu13_inspeccion_upd on public.inspecciones;
drop trigger if exists hu13_inspeccion_ins on public.inspecciones;

drop function if exists public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer);
drop function if exists public.hu13_registrar_toma(uuid, text, uuid, text, jsonb, boolean, jsonb, integer);
drop function if exists public.hu13_bloquear_truncate();
drop function if exists public.hu13_foto_antes_delete();
drop function if exists public.hu13_foto_antes_update();
drop function if exists public.hu13_foto_antes_insert();
drop function if exists public.hu13_inspeccion_antes_delete();
drop function if exists public.hu13_inspeccion_antes_update();
drop function if exists public.hu13_inspeccion_antes_insert();

commit;
