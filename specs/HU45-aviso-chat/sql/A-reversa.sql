-- ============================================================
-- HU45 · A-reversa.sql — REVIERTE la migración A. NO EJECUTADA — la ejecuta Sofía.
-- ADVERTENCIA: borra las aceptaciones del aviso del chat y sus versiones publicadas.
-- Úsala solo antes del lanzamiento (después, esas aceptaciones son la prueba de autorización).
-- Si ya existe otro tipo nuevo (p. ej. 'resumen_verificacion') con filas, la restauración de los
-- CHECK fallará y la transacción se deshace: reviértelo primero.
-- ============================================================
begin;

delete from public.aceptaciones_politica where tipo = 'chat';  -- primero: tiene FK a documentos_legales
delete from public.documentos_legales   where tipo = 'chat';

alter table public.documentos_legales drop constraint documentos_legales_tipo_check;
alter table public.documentos_legales add constraint documentos_legales_tipo_check check (tipo in
  ('terminos', 'terminos_conductor', 'privacidad', 'aviso', 'biometria', 'antecedentes', 'servicio'));

alter table public.aceptaciones_politica drop constraint aceptaciones_politica_tipo_check;
alter table public.aceptaciones_politica add constraint aceptaciones_politica_tipo_check check (tipo in
  ('terminos', 'terminos_conductor', 'privacidad', 'biometria', 'antecedentes', 'servicio'));

commit;
