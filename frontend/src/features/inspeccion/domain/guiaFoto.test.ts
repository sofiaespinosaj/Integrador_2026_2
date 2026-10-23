import { describe, expect, it } from 'vitest';
import { estadoDeGuia, TEXTO_GUIA_NO_DISPONIBLE, TEXTO_SIN_FOTO_INICIAL } from './guiaFoto';

// HU18 · T31b · RH18-20, RH18-22, D7, D17. La guía distingue tres casos: hay foto inicial, NO hay (no es un error) y no se pudo saber.
describe('estadoDeGuia', () => {
  it('con foto: conserva la URL firmada', () => {
    expect(estadoDeGuia({ disponible: true, url: 'https://x/y.jpg', expiraEnSegundos: 180 })).toEqual({ tipo: 'con_foto', url: 'https://x/y.jpg' });
  });

  it('sin foto inicial de ese ángulo (disponible: false) → «sin_foto», NO un error', () => {
    expect(estadoDeGuia({ disponible: false })).toEqual({ tipo: 'sin_foto' });
  });

  it('una respuesta rota nunca se toma por «sin foto» ni inventa una URL', () => {
    for (const rota of [null, undefined, {}, { disponible: true }, { disponible: true, url: '' }, { disponible: true, url: 5 }, { disponible: 'si', url: 'x' }, 'x']) {
      expect(estadoDeGuia(rota as never)).toEqual({ tipo: 'error' });
    }
  });

  it('los textos son los del diseño y no hablan de otra HU ni de errores técnicos', () => {
    expect(TEXTO_SIN_FOTO_INICIAL).toBe('Sin foto inicial de este ángulo');
    expect(TEXTO_GUIA_NO_DISPONIBLE).toBe('No se pudo cargar la foto inicial');
    for (const t of [TEXTO_SIN_FOTO_INICIAL, TEXTO_GUIA_NO_DISPONIBLE]) expect(t).not.toMatch(/evidencias? del lavado|veh[ií]culo terminado|undefined|null|NaN/i);
  });
});
