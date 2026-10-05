-- HU28 · 05 · OPCIONAL: reiniciar las aceptaciones de la política de servicio de UNA CUENTA DE PRUEBA.
--
-- ⚠⚠ SOLO PARA CUENTAS DE PRUEBA. NUNCA con una persona real: borra la evidencia de que aceptó la política.
-- ⚠ PUERTA DE APROBACIÓN: escribe en la BASE COMPARTIDA. Lo ejecuta Sofía en el SQL Editor; Claude no lo ejecuta.
--
-- Para qué sirve: dejar a una cuenta de prueba en el estado «nunca aceptó» y repetir el escenario A de T20
-- (o la primera prueba de T18) con la misma cuenta, sin crear otra.
--
-- Qué hace: borra de aceptaciones_politica SOLO las filas de ESE usuario y SOLO del tipo 'servicio' (no toca
-- otros tipos, ni otras cuentas, ni los documentos). La cuenta se resuelve por su correo con la misma
-- subconsulta en la vista previa, en la precondición, en el DELETE y en el conteo final:
--   clientes c join auth.users u on u.id = c.user_id where u.email = '<correo>'
-- Reemplaza el correo en las CUATRO apariciones (buscar y reemplazar: cuenta-de-prueba@ejemplo.com).
-- No muestra identificadores de personas: solo conteos por versión.
-- Si el correo no existe o no es único, la transacción se deshace y no se borra nada.

-- 1) Vista previa (solo lectura): cuántas aceptaciones de tipo «servicio» tiene la cuenta, por versión.
select a.version, count(*) as aceptaciones, min(a.aceptado_at) as primera, max(a.aceptado_at) as ultima
from public.aceptaciones_politica a
where a.tipo = 'servicio'
  and a.user_id = (
    select u.id
    from public.clientes c join auth.users u on u.id = c.user_id
    where u.email = 'cuenta-de-prueba@ejemplo.com'
  )
group by a.version
order by a.version;

-- 2) Solo si la vista previa es la de TU cuenta de prueba:
begin;

do $$
begin
  if (
    select count(*)
    from public.clientes c join auth.users u on u.id = c.user_id
    where u.email = 'cuenta-de-prueba@ejemplo.com'
  ) <> 1 then
    raise exception 'La cuenta de prueba no existe o el correo no es único: no se borra nada';
  end if;
end $$;

delete from public.aceptaciones_politica a
where a.tipo = 'servicio'
  and a.user_id = (
    select u.id
    from public.clientes c join auth.users u on u.id = c.user_id
    where u.email = 'cuenta-de-prueba@ejemplo.com'
  );

-- Conteo final: debe ser 0.
select count(*) as aceptaciones_servicio_restantes
from public.aceptaciones_politica a
where a.tipo = 'servicio'
  and a.user_id = (
    select u.id
    from public.clientes c join auth.users u on u.id = c.user_id
    where u.email = 'cuenta-de-prueba@ejemplo.com'
  );

commit;
