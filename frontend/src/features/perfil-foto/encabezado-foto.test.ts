import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { notificarCambioFoto, suscribirseACambiosDeFoto, versionDeFoto } from './application/fotoPerfilAviso';

// HU44 — La foto de perfil al lado de la campana del encabezado de Inicio (cliente y conductor).
describe('aviso «mi foto cambió»', () => {
  it('cada cambio sube la versión y avisa a los suscritos', () => {
    const a = vi.fn();
    const baja = suscribirseACambiosDeFoto(a);
    const antes = versionDeFoto();
    notificarCambioFoto();
    notificarCambioFoto();
    expect(versionDeFoto()).toBe(antes + 2);
    expect(a).toHaveBeenCalledTimes(2);
    baja();
  });

  it('quien se da de baja deja de recibir avisos', () => {
    const a = vi.fn();
    const baja = suscribirseACambiosDeFoto(a);
    baja();
    notificarCambioFoto();
    expect(a).not.toHaveBeenCalled();
  });

  it('un oyente que falla no impide avisar a los demás ni rompe a quien avisa', () => {
    const malo = vi.fn(() => {
      throw new Error('falló');
    });
    const bueno = vi.fn();
    const b1 = suscribirseACambiosDeFoto(malo);
    const b2 = suscribirseACambiosDeFoto(bueno);
    expect(() => notificarCambioFoto()).not.toThrow();
    expect(bueno).toHaveBeenCalledTimes(1);
    b1();
    b2();
  });

  it('darse de baja dos veces no falla', () => {
    const baja = suscribirseACambiosDeFoto(() => undefined);
    baja();
    expect(() => baja()).not.toThrow();
  });
});

const SRC = resolve(__dirname, '..', '..');
const leer = (...p: string[]) => readFileSync(join(SRC, ...p), 'utf8');
const sinComentarios = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('contratos de fuente: foto en el encabezado', () => {
  const cliente = sinComentarios(leer('features', 'home', 'presentation', 'EncabezadoHome.tsx'));
  const conductor = sinComentarios(leer('features', 'conductor', 'presentation', 'EncabezadoConductor.tsx'));
  const avatar = sinComentarios(leer('features', 'perfil-foto', 'presentation', 'AvatarEncabezado.tsx'));
  const hook = sinComentarios(leer('features', 'perfil-foto', 'application', 'useMiFotoEncabezado.ts'));
  const perfilHook = sinComentarios(leer('features', 'perfil-foto', 'application', 'useFotoPerfil.ts'));

  it.each([
    ['cliente', cliente],
    ['conductor', conductor],
  ])('el encabezado del %s usa AvatarEncabezado dentro del mismo botón «Ir a mi perfil», junto a la campana', (_n, codigo) => {
    expect(codigo).toContain("AvatarEncabezado } from '@/features/perfil-foto/presentation/AvatarEncabezado'");
    expect(codigo).toContain('<AvatarEncabezado lado={36}>');
    const boton = /accessibilityLabel="Ir a mi perfil"[\s\S]*?<\/Pressable>/.exec(codigo)?.[0] ?? '';
    expect(boton).toContain('<AvatarEncabezado');
    // la campana sigue antes que el avatar
    expect(codigo.indexOf('bell-outline')).toBeLessThan(codigo.indexOf('<AvatarEncabezado'));
  });

  it('sin foto se conserva lo de siempre: iniciales (o ícono de persona en el cliente sin nombre)', () => {
    expect(cliente).toMatch(/<AvatarEncabezado lado=\{36\}>[\s\S]*?styles\.iniciales[\s\S]*?account-outline[\s\S]*?<\/AvatarEncabezado>/);
    expect(conductor).toMatch(/<AvatarEncabezado lado=\{36\}>[\s\S]*?styles\.iniciales[\s\S]*?<\/AvatarEncabezado>/);
  });

  it('el área táctil del botón sigue siendo de al menos 44 dp', () => {
    expect(cliente).toMatch(/boton:\s*\{\s*width:\s*44,\s*height:\s*44/);
    expect(conductor).toMatch(/boton:\s*\{\s*width:\s*44,\s*height:\s*44/);
  });

  it('no quedó el estilo de avatar viejo sin usar', () => {
    expect(cliente).not.toMatch(/\bavatar:\s*\{/);
    expect(conductor).not.toMatch(/\bavatar:\s*\{/);
  });

  it('el avatar usa expo-image sin caché en disco y cae a lo de siempre (iniciales o ícono) si la imagen falla', () => {
    expect(avatar).toContain('cachePolicy="none"');
    expect(avatar).toMatch(/\) : \(\s*children\s*\)/);
    expect(avatar).toContain('onError={() => {');
    expect(avatar).toContain('alFallarImagen()');
    expect(avatar).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('el hook pide la foto al abrir y al volver, pero no en cada visita: solo si cambió la foto o la URL tiene más de 4 minutos', () => {
    expect(hook).toContain('useFocusEffect');
    expect(hook).toContain('EDAD_MAXIMA_MS = 4 * 60 * 1000');
    expect(hook).toContain('useSyncExternalStore(suscribirseACambiosDeFoto');
    expect(hook).toMatch(/previa\.version === version/);
    expect(hook).toMatch(/Date\.now\(\) - previa\.en < EDAD_MAXIMA_MS/);
  });

  it('una imagen que falla pide una URL nueva UNA vez por visita (sin bucles) y un fallo de red conserva lo anterior', () => {
    expect(hook).toMatch(/if \(reintentoImagen\.current\) return;/);
    // el permiso de reintento se renueva SOLO al volver a la pantalla (efecto de foco aparte), no en cada recarga: sin bucles
    expect(hook.match(/reintentoImagen\.current = false/g)?.length).toBe(1);
    expect(hook).toMatch(/useCallback\(\(\) => \{\s*reintentoImagen\.current = false;\s*\}, \[\]\)/);
    expect(hook).toMatch(/if \(vigente\) return undefined;/);
    expect(hook).toMatch(/catch \{\s*\}/);
  });

  it('el perfil avisa a los encabezados cuando la foto se sube o se quita', () => {
    expect(perfilHook).toContain("import { notificarCambioFoto } from './fotoPerfilAviso'");
    expect(perfilHook.match(/notificarCambioFoto\(\)/g)?.length).toBe(2);
    expect(perfilHook).toMatch(/subir_ok[\s\S]*?notificarCambioFoto\(\)/);
    expect(perfilHook).toMatch(/await quitarMiFoto\(\);\s*notificarCambioFoto\(\)/);
  });

  it('solo cliente y conductor tienen este avatar (el administrador y el lavadero no usan estos encabezados)', () => {
    const indice = sinComentarios(leer('app', '(app)', 'index.tsx'));
    expect(indice).not.toContain('AvatarEncabezado');
  });
});
