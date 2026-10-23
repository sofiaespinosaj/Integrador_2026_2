import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { RequireAdmin } from './RequireAdmin';
import * as useAuthModule from './useAuth';

vi.mock('./useAuth', () => ({
  useAuth: vi.fn(),
}));

describe('RequireAdmin Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('muestra estado de carga mientras se verifican credenciales', () => {
    vi.spyOn(useAuthModule, 'useAuth').mockReturnValue({
      user: null,
      isAdmin: false,
      loading: true,
      error: null,
      login: vi.fn(),
      logout: vi.fn(),
    });

    render(
      <MemoryRouter>
        <RequireAdmin>
          <div>Contenido Protegido</div>
        </RequireAdmin>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Verificando credenciales de administrador/i)).toBeInTheDocument();
    expect(screen.queryByText('Contenido Protegido')).not.toBeInTheDocument();
  });

  it('redirige a /login si no hay usuario autenticado', () => {
    vi.spyOn(useAuthModule, 'useAuth').mockReturnValue({
      user: null,
      isAdmin: false,
      loading: false,
      error: null,
      login: vi.fn(),
      logout: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <Routes>
          <Route
            path="/admin/dashboard"
            element={
              <RequireAdmin>
                <div>Contenido Protegido</div>
              </RequireAdmin>
            }
          />
          <Route path="/login" element={<div>Página de Login</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Página de Login')).toBeInTheDocument();
    expect(screen.queryByText('Contenido Protegido')).not.toBeInTheDocument();
  });

  it('muestra pantalla de Acceso Denegado (403) si el usuario no es admin', () => {
    vi.spyOn(useAuthModule, 'useAuth').mockReturnValue({
      user: { id: 'user-123', email: 'test@usuario.com' } as any,
      isAdmin: false,
      loading: false,
      error: 'Tu cuenta autenticada no pertenece a la tabla de administradores.',
      login: vi.fn(),
      logout: vi.fn(),
    });

    render(
      <MemoryRouter>
        <RequireAdmin>
          <div>Contenido Protegido</div>
        </RequireAdmin>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Acceso Denegado \(403\)/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Tu cuenta autenticada no pertenece a la tabla de administradores/i),
    ).toBeInTheDocument();
    expect(screen.queryByText('Contenido Protegido')).not.toBeInTheDocument();
  });

  it('renderiza los hijos protegidos cuando el usuario es administrador', () => {
    vi.spyOn(useAuthModule, 'useAuth').mockReturnValue({
      user: { id: 'admin-123', email: 'admin@lavaya.co' } as any,
      isAdmin: true,
      loading: false,
      error: null,
      login: vi.fn(),
      logout: vi.fn(),
    });

    render(
      <MemoryRouter>
        <RequireAdmin>
          <div>Contenido Protegido del Dashboard</div>
        </RequireAdmin>
      </MemoryRouter>,
    );

    expect(screen.getByText('Contenido Protegido del Dashboard')).toBeInTheDocument();
  });
});
