-- HU28 · 03 · REVERTIR la versión de prueba: vuelve a quedar activa la 1.0.
--
-- ⚠ PUERTA DE APROBACIÓN: escribe en la BASE COMPARTIDA. Lo ejecuta Sofía en el SQL Editor cuando terminen las
--   pruebas, y AVISA AL EQUIPO de que la prueba terminó. Claude no lo ejecuta.
--
-- Qué hace: desactiva la 1.1-prueba y reactiva la 1.0 (su fecha de vigencia original no se toca). Quien aceptó
-- SOLO la 1.1-prueba verá de nuevo la casilla (debe aceptar la 1.0); quien ya había aceptado la 1.0 sigue
-- aceptado. La fila inactiva 1.1-prueba es inofensiva (como las versiones anteriores que dejó la HU32).
-- Si algo falla, la transacción se deshace.
--
-- ✅ DESPUÉS de correr este archivo, corre 01-verificar-antes.sql y pega ESE resultado (no dependas del select
--    interno de la transacción para verlo: el SQL Editor puede mostrar solo la última sentencia).
-- Debe haber UNA sola activa: la 1.0.
-- Ver specs/HU28-politica-servicio/design.md §7.2.

begin;

-- Precondiciones: la 1.1-prueba es la activa y la 1.0 existe.
do $$
begin
  if (select count(*) from public.documentos_legales where tipo = 'servicio' and activo and version = '1.1-prueba') <> 1 then
    raise exception 'Se esperaba la versión 1.1-prueba activa';
  end if;
  if not exists (select 1 from public.documentos_legales where tipo = 'servicio' and version = '1.0') then
    raise exception 'No existe la versión 1.0 de la política de servicio';
  end if;
end $$;

-- Un solo activo por tipo: primero se desactiva la de prueba y después se reactiva la 1.0
-- (su fecha de vigencia original no se toca).
update public.documentos_legales set activo = false
where tipo = 'servicio' and version = '1.1-prueba';

update public.documentos_legales set activo = true
where tipo = 'servicio' and version = '1.0';

select tipo, version, activo, vigente_desde
from public.documentos_legales
where tipo = 'servicio'
order by version;

commit;
