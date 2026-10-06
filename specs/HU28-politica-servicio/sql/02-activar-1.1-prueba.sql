-- HU28 · 02 · ACTIVAR la versión de prueba 1.1-prueba de la política de servicio.
--
-- ⚠ PUERTA DE APROBACIÓN: escribe en la BASE COMPARTIDA. Lo ejecuta Sofía en el SQL Editor, en un momento
--   tranquilo y AVISANDO AL EQUIPO. Claude no lo ejecuta.
--
-- ⚠ Mientras 1.1-prueba esté activa, TODOS los clientes del equipo verán la casilla de la política de nuevo y
--   cualquier intento de solicitar un servicio recibirá el 403 hasta aceptar esa versión.
-- ⚠ NADIE debe correr `npm run legal:sync` mientras 1.1-prueba esté activa: activaría la versión de
--   legal/politica-servicio-cancelacion.md (la 1.0) y desactivaría la de prueba a mitad de las pruebas.
--
-- Qué hace: crea una copia TEMPORAL (inactiva) del documento activo (mismo texto más una nota de prueba al
-- final), desactiva la 1.0 y activa la copia. La 1.0 NO se modifica (conserva su fecha de vigencia). No cambia
-- legal/. Se revierte con 03-revertir-1.1-prueba.sql. No hay caché que esperar: el cambio se nota al instante.
-- Si algo falla, la transacción se deshace y la base queda igual.
--
-- ✅ DESPUÉS de correr este archivo, corre 01-verificar-antes.sql y pega ESE resultado (no dependas del select
--    interno de la transacción para verlo: el SQL Editor puede mostrar solo la última sentencia).
-- Ver specs/HU28-politica-servicio/design.md §7.2.

begin;

-- Precondiciones: una sola versión activa (la 1.0) y que la de prueba no exista todavía.
do $$
begin
  if (select count(*) from public.documentos_legales where tipo = 'servicio' and activo and version = '1.0') <> 1 then
    raise exception 'Se esperaba exactamente una versión activa 1.0 de la política de servicio';
  end if;
  if exists (select 1 from public.documentos_legales where tipo = 'servicio' and version = '1.1-prueba') then
    raise exception 'Ya existe la versión 1.1-prueba: revisa antes de continuar';
  end if;
end $$;

-- 1) Copia temporal (inactiva) del documento activo.
insert into public.documentos_legales (tipo, version, slug, titulo, contenido_md, vigente_desde, activo)
select tipo, '1.1-prueba', slug, titulo,
       contenido_md || E'\n\n> **Versión de prueba 1.1 (HU28).** Se desactiva al terminar las pruebas.',
       now(), false
from public.documentos_legales
where tipo = 'servicio' and version = '1.0' and activo;

-- 2) Un solo activo por tipo: primero se desactiva la vigente y después se activa la copia.
update public.documentos_legales set activo = false
where tipo = 'servicio' and version = '1.0';

update public.documentos_legales set activo = true, vigente_desde = now()
where tipo = 'servicio' and version = '1.1-prueba';

-- Verificación dentro de la transacción: la activa debe ser la 1.1-prueba.
select tipo, version, activo, vigente_desde
from public.documentos_legales
where tipo = 'servicio'
order by version;

commit;
