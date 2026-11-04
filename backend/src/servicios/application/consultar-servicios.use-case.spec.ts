import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Reloj } from '../domain/reloj.js';
import type { ServicioDetalleGuardado } from '../domain/servicio.js';
import type { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { ListarServiciosUseCase } from './listar-servicios.use-case.js';
import { ObtenerServicioUseCase } from './obtener-servicio.use-case.js';

const AHORA = new Date('2026-10-06T19:10:00.000Z');
const MS_HORA = 3_600_000;

const servicio = (deltaMs: number, estado = 'solicitado', id = 's-1'): ServicioDetalleGuardado => ({
  id,
  estado,
  clienteId: 'cli-1',
  tipoLavado: { id: 't-1', nombre: 'Lavado Premium' },
  precio: 60000,
  vehiculo: { id: 'v-1', placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
  direccion: 'cra 5 # 8 -22',
  fechaHoraRecogida: new Date(AHORA.getTime() + deltaMs).toISOString(),
  indicacionesAcceso: null,
  notas: null,
  creadoAt: '2026-10-05T01:24:32.250Z',
});

function preparar() {
  const repo = {
    buscarClientePorUsuario: vi.fn().mockResolvedValue({ id: 'cli-1', identidadVerificada: false }),
    listarDelCliente: vi.fn().mockResolvedValue([]),
    buscarDetalle: vi.fn().mockResolvedValue(null),
  };
  const reloj: Reloj = { ahora: () => AHORA };
  const r = repo as unknown as ServiciosRepositorio;
  return { repo, listar: new ListarServiciosUseCase(r, reloj), obtener: new ObtenerServicioUseCase(r, reloj) };
}

const fallo = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
  } catch (e) {
    return e as Error;
  }
  throw new Error('Se esperaba un error');
};

describe('ListarServiciosUseCase', () => {
  it('sin perfil de cliente → 403 y no lista nada', async () => {
    const { repo, listar } = preparar();
    repo.buscarClientePorUsuario.mockResolvedValue(null);
    expect(await fallo(listar.execute('u-1', 'activos'))).toBeInstanceOf(ForbiddenException);
    expect(repo.listarDelCliente).not.toHaveBeenCalled();
  });

  it('lista con el cliente del token y el filtro, sin exigir identidad verificada', async () => {
    const { repo, listar } = preparar();
    await listar.execute('u-42', 'historial');
    expect(repo.buscarClientePorUsuario).toHaveBeenCalledWith('u-42');
    expect(repo.listarDelCliente).toHaveBeenCalledWith('cli-1', 'historial');
  });

  it('agrega las acciones calculadas con el reloj del servidor y conserva el orden del repositorio', async () => {
    const { repo, listar } = preparar();
    repo.listarDelCliente.mockResolvedValue([
      servicio(3 * MS_HORA, 'solicitado', 'lejano'),
      servicio(MS_HORA, 'solicitado', 'cercano'),
      servicio(24 * MS_HORA, 'conductor_asignado', 'asignado'),
    ]);
    const [lejano, cercano, asignado] = await listar.execute('u-1', 'activos');

    expect(lejano.id).toBe('lejano');
    expect(lejano.acciones).toEqual({
      puedeEditar: true,
      motivoNoEditar: null,
      puedeCancelar: true,
      motivoNoCancelar: null,
    });
    expect(cercano.acciones.puedeEditar).toBe(false);
    expect(cercano.acciones.motivoNoEditar).toBe('Este servicio ya no se puede editar');
    // HU29: cancelar solo depende del estado (el plazo y el cobro salen de la cotización de la base).
    expect(cercano.acciones.puedeCancelar).toBe(true);
    expect(cercano.acciones.motivoNoCancelar).toBeNull();
    expect(asignado.acciones.puedeEditar).toBe(false);
    expect(asignado.acciones.puedeCancelar).toBe(true);
  });

  it('nunca devuelve el cliente', async () => {
    const { repo, listar } = preparar();
    repo.listarDelCliente.mockResolvedValue([servicio(3 * MS_HORA)]);
    const [s] = await listar.execute('u-1', 'activos');
    expect(s).not.toHaveProperty('clienteId');
  });
});

describe('ObtenerServicioUseCase', () => {
  it('sin perfil de cliente → 403', async () => {
    const { repo, obtener } = preparar();
    repo.buscarClientePorUsuario.mockResolvedValue(null);
    expect(await fallo(obtener.execute('u-1', 's-1'))).toBeInstanceOf(ForbiddenException);
    expect(repo.buscarDetalle).not.toHaveBeenCalled();
  });

  it('ajeno o inexistente → el mismo 404 «Servicio no encontrado»', async () => {
    const { repo, obtener } = preparar();
    repo.buscarDetalle.mockResolvedValue(null);
    const e = await fallo(obtener.execute('u-1', 'de-otro'));
    expect(e).toBeInstanceOf(NotFoundException);
    expect(e.message).toBe('Servicio no encontrado');
    expect(repo.buscarDetalle).toHaveBeenCalledWith('de-otro', 'cli-1');
  });

  it('devuelve el detalle con acciones (vencida: se cancela, no se edita) y sin clienteId', async () => {
    const { repo, obtener } = preparar();
    repo.buscarDetalle.mockResolvedValue(servicio(-MS_HORA));
    const d = await obtener.execute('u-1', 's-1');
    expect(d).not.toHaveProperty('clienteId');
    expect(d.acciones.puedeCancelar).toBe(true);
    expect(d.acciones.puedeEditar).toBe(false);
  });

  it('las acciones salen del reloj inyectado, no de la hora del sistema', async () => {
    const { repo, obtener } = preparar();
    repo.buscarDetalle.mockResolvedValue(servicio(3 * MS_HORA));
    expect((await obtener.execute('u-1', 's-1')).acciones.puedeEditar).toBe(true);
    const tarde: Reloj = { ahora: () => new Date(AHORA.getTime() + 2 * MS_HORA) };
    const otro = new ObtenerServicioUseCase(repo as unknown as ServiciosRepositorio, tarde);
    expect((await otro.execute('u-1', 's-1')).acciones.puedeEditar).toBe(false);
  });
});
