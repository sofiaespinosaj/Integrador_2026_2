import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LimitadorCambiosEnMemoria } from './limitador-cambios-en-memoria.js';
import { SupabasePerfilDeUsuario } from './supabase-perfil-de-usuario.js';
import { SupabaseRepositorioFotosPerfil } from './supabase-repositorio-fotos-perfil.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'llave-de-servicio-de-prueba'),
} as unknown as ConfigService;

const USUARIO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RUTA = `${USUARIO}/33333333-3333-4333-8333-333333333333.jpg`;

// Cadena mínima del cliente de PostgREST: from(t).select().eq().maybeSingle() / upsert() / delete().eq()
function cliente(resultado: { data?: unknown; error?: unknown } = {}) {
  const r = { data: null, error: null, ...resultado };
  const eq = vi.fn((..._args: unknown[]) => Object.assign(Promise.resolve(r), { maybeSingle: async () => r }));
  const select = vi.fn(() => ({ eq }));
  const upsert = vi.fn(async () => r);
  const del = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select, upsert, delete: del }));
  vi.mocked(createClient).mockReturnValue({ from } as never);
  return { from, select, eq, upsert, del };
}

describe('SupabaseRepositorioFotosPerfil', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    vi.restoreAllMocks();
  });

  it('obtener lee ruta y rol de fotos_perfil por user_id', async () => {
    const c = cliente({ data: { ruta: RUTA, rol: 'conductor' } });
    const repo = new SupabaseRepositorioFotosPerfil(config);
    expect(await repo.obtener(USUARIO)).toEqual({ ruta: RUTA, rol: 'conductor' });
    expect(c.from).toHaveBeenCalledWith('fotos_perfil');
    expect(c.select).toHaveBeenCalledWith('ruta, rol');
    expect(c.eq).toHaveBeenCalledWith('user_id', USUARIO);
  });

  it('obtener devuelve null sin fila o con datos que no son válidos (rol raro, ruta vacía)', async () => {
    cliente({ data: null });
    expect(await new SupabaseRepositorioFotosPerfil(config).obtener(USUARIO)).toBeNull();
    cliente({ data: { ruta: RUTA, rol: 'admin' } });
    expect(await new SupabaseRepositorioFotosPerfil(config).obtener(USUARIO)).toBeNull();
    cliente({ data: { ruta: 5, rol: 'cliente' } });
    expect(await new SupabaseRepositorioFotosPerfil(config).obtener(USUARIO)).toBeNull();
  });

  it('guardar hace upsert por user_id con la ruta (nunca una URL) y el rol', async () => {
    const c = cliente();
    await new SupabaseRepositorioFotosPerfil(config).guardar(USUARIO, 'cliente', RUTA);
    const [fila, opciones] = c.upsert.mock.calls[0] as unknown as [Record<string, unknown>, unknown];
    expect(fila).toMatchObject({ user_id: USUARIO, rol: 'cliente', ruta: RUTA });
    expect(String(fila.ruta)).not.toMatch(/^https?:/);
    expect(opciones).toEqual({ onConflict: 'user_id' });
  });

  it('quitar borra por user_id', async () => {
    const c = cliente();
    await new SupabaseRepositorioFotosPerfil(config).quitar(USUARIO);
    expect(c.del).toHaveBeenCalled();
    expect(c.eq).toHaveBeenCalledWith('user_id', USUARIO);
  });

  it('un error de la base sale como 503 genérico y el registro no trae el texto de la base ni la ruta', async () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    cliente({ error: { code: '42501', message: `permission denied ${RUTA}` } });
    const repo = new SupabaseRepositorioFotosPerfil(config);
    for (const op of [() => repo.obtener(USUARIO), () => repo.guardar(USUARIO, 'cliente', RUTA), () => repo.quitar(USUARIO)]) {
      await expect(op()).rejects.toMatchObject({ response: { code: 'ALMACENAMIENTO_NO_DISPONIBLE' } });
    }
    const texto = registro.mock.calls.map((x) => String(x[0])).join(' ');
    expect(texto).toContain('42501');
    expect(texto).not.toContain('permission denied');
    expect(texto).not.toContain(USUARIO);
  });
});

describe('SupabasePerfilDeUsuario', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    vi.restoreAllMocks();
  });

  it('cliente → tabla clientes; conductor → tabla conductores; solo pide id', async () => {
    const c1 = cliente({ data: { id: 'x' } });
    expect(await new SupabasePerfilDeUsuario(config).existe(USUARIO, 'cliente')).toBe(true);
    expect(c1.from).toHaveBeenCalledWith('clientes');
    expect(c1.select).toHaveBeenCalledWith('id');
    expect(c1.eq).toHaveBeenCalledWith('user_id', USUARIO);
    const c2 = cliente({ data: { id: 'y' } });
    expect(await new SupabasePerfilDeUsuario(config).existe(USUARIO, 'conductor')).toBe(true);
    expect(c2.from).toHaveBeenCalledWith('conductores');
  });

  it('sin fila → false', async () => {
    cliente({ data: null });
    expect(await new SupabasePerfilDeUsuario(config).existe(USUARIO, 'cliente')).toBe(false);
  });

  it('error de la base → 503', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    cliente({ error: { code: 'XX000', message: 'boom' } });
    await expect(new SupabasePerfilDeUsuario(config).existe(USUARIO, 'cliente')).rejects.toMatchObject({ response: { code: 'ALMACENAMIENTO_NO_DISPONIBLE' } });
  });
});

describe('LimitadorCambiosEnMemoria', () => {
  it('permite 10 cambios por hora por usuario y avisa cuánto esperar (subir y quitar usan el mismo contador)', () => {
    let t = 0;
    const l = new LimitadorCambiosEnMemoria(undefined, undefined, () => t);
    for (let i = 0; i < 10; i += 1) expect(l.intentar(USUARIO)).toEqual({ permitido: true });
    expect(l.intentar(USUARIO)).toEqual({ permitido: false, esperaSegundos: 3600 });
    expect(l.intentar('otro-usuario')).toEqual({ permitido: true });
    t = 3_600_001;
    expect(l.intentar(USUARIO)).toEqual({ permitido: true });
  });
});
