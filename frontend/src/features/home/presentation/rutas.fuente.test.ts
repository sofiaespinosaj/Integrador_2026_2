import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Rutas de la HU36: la barra inferior tiene Inicio, Mis servicios y Perfil; `servicios` vive dentro de (app) sin cambiar
// sus URLs; `solicitar`, `escanear-tarjeta` y `notificaciones` quedan fuera de (app), sin barra.
const ruta = (relativa: string) => new URL(`../../../app/${relativa}`, import.meta.url);
const leer = (relativa: string) => readFileSync(ruta(relativa), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('barra inferior', () => {
  const layout = sinComentarios(leer('(app)/_layout.tsx'));

  it('tiene tres pestañas, en orden, declaradas en un arreglo fácil de ampliar', () => {
    expect(layout).toContain('const PESTANAS');
    const orden = ["nombre: 'index'", "nombre: 'servicios'", "nombre: 'perfil'"].map((t) => layout.indexOf(t));
    expect(orden.every((i) => i > 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    expect(layout.match(/nombre: '/g)).toHaveLength(3);
  });

  it('textos de las pestañas y sin «Vehículos»', () => {
    expect(layout).toContain("titulo: 'Inicio'");
    expect(layout).toContain("titulo: 'Mis servicios'");
    expect(layout).toContain("titulo: 'Perfil'");
    expect(layout).not.toMatch(/Veh[ií]culos/);
  });

  it('reservar-lavado sigue oculta y la barra no sube con el teclado', () => {
    expect(layout).toContain('<Tabs.Screen name="reservar-lavado" options={{ href: null }} />');
    expect(layout).toContain('tabBarHideOnKeyboard: true');
  });

  it('respeta el safe area inferior y sigue oculta mientras el perfil no esté completo', () => {
    expect(layout).toContain('60 + insets.bottom');
    expect(layout).toContain("display: perfilCompletado ? 'flex' : 'none'");
  });
});

describe('rutas', () => {
  const raiz = sinComentarios(leer('_layout.tsx'));

  it('servicios vive bajo (app) con las mismas pantallas, y la carpeta vieja ya no existe', () => {
    for (const archivo of ['_layout.tsx', 'index.tsx', '[id]/index.tsx', '[id]/editar.tsx']) {
      expect(existsSync(ruta(`(app)/servicios/${archivo}`)), archivo).toBe(true);
      expect(existsSync(ruta(`servicios/${archivo}`)), `servicios/${archivo}`).toBe(false);
    }
  });

  it('el layout raíz ya no declara servicios y sí notificaciones, solicitar y escanear-tarjeta (fuera de la barra)', () => {
    expect(raiz).not.toContain('name="servicios"');
    for (const nombre of ['notificaciones', 'solicitar', 'escanear-tarjeta']) {
      expect(raiz).toContain(`<Stack.Screen name="${nombre}" />`);
      expect(existsSync(ruta(`(app)/${nombre}.tsx`)), `(app)/${nombre}`).toBe(false);
    }
  });

  it('los enlaces a /servicios de otras pantallas siguen apuntando a la misma URL', () => {
    expect(sinComentarios(leer('cuenta/eliminar.tsx'))).toContain("router.push('/servicios' as never)");
    expect(sinComentarios(leer('cuenta/revocar.tsx'))).toContain("router.push('/servicios' as never)");
  });

  it('lavadero/editar está declarada dentro del Stack.Protected de conSesion', () => {
    const bloqueConSesion = raiz.match(/<Stack\.Protected guard=\{estado === 'conSesion'\}>([\s\S]*?)<\/Stack\.Protected>/);
    expect(bloqueConSesion?.[1]).toContain('<Stack.Screen name="lavadero/editar" />');
  });
});
