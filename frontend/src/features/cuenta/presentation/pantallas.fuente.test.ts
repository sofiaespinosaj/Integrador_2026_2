import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALABRA_CONFIRMACION } from '../domain/cuenta';

// No hay librería de pruebas de componentes: estas pruebas leen el código de las pantallas de la HU33 para fijar reglas que
// no deben romperse por descuido (interfaz compartida, confirmación, sin mostrar el rol, enlaces en las pantallas previas).
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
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

describe('dónde aparece «Eliminar mi cuenta» (RF-01)', () => {
  it.each([
    ['Mi perfil (perfil completo y perfil incompleto)', '../../../app/(app)/perfil.tsx', 2],
    ['completar registro (sin rol)', '../../../app/completar-registro.tsx', 1],
    ['aceptar políticas', '../../../app/aceptar-politicas.tsx', 1],
    ['verificar identidad', '../../../app/verifica-identidad.tsx', 1],
  ])('%s', (_nombre, ruta, veces) => {
    const codigo = sinComentarios(leer(ruta));
    expect(codigo.split('<EnlaceEliminarCuenta />').length - 1).toBe(veces);
    expect(codigo).toContain("from '@/features/cuenta/presentation/EnlaceEliminarCuenta'");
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

  it('«cuenta» se puede abrir con sesión en cualquier estado salvo cargando, sin sesión y sin conexión, y va antes del visor legal', () => {
    const grupo = sin.indexOf('name="cuenta"');
    expect(grupo).toBeGreaterThan(-1);
    expect(grupo).toBeLessThan(sin.indexOf('name="legal/[doc]"'));
    for (const e of ['conSesion', 'sinRol', 'politicasPendientes', 'sinVerificar']) {
      expect(sin.slice(0, grupo)).toContain(`estado === '${e}'`);
    }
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
