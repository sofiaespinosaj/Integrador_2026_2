import type { FC } from 'react';
import type { TrazabilidadAdminRespuesta } from '../../api/tipos';
import { EstadoBadge } from '../ui/Badge';

export const LineaTiempo: FC<{ trazabilidad: TrazabilidadAdminRespuesta }> = ({ trazabilidad }) => {
  return (
    <div className="timeline">
      {trazabilidad.eventos.map((ev, idx) => {
        const fecha = new Date(ev.fechaHora);
        return (
          <div key={idx} className="timeline-item">
            <div className="timeline-dot completed" />
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
              <EstadoBadge estado={ev.estado} />
              <span style={{ fontSize: '12px', color: 'var(--text-sub)' }}>
                {fecha.toLocaleDateString()} {fecha.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>

            {ev.actor && (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                <span style={{ fontWeight: 600 }}>Actor:</span> {ev.actor.rol || 'Sistema'} (
                <code style={{ fontSize: '11px' }}>{ev.actor.id ? `...${ev.actor.id.slice(-6)}` : 'N/A'}</code>)
              </div>
            )}

            {ev.motivo && (
              <div style={{ fontSize: '13px', background: 'rgba(255, 255, 255, 0.03)', padding: '6px 10px', borderRadius: '6px', marginTop: '6px', borderLeft: '2px solid var(--primary)' }}>
                <span style={{ fontWeight: 600, color: 'var(--text-sub)', fontSize: '11px', display: 'block' }}>MOTIVO REGISTRADO:</span>
                {ev.motivo}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
