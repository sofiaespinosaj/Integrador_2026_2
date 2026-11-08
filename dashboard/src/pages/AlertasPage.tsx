import { useState, useEffect, type FC } from 'react';
import { adminApi } from '../api/admin.api';
import type { AlertaDto, TipoAlerta } from '../api/tipos';
import { AlertaCard } from '../components/ui/AlertaCard';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

export const AlertasPage: FC = () => {
  const [alertas, setAlertas] = useState<AlertaDto[]>([]);
  const [tipo, setTipo] = useState<TipoAlerta | ''>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    adminApi
      .getAlertas(tipo || undefined)
      .then((res) => {
        if (!ignore) {
          setAlertas(res.items);
          setLoading(false);
          setError(null);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setError(err.message || 'Error al obtener alertas.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [tipo]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px' }}>
            Centro de Alertas & Supervisión Operativa
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '2px' }}>
            Casos con baja confianza de IA, discrepancias de clientes o fallos de validación
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <select
            className="input-field"
            style={{ width: 'auto', padding: '8px 14px', fontSize: '13px' }}
            value={tipo}
            onChange={(e) => {
              setLoading(true);
              setTipo(e.target.value as TipoAlerta | '');
            }}
          >
            <option value="">Todas las alertas</option>
            <option value="solicitud_devolucion">Solicitudes de Devolución (HU42/HU41)</option>
            <option value="reporte_escalado">Reportes Escalados (Discrepancia)</option>
            <option value="ia_baja_confianza">Baja Confianza IA (Daños)</option>
            <option value="rostro_fallido">Fallos de Reconocimiento Facial</option>
            <option value="conductor_pendiente">Conductores Pendientes</option>
          </select>
        </div>
      </div>

      {error && (
        <div style={{ padding: '14px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#f87171', borderRadius: '12px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
          Cargando alertas del sistema...
        </div>
      ) : alertas.length === 0 ? (
        <div className="card" style={{ padding: '36px', textAlign: 'center', color: 'var(--text-sub)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
          <CheckCircle2 size={32} color="#10b981" />
          <p>No hay alertas operacionales activas bajo este filtro.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {alertas.map((a, idx) => (
            <AlertaCard key={idx} alerta={a} />
          ))}
        </div>
      )}
    </div>
  );
};
