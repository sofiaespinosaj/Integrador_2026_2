import type { FC, ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';

export const RequireAdmin: FC<{ children: ReactNode }> = ({ children }) => {
  const { user, isAdmin, loading, error } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-main)', color: 'var(--text-main)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
          <div style={{ width: '40px', height: '40px', border: '3px solid var(--primary)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
          <p style={{ fontSize: '14px', color: 'var(--text-sub)' }}>Verificando credenciales de administrador...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!isAdmin) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-main)', padding: '20px' }}>
        <div className="card" style={{ maxWidth: '440px', width: '100%', textAlign: 'center', padding: '32px', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <div style={{ fontSize: '36px', marginBottom: '12px' }}>🚫</div>
          <h2 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '8px' }}>Acceso Denegado (403)</h2>
          <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginBottom: '24px' }}>
            {error || 'Tu cuenta autenticada no pertenece a la tabla de administradores.'}
          </p>
          <a
            href="/login"
            onClick={(e) => {
              e.preventDefault();
              window.location.href = '/login';
            }}
            className="btn btn-secondary"
          >
            Volver al Inicio de Sesión
          </a>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
