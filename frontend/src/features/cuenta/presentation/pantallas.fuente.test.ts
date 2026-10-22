import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PALABRA_CONFIRMACION } from '../domain/cuenta';

// No hay librería de pruebas de componentes: estas pruebas leen el código de las pantallas de la HU33 para fijar reglas que
// no deben romperse por descuido (interfaz compartida, confirmación, sin mostrar el rol, enlaces en las pantallas previas).
const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('app/cuenta/eliminar.tsx', () => {
  const codigo = sinComentarios(leer('../../../app/cuenta/eliminar.tsx'));

  it('usa FondoLavado con barra fija y flecha de volver (safe area y encabezado compartidos)', () => {
    expect(codigo).toContain('<FondoLavado');
    expect(codigo).toContain('encabezadoFijo');
    expect(codigo).toContain('onVolver={() => router.back()}');
  });

  it('la tipografía sale de tema.ts: no escribe tamaños ni fuentes a mano', () => {
    expect(codigo).toContain("from '@/core/ui/tema'");
    expect(codigo).toContain('...tipografia.');
    expect(codigo).not.toMatch(/fontSize\s*:/);
    expect(codigo).not.toMatch(/fontFamily\s*:/);
  });

  it('la palabra de confirmación sale de la constante y el botón depende de confirmacionValida', () => {
    expect(codigo).not.toContain("'ELIMINAR'");
    expect(codigo).not.toContain('"ELIMINAR"');
    expect(PALABRA_CONFIRMACION).toBe('ELIMINAR');
    expect(codigo).toContain('confirmacionValida(texto)');
    expect(codigo).toContain('deshabilitado={!habilitado}');
  });

  it('avisa que no se puede deshacer y que las PQRS abiertas no podrán responderse (desde las constantes)', () => {
    expect(codigo).toContain('AVISO_NO_SE_DESHACE');
    expect(codigo).toContain('AVISO_PQRS');
    expect(codigo).toContain('textosQueSeBorra');
    expect(codigo).toContain('textosQueSeConserva');
  });

  it('el rol solo se usa para elegir el texto: nunca se muestra (RNF-06)', () => {
    expect(codigo).not.toMatch(/\{\s*user\??\.role\s*\}/);
    expect(codigo).not.toMatch(/Rol de cuenta|Tu rol/i);
  });

  it('el botón pasa a «Reintentar» por el dominio y «Ver mis servicios» solo con la acción del bloqueo', () => {
    expect(codigo).toContain('textoBotonEliminar(error)');
    expect(codigo).toContain("error.accion === 'verServicios'");
  });

  it('no usa el reloj del teléfono ni guarda nada en disco', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|AsyncStorage|SecureStore/);
  });
});

describe('app/eliminacion-pendiente.tsx', () => {
  const codigo = sinComentarios(leer('../../../app/eliminacion-pendiente.tsx'));

  it('ofrece terminar la eliminación con la misma llamada y cerrar sesión', () => {
    expect(codigo).toContain('useEliminarCuenta');
    expect(codigo).toContain('Terminar de eliminar');
    expect(codigo).toContain('Cerrar sesión');
    expect(codigo).toContain('<FondoLavado');
    expect(codigo).toContain('...tipografia.');
  });
});

describe('EnlaceEliminarCuenta', () => {
  const codigo = sinComentarios(leer('./EnlaceEliminarCuenta.tsx'));

  it('no se muestra al administrador y tiene área táctil de 44', () => {
    expect(codigo).toContain("user.role === 'admin'");
    expect(codigo).toContain('return null');
    expect(codigo).toContain('minHeight: 44');
    expect(codigo).toContain('accessibilityRole="link"');
  });

  it('abre la pantalla de eliminar', () => {
    expect(codigo).toContain("'/cuenta/eliminar'");
  });
});

