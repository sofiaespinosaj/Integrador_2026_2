import type { ConfigService } from '@nestjs/config';
import { SupabaseCuentaRepository } from './supabase-cuenta.repository.js';
import { SupabaseEstadoCuentaRepository } from './supabase-estado-cuenta.repository.js';

// Cliente de Supabase simulado: ninguna de estas pruebas sale a la red.
const cliente = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => cliente }));

const config = { getOrThrow: () => 'valor-falso' } as unknown as ConfigService;

// Constructor encadenable de PostgREST: una promesa real (se puede esperar en cualquier punto de la cadena) con los
// métodos de consulta como espías que devuelven la misma cadena.
function consulta(resultado: { data?: unknown; error?: { code: string; message?: string } | null }) {
  const res = { data: resultado.data ?? null, error: resultado.error ?? null };
  const q = Promise.resolve(res) as unknown as Record<string, unknown>;
  for (const metodo of ['select', 'eq', 'neq', 'update', 'order', 'limit']) q[metodo] = vi.fn(() => q);
  q.single = vi.fn(async () => res);
  q.maybeSingle = vi.fn(async () => res);
  return q;
}

describe('SupabaseCuentaRepository', () => {
  let repo: SupabaseCuentaRepository;
  beforeEach(() => {
    cliente.rpc.mockReset();
    cliente.from.mockReset();
    repo = new SupabaseCuentaRepository(config);
  });

  describe('iniciarEliminacion', () => {
    it('llama a iniciar_eliminacion con los parámetros de la función y entiende cada respuesta', async () => {
      cliente.rpc.mockResolvedValueOnce({ data: { solicitud_id: 'sol-1' }, error: null });
      await expect(repo.iniciarEliminacion('u-1', 'cliente', 'app')).resolves.toEqual({ tipo: 'iniciada', solicitudId: 'sol-1' });
      expect(cliente.rpc).toHaveBeenCalledWith('iniciar_eliminacion', { p_user_id: 'u-1', p_rol: 'cliente', p_canal: 'app' });

      cliente.rpc.mockResolvedValueOnce({ data: { bloqueo: 'PAGO_PENDIENTE' }, error: null });
      await expect(repo.iniciarEliminacion('u-1', null, 'app')).resolves.toEqual({ tipo: 'bloqueo', codigo: 'PAGO_PENDIENTE' });

      cliente.rpc.mockResolvedValueOnce({ data: { error: 'ESQUEMA_NO_LISTO' }, error: null });
      await expect(repo.iniciarEliminacion('u-1', 'conductor', 'app')).resolves.toEqual({ tipo: 'esquema_no_listo' });

      cliente.rpc.mockResolvedValueOnce({ data: { estado: 'eliminada' }, error: null });
      await expect(repo.iniciarEliminacion('u-1', 'cliente', 'app')).resolves.toEqual({ tipo: 'eliminada' });
    });

    it('un bloqueo con un código desconocido (p. ej. PQRS_ABIERTA) NO se acepta: es una respuesta inesperada', async () => {
      cliente.rpc.mockResolvedValue({ data: { bloqueo: 'PQRS_ABIERTA' }, error: null });
      await expect(repo.iniciarEliminacion('u-1', 'cliente', 'app')).rejects.toThrow('respuesta inesperada');
    });

    it('si dos llamadas chocan con el índice único (23505), repite UNA vez', async () => {
      cliente.rpc
        .mockResolvedValueOnce({ data: null, error: { code: '23505' } })
        .mockResolvedValueOnce({ data: { solicitud_id: 'sol-1' }, error: null });
      await expect(repo.iniciarEliminacion('u-1', 'cliente', 'app')).resolves.toMatchObject({ solicitudId: 'sol-1' });
      expect(cliente.rpc).toHaveBeenCalledTimes(2);
    });

    it('si el choque se repite, falla; y otros errores no se repiten', async () => {
      cliente.rpc.mockResolvedValue({ data: null, error: { code: '23505' } });
      await expect(repo.iniciarEliminacion('u-1', 'cliente', 'app')).rejects.toThrow('iniciar_eliminacion falló (23505)');
      expect(cliente.rpc).toHaveBeenCalledTimes(2);

      cliente.rpc.mockReset();
      cliente.rpc.mockResolvedValue({ data: null, error: { code: '42501' } });
      await expect(repo.iniciarEliminacion('u-1', 'cliente', 'app')).rejects.toThrow('iniciar_eliminacion falló (42501)');
      expect(cliente.rpc).toHaveBeenCalledTimes(1);
    });

    it('el error lleva solo el nombre de la función y el código: nunca el mensaje de Postgres ni los datos', async () => {
      cliente.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'cédula 1032456789 de SOFIA duplicada' } });
      const e = await repo.iniciarEliminacion('u-1', 'cliente', 'app').catch((x: Error) => x);
      expect((e as Error).message).toBe('iniciar_eliminacion falló (P0001)');
      expect((e as Error).message).not.toMatch(/1032456789|SOFIA/);
    });
  });

  describe('anonimizar', () => {
    it('ok → { ok: true }; bloqueo → { bloqueo }; cualquier otra cosa → error', async () => {
      cliente.rpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
      await expect(repo.anonimizar('u-1', 'sol-1')).resolves.toEqual({ ok: true });
      expect(cliente.rpc).toHaveBeenCalledWith('anonimizar_cuenta', { p_user_id: 'u-1', p_solicitud_id: 'sol-1' });

      cliente.rpc.mockResolvedValueOnce({ data: { bloqueo: 'SERVICIOS_SOLICITADOS' }, error: null });
      await expect(repo.anonimizar('u-1', 'sol-1')).resolves.toEqual({ bloqueo: 'SERVICIOS_SOLICITADOS' });

      cliente.rpc.mockResolvedValueOnce({ data: {}, error: null });
      await expect(repo.anonimizar('u-1', 'sol-1')).rejects.toThrow('respuesta inesperada');

      cliente.rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001' } });
      await expect(repo.anonimizar('u-1', 'sol-1')).rejects.toThrow('anonimizar_cuenta falló (P0001)');
    });

    it('ANONIMIZAR_SIN_INICIAR (otra llamada simultánea ya terminó) es un error tipado, no un fallo del sistema', async () => {
      cliente.rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'ANONIMIZAR_SIN_INICIAR' } });
      await expect(repo.anonimizar('u-1', 'sol-1')).rejects.toThrow('La cuenta ya no está en eliminación');
    });
  });

  describe('revocación y reactivación (entrega 2)', () => {
    it('revocar_biometria: entiende cada respuesta', async () => {
      cliente.rpc.mockResolvedValueOnce({ data: { solicitud_id: 'sol-9' }, error: null });
      await expect(repo.revocarBiometria('u-1', 'cliente', 'app')).resolves.toEqual({ tipo: 'revocada', solicitudId: 'sol-9' });
      expect(cliente.rpc).toHaveBeenCalledWith('revocar_biometria', { p_user_id: 'u-1', p_rol: 'cliente', p_canal: 'app' });
      cliente.rpc.mockResolvedValueOnce({ data: { ya_desactivada: true }, error: null });
      await expect(repo.revocarBiometria('u-1', 'cliente', 'app')).resolves.toEqual({ tipo: 'ya_desactivada' });
      cliente.rpc.mockResolvedValueOnce({ data: { bloqueo: 'PAGO_PENDIENTE' }, error: null });
      await expect(repo.revocarBiometria('u-1', 'conductor', 'app')).resolves.toEqual({ tipo: 'bloqueo', codigo: 'PAGO_PENDIENTE' });
      cliente.rpc.mockResolvedValueOnce({ data: { estado: 'eliminando' }, error: null });
      await expect(repo.revocarBiometria('u-1', 'cliente', 'app')).resolves.toEqual({ tipo: 'no_disponible', estado: 'eliminando' });
      cliente.rpc.mockResolvedValueOnce({ data: { bloqueo: 'PQRS_ABIERTA' }, error: null });
      await expect(repo.revocarBiometria('u-1', 'cliente', 'app')).rejects.toThrow('respuesta inesperada');
      cliente.rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'detalle con datos' } });
      await expect(repo.revocarBiometria('u-1', 'cliente', 'app')).rejects.toThrow('revocar_biometria falló (P0001)');
    });

    it('registrar_reaceptacion: true si quedó registrada, false si la cuenta no está desactivada', async () => {
      cliente.rpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
      await expect(repo.registrarReaceptacion('u-1', '1.0')).resolves.toBe(true);
      expect(cliente.rpc).toHaveBeenCalledWith('registrar_reaceptacion', { p_user_id: 'u-1', p_version: '1.0' });
      cliente.rpc.mockResolvedValueOnce({ data: { error: 'NO_DESACTIVADA' }, error: null });
      await expect(repo.registrarReaceptacion('u-1', '1.0')).resolves.toBe(false);
      cliente.rpc.mockResolvedValueOnce({ data: {}, error: null });
      await expect(repo.registrarReaceptacion('u-1', '1.0')).rejects.toThrow('respuesta inesperada');
    });

    it('reactivar_cuenta: ok o el código de lo que falta', async () => {
      cliente.rpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
      await expect(repo.reactivarCuenta('u-1')).resolves.toEqual({ tipo: 'ok' });
      for (const codigo of ['NO_DESACTIVADA', 'REACEPTACION_BIOMETRICA_PENDIENTE', 'VERIFICACION_PENDIENTE']) {
        cliente.rpc.mockResolvedValueOnce({ data: { error: codigo }, error: null });
        await expect(repo.reactivarCuenta('u-1')).resolves.toEqual({ tipo: 'error', codigo });
      }
      cliente.rpc.mockResolvedValueOnce({ data: { error: 'OTRA' }, error: null });
      await expect(repo.reactivarCuenta('u-1')).rejects.toThrow('respuesta inesperada');
    });
  });

  describe('funciones restantes', () => {
    it('confirmar, fallo de Didit, cerrar y purgar llaman a su función con sus parámetros', async () => {
      cliente.rpc.mockResolvedValue({ data: 4, error: null });
      await repo.confirmarSesionDidit('sol-1', 's-1');
      await repo.falloDidit('sol-1', 'HTTP 500');
      await repo.cerrarEliminacion('u-1', 'sol-1');
      await expect(repo.purgarEliminadas(8)).resolves.toBe(4);
      expect(cliente.rpc.mock.calls).toEqual([
        ['confirmar_sesion_didit', { p_solicitud_id: 'sol-1', p_sesion: 's-1' }],
        ['fallo_didit', { p_solicitud_id: 'sol-1', p_codigo: 'HTTP 500' }],
        ['cerrar_eliminacion', { p_user_id: 'u-1', p_solicitud_id: 'sol-1' }],
        ['purgar_cuentas_eliminadas', { p_dias: 8 }],
      ]);
    });

    it('sesiones pendientes y borrados pendientes de Didit se leen de solicitudes_eliminacion', async () => {
      cliente.from.mockReturnValueOnce(consulta({ data: { didit_sesiones_pendientes: ['a', 'b'] } }));
      await expect(repo.sesionesPendientes('sol-1')).resolves.toEqual(['a', 'b']);

      cliente.from.mockReturnValueOnce(consulta({ data: [{ id: 'sol-1', didit_sesiones_pendientes: ['a'] }, { id: 'sol-2', didit_sesiones_pendientes: null }] }));
      await expect(repo.solicitudesConDiditPendiente()).resolves.toEqual([
        { id: 'sol-1', sesiones: ['a'] },
        { id: 'sol-2', sesiones: [] },
      ]);
    });

    it('marcarFallida actualiza el estado y el paso, y nunca toca una solicitud ya completada', async () => {
      const q = consulta({});
      cliente.from.mockReturnValueOnce(q);
      await repo.marcarFallida('sol-1', 'auth');
      expect(cliente.from).toHaveBeenCalledWith('solicitudes_eliminacion');
      expect(q.update).toHaveBeenCalledWith({ estado: 'fallida', paso_fallido: 'auth' });
      expect(q.neq).toHaveBeenCalledWith('estado', 'completada');
    });

    it('listarSolicitudes aplica los filtros y NO pide el UUID de la persona ni los ids de sesión', async () => {
      const q = consulta({ data: [] });
      cliente.from.mockReturnValueOnce(q);
      await repo.listarSolicitudes({ estado: 'fallida', diditPendiente: true });
      const columnas = (q.select as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
      expect(columnas).not.toMatch(/user_id|sesiones/);
      expect(q.eq).toHaveBeenCalledWith('estado', 'fallida');
      expect(q.eq).toHaveBeenCalledWith('didit_pendiente', true);
    });
  });
});

