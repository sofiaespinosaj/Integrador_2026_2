import type { FC } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, AlertTriangle, ExternalLink } from 'lucide-react';
import type { AlertaDto } from '../../api/tipos';

export const AlertaCard: FC<{ alerta: AlertaDto }> = ({ alerta }) => {
  const getDestinoConfig = () => {
    switch (alerta.destino) {
      case 'detalle_servicio':
        return {
          texto: 'Ver Detalle del Servicio',
          url: `/servicios/${alerta.servicioId}`,
          disponible: true,
        };
      case 'HU27_verificacion_conductor':
        return {
          texto: 'Revisar Conductor',
          url: `/conductores`,
          disponible: true,
        };
      case 'HU31_fallo_rostro':
        return {
          texto: 'Supervisar Conductor',
          url: `/conductores`,
          disponible: true,
        };
      case 'HU30_pqrs':
        return {
          texto: 'Atención al Cliente',
          url: '#',
          disponible: false,
        };
      case 'HU42_devoluciones':
        return {
          texto: 'Gestionar Devolución',
          url: '/devoluciones',
          disponible: true,
        };
    }
  };

  const destino = getDestinoConfig();
  const IconoAlerta = alerta.severidad === 'alta' ? AlertCircle : AlertTriangle;

  return (
    <div className={`alert-card severidad-${alerta.severidad}`}>
      <div style={{ display: 'flex', alignItems: 'center', color: alerta.severidad === 'alta' ? 'var(--danger)' : 'var(--warning)' }}>
        <IconoAlerta size={22} strokeWidth={2.2} />
      </div>

      <div style={{ flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <span className={`badge badge-${alerta.severidad === 'alta' ? 'danger' : 'warning'}`}>
            {alerta.tipo.replaceAll('_', ' ').toUpperCase()}
          </span>
          {alerta.detectadaAt && (
            <span style={{ fontSize: '11px', color: 'var(--text-sub)' }}>
              {new Date(alerta.detectadaAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>

        <p style={{ fontSize: '14px', color: 'var(--text-main)', fontWeight: 500 }}>
          {alerta.motivo}
        </p>

        <div style={{ marginTop: '10px' }}>
          {destino.disponible ? (
            <Link
              to={destino.url}
              className="btn btn-secondary"
              style={{ fontSize: '12px', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <span>{destino.texto}</span>
              <ExternalLink size={13} />
            </Link>
          ) : (
            <span
              className="btn btn-secondary btn-disabled"
              style={{ fontSize: '12px', padding: '6px 12px' }}
              title="Módulo de atención de PQRS próximamente disponible."
            >
              {destino.texto} (Próximamente)
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
