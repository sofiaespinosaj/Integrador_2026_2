import { describe, expect, it } from 'vitest';
import {
  AVISO_NO_SE_DESHACE,
  AVISO_PQRS,
  CODIGOS_BLOQUEO,
  PALABRA_CONFIRMACION,
  clasificarError,
  confirmacionValida,
  mensajeCuentaEliminada,
  textoBotonEliminar,
  textosQueSeBorra,
  textosQueSeConserva,
  ETIQUETA_REAUTORIZAR,
  TEXTOS_REVOCAR,
  TEXTO_DESACTIVADA,
  TEXTO_PASO_VERIFICAR,
  puedeAutorizar,
} from './cuenta';

const respuesta = (status: number, code?: string, message = 'texto del servidor') => ({
  response: { status, data: { statusCode: status, message, ...(code ? { code } : {}) } },
});
const mensajeDe = (e: unknown) => (e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'No se pudo conectar con el servidor';

describe('confirmación (RF-03)', () => {
  it('la palabra es ELIMINAR', () => {
    expect(PALABRA_CONFIRMACION).toBe('ELIMINAR');
  });

  it.each(['ELIMINAR', 'eliminar', 'Eliminar', '  eliminar  ', '\tELIMINAR\n'])('«%s» habilita el botón', (texto) => {
    expect(confirmacionValida(texto)).toBe(true);
  });

  it.each(['', '   ', 'ELIMINA', 'ELIMINARR', 'ELIMINAR CUENTA', 'ELI MINAR', 'borrar'])('«%s» no lo habilita', (texto) => {
    expect(confirmacionValida(texto)).toBe(false);
  });
});

describe('textos de la pantalla', () => {
  it('avisan que no se puede deshacer y que las PQRS abiertas no podrán responderse (RF-16)', () => {
    expect(AVISO_NO_SE_DESHACE).toMatch(/no se puede deshacer/);
    expect(AVISO_PQRS).toMatch(/PQRS/);
    expect(AVISO_PQRS).toMatch(/no podrán responderse/);
  });

  it('lo que se borra y se conserva depende del rol, y nunca queda vacío ni con undefined o NaN', () => {
    for (const rol of ['cliente', 'conductor', null]) {
      for (const lista of [textosQueSeBorra(rol), textosQueSeConserva(rol)]) {
        expect(lista.length).toBeGreaterThan(0);
        for (const texto of lista) expect(texto).not.toMatch(/undefined|NaN|null/);
      }
    }
    expect(textosQueSeBorra('cliente').join(' ')).toMatch(/vehículos/);
    expect(textosQueSeBorra('conductor').join(' ')).toMatch(/licencia/);
    expect(textosQueSeBorra('cliente').join(' ')).toMatch(/cédula/);
  });

  it('el aviso final NO afirma que Didit ya borró las fotos mientras esté pendiente (RF-80)', () => {
    expect(mensajeCuentaEliminada(false)).toBe('Tu cuenta fue eliminada.');
    expect(mensajeCuentaEliminada(true)).toMatch(/^Tu cuenta fue eliminada\./);
    expect(mensajeCuentaEliminada(true)).toMatch(/puede tardar/);
    expect(mensajeCuentaEliminada(true)).not.toMatch(/ya (fueron|se) borr/i);
  });
});

describe('clasificarError', () => {
  it.each(CODIGOS_BLOQUEO)('409 %s → bloqueo con el mensaje del servidor', (codigo) => {
    const e = clasificarError(respuesta(409, codigo, 'mensaje del servidor'), mensajeDe);
    expect(e).toMatchObject({ tipo: 'bloqueo', codigo, mensaje: 'mensaje del servidor' });
  });

  it('SERVICIOS_SOLICITADOS y SERVICIO_EN_CURSO ofrecen «Ver mis servicios»; PAGO_PENDIENTE no', () => {
    expect(clasificarError(respuesta(409, 'SERVICIOS_SOLICITADOS'), mensajeDe)).toMatchObject({ accion: 'verServicios' });
    expect(clasificarError(respuesta(409, 'SERVICIO_EN_CURSO'), mensajeDe)).toMatchObject({ accion: 'verServicios' });
    expect(clasificarError(respuesta(409, 'PAGO_PENDIENTE'), mensajeDe)).toMatchObject({ accion: 'ninguna' });
  });

  it('un 409 con otro código (p. ej. PQRS_ABIERTA, que ya no bloquea) NO es un bloqueo', () => {
    expect(clasificarError(respuesta(409, 'PQRS_ABIERTA'), mensajeDe).tipo).toBe('otro');
    expect(clasificarError(respuesta(409), mensajeDe).tipo).toBe('otro');
  });

  it('500 ELIMINACION_FALLIDA → fallida; 500 sin code → otro', () => {
    expect(clasificarError(respuesta(500, 'ELIMINACION_FALLIDA'), mensajeDe).tipo).toBe('fallida');
    expect(clasificarError(respuesta(500), mensajeDe).tipo).toBe('otro');
  });

  it('503 (con cualquier code) → noDisponible', () => {
    expect(clasificarError(respuesta(503, 'ELIMINACION_NO_DISPONIBLE'), mensajeDe).tipo).toBe('noDisponible');
    expect(clasificarError(respuesta(503, 'ESTADO_CUENTA_NO_DISPONIBLE'), mensajeDe).tipo).toBe('noDisponible');
  });

  it('sin respuesta (modo avión, servidor apagado) → sinConexion', () => {
    const e = clasificarError(new Error('Network Error'), () => 'No se pudo conectar con el servidor');
    expect(e).toEqual({ tipo: 'sinConexion', mensaje: 'No se pudo conectar con el servidor' });
  });

  it('403 de administrador y otros errores → otro, con el mensaje del servidor', () => {
    expect(clasificarError(respuesta(403, undefined, 'Un administrador no puede eliminar su cuenta desde la app'), mensajeDe)).toEqual({
      tipo: 'otro',
      mensaje: 'Un administrador no puede eliminar su cuenta desde la app',
    });
  });

  it('no revienta con errores raros', () => {
    for (const raro of [null, undefined, 'x', 42, {}]) {
      expect(() => clasificarError(raro, () => 'Ocurrió un error inesperado. Intenta de nuevo')).not.toThrow();
    }
  });
});

describe('textoBotonEliminar', () => {
  it('«Reintentar» solo cuando quedó a medias o no llegó al servidor', () => {
    expect(textoBotonEliminar(null)).toBe('Eliminar definitivamente');
    expect(textoBotonEliminar({ tipo: 'fallida', mensaje: 'x' })).toBe('Reintentar');
    expect(textoBotonEliminar({ tipo: 'sinConexion', mensaje: 'x' })).toBe('Reintentar');
    expect(textoBotonEliminar({ tipo: 'bloqueo', codigo: 'PAGO_PENDIENTE', mensaje: 'x', accion: 'ninguna' })).toBe(
      'Eliminar definitivamente',
    );
  });
});

describe('entrega 2: revocar, cuenta desactivada y reactivar', () => {
  it('lo que pasa al revocar dice que la cuenta se desactiva (no se elimina), que se puede reactivar y NO afirma que Didit ya borró sus copias', () => {
    const texto = TEXTOS_REVOCAR.join(' ');
    expect(texto).toMatch(/desactivada/);
    expect(texto).toMatch(/reactivarla/);
    expect(texto).toMatch(/historial de servicios se conserva/);
    expect(texto).toMatch(/Eliminar mi cuenta/);
    expect(texto).toMatch(/puede tardar/);
    expect(texto).not.toMatch(/ya (fueron|se) borr/i);
  });

  it('los textos de la pantalla de cuenta desactivada explican los dos pasos y nunca llevan undefined, NaN ni el rol', () => {
    for (const texto of [...TEXTOS_REVOCAR, TEXTO_DESACTIVADA, ETIQUETA_REAUTORIZAR, TEXTO_PASO_VERIFICAR]) {
      expect(texto).not.toMatch(/undefined|NaN|null|cliente|conductor/i);
    }
    expect(TEXTO_DESACTIVADA).toMatch(/autoriza de nuevo/);
    expect(TEXTO_DESACTIVADA).toMatch(/verifica tu identidad/);
  });

  it('«Autorizar y continuar» solo con la casilla marcada y con la versión del documento cargada', () => {
    expect(puedeAutorizar(true, '1.0')).toBe(true);
    expect(puedeAutorizar(false, '1.0')).toBe(false);
    expect(puedeAutorizar(true, null)).toBe(false);
    expect(puedeAutorizar(false, null)).toBe(false);
  });
});