describe('dónde aparece «Eliminar mi cuenta» (RF-01): solo con el perfil creado', () => {
  it('Mi perfil lo muestra UNA sola vez: en el modo «perfil completado», no en «Completa tu perfil»', () => {
    const codigo = sinComentarios(leer('../../../app/(app)/perfil.tsx'));
    expect(codigo.split('<EnlaceEliminarCuenta />').length - 1).toBe(1);
    expect(codigo).toContain("from '@/features/cuenta/presentation/EnlaceEliminarCuenta'");
    // El enlace va dentro del bloque que se muestra con el perfil completado, antes del modo de onboarding.
    expect(codigo.indexOf('<EnlaceEliminarCuenta />')).toBeLessThan(codigo.indexOf('titulo="Completa tu perfil"'));
  });

  it.each([
    ['completar registro (sin rol)', '../../../app/completar-registro.tsx'],
    ['aceptar políticas', '../../../app/aceptar-politicas.tsx'],
    ['verificar identidad', '../../../app/verifica-identidad.tsx'],
  ])('%s NO lo muestra (la cuenta aún no tiene perfil)', (_nombre, ruta) => {
    expect(sinComentarios(leer(ruta))).not.toContain('EnlaceEliminarCuenta');
  });
});

describe('navegación raíz (_layout.tsx)', () => {
  const layout = leer('../../../app/_layout.tsx');
  const sin = sinComentarios(layout);

  it('la pantalla de eliminación a medias va antes que las demás de estado (al cambiar de estado se abre la primera permitida)', () => {
    const pendiente = sin.indexOf("estado === 'eliminacionPendiente'");
    expect(pendiente).toBeGreaterThan(-1);
    expect(pendiente).toBeLessThan(sin.indexOf("estado === 'sinRol'"));
  });

  it('«cuenta» solo se abre con el perfil creado (conSesion) y va antes del visor legal', () => {
    const grupo = sin.indexOf('name="cuenta"');
    expect(grupo).toBeGreaterThan(-1);
    expect(grupo).toBeLessThan(sin.indexOf('name="legal/[doc]"'));
    const guardia = sin.slice(sin.lastIndexOf('<Stack.Protected', grupo), grupo);
    expect(guardia).toContain("estado === 'conSesion'"); // y, desde la entrega 2, también la pantalla de cuenta desactivada
    for (const e of ['sinRol', 'politicasPendientes', 'sinVerificar']) expect(guardia).not.toContain(e);
  });
});

describe('cierre de sesión tras eliminar', () => {
  it('cuentaEliminada cierra localmente con el aviso y NO llama a /auth/logout (la cuenta ya no existe)', () => {
    const contexto = sinComentarios(leer('../../auth/application/AuthContext.tsx'));
    const linea = contexto.split('\n').find((l) => l.includes('cuentaEliminada: (diditPendiente) =>'));
    expect(linea).toBeDefined();
    expect(linea).toContain('cerrarLocal(mensajeCuentaEliminada(');
    expect(linea).not.toContain('logout');
  });
});

describe('entrega 2: app/cuenta/revocar.tsx', () => {
  const codigo = sinComentarios(leer('../../../app/cuenta/revocar.tsx'));

  it('usa FondoLavado con barra fija y la tipografía de tema.ts, sin tamaños a mano', () => {
    expect(codigo).toContain('<FondoLavado');
    expect(codigo).toContain('encabezadoFijo');
    expect(codigo).toContain('...tipografia.');
    expect(codigo).not.toMatch(/fontSize\s*:/);
  });

  it('pide un toque de confirmación extra (Alert) antes de revocar y no revoca directamente al pulsar el botón', () => {
    expect(codigo).toContain('Alert.alert(');
    expect(codigo).toContain('onPress={confirmar}');
    expect(codigo).not.toContain('onPress={revocar}');
  });

  it('muestra los textos de las constantes y «Ver mis servicios» solo con la acción del bloqueo', () => {
    expect(codigo).toContain('TEXTOS_REVOCAR');
    expect(codigo).toContain("error.accion === 'verServicios'");
  });
});

