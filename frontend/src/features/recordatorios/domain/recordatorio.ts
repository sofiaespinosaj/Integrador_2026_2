export interface RecordatorioItem {
  id: string;
  clienteId: string;
  userId: string;
  ultimoServicioId?: string | null;
  diasPromedio: number;
  diasDesdeUltimoLavado: number;
  climaDescripcion: string;
  titulo: string;
  mensaje: string;
  ruta: string;
  leida: boolean;
  enviadoEmail?: boolean;
  createdAt: string;
}

export function parsearRecordatorio(raw: unknown): RecordatorioItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string') return null;

  return {
    id: obj.id,
    clienteId: String(obj.cliente_id ?? obj.clienteId ?? ''),
    userId: String(obj.user_id ?? obj.userId ?? ''),
    ultimoServicioId: obj.ultimo_servicio_id ? String(obj.ultimo_servicio_id) : null,
    diasPromedio: Number(obj.dias_promedio ?? obj.diasPromedio ?? 0),
    diasDesdeUltimoLavado: Number(obj.dias_desde_ultimo_lavado ?? obj.diasDesdeUltimoLavado ?? 0),
    climaDescripcion: String(obj.clima_descripcion ?? obj.climaDescripcion ?? ''),
    titulo: String(obj.titulo ?? 'Recordatorio de lavado'),
    mensaje: String(obj.mensaje ?? ''),
    ruta: String(obj.ruta ?? '/reservar-lavado'),
    leida: Boolean(obj.leida),
    enviadoEmail: Boolean(obj.enviado_email ?? obj.enviadoEmail),
    createdAt: String(obj.created_at ?? obj.createdAt ?? new Date().toISOString()),
  };
}

