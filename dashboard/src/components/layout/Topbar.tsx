import type { FC } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { ShieldCheck, LogOut } from 'lucide-react';

export const Topbar: FC = () => {
  const { user, logout } = useAuth();

  return (
    <header className="topbar">
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <span className="badge badge-info" style={{ textTransform: 'uppercase', letterSpacing: '0.5px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <ShieldCheck size={13} />
          <span>Administrador</span>
        </span>
        <span style={{ fontSize: '13px', color: 'var(--text-sub)' }}>
          Supervisión y Telemetría Operacional
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div style={{ textAlign: 'right' }}>
          <p style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
            {user?.email || 'Administrador'}
          </p>
          <span style={{ fontSize: '11px', color: 'var(--text-sub)' }}>
            ID: {user?.id ? `...${user.id.slice(-6)}` : ''}
          </span>
        </div>

        <button
          onClick={() => logout()}
          className="btn btn-secondary"
          style={{ padding: '8px 14px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          title="Cerrar sesión segura"
        >
          <LogOut size={14} />
          <span>Cerrar Sesión</span>
        </button>
      </div>
    </header>
  );
};
