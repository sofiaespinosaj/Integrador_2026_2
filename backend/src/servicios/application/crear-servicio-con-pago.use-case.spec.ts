import { BadRequestException, ConflictException } from '@nestjs/common';
import { CrearServicioConPagoUseCase, type SolicitudNuevoServicioConPago } from './crear-servicio-con-pago.use-case.js';
import type { CrearServicioUseCase } from './crear-servicio.use-case.js';
import type { IniciarPagoService } from '../../pagos/application/iniciar-pago.service.js';

const SERVICIO_CREADO = {
  id: '11111111-1111-4111-8111-111111111111',
  estado: 'solicitado',
  estadoPago: 'pendiente' as const,
  tipoLavado: { id: 'tipo-1', nombre: 'Lavado General' },
  precio: 45000,
  vehiculoId: 'veh-1',
  direccion: 'Calle 100 # 15-20',
  latitud: 5.06,
  longitud: -75.51,
  fechaHoraRecogida: '2026-10-28T14:00:00Z',
  indicacionesAcceso: null,
  creadoAt: '2026-10-28T10:00:00Z',
};

const SOLICITUD: SolicitudNuevoServicioConPago = {
  id: SERVICIO_CREADO.id,
  tipoLavadoId: 'tipo-1',
  vehiculoId: 'veh-1',
  direccion: 'Calle 100 # 15-20',
  latitud: 5.06,
  longitud: -75.51,
  fechaHoraRecogida: '2026-10-28T14:00:00Z',
  pago: { metodoPago: 'pse', bancoCodigo: '1007' },
};

const PAGADOR = { metodo: 'pse' as const };
const DETALLE = { estado: 'pendiente' as const, metodo: 'pse' as const, pseURL: 'https://pse.test', transactionId: '17288' };

function crear(servicio = SERVICIO_CREADO, creado = true) {
  const crearServicio = {
    execute: vi.fn().mockResolvedValue({ servicio, creado }),
  } as unknown as CrearServicioUseCase;
  const iniciarPago = {
    prepararPagador: vi.fn().mockResolvedValue(PAGADOR),
    iniciar: vi.fn().mockResolvedValue(DETALLE),
  } as unknown as IniciarPagoService;
  return { useCase: new CrearServicioConPagoUseCase(crearServicio, iniciarPago), crearServicio, iniciarPago };
}

describe('CrearServicioConPagoUseCase', () => {
  it('crea el servicio de HU06 (sin los datos del pago) e inicia el pago con el pagador ya resuelto', async () => {
    const { useCase, crearServicio, iniciarPago } = crear();
    const res = await useCase.execute('user-1', SOLICITUD);

    const { pago: _pago, ...soloServicio } = SOLICITUD;
    expect(crearServicio.execute).toHaveBeenCalledWith('user-1', soloServicio);
    expect(iniciarPago.prepararPagador).toHaveBeenCalledWith('user-1', SOLICITUD.pago, 'Calle 100 # 15-20');
    expect(iniciarPago.iniciar).toHaveBeenCalledWith(
      { id: SERVICIO_CREADO.id, precio: 45000, tipoLavadoNombre: 'Lavado General' },
      PAGADOR,
    );
    expect(res).toEqual({ servicio: SERVICIO_CREADO, creado: true, pago: DETALLE });
  });

  it('propaga intactas las notas especiales a crearServicioUseCase (HUM4)', async () => {
    const { useCase, crearServicio } = crear();
    const solicitudConNotas: SolicitudNuevoServicioConPago = {
      ...SOLICITUD,
      notas: 'No aplicar silicona en llantas y cuidado con baúl',
    };
    await useCase.execute('user-1', solicitudConNotas);

    expect(crearServicio.execute).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        notas: 'No aplicar silicona en llantas y cuidado con baúl',
      }),
    );
  });

  it('si faltan datos del pagador responde 400 SIN crear el servicio', async () => {
    const { useCase, crearServicio, iniciarPago } = crear();
    vi.mocked(iniciarPago.prepararPagador).mockRejectedValue(new BadRequestException('Para pagar con PSE completa: x'));
    await expect(useCase.execute('user-1', SOLICITUD)).rejects.toThrow(BadRequestException);
    expect(crearServicio.execute).not.toHaveBeenCalled();
  });

  it('reintento con el mismo id (200): conserva creado=false e inicia un intento nuevo', async () => {
    const { useCase, iniciarPago } = crear(SERVICIO_CREADO, false);
    const res = await useCase.execute('user-1', SOLICITUD);
    expect(res.creado).toBe(false);
    expect(iniciarPago.iniciar).toHaveBeenCalledTimes(1);
  });

  it('si el servicio del id ya no está en «solicitado» (cancelado o en curso) no se cobra: 409', async () => {
    const { useCase, iniciarPago } = crear({ ...SERVICIO_CREADO, estado: 'cancelado' }, false);
    await expect(useCase.execute('user-1', SOLICITUD)).rejects.toThrow(ConflictException);
    expect(iniciarPago.iniciar).not.toHaveBeenCalled();
  });
});
