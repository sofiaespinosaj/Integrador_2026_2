import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// HU44 · contratos de fuente de la foto de perfil (T-11). Leen el código tal como está escrito.
const RAIZ = resolve(__dirname);
const SRC = resolve(__dirname, '..', '..');
const APP_JSON = resolve(__dirname, '..', '..', '..', 'app.json');

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    return statSync(ruta).isDirectory() ? archivos(ruta) : [ruta];
  });
}
const sinComentarios = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
const todos = archivos(RAIZ);
const produccion = todos.filter((f) => /[.]tsx?$/.test(f) && !/[.]test[.]ts$/.test(f));
const leer = (f: string) => readFileSync(f, 'utf8');
const de = (nombre: string) => produccion.find((f) => f.replace(/\\/g, '/').endsWith(nombre))!;

describe('HU44 · foto de perfil: contratos de fuente', () => {
  it('hay archivos de producción que revisar', () => {
    expect(produccion.length).toBeGreaterThanOrEqual(9);
  });

  it('sin console.* ni fontFamily', () => {
    for (const f of produccion) {
      const c = sinComentarios(leer(f));
      expect(c, f).not.toMatch(/\bconsole\./);
      expect(c, f).not.toMatch(/fontFamily/);
    }
  });

  it('sin colores hexadecimales sueltos: todo sale de los tokens de tema (los rgba de los fondos de modal siguen el patrón de HU36)', () => {
    for (const f of produccion) expect(sinComentarios(leer(f)), f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('no usa manipulateAsync (deprecado en SDK 58): solo la API nueva', () => {
    for (const f of produccion) expect(sinComentarios(leer(f)), f).not.toContain('manipulateAsync');
    const prepara = sinComentarios(leer(de('prepararFotoPerfil.ts')));
    expect(prepara).toContain('ImageManipulator.manipulate(');
    expect(prepara).toContain('renderAsync');
    expect(prepara).toContain('saveAsync');
  });

  it('no toca foto_perfil_url ni las columnas biométricas de HU31 (D-2, RF-03.3)', () => {
    for (const f of produccion) expect(sinComentarios(leer(f)), f).not.toMatch(/foto_perfil_url|foto_cedula_url|reconocimiento_facial_url|fotoPerfilUrl/);
  });

  it('sin textos de ejemplo ni personas inventadas (RNF-05)', () => {
    for (const f of produccion) expect(sinComentarios(leer(f)), f).not.toMatch(/Alejandro|Carlos|Juan Pérez|ABC-?123|XYZ-?789|Lorem|placeholder\.com|unsplash|pravatar/i);
  });

  it('la foto no se guarda en el disco del teléfono: expo-image con cachePolicy="none" (R-08)', () => {
    const avatar = sinComentarios(leer(de('AvatarPerfil.tsx')));
    expect(avatar).toContain("from 'expo-image'");
    expect(avatar).toContain('cachePolicy="none"');
  });

  it('la hoja ofrece Tomar foto, Elegir de la galería, Quitar foto (solo si hay foto) y Cancelar; los permisos negados ofrecen Abrir ajustes', () => {
    const hoja = sinComentarios(leer(de('HojaCambiarFoto.tsx')));
    for (const t of ['Tomar foto', 'Elegir de la galería', 'Quitar foto', 'Cancelar', 'Abrir ajustes']) expect(hoja, t).toContain(t);
    expect(hoja).toMatch(/puedeQuitar\s*\?/);
    expect(hoja).toContain('Linking.openSettings');
    expect(hoja).toContain('onRequestClose={onCerrar}');
    expect(hoja).toMatch(/Pressable style=\{styles\.fondo\} onPress=\{onCerrar\}/);
  });

  it('quitar pide confirmación antes de borrar', () => {
    const avatar = sinComentarios(leer(de('AvatarPerfil.tsx')));
    expect(avatar).toContain('¿Quitar tu foto de perfil?');
    expect(avatar).toMatch(/Alert\.alert\([\s\S]*?foto\.quitar\(\)/);
  });

  it('accesibilidad: el avatar tiene etiqueta y área táctil de al menos 44 dp; las opciones de la hoja miden al menos 44 dp', () => {
    const avatar = sinComentarios(leer(de('AvatarPerfil.tsx')));
    expect(avatar).toContain('accessibilityLabel="Foto de perfil. Toca para cambiarla"');
    const lado = Number(/const LADO = (\d+)/.exec(avatar)?.[1]);
    expect(lado + 12).toBeGreaterThanOrEqual(44);
    expect(sinComentarios(leer(de('HojaCambiarFoto.tsx')))).toMatch(/minHeight:\s*(4[4-9]|[5-9]\d)/);
  });

  it('el hook evita dobles envíos y no actualiza el estado si la pantalla se cerró', () => {
    const hook = sinComentarios(leer(de('useFotoPerfil.ts')));
    expect(hook).toContain('ocupado.current');
    expect(hook).toContain('vivo.current');
    expect(hook).toContain('cargaN');
    expect(hook).toContain('recuperarResultadoPendiente');
  });

  it('la cámara es del sistema con recorte cuadrado, sin EXIF y frontal por defecto', () => {
    const sel = sinComentarios(leer(de('seleccionarFoto.ts')));
    expect(sel).toMatch(/allowsEditing:\s*true/);
    expect(sel).toMatch(/aspect:\s*\[1,\s*1\]/);
    expect(sel).toMatch(/exif:\s*false/);
    expect(sel).toContain('CameraType.front');
  });

  it('la API usa solo /perfil/foto y envía el archivo en el campo `file`', () => {
    const api = sinComentarios(leer(de('fotoPerfilApi.ts')));
    expect(api.match(/'\/perfil\/foto'/g)?.length).toBe(3);
    expect(api).toContain("formulario.append('file'");
    expect(api).not.toMatch(/fields|userId|usuarioId/);
  });

  describe('integración en archivos compartidos', () => {
    const perfil = sinComentarios(readFileSync(join(SRC, 'app', '(app)', 'perfil.tsx'), 'utf8'));

    it('perfil.tsx monta <AvatarPerfil/> una sola vez y solo para cliente y conductor', () => {
      expect(perfil.match(/<AvatarPerfil\b/g)?.length).toBe(1);
      expect(perfil).toMatch(/user\.role === 'cliente' \|\| esConductor \? <AvatarPerfil/);
    });

    // HU44 · RF-15: el conductor solo puede CAMBIAR su foto; «Quitar foto» no se le ofrece (el servidor también lo impide con 403).
    it('el conductor no ve «Quitar foto»: perfil.tsx pasa permiteQuitar solo a quien no es conductor y el avatar lo respeta', () => {
      const avatar = sinComentarios(leer(de('AvatarPerfil.tsx')));
      expect(perfil).toContain('permiteQuitar={!esConductor}');
      expect(avatar).toContain('permiteQuitar = true');
      expect(avatar).toContain('puedeQuitar={permiteQuitar && foto.puedeQuitar}');
    });

    it('app.json declara el plugin expo-image-picker con textos de permiso en español, y el de cámara coincide con el de expo-camera', () => {
      const plugins = (JSON.parse(readFileSync(APP_JSON, 'utf8')) as { expo: { plugins: unknown[] } }).expo.plugins;
      const por = (n: string) => plugins.find((p) => Array.isArray(p) && p[0] === n) as [string, Record<string, unknown>] | undefined;
      const picker = por('expo-image-picker');
      expect(picker).toBeDefined();
      expect(String(picker![1].photosPermission)).toMatch(/LavaCarTi.*fotos/);
      expect(String(picker![1].cameraPermission)).toMatch(/LavaCarTi.*cámara/);
      expect(picker![1].microphonePermission).toBe(false);
      expect(picker![1].cameraPermission).toBe(por('expo-camera')![1].cameraPermission);
    });
  });
});
