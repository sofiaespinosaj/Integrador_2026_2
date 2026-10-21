import { ConflictException, Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import type { CambioDeEstado } from '../application/motor-estados.gateway.js';
import { MSG_INSPECCION_FINAL_NO_CERRADA, MSG_REPORTE_NO_ACEPTADO } from '../domain/mensajes-transicion.js';
import { SupabaseMotorEstadosGateway } from './supabase-motor-estados.gateway.js';

// HU18 · T24 · RH18-51, RH18-58. El gateway traduce el SQLSTATE `ES425` de la base (capa 2 del candado hacia `vehiculo_entregado`, migración C) al
// mismo 409 que la precondición del backend. Se amplía en un archivo aparte: el spec de HU09 no se edita.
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

describe('ES425 en el gateway del motor', () => {
  let errores: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.clearAllMocks();
    errores = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => errores.mockRestore());

  it.each(['inspeccion_final_no_cerrada', null, 'otra_cosa'])('ES425 (hint %s) → 409 con el mensaje de la inspección final, sin registrar un error', async (hint) => {
    const falla = await crear({ error: { code: 'ES425', hint, message: 'texto de la base', details: null } }).cambiar(CAMBIO).catch((e) => e);
    expect(falla).toBeInstanceOf(ConflictException);
    expect(falla.message).toBe(MSG_INSPECCION_FINAL_NO_CERRADA);
    expect(errores).not.toHaveBeenCalled();
  });

  it('el mensaje es distinto del del reporte inicial (ES424 sigue igual)', async () => {
    expect(MSG_INSPECCION_FINAL_NO_CERRADA).not.toBe(MSG_REPORTE_NO_ACEPTADO);
    const falla = await crear({ error: { code: 'ES424', hint: 'reporte_no_aceptado', message: 'x', details: null } }).cambiar(CAMBIO).catch((e) => e);
    expect(falla.message).toBe(MSG_REPORTE_NO_ACEPTADO);
  });

  it('el texto crudo de la base no sale en la respuesta', async () => {
    const falla = await crear({ error: { code: 'ES425', hint: 'x', message: 'texto de la base con datos', details: null } }).cambiar(CAMBIO).catch((e) => e);
    expect(JSON.stringify(falla.getResponse())).not.toMatch(/texto de la base/);
  });
});
