-- HU09 · M3 · REVERSA (NO EJECUTADA). Devuelve proteger_campos_servicio a la definición EXACTA de la consulta 1
-- (2026-10-07). El md5 del cuerpo debe volver a ser d9bb23c507dbe5e5783f2630c928eec1 (M3-verificar lo muestra).
-- Quita también el trigger y la función de alta que añadió la migración 3.
begin;

drop trigger if exists servicios_proteger_alta on public.servicios;
drop function if exists public.proteger_alta_servicio();

CREATE OR REPLACE FUNCTION public.proteger_campos_servicio()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if es_usuario_app() and not es_admin() then
    if new.precio        is distinct from old.precio
    or new.cliente_id    is distinct from old.cliente_id
    or new.vehiculo_id   is distinct from old.vehiculo_id
    or new.tipo_lavado_id is distinct from old.tipo_lavado_id
    or new.cobro_desplazamiento is distinct from old.cobro_desplazamiento
    or new.estado = 'cancelado' then
      raise exception 'Cambio no permitido (para cancelar usa cancelar_servicio)';
    end if;
  end if;
  return new;
end $function$;

commit;
