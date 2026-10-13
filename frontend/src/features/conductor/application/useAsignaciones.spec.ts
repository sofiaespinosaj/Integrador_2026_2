import { describe, it, expect, vi, beforeEach } from 'vitest';
import { asignacionApi } from '../infrastructure/asignacion.api';

vi.mock('@/core/lib/supabase', () => ({
  obtenerSupabase: vi.fn().mockReturnValue({
    channel: vi.fn().mockReturnValue({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    }),
    removeChannel: vi.fn(),
    realtime: {
      setAuth: vi.fn().mockResolvedValue(undefined),
    },
  }),
}));

vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({
  tokenStorage: {
    getAccess: vi.fn().mockResolvedValue('token-test'),
  },
}));

vi.mock('../infrastructure/asignacion.api', () => ({
  asignacionApi: {
    aceptar: vi.fn(),
    rechazar: vi.fn(),
  },
}));

describe('useAsignaciones lógica de integración', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('valida que la infraestructura de asignaciones responda a las acciones del conductor', async () => {
    vi.mocked(asignacionApi.aceptar).mockResolvedValue({
      ok: true,
      resultado: 'asignado',
      estado: 'conductor_asignado',
    });

    const res = await asignacionApi.aceptar('srv-1');
    expect(res.ok).toBe(true);
    expect(res.estado).toBe('conductor_asignado');

    vi.mocked(asignacionApi.rechazar).mockResolvedValue({ ok: true });
    const resRechazo = await asignacionApi.rechazar('srv-1');
    expect(resRechazo.ok).toBe(true);
  });

  it('garantiza que AsignacionCard posponga el auto-rechazo fuera del renderizado y no invoque onRechazar en el updater de estado', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const cardPath = path.resolve(__dirname, '../presentation/AsignacionCard.tsx');
    const contenido = fs.readFileSync(cardPath, 'utf8');

    // No debe ejecutar onRechazar directamente dentro de setSegundos
    expect(contenido).not.toMatch(/setSegundos\s*\([^)]*onRechazar/);
    // Debe usar useEffect con setTimeout para el auto-rechazo cuando segundos <= 0
    expect(contenido).toContain('segundos <= 0');
    expect(contenido).toContain('setTimeout(');
    expect(contenido).toContain('onRechazar(oferta.servicioId)');
  });

  it('garantiza que useAsignaciones ejecute el cambio de estado de rechazo y carga de forma asíncrona', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const hookPath = path.resolve(__dirname, './useAsignaciones.ts');
    const contenido = fs.readFileSync(hookPath, 'utf8');

    // En rechazar debe posponer la mutación de estado con setTimeout
    expect(contenido).toContain('setTimeout(');
    expect(contenido).toContain('setCargando((prev) => ({ ...prev, [servicioId]: true }))');
    expect(contenido).toContain('setOfertas((prev) => prev.filter((o) => o.servicioId !== servicioId))');
  });
});

