import { readFileSync } from 'node:fs';

// HU09 · Contrato de fuente: ningún controlador de la trazabilidad y del motor usa un decorador que se salte los guards
// globales (JwtAuthGuard, EstadoCuentaGuard, RolesGuard, PoliticasGuard). Así el EstadoCuentaGuard de la HU33 (falla
// cerrado) cubre estos endpoints. Los que se salten un guard son estos cinco; `@RequiereAceptacion` NO está: añade una
// exigencia, no la quita.
const DECORADORES_QUE_SALTAN = ['Public', 'AllowWithoutRole', 'PermiteCuenta', 'ExigeReaceptacionBiometrica', 'PermitePoliticasPendientes'];

// Los controladores de cliente y conductor con los endpoints de la HU09.
const CONTROLADORES = [
  './transicion-servicio.controller.ts', // POST /servicios/:id/transicion
  './servicios.controller.ts', // GET /servicios/:id/trazabilidad (T23)
];

const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const usados = (codigo: string) =>
  DECORADORES_QUE_SALTAN.filter((d) => new RegExp(`@${d}\\s*\\(`).test(sinComentarios(codigo)));

describe('controladores de la HU09 y los guards globales', () => {
  it.each(CONTROLADORES)('%s no usa ningún decorador que se salte los guards globales', (archivo) => {
    expect(usados(leer(archivo))).toEqual([]);
  });

  it.each(CONTROLADORES)('%s exige un rol (la prueba no pasa en vacío)', (archivo) => {
    const codigo = sinComentarios(leer(archivo));
    expect(codigo).toContain('@Controller(');
    expect(codigo).toMatch(/@Roles\(/);
  });

  it('el detector sí encuentra cada decorador prohibido (y no se confunde con comentarios)', () => {
    for (const d of DECORADORES_QUE_SALTAN) {
      expect(usados(`@Get()\n@${d}()\nmetodo() {}`)).toEqual([d]);
      expect(usados(`// @${d}() no se usa aquí\n/* @${d}() */\nmetodo() {}`)).toEqual([]);
    }
  });

  it('los guards globales siguen registrados en este orden: sesión, estado de la cuenta, rol, políticas', () => {
    const modulo = sinComentarios(leer('../../app.module.ts'));
    const orden = ['JwtAuthGuard', 'EstadoCuentaGuard', 'RolesGuard', 'PoliticasGuard'].map((g) =>
      modulo.indexOf(`provide: APP_GUARD, useClass: ${g}`),
    );
    expect(orden.every((i) => i >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
  });
});

// HU29 · El controlador de cotizar y cancelar. Es el ÚNICO de servicios que usa @PermitePoliticasPendientes: un cliente con
// un documento por re-aceptar debe poder cotizar y cancelar lo suyo (decisión de la HU29, que revierte la de la HU06). El
// resto de guards NO se salta: el EstadoCuentaGuard (HU33, falla cerrado), el de sesión y el de rol siguen aplicando.
describe('controlador de cancelación de la HU29 y los guards globales', () => {
  const codigo = () => sinComentarios(leer('./cancelacion-servicio.controller.ts'));

  it('exige el rol cliente', () => {
    expect(codigo()).toContain('@Controller(');
    expect(codigo()).toMatch(/@Roles\('cliente'\)/);
  });

  it('usa @PermitePoliticasPendientes y NINGÚN otro decorador que se salte guards', () => {
    expect(usados(leer('./cancelacion-servicio.controller.ts'))).toEqual(['PermitePoliticasPendientes']);
  });

  it('no usa @RequiereAceptacion (cancelar no exige la política de servicio: solo crear)', () => {
    expect(codigo()).not.toMatch(/@RequiereAceptacion\s*\(/);
  });

  it('las dos rutas están ahí: GET :id/cancelacion y POST :id/cancelar', () => {
    expect(codigo()).toMatch(/@Get\(':id\/cancelacion'\)/);
    expect(codigo()).toMatch(/@Post\(':id\/cancelar'\)/);
  });

  it('servicios.controller.ts ya no tiene la ruta de cancelar y sigue sin saltarse ningún guard', () => {
    const viejo = sinComentarios(leer('./servicios.controller.ts'));
    expect(viejo).not.toMatch(/@Post\(':id\/cancelar'\)/);
    expect(usados(leer('./servicios.controller.ts'))).toEqual([]);
  });
});

// HU09 / HU26 — El controlador de trazabilidad de administración.
// Unificado con AdministradorGuard y @AllowWithoutRole para permitir el ingreso tanto con rol admin en el JWT
// como si el administrador está registrado en la tabla `administradores`.
describe('controlador de trazabilidad de administración (HU09 / HU26)', () => {
  const codigo = () => sinComentarios(leer('./admin-trazabilidad.controller.ts'));

  it('unifica la seguridad de administración con @AllowWithoutRole y AdministradorGuard', () => {
    expect(codigo()).toContain('@AllowWithoutRole()');
    expect(codigo()).toMatch(/@UseGuards\([^)]*AdministradorGuard/);
  });
});
