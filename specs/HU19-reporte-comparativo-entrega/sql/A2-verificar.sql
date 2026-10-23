-- ============================================================
-- HU19 · VERIFICAR migración A2 (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- ============================================================
with fk as (
  select c.conname, c.condeferrable, c.condeferred, c.confdeltype
    from pg_constraint c
   where c.conname in ('reportes_comparativos_reporte_inicial_id_fkey', 'comparativo_diferencias_hallazgo_inicial_id_fkey')
),
r as (
  select jsonb_build_object(
    'las_dos_fk_existen', (select count(*) = 2 from fk),
    'diferibles_e_inicialmente_diferidas', (select bool_and(condeferrable and condeferred) from fk),
    'siguen_sin_accion_de_borrado', (select bool_and(confdeltype = 'a') from fk)
  ) as j
)
select jsonb_pretty(j || jsonb_build_object('todo_ok', (select bool_and(v::boolean) from jsonb_each_text(j) x(k, v)))) as resultado from r;
