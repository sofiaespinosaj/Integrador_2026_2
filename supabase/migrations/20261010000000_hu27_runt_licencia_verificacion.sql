-- ============================================================
-- HU27 — Verificación Automática de Licencias de Conducción en RUNT
--
-- Qué hace:
--   1. Añade campos de trazabilidad y auditoría RUNT en public.licencias_conduccion:
--      - runt_verificado: flag booleano de consulta procesada.
--      - runt_resultado: 'aprobado', 'con_hallazgos', 'error_consulta'.
--      - runt_consultado_at: marca de tiempo de la última consulta al RUNT.
--      - runt_detalle: resumen estructurado o motivo de hallazgo.
--      - runt_evidencia_url: captura de pantalla completa como evidencia oficial.
--   2. Añade índices de búsqueda por runt_resultado y runt_verificado.
-- ============================================================

begin;

alter table public.licencias_conduccion
  add column if not exists runt_verificado boolean default false,
  add column if not exists runt_resultado varchar(30),
  add column if not exists runt_consultado_at timestamptz,
  add column if not exists runt_detalle text;

alter table public.licencias_conduccion
  drop column if exists runt_evidencia_url;

-- Índice para consultas y filtros del administrador
create index if not exists idx_licencias_runt_resultado 
  on public.licencias_conduccion (runt_resultado);

create index if not exists idx_licencias_runt_verificado 
  on public.licencias_conduccion (runt_verificado);

commit;
