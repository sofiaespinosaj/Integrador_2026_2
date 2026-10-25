import { ConflictException, Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import type { CambioDeEstado } from '../application/motor-estados.gateway.js';
import { MSG_INSPECCION_FINAL_NO_CERRADA, MSG_REPORTE_COMPARATIVO_NO_VALIDADO, MSG_REPORTE_NO_ACEPTADO } from '../domain/mensajes-transicion.js';
import { SupabaseMotorEstadosGateway } from './supabase-motor-estados.gateway.js';

// HU19 · T55 · RH19-52. El gateway traduce el SQLSTATE `ES426` de la base (capa 2 del candado hacia `vehiculo_entregado`, migración E) al mismo 409 que la precondición
// del backend. Se amplía en un archivo aparte: ni el spec de HU09 ni el de HU18 se editan.
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));
const config = { getOrThrow: (c: string) => (c === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'llave') } as unknown as ConfigService;
const CAMBIO: CambioDeEstado = {
  servicioId: '11111111-1111-4111-8111-111111111111',
  estadoEsperado: 'en_camino_regreso',
  estadoDestino: 'vehiculo_entregado',
  actorId: '33333333-3333-4333-8333-333333333333',
  rol: 'conductor',
  motivo: null,
  conductorId: null,
};
function crear(respuesta: { data?: unknown; error?: unknown }) {
  vi.mocked(createClient).mockReturnValue({ rpc: vi.fn(async () => ({ data: null, error: null, ...respuesta })) } as never);
  return new SupabaseMotorEstadosGateway(config);
}

describe('ES426 en el gateway del motor', () => {
  let errores: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.clearAllMocks();
    errores = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => errores.mockRestore());

  it.each(['reporte_comparativo_no_validado', null, 'otra_cosa'])('ES426 (hint %s) → 409 con el mensaje del reporte comparativo, sin registrar un error', async (hint) => {
    const falla = await crear({ error: { code: 'ES426', hint, message: 'texto de la base', details: null } }).cambiar(CAMBIO).catch((e) => e);
    expect(falla).toBeInstanceOf(ConflictException);
    expect(falla.message).toBe(MSG_REPORTE_COMPARATIVO_NO_VALIDADO);
    expect(errores).not.toHaveBeenCalled();
  });

  it('ES424 y ES425 siguen igual, con sus mensajes', async () => {
    const e424 = await crear({ error: { code: 'ES424', hint: 'reporte_no_aceptado', message: 'x', details: null } }).cambiar(CAMBIO).catch((e) => e);
    const e425 = await crear({ error: { code: 'ES425', hint: 'inspeccion_final_no_cerrada', message: 'x', details: null } }).cambiar(CAMBIO).catch((e) => e);
    expect(e424.message).toBe(MSG_REPORTE_NO_ACEPTADO);
    expect(e425.message).toBe(MSG_INSPECCION_FINAL_NO_CERRADA);
  });

  it('el texto crudo de la base no sale en la respuesta', async () => {
    const falla = await crear({ error: { code: 'ES426', hint: 'x', message: 'texto de la base con datos', details: null } }).cambiar(CAMBIO).catch((e) => e);
    expect(JSON.stringify(falla.getResponse())).not.toMatch(/texto de la base/);
  });
});
