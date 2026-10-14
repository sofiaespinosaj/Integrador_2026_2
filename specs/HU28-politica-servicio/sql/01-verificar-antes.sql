-- HU28 · 01 · Verificar el estado de la política de servicio (SOLO LECTURA).
--
-- Córrelo ANTES de activar la versión de prueba y DESPUÉS de revertirla.
-- Debe haber exactamente UNA fila activa de tipo «servicio»: la versión 1.0.
-- No escribe nada. Ver specs/HU28-politica-servicio/design.md §7.2.

select tipo, version, activo, vigente_desde
from public.documentos_legales
where tipo = 'servicio'
order by version;
