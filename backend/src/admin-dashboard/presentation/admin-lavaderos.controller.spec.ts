import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AdminLavaderosController } from './admin-lavaderos.controller.js';

describe('AdminLavaderosController (HU24)', () => {
  const mockServicio = {
    crearLavadero: vi.fn(),
    actualizarLavadero: vi.fn(),
    listarTiposPorLavadero: vi.fn(),
    crearTipoLavado: vi.fn(),
    actualizarTipoLavado: vi.fn(),
    eliminarTipoLavado: vi.fn(),
    obtenerDatosBancariosLavadero: vi.fn(),
    guardarDatosBancariosLavadero: vi.fn(),
  };

  const controller = new AdminLavaderosController(mockServicio as any);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('crearLavadero delega en el servicio con datos institucionales (usuario_id NULL)', async () => {
    const dto = {
      nombre: 'Lavadero Municipal',
      direccion: 'Cra 10 # 20-30',
      telefono: '3109876543',
    };
    mockServicio.crearLavadero.mockResolvedValueOnce({ id: 'lav-admin-1', ...dto, usuarioId: null });

    const res = await controller.crearLavadero(dto as any);
    expect(mockServicio.crearLavadero).toHaveBeenCalledWith(dto);
    expect(res.id).toBe('lav-admin-1');
  });

  it('actualizarLavadero actualiza el lavadero por id', async () => {
    const dto = { telefono: '3001112233' };
    mockServicio.actualizarLavadero.mockResolvedValueOnce({ id: 'lav-admin-1', ...dto });

    const res = await controller.actualizarLavadero('lav-admin-1', dto as any);
    expect(mockServicio.actualizarLavadero).toHaveBeenCalledWith('lav-admin-1', dto);
    expect(res.telefono).toBe('3001112233');
  });

  it('listarTiposPorLavadero devuelve la lista de tipos de lavado', async () => {
    mockServicio.listarTiposPorLavadero.mockResolvedValueOnce([
      { id: 'tipo-1', nombre: 'Básico', precioBase: 25000 },
    ]);

    const res = await controller.listarTiposPorLavadero('lav-admin-1');
    expect(mockServicio.listarTiposPorLavadero).toHaveBeenCalledWith('lav-admin-1');
    expect(res).toHaveLength(1);
  });

  it('crearTipoLavado crea un tipo de lavado para el lavadero', async () => {
    const dto = { nombre: 'Básico', precioBase: 25000, duracionMinutos: 30 };
    mockServicio.crearTipoLavado.mockResolvedValueOnce({ id: 'tipo-1', ...dto });

    const res = await controller.crearTipoLavado('lav-admin-1', dto as any);
    expect(mockServicio.crearTipoLavado).toHaveBeenCalledWith('lav-admin-1', dto);
    expect(res.id).toBe('tipo-1');
  });

  it('actualizarTipoLavado actualiza paquete', async () => {
    const dto = { precioBase: 28000 };
    mockServicio.actualizarTipoLavado.mockResolvedValueOnce({ id: 'tipo-1', precioBase: 28000 });

    const res = await controller.actualizarTipoLavado('lav-admin-1', 'tipo-1', dto as any);
    expect(mockServicio.actualizarTipoLavado).toHaveBeenCalledWith('lav-admin-1', 'tipo-1', dto);
    expect(res.precioBase).toBe(28000);
  });

  it('eliminarTipoLavado elimina paquete', async () => {
    mockServicio.eliminarTipoLavado.mockResolvedValueOnce(undefined);

    await controller.eliminarTipoLavado('lav-admin-1', 'tipo-1');
    expect(mockServicio.eliminarTipoLavado).toHaveBeenCalledWith('lav-admin-1', 'tipo-1');
  });

  it('obtenerDatosBancarios consulta datos bancarios del lavadero', async () => {
    const mockBancarios = { titularNombre: 'AutoSpa Centro', banco: 'Bancolombia' };
    mockServicio.obtenerDatosBancariosLavadero = vi.fn().mockResolvedValueOnce(mockBancarios);

    const res = await controller.obtenerDatosBancarios('lav-admin-1');
    expect(mockServicio.obtenerDatosBancariosLavadero).toHaveBeenCalledWith('lav-admin-1');
    expect(res).toEqual(mockBancarios);
  });

  it('guardarDatosBancarios registra información bancaria institucional', async () => {
    const dto = {
      titularNombre: 'AutoSpa Centro SAS',
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456-1',
      banco: 'Bancolombia',
      tipoCuenta: 'Ahorros',
      numeroCuenta: '1234567890',
    };
    mockServicio.guardarDatosBancariosLavadero = vi.fn().mockResolvedValueOnce({ id: 'banc-1', ...dto });

    const res = await controller.guardarDatosBancarios('lav-admin-1', dto as any);
    expect(mockServicio.guardarDatosBancariosLavadero).toHaveBeenCalledWith('lav-admin-1', dto);
    expect(res.id).toBe('banc-1');
  });
});
