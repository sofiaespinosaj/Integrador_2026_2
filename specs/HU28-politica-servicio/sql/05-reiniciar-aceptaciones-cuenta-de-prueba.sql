-- HU28 · 05 · OPCIONAL: reiniciar las aceptaciones de la política de servicio de UNA CUENTA DE PRUEBA.
--
-- ⚠⚠ SOLO PARA CUENTAS DE PRUEBA. NUNCA con una persona real: borra la evidencia de que aceptó la política.
-- ⚠ PUERTA DE APROBACIÓN: escribe en la BASE COMPARTIDA. Lo ejecuta Sofía en el SQL Editor; Claude no lo ejecuta.
--
-- Para qué sirve: dejar a una cuenta de prueba en el estado «nunca aceptó» y repetir el escenario A de T20
-- (o la primera prueba de T18) con la misma cuenta, sin crear otra.
--
-- EL CORREO SE CAMBIA EN UN SOLO LUGAR: la línea marcada «← ÚNICO LUGAR» de abajo. La cuenta se resuelve
-- UNA vez por su correo (clientes c join auth.users u on u.id = c.user_id) en una tabla temporal, y la vista
-- previa, el DELETE y el conteo final usan esa misma tabla: no pueden apuntar a cuentas distintas.
--
-- Qué borra: SOLO las filas de ESE usuario y SOLO del tipo 'servicio' de aceptaciones_politica (no toca otros
-- tipos, ni otras cuentas, ni los documentos). No muestra identificadores de personas: solo conteos.
-- Si el correo no existe o no es único, la transacción se deshace y no se borra nada.
--
-- CÓMO SE USA (dos pasadas, seguras):
--   1) Córrelo tal cual: termina con ROLLBACK (ensayo). El resultado muestra cuántas aceptaciones tiene la
--      cuenta por versión (antes) y cuántas quedarían (después, debe ser 0), y NO cambia nada.
--   2) Si el ensayo es el de TU cuenta de prueba, cambia la última línea `rollback;` por `commit;` y córrelo
--      de nuevo: ahora sí borra.

begin;

-- La cuenta, resuelta una sola vez por su correo.
create temp table cuenta_de_prueba on commit drop as
select u.id as user_id
from public.clientes c join auth.users u on u.id = c.user_id
where u.email = 'cuenta-de-prueba@ejemplo.com';   -- ← ÚNICO LUGAR donde se cambia el correo

-- Debe haber exactamente una cuenta.
do $$
begin
  if (select count(*) from cuenta_de_prueba) <> 1 then
    raise exception 'La cuenta de prueba no existe o el correo no es único: no se borra nada';
  end if;
end $$;

-- Vista previa: las aceptaciones de tipo «servicio» de la cuenta, por versión (antes de borrar).
create temp table antes on commit drop as
select a.version, count(*)::int as aceptaciones, min(a.aceptado_at) as primera, max(a.aceptado_at) as ultima
from public.aceptaciones_politica a
join cuenta_de_prueba c on c.user_id = a.user_id
where a.tipo = 'servicio'
group by a.version;

-- Borrado: solo ese usuario y solo el tipo 'servicio'.
delete from public.aceptaciones_politica a
using cuenta_de_prueba c
where a.user_id = c.user_id
  and a.tipo = 'servicio';

-- Resultado (un solo JSON): lo que había y lo que queda (debe ser 0).
select jsonb_build_object(
  'cuentas_resueltas', (select count(*) from cuenta_de_prueba),
  'aceptaciones_servicio_antes', (select coalesce(jsonb_agg(to_jsonb(x) order by x.version), '[]'::jsonb) from antes x),
  'aceptaciones_servicio_despues', (
    select count(*)
    from public.aceptaciones_politica a
    join cuenta_de_prueba c on c.user_id = a.user_id
    where a.tipo = 'servicio'
  )
) as resultado;

rollback;   -- ← ENSAYO (no cambia nada). Para borrar de verdad, cambia esta línea por: commit;
