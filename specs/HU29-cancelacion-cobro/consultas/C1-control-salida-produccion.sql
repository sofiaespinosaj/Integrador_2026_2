-- HU29 · C1 · CONTROL DE SALIDA A PRODUCCIÓN (solo lectura). Un único JSON, sin datos personales.
-- Se ejecuta ANTES de salir a producción (y se pega en revision-final.md). La HU29 NO se puede dar por cerrada si
-- salida_lista = false. Requiere las migraciones 1 y 2 ejecutadas.
--   tarifa_definida            parametros_cancelacion.tarifa_desplazamiento NOT NULL (la define Credilondon)
--   umbral_confirmado          el umbral coincide con el que Credilondon confirmó (se compara a mano: aquí solo se muestra)
--   cobros_sin_monto           servicios con cobro_desplazamiento = true y monto_cobro_desplazamiento NULL: un cobro sin monto
--                              no es cobrable después (deben ser 0, o tener una decisión explícita de Credilondon)
--   pagos_de_cancelacion       filas de pagos con concepto tarifa_desplazamiento (la HU29 NO las crea; las crea la HU21)
--   rpc_vieja_cerrada          cancelar_servicio(uuid) sin EXECUTE para authenticated (migración 3)
select jsonb_build_object(
  'salida_lista', (select tarifa_desplazamiento is not null from public.parametros_cancelacion)
                  and (select count(*) = 0 from public.servicios where cobro_desplazamiento and monto_cobro_desplazamiento is null)
                  and not has_function_privilege('authenticated', 'public.cancelar_servicio(uuid)', 'EXECUTE'),
  'tarifa_definida',        (select tarifa_desplazamiento is not null from public.parametros_cancelacion),
  'umbral_minutos',         (select umbral_minutos from public.parametros_cancelacion),
  'cobros_sin_monto',       (select count(*) from public.servicios where cobro_desplazamiento and monto_cobro_desplazamiento is null),
  'cobros_con_monto',       (select count(*) from public.servicios where cobro_desplazamiento and monto_cobro_desplazamiento is not null),
  'cancelados_sin_cobro',   (select count(*) from public.servicios where estado = 'cancelado' and not cobro_desplazamiento),
  'pagos_de_cancelacion',   (select count(*) from public.pagos where concepto = 'tarifa_desplazamiento'),
  'rpc_vieja_cerrada',      not has_function_privilege('authenticated', 'public.cancelar_servicio(uuid)', 'EXECUTE'),
  'version_politica_servicio_activa', (select max(version) from public.documentos_legales where tipo = 'servicio' and activo)
) as control_salida_hu29;