describe('entrega 2: app/cuenta-desactivada.tsx', () => {
  const codigo = sinComentarios(leer('../../../app/cuenta-desactivada.tsx'));

  it('ofrece reactivar (autorizar de nuevo y verificar), eliminar la cuenta y cerrar sesión; nada más', () => {
    expect(codigo).toContain('useReactivarCuenta');
    expect(codigo).toContain('<BotonVerificacionDidit');
    expect(codigo).toContain('<EnlaceEliminarCuenta />');
    expect(codigo).toContain('Cerrar sesión');
    expect(codigo).not.toContain('router.replace');
  });

  it('la casilla empieza SIN marcar (la maneja el hook) y el botón depende de puedeAutorizar', () => {
    expect(codigo).toContain('<Casilla marcada={reactivacion.marcada} onCambiar={reactivacion.setMarcada}>');
    expect(codigo).toContain('puedeAutorizar(reactivacion.marcada');
    expect(codigo).not.toMatch(/marcada=\{true\}/);
  });

  it('el texto de la autorización lo pide al servidor (enlace al visor con el slug); la app no lo copia', () => {
    expect(codigo).toContain("pathname: '/legal/[doc]'");
    expect(codigo).toContain('doc: documento.slug');
  });

  it('usa FondoLavado, la tipografía compartida y no muestra el rol', () => {
    expect(codigo).toContain('<FondoLavado');
    expect(codigo).toContain('...tipografia.');
    expect(codigo).not.toMatch(/\{\s*user\??\.role\s*\}/);
  });
});

describe('entrega 2: enlaces y navegación', () => {
  it('Mi perfil muestra «Revocar autorización biométrica» una vez, junto a «Eliminar mi cuenta» y antes del modo de onboarding', () => {
    const codigo = sinComentarios(leer('../../../app/(app)/perfil.tsx'));
    expect(codigo.split('<EnlaceRevocarBiometria />').length - 1).toBe(1);
    expect(codigo.indexOf('<EnlaceRevocarBiometria />')).toBeLessThan(codigo.indexOf('titulo="Completa tu perfil"'));
  });

  it('el enlace de revocar no se muestra al administrador ni a lavaderos ni a quien no tiene identidad verificada', () => {
    const codigo = sinComentarios(leer('./EnlaceRevocarBiometria.tsx'));
    expect(codigo).toContain("user.role === 'admin'");
    expect(codigo).toContain("user.role === 'lavadero'");
    expect(codigo).toContain('!user.identidadVerificada');
    expect(codigo).toContain('minHeight: 44');
  });

  it('Mi perfil no muestra la sección de vehículos registrados al rol lavadero', () => {
    const codigo = sinComentarios(leer('../../../app/(app)/perfil.tsx'));
    expect(codigo).toContain("user?.role === 'lavadero'");
    expect(codigo).toContain('!esLavadero');
  });

  it('el enlace de eliminar cuenta no se muestra al administrador ni a lavaderos', () => {
    const codigo = sinComentarios(leer('./EnlaceEliminarCuenta.tsx'));
    expect(codigo).toContain("user.role === 'admin'");
    expect(codigo).toContain("user.role === 'lavadero'");
  });

  it('_layout: la pantalla de cuenta desactivada va antes que las de sinRol y las demás, y «cuenta» se abre también desde ella', () => {
    const sin = sinComentarios(leer('../../../app/_layout.tsx'));
    expect(sin.indexOf("estado === 'cuentaDesactivada'")).toBeGreaterThan(-1);
    expect(sin.indexOf("estado === 'cuentaDesactivada'")).toBeLessThan(sin.indexOf("estado === 'sinRol'"));
    const grupo = sin.indexOf('name="cuenta"');
    const guardia = sin.slice(sin.lastIndexOf('<Stack.Protected', grupo), grupo);
    expect(guardia).toContain("estado === 'conSesion'");
    expect(guardia).toContain("estado === 'cuentaDesactivada'");
    for (const e of ['sinRol', 'politicasPendientes', 'sinVerificar']) expect(guardia).not.toContain(e);
  });
});
