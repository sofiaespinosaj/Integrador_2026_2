-- ============================================================
-- HU45 — Aviso de privacidad y términos de uso del chat
-- Migración A: tipo de documento legal «chat»
--
-- ** NO EJECUTADA — la ejecuta Sofía. **
--
-- Qué hace:
--   1. Comprueba que los dos CHECK de tipo tienen EXACTAMENTE los tipos esperados
--      (conjunto de literales extraído de pg_get_constraintdef, sin repetir y ordenado).
--      Si difiere —falta uno, sobra uno (p. ej. 'resumen_verificacion') o ya existe 'chat'— lanza
--      una excepción con «esperado / encontrado» y NO cambia nada (todo va en una transacción).
--   2. Reescribe documentos_legales_tipo_check y aceptaciones_politica_tipo_check con 'chat'.
--
-- Regla para la próxima HU que agregue un tipo (HU44, 'resumen_verificacion'): parte de la lista
-- VIGENTE en la base (que ya incluye 'chat') y la reescribe completa. Verificar antes con
-- specs/HU45-aviso-chat/sql/A-verificar.sql.
--
-- 'chat' NO entra en DOCUMENTOS_REGISTRO del backend: no es una política pendiente global.
--
-- Verificar: specs/HU45-aviso-chat/sql/A-verificar.sql (antes y después).
-- REVERSIÓN: specs/HU45-aviso-chat/sql/A-reversa.sql (borra antes las filas 'chat').
-- ============================================================

begin;

do $$
declare
  -- Conjuntos exactos esperados HOY (ordenados). Si difieren, no se cambia nada.
  v_esperado_doc text[] := array['antecedentes','aviso','biometria','privacidad','servicio','terminos','terminos_conductor'];
  v_esperado_ace text[] := array['antecedentes','biometria','privacidad','servicio','terminos','terminos_conductor'];
  v_def_doc text; v_def_ace text;
  v_real_doc text[]; v_real_ace text[];
begin
  select pg_get_constraintdef(oid) into v_def_doc from pg_constraint
   where conname = 'documentos_legales_tipo_check' and conrelid = 'public.documentos_legales'::regclass;
  select pg_get_constraintdef(oid) into v_def_ace from pg_constraint
   where conname = 'aceptaciones_politica_tipo_check' and conrelid = 'public.aceptaciones_politica'::regclass;
  if v_def_doc is null or v_def_ace is null then
    raise exception 'HU45-A: falta uno de los CHECK de tipo (documentos_legales o aceptaciones_politica)';
  end if;

  -- Tipos = literales entre comillas de la definición, sin repetir y ordenados.
  select coalesce(array_agg(t order by t), '{}') into v_real_doc from (
    select distinct m[1] as t from regexp_matches(v_def_doc, '''([a-z_]+)''', 'g') as m) x;
  select coalesce(array_agg(t order by t), '{}') into v_real_ace from (
    select distinct m[1] as t from regexp_matches(v_def_ace, '''([a-z_]+)''', 'g') as m) x;

  if v_real_doc is distinct from v_esperado_doc then
    raise exception 'HU45-A: documentos_legales_tipo_check no tiene los tipos esperados. Esperado: %. Encontrado: %. No se cambió nada; parte de la lista vigente.', v_esperado_doc, v_real_doc;
  end if;
  if v_real_ace is distinct from v_esperado_ace then
    raise exception 'HU45-A: aceptaciones_politica_tipo_check no tiene los tipos esperados. Esperado: %. Encontrado: %. No se cambió nada; parte de la lista vigente.', v_esperado_ace, v_real_ace;
  end if;
end $$;

alter table public.documentos_legales drop constraint documentos_legales_tipo_check;
alter table public.documentos_legales add constraint documentos_legales_tipo_check check (tipo in
  ('terminos', 'terminos_conductor', 'privacidad', 'aviso', 'biometria', 'antecedentes', 'servicio', 'chat'));

alter table public.aceptaciones_politica drop constraint aceptaciones_politica_tipo_check;
alter table public.aceptaciones_politica add constraint aceptaciones_politica_tipo_check check (tipo in
  ('terminos', 'terminos_conductor', 'privacidad', 'biometria', 'antecedentes', 'servicio', 'chat'));

commit;
