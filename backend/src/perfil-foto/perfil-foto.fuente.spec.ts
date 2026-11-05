import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// HU44 · contratos de fuente del módulo perfil-foto (T-06 en adelante). Leen el código tal como está escrito.
const RAIZ = __dirname.replace(/\\/g, '/');

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    return statSync(ruta).isDirectory() ? archivos(ruta) : [ruta];
  });
}
const produccion = archivos(RAIZ).filter((f) => f.endsWith('.ts') && !/[.]spec[.]ts$/.test(f) && !f.replace(/\\/g, '/').includes('/testing/'));
const leer = (f: string) => readFileSync(f, 'utf8');

describe('HU44 · contratos de fuente de perfil-foto', () => {
  it('hay archivos de producción que revisar', () => {
    expect(produccion.length).toBeGreaterThan(8);
  });

  it('sin console.* (se usa el Logger de Nest)', () => {
    for (const f of produccion) expect(leer(f), f).not.toMatch(/\bconsole\./);
  });

  it('el bucket de perfiles es perfiles-fotos y no se mezcla con los de inspección, evidencias ni identidad', () => {
    for (const f of produccion) expect(leer(f), f).not.toMatch(/inspecciones-fotos|evidencias_lavado|['"`]identidad['"`]/);
    expect(leer(produccion.find((f) => f.endsWith('supabase-almacen-fotos-perfil.ts'))!)).toContain("'perfiles-fotos'");
  });

  it('no usa foto_perfil_url ni las columnas biométricas de HU31 (D-2, RF-03.3)', () => {
    for (const f of produccion) expect(leer(f), f).not.toMatch(/foto_perfil_url|foto_cedula_url|reconocimiento_facial_url|verificaciones_rostro/);
  });

  it('los registros del Logger no interpolan rutas, ids ni mensajes de error', () => {
    for (const f of produccion.filter((x) => x.includes('infrastructure'))) {
      const fuente = leer(f);
      const llamadas = fuente.match(/this\.logger\.\w+\([^;]*\);/g) ?? [];
      for (const l of llamadas) expect(l, `${f}: ${l}`).not.toMatch(/\$\{(ruta|userId|user_id|error\.message|e\.message|mensaje)/);
    }
  });

  it('las URLs firmadas se piden solo desde el almacén (ningún otro archivo llama a createSignedUrl)', () => {
    for (const f of produccion) {
      if (f.endsWith('supabase-almacen-fotos-perfil.ts')) continue;
      expect(leer(f), f).not.toContain('createSignedUrl');
    }
  });

  it('la llave de servicio solo se lee en cliente-admin.ts', () => {
    for (const f of produccion) {
      if (f.endsWith('cliente-admin.ts')) continue;
      expect(leer(f), f).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    }
  });
});
