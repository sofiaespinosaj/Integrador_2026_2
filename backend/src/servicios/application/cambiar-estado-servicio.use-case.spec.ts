import { BadRequestException, ConflictException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { CambiarEstadoServicioUseCase, type SolicitudTransicion } from './cambiar-estado-servicio.use-case.js';
import { MotorEstadosGateway, type CambioDeEstado, type ResultadoCambioDeEstado } from './motor-estados.gateway.js';
import type { PrecondicionTransicion } from './precondiciones-transicion.js';
import {
  ESTADOS_SERVICIO,
  MATRIZ,
  MOTIVO_MAX,
  MOTIVO_MIN,
  ROLES_MOTOR,
  buscarTransicion,
  esAsignacion,
  type EstadoServicio,
  type RolMotor,
} from '../domain/matriz-transiciones.js';
import {
  MSG_CONDUCTOR_SOLO_AL_ASIGNAR,
  MSG_FALTA_CONDUCTOR,
  MSG_MOTIVO_LARGO,
  MSG_MOTIVO_OBLIGATORIO,
  MSG_SIN_PERMISO,
  MSG_SOLICITUD_INVALIDA,
  mensajeTransicionNoPermitida,
} from '../domain/mensajes-transicion.js';

const SERVICIO = '11111111-1111-4111-8111-111111111111';
const ADMIN = '22222222-2222-4222-8222-222222222222';
const CONDUCTOR_USER = '33333333-3333-4333-8333-333333333333';
const CONDUCTOR_ID = '44444444-4444-4444-8444-444444444444';
const MOTIVO_OK = 'Corrección de prueba del motor';

// Gateway que solo anota la llamada y responde «cambiado».
function gatewayAnotador() {
  const llamadas: CambioDeEstado[] = [];
  const gateway: MotorEstadosGateway = {
    cambiar: vi.fn(async (c: CambioDeEstado): Promise<ResultadoCambioDeEstado> => {
      llamadas.push(c);
      return { resultado: 'cambiado', estado: c.estadoDestino };
    }),
  };
  return { gateway, llamadas };
}

// Imita el comparar-y-cambiar de la base: lee y cambia sin pausas dentro de la misma tarea, así que dos peticiones que
// se intercalan en el `await` ven el estado ya cambiado por la primera.
class MotorEnMemoria extends MotorEstadosGateway {
  historial: EstadoServicio[] = ['solicitado'];
  constructor(
    public estado: EstadoServicio,
    private readonly conductorUser: string = CONDUCTOR_USER,
    public conductorAsignado: string | null = null,
  ) {
    super();
  }
  async cambiar(c: CambioDeEstado): Promise<ResultadoCambioDeEstado> {
    await Promise.resolve();
    if (c.rol === 'conductor' && c.actorId !== this.conductorUser) throw new NotFoundException('No encontramos este servicio');
    if (this.estado === c.estadoEsperado && c.estadoEsperado !== c.estadoDestino) {
      this.estado = c.estadoDestino;
      if (esAsignacion(c.estadoEsperado, c.estadoDestino)) this.conductorAsignado = c.conductorId;
      this.historial.push(c.estadoDestino);
      return { resultado: 'cambiado', estado: this.estado };
    }
    // Como la base: un reintento de la asignación solo es idempotente si es el MISMO conductor.
    if (this.estado === c.estadoDestino && (!esAsignacion(c.estadoEsperado, c.estadoDestino) || this.conductorAsignado === c.conductorId)) {
      return { resultado: 'idempotente', estado: this.estado };
    }
    throw new ConflictException('El servicio cambió de estado; vuelve a cargarlo');
  }
}

const pedido = (extra: Partial<SolicitudTransicion> = {}): SolicitudTransicion => ({
  servicioId: SERVICIO,
  estadoEsperado: 'conductor_asignado',
  estadoDestino: 'en_camino_recogida',
  rol: 'conductor',
  actorId: CONDUCTOR_USER,
  ...extra,
});

// Una petición válida para cada fila de la matriz.
function pedidoValido(origen: EstadoServicio, destino: EstadoServicio, rol: RolMotor, requiereMotivo: boolean): SolicitudTransicion {
  return {
    servicioId: SERVICIO,
    estadoEsperado: origen,
    estadoDestino: destino,
    rol,
    actorId: rol === 'sistema' ? null : rol === 'admin' ? ADMIN : CONDUCTOR_USER,
    motivo: requiereMotivo ? MOTIVO_OK : undefined,
    conductorId: esAsignacion(origen, destino) ? CONDUCTOR_ID : undefined,
  };
}

describe('CambiarEstadoServicioUseCase', () => {
  let advertencias: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    advertencias = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => advertencias.mockRestore());

  describe('matriz y rol', () => {
    it.each(MATRIZ.map((t) => [t.origen, t.destino, t.rol, t.requiereMotivo] as const))(
      'permite %s → %s como %s (motivo requerido: %s) y llama a la base',
      async (origen, destino, rol, requiereMotivo) => {
        const { gateway, llamadas } = gatewayAnotador();
        const r = await new CambiarEstadoServicioUseCase(gateway).execute(pedidoValido(origen, destino, rol, requiereMotivo));
        expect(r).toEqual({ resultado: 'cambiado', estado: destino });
        expect(llamadas).toHaveLength(1);
        expect(llamadas[0]).toMatchObject({ servicioId: SERVICIO, estadoEsperado: origen, estadoDestino: destino, rol });
      },
    );

    const PROHIBIDAS = ESTADOS_SERVICIO.flatMap((o) =>
      ESTADOS_SERVICIO.flatMap((d) =>
        ROLES_MOTOR.filter((rol) => o !== d && !buscarTransicion(o, d, rol)).map((rol) => [o, d, rol] as const),
      ),
    );

    it('hay 310 pares prohibidos para conductor, admin y sistema', () => {
      expect(PROHIBIDAS).toHaveLength(12 * 11 * 3 - 86);
    });

    it.each(PROHIBIDAS)('rechaza %s → %s como %s con 409 y NO llama a la base', async (origen, destino, rol) => {
      const { gateway } = gatewayAnotador();
      const peticion = pedidoValido(origen, destino, rol, true);
      await expect(new CambiarEstadoServicioUseCase(gateway).execute(peticion)).rejects.toThrow(
        new ConflictException(mensajeTransicionNoPermitida(origen, destino)),
      );
      expect(gateway.cambiar).not.toHaveBeenCalled();
    });

    it('el cliente nunca pasa por el motor (403)', async () => {
      const { gateway } = gatewayAnotador();
      const peticion = pedido({ rol: 'cliente' as RolMotor });
      await expect(new CambiarEstadoServicioUseCase(gateway).execute(peticion)).rejects.toThrow(new ForbiddenException(MSG_SIN_PERMISO));
      expect(gateway.cambiar).not.toHaveBeenCalled();
    });

    it('el mensaje usa los nombres en español, no los del enum', () => {
      expect(mensajeTransicionNoPermitida('en_lavadero', 'servicio_finalizado')).toBe(
        'No se puede pasar de «En el lavadero» a «Finalizado»',
      );
    });
  });

  describe('actor', () => {
    it.each(['conductor', 'admin'] as const)('el rol %s sin actor es una solicitud inválida (400) y no llama a la base', async (rol) => {
      const { gateway } = gatewayAnotador();
      const caso = rol === 'admin' ? pedidoValido('conductor_asignado', 'en_camino_recogida', 'admin', true) : pedido();
      await expect(new CambiarEstadoServicioUseCase(gateway).execute({ ...caso, actorId: null })).rejects.toThrow(
        new BadRequestException(MSG_SOLICITUD_INVALIDA),
      );
      await expect(new CambiarEstadoServicioUseCase(gateway).execute({ ...caso, actorId: '' })).rejects.toThrow(BadRequestException);
      expect(gateway.cambiar).not.toHaveBeenCalled();
    });

    it('«sistema» finaliza con actor nulo y la base recibe null', async () => {
      const { gateway, llamadas } = gatewayAnotador();
      await new CambiarEstadoServicioUseCase(gateway).execute(pedidoValido('vehiculo_entregado', 'servicio_finalizado', 'sistema', false));
      expect(llamadas[0]).toMatchObject({ rol: 'sistema', actorId: null, motivo: null, conductorId: null });
    });
  });

  describe('motivo', () => {
    const correccion = (motivo?: string | null) =>
      pedido({ rol: 'admin', actorId: ADMIN, estadoEsperado: 'en_lavadero', estadoDestino: 'en_camino_lavadero', motivo });

    it.each([
      ['ausente', undefined],
      ['vacío', ''],
      ['solo espacios', '            '],
      [`${MOTIVO_MIN - 1} caracteres`, 'a'.repeat(MOTIVO_MIN - 1)],
    ])('una corrección del admin con motivo %s se rechaza (400) sin llamar a la base', async (_caso, motivo) => {
      const { gateway } = gatewayAnotador();
      await expect(new CambiarEstadoServicioUseCase(gateway).execute(correccion(motivo))).rejects.toThrow(
        new BadRequestException(MSG_MOTIVO_OBLIGATORIO),
      );
      expect(gateway.cambiar).not.toHaveBeenCalled();
    });

    it(`con ${MOTIVO_MAX + 1} caracteres dice que es demasiado largo`, async () => {
      const { gateway } = gatewayAnotador();
      await expect(new CambiarEstadoServicioUseCase(gateway).execute(correccion('a'.repeat(MOTIVO_MAX + 1)))).rejects.toThrow(
        new BadRequestException(MSG_MOTIVO_LARGO),
      );
    });

    it.each([MOTIVO_MIN, MOTIVO_MAX])('con %s caracteres pasa, recortado', async (largo) => {
      const { gateway, llamadas } = gatewayAnotador();
      await new CambiarEstadoServicioUseCase(gateway).execute(correccion(`  ${'a'.repeat(largo)}  `));
      expect(llamadas[0].motivo).toBe('a'.repeat(largo));
    });

    it('si no es obligatorio, el motivo es opcional y se manda recortado (o null)', async () => {
      const { gateway, llamadas } = gatewayAnotador();
      const uc = new CambiarEstadoServicioUseCase(gateway);
      await uc.execute(pedido({ motivo: '  ok  ' }));
      await uc.execute(pedido({ motivo: '   ' }));
      expect(llamadas.map((l) => l.motivo)).toEqual(['ok', null]);
    });
  });

  describe('asignación', () => {
    const asignar = (conductorId?: string | null) =>
      pedido({ rol: 'admin', actorId: ADMIN, estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado', conductorId });

    it('exige el conductor (400)', async () => {
      const { gateway } = gatewayAnotador();
      await expect(new CambiarEstadoServicioUseCase(gateway).execute(asignar(undefined))).rejects.toThrow(
        new BadRequestException(MSG_FALTA_CONDUCTOR),
      );
      expect(gateway.cambiar).not.toHaveBeenCalled();
    });

    it('con el conductor llama a la base, sin motivo', async () => {
      const { gateway, llamadas } = gatewayAnotador();
      await new CambiarEstadoServicioUseCase(gateway).execute(asignar(CONDUCTOR_ID));
      expect(llamadas[0]).toMatchObject({ conductorId: CONDUCTOR_ID, motivo: null, rol: 'admin', actorId: ADMIN });
    });

    it('el conductor solo se indica al asignar (400)', async () => {
      const { gateway } = gatewayAnotador();
      await expect(new CambiarEstadoServicioUseCase(gateway).execute(pedido({ conductorId: CONDUCTOR_ID }))).rejects.toThrow(
        new BadRequestException(MSG_CONDUCTOR_SOLO_AL_ASIGNAR),
      );
    });

    it('si el servicio ya está asignado a otro conductor, el error de la base llega tal cual', async () => {
      const motor = new MotorEnMemoria('conductor_asignado', CONDUCTOR_USER, 'otro-conductor');
      await expect(new CambiarEstadoServicioUseCase(motor).execute(asignar(CONDUCTOR_ID))).rejects.toThrow(ConflictException);
    });

    it('repetir la asignación con el MISMO conductor es idempotente (reintento)', async () => {
      const motor = new MotorEnMemoria('solicitado');
      const uc = new CambiarEstadoServicioUseCase(motor);
      expect((await uc.execute(asignar(CONDUCTOR_ID))).resultado).toBe('cambiado');
      expect((await uc.execute(asignar(CONDUCTOR_ID))).resultado).toBe('idempotente');
      expect(motor.historial).toEqual(['solicitado', 'conductor_asignado']);
    });
  });

  describe('mismo estado de origen y destino', () => {
    it('no consulta la matriz: la base responde «idempotente» y el conductor del cuerpo se ignora', async () => {
      const motor = new MotorEnMemoria('en_camino_recogida');
      const r = await new CambiarEstadoServicioUseCase(motor).execute(
        pedido({ estadoEsperado: 'en_camino_recogida', estadoDestino: 'en_camino_recogida', conductorId: CONDUCTOR_ID }),
      );
      expect(r).toEqual({ resultado: 'idempotente', estado: 'en_camino_recogida' });
      expect(motor.historial).toEqual(['solicitado']);
    });
  });

  describe('idempotencia y concurrencia (comparar y cambiar en memoria)', () => {
    it('repetir la misma transición responde «idempotente» y no crea otra fila', async () => {
      const motor = new MotorEnMemoria('conductor_asignado');
      const uc = new CambiarEstadoServicioUseCase(motor);
      expect((await uc.execute(pedido())).resultado).toBe('cambiado');
      expect((await uc.execute(pedido())).resultado).toBe('idempotente');
      expect(motor.historial).toEqual(['solicitado', 'en_camino_recogida']);
    });

    it('dos peticiones iguales a la vez: una cambia, la otra es idempotente y hay UNA sola fila nueva', async () => {
      const motor = new MotorEnMemoria('conductor_asignado');
      const uc = new CambiarEstadoServicioUseCase(motor);
      const [a, b] = await Promise.all([uc.execute(pedido()), uc.execute(pedido())]);
      expect([a.resultado, b.resultado].sort()).toEqual(['cambiado', 'idempotente']);
      expect(motor.historial).toEqual(['solicitado', 'en_camino_recogida']);
      expect(motor.estado).toBe('en_camino_recogida');
    });

    it('dos peticiones con el mismo origen y destinos distintos: una gana y la otra recibe 409', async () => {
      const motor = new MotorEnMemoria('en_camino_recogida');
      const uc = new CambiarEstadoServicioUseCase(motor);
      const avanzar = uc.execute(pedido({ estadoEsperado: 'en_camino_recogida', estadoDestino: 'inspeccion_inicial' }));
      const cancelar = uc.execute(
        pedido({
          rol: 'admin',
          actorId: ADMIN,
          estadoEsperado: 'en_camino_recogida',
          estadoDestino: 'cancelado',
          motivo: MOTIVO_OK,
        }),
      );
      const resultados = await Promise.allSettled([avanzar, cancelar]);
      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const rechazada = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
      expect(rechazada.reason).toBeInstanceOf(ConflictException);
      expect(motor.historial).toHaveLength(2);
    });

    it('un conductor que no es el asignado recibe 404 de la base', async () => {
      const motor = new MotorEnMemoria('conductor_asignado');
      await expect(new CambiarEstadoServicioUseCase(motor).execute(pedido({ actorId: 'otro-conductor' }))).rejects.toThrow(NotFoundException);
      expect(motor.estado).toBe('conductor_asignado');
    });
  });

  describe('precondiciones enchufables (ganchos de HU15 y HU22)', () => {
    const rechaza = (destino: EstadoServicio): PrecondicionTransicion & { verificar: ReturnType<typeof vi.fn> } => ({
      destino,
      verificar: vi.fn(async () => {
        throw new ConflictException('Falta el reporte inicial');
      }),
    });
    const alAlmacen = pedido({ estadoEsperado: 'inspeccion_inicial', estadoDestino: 'en_camino_lavadero' });

    it('sin precondiciones la transición pasa', async () => {
      const { gateway } = gatewayAnotador();
      await expect(new CambiarEstadoServicioUseCase(gateway, []).execute(alAlmacen)).resolves.toMatchObject({ resultado: 'cambiado' });
    });

    it('una precondición del destino que rechaza impide llamar a la base y recibe el contexto', async () => {
      const { gateway } = gatewayAnotador();
      const p = rechaza('en_camino_lavadero');
      await expect(new CambiarEstadoServicioUseCase(gateway, [p]).execute(alAlmacen)).rejects.toThrow('Falta el reporte inicial');
      expect(gateway.cambiar).not.toHaveBeenCalled();
      expect(p.verificar).toHaveBeenCalledWith({
        servicioId: SERVICIO,
        origen: 'inspeccion_inicial',
        destino: 'en_camino_lavadero',
        rol: 'conductor',
        actorId: CONDUCTOR_USER,
      });
    });

    it('una precondición de otro destino no se ejecuta', async () => {
      const { gateway } = gatewayAnotador();
      const p = rechaza('servicio_finalizado');
      await new CambiarEstadoServicioUseCase(gateway, [p]).execute(alAlmacen);
      expect(p.verificar).not.toHaveBeenCalled();
      expect(gateway.cambiar).toHaveBeenCalledTimes(1);
    });
  });

  describe('registro de rechazos', () => {
    it('anota servicio, origen, destino, rol y código; nunca el motivo, la dirección, el teléfono ni el conductor', async () => {
      const secreto = 'Calle 10 # 5-20, llamar al 3001234567';
      const gateway: MotorEstadosGateway = {
        cambiar: vi.fn(async () => {
          throw new ConflictException('El servicio cambió de estado; vuelve a cargarlo');
        }),
      };
      await expect(
        new CambiarEstadoServicioUseCase(gateway).execute(
          pedido({ rol: 'admin', actorId: ADMIN, estadoEsperado: 'solicitado', estadoDestino: 'cancelado', motivo: secreto }),
        ),
      ).rejects.toThrow(ConflictException);
      expect(advertencias).toHaveBeenCalledTimes(1);
      const texto = String(advertencias.mock.calls[0][0]);
      expect(texto).toBe(`Transición rechazada servicio=${SERVICIO} origen=solicitado destino=cancelado rol=admin codigo=409`);
      for (const prohibido of ['Calle', '3001234567', 'llamar', ADMIN, CONDUCTOR_ID]) expect(texto).not.toContain(prohibido);
    });

    it('también registra los rechazos previos a la base (matriz) y no registra los éxitos', async () => {
      const { gateway } = gatewayAnotador();
      const uc = new CambiarEstadoServicioUseCase(gateway);
      await uc.execute(pedido());
      expect(advertencias).not.toHaveBeenCalled();
      await expect(uc.execute(pedido({ estadoDestino: 'servicio_finalizado' }))).rejects.toThrow(ConflictException);
      expect(String(advertencias.mock.calls[0][0])).toContain('codigo=409');
    });
  });
});
