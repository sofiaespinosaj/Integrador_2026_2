import { readFileSync } from 'node:fs';

// HU09 · Contrato de fuente: ningún controlador de la trazabilidad y del motor usa un decorador que se salte los guards
// globales (JwtAuthGuard, EstadoCuentaGuard, RolesGuard, PoliticasGuard). Así el EstadoCuentaGuard de la HU33 (falla
// cerrado) cubre estos endpoints. Los que se salten un guard son estos cinco; `@RequiereAceptacion` NO está: añade una
// exigencia, no la quita.
const DECORADORES_QUE_SALTAN = ['Public', 'AllowWithoutRole', 'PermiteCuenta', 'ExigeReaceptacionBiometrica', 'PermitePoliticasPendientes'];

// Los controladores con los endpoints de la HU09.
const CONTROLADORES = [
  './transicion-servicio.controller.ts', // POST /servicios/:id/transicion
  './servicios.controller.ts', // GET /servicios/:id/trazabilidad (T23)
  './admin-trazabilidad.controller.ts', // GET /admin/servicios/:id/trazabilidad (T34)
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
