import type { IntentoPago, PagosRepositorio } from '../domain/pago.js';
import { ProcesarRetornoUseCase } from './procesar-retorno.use-case.js';
import type { SincronizarPagoService } from './sincronizar-pago.service.js';

const ID_REQUEST = 'ABCDEF0123456789AB';
const INTENTO: IntentoPago = {
  id: 'i1',
  pagoId: 'pago-1',
  servicioId: '11111111-1111-4111-8111-111111111111',
  metodoPago: 'pse',
  idRequest: ID_REQUEST,
  transaccionId: '17288',
  estado: 'pendiente',
  creadoAt: '2026-10-29T11:00:00.000Z',
};

function crear(intento: IntentoPago | null = INTENTO) {
  const repo = {
    buscarIntentoPorIdRequest: vi.fn().mockResolvedValue(intento),
    buscarPagoDeServicio: vi.fn().mockResolvedValue({ estado: 'pagado' }),
  } as unknown as PagosRepositorio;
  const sincronizar = { sincronizarIntentos: vi.fn().mockResolvedValue(undefined) } as unknown as SincronizarPagoService;
  return { useCase: new ProcesarRetornoUseCase(repo, sincronizar), repo, sincronizar };
}

describe('ProcesarRetornoUseCase', () => {
  it('sincroniza el intento del idRequest y devuelve el estado del pago del servicio', async () => {
    const { useCase, sincronizar } = crear();
    expect(await useCase.execute(ID_REQUEST)).toEqual({ servicioId: INTENTO.servicioId, estado: 'pagado' });
    expect(sincronizar.sincronizarIntentos).toHaveBeenCalledWith([INTENTO]);
  });

  it('un intento ya cerrado no se vuelve a consultar', async () => {
    const { useCase, sincronizar } = crear({ ...INTENTO, estado: 'fallido' });
    await useCase.execute(ID_REQUEST);
    expect(sincronizar.sincronizarIntentos).not.toHaveBeenCalled();
  });

  it.each([undefined, '', 'abc', '<script>alert(1)</script>', `${ID_REQUEST}0`])(
    'un idRequest ausente o con otro formato («%s») ni se busca en la base',
    async (valor) => {
      const { useCase, repo } = crear();
      expect(await useCase.execute(valor)).toEqual({ servicioId: null, estado: 'desconocido' });
      expect(repo.buscarIntentoPorIdRequest).not.toHaveBeenCalled();
    },
  );

  it('un idRequest que no existe → desconocido', async () => {
    expect(await crear(null).useCase.execute(ID_REQUEST)).toEqual({ servicioId: null, estado: 'desconocido' });
  });
});
