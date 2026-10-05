import { ConflictException, ForbiddenException, InternalServerErrorException, Logger, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { SupabaseVehiculosRepositorio } from './supabase-vehiculos.repositorio.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'service-role-de-prueba'),
} as unknown as ConfigService;

// Simula las tres consultas de `eliminar`: el cliente por user_id, el vehículo por id y el DELETE.
function crear(opciones: { cliente?: unknown; vehiculo?: unknown; errorDelete?: unknown } = {}) {
  const { cliente = { id: 'cli-1' }, vehiculo = { id: 'veh-1', cliente_id: 'cli-1' }, errorDelete = null } = opciones;
  const from = vi.fn((tabla: string) => {
    let esDelete = false;
    const cadena: Record<string, unknown> = {
      select: () => cadena,
      delete: () => {
        esDelete = true;
        return cadena;
      },
      // El DELETE se cierra con .eq(); las lecturas, con .maybeSingle().
      eq: () => (esDelete ? Promise.resolve({ error: errorDelete }) : cadena),
      maybeSingle: () => Promise.resolve({ data: tabla === 'clientes' ? cliente : vehiculo, error: null }),
    };
    return cadena;
  });
  vi.mocked(createClient).mockReturnValue({ from } as never);
  return new SupabaseVehiculosRepositorio(config);
}

const intentar = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
  } catch (e) {
    return e as Error;
  }
  throw new Error('Se esperaba un error');
};

describe('SupabaseVehiculosRepositorio.eliminar (RF-31)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('con el código 23503 (llave foránea) responde 409 con el mensaje claro', async () => {
    const repo = crear({
      errorDelete: {
        code: '23503',
        message:
          'update or delete on table "vehiculos" violates foreign key constraint "servicios_vehiculo_id_fkey" on table "servicios"',
      },
    });
    const e = await intentar(repo.eliminar('veh-1', 'user-1'));
    expect(e).toBeInstanceOf(ConflictException);
    expect(e.message).toBe('Este vehículo tiene servicios asociados y no se puede eliminar');
  });

  it('se detecta por el CÓDIGO, no por el texto: 23503 con otro mensaje sigue siendo 409', async () => {
    const repo = crear({ errorDelete: { code: '23503', message: 'otro texto cualquiera' } });
    expect(await intentar(repo.eliminar('veh-1', 'user-1'))).toBeInstanceOf(ConflictException);
  });

  it('un texto de llave foránea con OTRO código NO se confunde: sigue siendo 500', async () => {
    const espia = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const repo = crear({ errorDelete: { code: '42501', message: 'violates foreign key constraint' } });
    const e = await intentar(repo.eliminar('veh-1', 'user-1'));
    expect(e).toBeInstanceOf(InternalServerErrorException);
    expect(e.message).toBe('No se pudo eliminar el vehículo de la base de datos.');
    espia.mockRestore();
  });

  it('cualquier otro error sigue respondiendo 500 con el mensaje de siempre', async () => {
    const espia = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const repo = crear({ errorDelete: { code: '08006', message: 'conexión perdida' } });
    const e = await intentar(repo.eliminar('veh-1', 'user-1'));
    expect(e).toBeInstanceOf(InternalServerErrorException);
    expect(espia).toHaveBeenCalled();
    espia.mockRestore();
  });

  it('sin error elimina y devuelve true (comportamiento que no cambia)', async () => {
    const espia = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const repo = crear();
    await expect(repo.eliminar('veh-1', 'user-1')).resolves.toBe(true);
    espia.mockRestore();
  });

  it('las comprobaciones previas siguen igual: vehículo ajeno → 403, inexistente → 404', async () => {
    const ajeno = crear({ vehiculo: { id: 'veh-1', cliente_id: 'cli-OTRO' } });
    expect(await intentar(ajeno.eliminar('veh-1', 'user-1'))).toBeInstanceOf(ForbiddenException);
    const inexistente = crear({ vehiculo: null });
    expect(await intentar(inexistente.eliminar('veh-9', 'user-1'))).toBeInstanceOf(NotFoundException);
  });
});