describe('SupabaseEstadoCuentaRepository', () => {
  let repo: SupabaseEstadoCuentaRepository;
  beforeEach(() => {
    cliente.from.mockReset();
    repo = new SupabaseEstadoCuentaRepository(config);
  });

  it('sin fila → null (cuenta activa)', async () => {
    cliente.from.mockReturnValueOnce(consulta({ data: null }));
    await expect(repo.estadoDe('u-1')).resolves.toBeNull();
  });

  it('con fila → estado y fechas', async () => {
    cliente.from.mockReturnValueOnce(
      consulta({ data: { estado: 'desactivada', biometria_revocada_at: '2026-10-06T10:00:00Z', biometria_reaceptada_at: null } }),
    );
    await expect(repo.estadoDe('u-1')).resolves.toEqual({
      estado: 'desactivada',
      biometriaRevocadaAt: '2026-10-06T10:00:00Z',
      biometriaReaceptadaAt: null,
    });
  });

  it('un error de lectura se lanza SIN el mensaje de Postgres (el guard falla cerrado)', async () => {
    cliente.from.mockReturnValueOnce(consulta({ error: { code: '08006', message: 'detalle con datos' } }));
    const e = await repo.estadoDe('u-1').catch((x: Error) => x);
    expect((e as Error).message).toBe('No se pudo leer el estado de la cuenta (08006)');
  });

  it('un estado desconocido es un error, no se trata como activa', async () => {
    cliente.from.mockReturnValueOnce(consulta({ data: { estado: 'rara', biometria_revocada_at: null, biometria_reaceptada_at: null } }));
    await expect(repo.estadoDe('u-1')).rejects.toThrow('valor desconocido');
  });
});
