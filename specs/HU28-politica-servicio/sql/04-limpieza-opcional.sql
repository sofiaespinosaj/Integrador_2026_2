-- HU28 · 04 · LIMPIEZA OPCIONAL: borrar del todo la versión 1.1-prueba y sus aceptaciones.
--
-- ⚠ PUERTA DE APROBACIÓN: escribe en la BASE COMPARTIDA y BORRA EVIDENCIA DE ACEPTACIÓN. Claude no lo ejecuta.
-- ⚠ SOLO si TODAS las aceptaciones de 1.1-prueba son de CUENTAS DE PRUEBA. Nunca borres aceptaciones de
--   personas reales.
-- Úsalo solo DESPUÉS de revertir (03-revertir-1.1-prueba.sql): la 1.1-prueba debe estar inactiva.
-- Ver specs/HU28-politica-servicio/design.md §7.2.

-- 1) Vista previa (solo lectura): cuántas aceptaciones tiene la versión de prueba.
select count(*) as aceptaciones_de_1_1_prueba
from public.aceptaciones_politica
where tipo = 'servicio' and version = '1.1-prueba';

-- 2) Solo si todas son de cuentas de prueba:
delete from public.aceptaciones_politica
where tipo = 'servicio' and version = '1.1-prueba';

delete from public.documentos_legales
where tipo = 'servicio' and version = '1.1-prueba' and not activo;
