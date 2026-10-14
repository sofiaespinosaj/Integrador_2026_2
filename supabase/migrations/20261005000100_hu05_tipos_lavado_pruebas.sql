-- ============================================================
-- HU05 — Tipos de lavado PROVISIONALES para pruebas
--
-- ⚠ VALORES DE PRUEBA, PENDIENTES DE CONFIRMAR CON CREDILONDON
--   (nombre, descripción y precio):
--     · Estándar — $45.000   (provisional)
--     · 10/10    — $90.000   (provisional)
--   Al confirmarlos: ajustar precio y nombre, quitar la marca
--   «[Descripción provisional de prueba]» de la descripción y
--   actualizar specs/HU05-tipo-lavado/README.md.
--   Los tipos Básico ($30.000) y Premium ($60.000) ya estaban en la
--   base; sus valores finales también deben confirmarse.
--
-- La tabla no tiene una columna para marcar valores provisionales:
-- este comentario y el README de la HU05 son el registro.
--
-- Idempotente: no duplica filas si se ejecuta más de una vez
-- (compara por nombre; nombre no es único en la tabla).
-- El id se genera aquí con gen_random_uuid() para no depender del
-- valor por defecto de la columna.
--
-- Para quitar estos datos de prueba (no forma parte de la migración):
--   delete from public.tipos_lavado where nombre in ('Estándar', '10/10');
-- ============================================================

begin;

insert into public.tipos_lavado (id, nombre, descripcion, precio_base, activo)
select gen_random_uuid(), v.nombre, v.descripcion, v.precio_base, true
from (values
  ('Estándar', 'Lavado exterior e interior básico. [Descripción provisional de prueba]', 45000),
  ('10/10',    'Lavado completo premium con detalle de interior y exterior. [Descripción provisional de prueba]', 90000)
) as v(nombre, descripcion, precio_base)
where not exists (
  select 1 from public.tipos_lavado t where t.nombre = v.nombre
);

commit;
