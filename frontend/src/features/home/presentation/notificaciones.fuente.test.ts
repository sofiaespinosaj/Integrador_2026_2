import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('campana y pantalla de notificaciones', () => {
  const pantalla = sinComentarios(leer('../../../app/notificaciones.tsx'));
  const raiz = sinComentarios(leer('../../../app/_layout.tsx'));
  const home = sinComentarios(leer('./HomeCliente.tsx'));

  it('la pantalla dice «Aún no tienes notificaciones», tiene flecha para volver y no inventa datos', () => {
    expect(pantalla).toContain('Aún no tienes notificaciones');
    expect(pantalla).toContain('encabezadoFijo');
    expect(pantalla).toContain('onVolver={volver}');
    expect(pantalla).toContain("router.canGoBack() ? router.back() : router.replace('/' as Href)");
    expect(pantalla).not.toMatch(/#[0-9a-fA-F]{3,8}\b|fontFamily|fontSize\s*:/);
  });

  it('está en la raíz (fuera de (app)) y solo con sesión completa', () => {
    const bloque = raiz.slice(raiz.indexOf("guard={estado === 'conSesion'}"));
    expect(bloque.slice(0, bloque.indexOf('</Stack.Protected>'))).toContain('<Stack.Screen name="notificaciones" />');
  });

  it('la campana lleva a /notificaciones y el avatar al perfil', () => {
    expect(home).toContain("router.push('/notificaciones' as Href)");
    expect(home).toContain("router.navigate('/perfil' as Href)");
  });
});
