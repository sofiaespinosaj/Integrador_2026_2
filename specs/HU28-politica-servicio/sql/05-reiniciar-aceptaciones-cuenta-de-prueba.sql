-- HU28 · 05 · OPCIONAL: reiniciar las aceptaciones de la política de servicio de UNA CUENTA DE PRUEBA.
--
-- ⚠⚠ SOLO PARA CUENTAS DE PRUEBA. NUNCA con una persona real: borra la evidencia de que aceptó la política.
-- ⚠ PUERTA DE APROBACIÓN: escribe en la BASE COMPARTIDA. Lo ejecuta Sofía en el SQL Editor; Claude no lo ejecuta.
--
-- Para qué sirve: dejar a una cuenta de prueba en el estado «nunca aceptó» y repetir el escenario A de T20
-- (o la primera prueba de T18) con la misma cuenta, sin crear otra.
--
-- ES UNA SOLA SENTENCIA (con CTE), así el SQL Editor muestra su resultado: un único JSON.
-- LOS DOS VALORES SE CAMBIAN EN UN SOLO SITIO: la primera línea `param`
--   · el correo de la cuenta de prueba, y
--   · `borrar`: `false` = ENSAYO (no cambia nada); `true` = BORRA de verdad.
-- Con `borrar = false` el resultado muestra cuántas aceptaciones tiene la cuenta, por versión (antes), y 0 borradas.
-- Pasos: 1) córrelo con `false`; 2) si es la cuenta de prueba correcta, cambia `false` por `true` y córrelo de nuevo.
--
-- Qué borra: SOLO las filas de ESE usuario y SOLO del tipo 'servicio' de aceptaciones_politica, y solo si el correo
-- resuelve a EXACTAMENTE una cuenta (clientes c join auth.users u on u.id = c.user_id). No toca otros tipos, ni otras
-- cuentas, ni los documentos. No muestra identificadores de personas: solo conteos por versión.
-- Todas las partes de la sentencia ven la misma foto de la base, así que «antes» es lo que había antes de borrar.

with
param as (
  select 'cuenta-de-prueba@ejemplo.com'::text as correo,   -- ← cambia el correo AQUÍ (único lugar)
         false as borrar                                    -- ← false = ensayo · true = borrar de verdad
),
cuenta as (
  select u.id as user_id
  from param p
  join auth.users u on lower(u.email) = lower(p.correo)
  join public.clientes c on c.user_id = u.id
),
verificacion as (
  select count(*)::int as cuentas from cuenta
),
antes as (
  select a.version, count(*)::int as aceptaciones, min(a.aceptado_at) as primera, max(a.aceptado_at) as ultima
  from public.aceptaciones_politica a
  join cuenta c on c.user_id = a.user_id
  where a.tipo = 'servicio'
  group by a.version
),
borradas as (
  delete from public.aceptaciones_politica a
  using cuenta c, param p, verificacion v
  where a.user_id = c.user_id
    and a.tipo = 'servicio'
    and p.borrar
    and v.cuentas = 1
  returning a.version
)
select jsonb_build_object(
  'modo', case when (select borrar from param) then 'borrado' else 'ensayo' end,
  'cuentas_resueltas', (select cuentas from verificacion),
  'aceptaciones_servicio_antes', coalesce((select jsonb_agg(to_jsonb(x) order by x.version) from antes x), '[]'::jsonb),
  'borradas', (select count(*)::int from borradas),
  'aviso', case when (select cuentas from verificacion) <> 1
                then 'La cuenta no existe o el correo no es único: no se borró nada'
           end
) as resultado;
