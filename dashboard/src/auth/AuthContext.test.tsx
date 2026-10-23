import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from './AuthContext';
import { useAuth } from './useAuth';
import { supabase } from '../lib/supabase';
import { adminApi } from '../api/admin.api';

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
  },
}));

vi.mock('../api/admin.api', () => ({
  adminApi: {
    verificarSesion: vi.fn(),
  },
}));

const TestConsumer = () => {
  const { user, isAdmin, loading, error } = useAuth();
  if (loading) return <div>Cargando...</div>;
  return (
    <div>
      <div>Usuario: {user ? user.email : 'anonimo'}</div>
      <div>EsAdmin: {isAdmin ? 'si' : 'no'}</div>
      {error && <div>Error: {error}</div>}
    </div>
  );
};

describe('AuthContext / AuthProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('inicializa sin usuario cuando getSession devuelve null', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValueOnce({
      data: { session: null },
      error: null,
    } as any);

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByText('Cargando...')).not.toBeInTheDocument();
    });

    expect(screen.getByText('Usuario: anonimo')).toBeInTheDocument();
    expect(screen.getByText('EsAdmin: no')).toBeInTheDocument();
  });

  it('marca como admin cuando el usuario existe y adminApi confirma privilegios', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValueOnce({
      data: {
        session: {
          user: { id: 'admin-1', email: 'admin@lavaya.co' },
        },
      },
      error: null,
    } as any);

    vi.mocked(adminApi.verificarSesion).mockResolvedValueOnce({
      id: 'admin-1',
      email: 'admin@lavaya.co',
      administrador: true,
    });

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByText('Cargando...')).not.toBeInTheDocument();
    });

    expect(screen.getByText('Usuario: admin@lavaya.co')).toBeInTheDocument();
    expect(screen.getByText('EsAdmin: si')).toBeInTheDocument();
  });

  it('captura el error cuando el usuario no pertenece a administradores', async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValueOnce({
      data: {
        session: {
          user: { id: 'user-1', email: 'user@lavaya.co' },
        },
      },
      error: null,
    } as any);

    vi.mocked(adminApi.verificarSesion).mockRejectedValueOnce(
      new Error('Acceso restringido: no perteneces a la tabla de administradores.'),
    );

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByText('Cargando...')).not.toBeInTheDocument();
    });

    expect(screen.getByText('Usuario: user@lavaya.co')).toBeInTheDocument();
    expect(screen.getByText('EsAdmin: no')).toBeInTheDocument();
    expect(
      screen.getByText(/Acceso restringido: no perteneces a la tabla de administradores/i),
    ).toBeInTheDocument();
  });
});
