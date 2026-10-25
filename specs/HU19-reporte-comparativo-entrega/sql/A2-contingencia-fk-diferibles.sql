-- ============================================================
-- HU19 · MIGRACIÓN A2 (CONTINGENCIA, solo si la clave E30 de la prueba ejecutable falla con 23503)   (CONTINGENCIA NO USADA: no se ejecutó ni hace falta; por eso vive aquí y no en supabase/migrations)
--
-- Por qué existe: las dos FK de HU19 hacia filas de HU15 (reportes_comparativos.reporte_inicial_id y comparativo_diferencias.hallazgo_inicial_id) son NO ACTION.
-- Una FK NO ACTION no diferible se comprueba al final de la sentencia que borra la fila referenciada, y en una cascada cada nivel es su propia sentencia:
-- si la cascada llega a reportes_estado_inicial / reporte_hallazgos ANTES que a reportes_comparativos / comparativo_diferencias (el orden depende de los
-- OID de los triggers de integridad referencial y no está definido), la comprobación ve filas que se borrarán un instante después y falla (23503).
-- Qué hace: vuelve esas dos FK DIFERIBLES e INICIALMENTE DIFERIDAS: se comprueban al CONFIRMAR la transacción, cuando la cascada ya terminó. Sigue siendo
-- «sin acción de borrado» (nunca genera un UPDATE sobre filas posiblemente terminales). Solo se pierde que borrar suelto un reporte inicial referenciado falla al confirmar
-- y no al instante (esos borrados ya los impide H1502 de HU15).
-- Qué NO toca: datos, otras restricciones, funciones ni triggers.
-- Guardia: se detiene si falta la migración A o si las FK no tienen los nombres esperados. Se puede repetir.
-- Verificación: sql/A2-verificar.sql · Reversa: sql/A2-reversa.sql
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.reportes_comparativos') is null or to_regclass('public.comparativo_diferencias') is null then
    raise exception 'Ejecuta primero la migración A';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reportes_comparativos_reporte_inicial_id_fkey' and conrelid = 'public.reportes_comparativos'::regclass)
     or not exists (select 1 from pg_constraint where conname = 'comparativo_diferencias_hallazgo_inicial_id_fkey' and conrelid = 'public.comparativo_diferencias'::regclass) then
    raise exception 'Las FK hacia HU15 no tienen los nombres esperados: revisa con A-verificar.sql antes de continuar';
  end if;
end $$;

alter table public.reportes_comparativos alter constraint reportes_comparativos_reporte_inicial_id_fkey deferrable initially deferred;
alter table public.comparativo_diferencias alter constraint comparativo_diferencias_hallazgo_inicial_id_fkey deferrable initially deferred;

commit;
