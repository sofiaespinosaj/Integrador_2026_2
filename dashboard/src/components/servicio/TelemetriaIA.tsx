import type { FC } from 'react';
import type { TelemetriaServicioDto } from '../../api/tipos';
import { ConfianzaBadge } from '../ui/Badge';
import { FileText, ScanFace, Camera, Scale } from 'lucide-react';

export const TelemetriaIA: FC<{ telemetria: TelemetriaServicioDto }> = ({ telemetria }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* 1. OCR de Documentos */}
      <div className="card" style={{ padding: '18px 20px' }}>
        <h3 className="card-title" style={{ fontSize: '15px', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileText size={16} />
          <span>Telemetría OCR de Documentos</span>
          <span className="badge badge-neutral" style={{ marginLeft: 'auto' }}>No disponible en esta versión</span>
        </h3>
        <p style={{ fontSize: '13px', color: 'var(--text-sub)' }}>
          El nivel de confianza del OCR de documentos de identidad y licencia no se persiste en base de datos. Se integrará en una fase posterior.
        </p>
      </div>

      {/* 2. Reconocimiento Facial */}
      <div className="card" style={{ padding: '18px 20px' }}>
        <h3 className="card-title" style={{ fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ScanFace size={16} />
          <span>Reconocimiento Facial & Prueba de Vida</span>
          {telemetria.rostro.some((r) => r.alerta) && (
            <span className="badge badge-danger" style={{ marginLeft: 'auto' }}>Alerta de Biometría</span>
          )}
        </h3>

        {telemetria.rostro.length === 0 ? (
          <p style={{ fontSize: '13px', color: 'var(--text-sub)' }}>
            No se han registrado eventos biométricos asociados a este servicio.
          </p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
            {telemetria.rostro.map((v) => (
              <div
                key={v.id}
                style={{
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: `1px solid ${v.alerta ? 'rgba(239, 68, 68, 0.4)' : 'var(--border-color)'}`,
                  borderRadius: '12px',
                  padding: '14px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <strong style={{ fontSize: '13px', textTransform: 'capitalize' }}>{v.persona}</strong>
                  <span className={`badge badge-${v.resultado === 'aprobado' ? 'success' : 'danger'}`}>
                    {v.resultado || 'Pendiente'}
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div>Intento: <strong>{v.intento ?? '1'}</strong></div>
                  <div>Prueba de Vida: <strong>{v.pruebaVida ? 'Superada (Liveness OK)' : 'No superada / N/A'}</strong></div>
                  <div>
                    Puntaje Coincidencia:{' '}
                    <strong>{v.coincidencia !== null ? `${v.coincidencia}%` : 'N/A'}</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Detección de Daños por IA */}
      <div className="card" style={{ padding: '18px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div>
            <h3 className="card-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Camera size={16} />
              <span>Detección de Daños de IA (Inspección Inicial)</span>
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-sub)' }}>
              Modelo: {telemetria.danos.modelo || 'Visión por Computadora'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            {telemetria.danos.alerta && (
              <span className="badge badge-danger">Baja Confianza</span>
            )}
            <ConfianzaBadge banda={telemetria.danos.banda} valor={telemetria.danos.confianzaMinima} />
          </div>
        </div>

        {telemetria.danos.hallazgos.length === 0 ? (
          <p style={{ fontSize: '13px', color: 'var(--text-sub)' }}>
            No se detectaron hallazgos o el reporte fue generado de forma manual.
          </p>
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tipo de Daño</th>
                  <th>Origen</th>
                  <th>Nivel Confianza (IA)</th>
                  <th>Estado Hallazgo</th>
                  <th>Discrepancia</th>
                </tr>
              </thead>
              <tbody>
                {telemetria.danos.hallazgos.map((h) => (
                  <tr key={h.id}>
                    <td style={{ fontWeight: 600, textTransform: 'capitalize' }}>{h.tipo.replace('_', ' ')}</td>
                    <td>
                      <span className="badge badge-neutral" style={{ textTransform: 'uppercase' }}>
                        {h.origen}
                      </span>
                    </td>
                    <td>
                      <ConfianzaBadge banda={h.banda} valor={h.confianza} />
                    </td>
                    <td>
                      <span className="badge badge-info">{h.estado}</span>
                    </td>
                    <td>
                      {h.noCoincide ? (
                        <span className="badge badge-danger">Cliente no coincide</span>
                      ) : (
                        <span className="badge badge-success">Coincide</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Reporte Comparativo & Discrepancias */}
      <div className="card" style={{ padding: '18px 20px' }}>
        <h3 className="card-title" style={{ fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Scale size={16} />
          <span>Reporte Comparativo y Resolución</span>
          {telemetria.comparativo.alerta && (
            <span className="badge badge-danger" style={{ marginLeft: 'auto' }}>Discrepancia Detectada</span>
          )}
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', fontSize: '13px' }}>
          <div>
            <span style={{ color: 'var(--text-sub)', display: 'block', marginBottom: '2px' }}>Estado Reporte:</span>
            <strong>{telemetria.comparativo.estadoReporte || 'N/A'}</strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-sub)', display: 'block', marginBottom: '2px' }}>Rondas de Rechazo:</span>
            <strong>{telemetria.comparativo.ronda} rechazos del cliente</strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-sub)', display: 'block', marginBottom: '2px' }}>Hallazgos Objetados:</span>
            <strong>{telemetria.comparativo.hallazgosNoCoinciden} objeciones</strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-sub)', display: 'block', marginBottom: '2px' }}>Escalamiento:</span>
            <strong>{telemetria.comparativo.escaladoAt ? 'Escalado al Administrador' : 'No escalado'}</strong>
          </div>
        </div>

        {telemetria.comparativo.comentarioCliente && (
          <div style={{ marginTop: '16px', padding: '12px', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '8px', borderLeft: '3px solid var(--warning)' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase' }}>
              Comentario del Cliente en la Discrepancia:
            </span>
            <p style={{ fontSize: '13px', marginTop: '4px', color: 'var(--text-main)' }}>
              "{telemetria.comparativo.comentarioCliente}"
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
