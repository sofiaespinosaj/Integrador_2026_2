import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { LimitadorComparativos } from '../infrastructure/limitador-comparativos.js';
import { ReportesComparativoController } from './reportes-comparativo.controller.js';

const fuente = readFileSync(join(import.meta.dirname, 'reportes-comparativo.controller.ts'), 'utf8');
const user = { id: 'u1', role: 'conductor' } as AuthUser;

function armar(creado: boolean) {
  const casos = {
    crear: { execute: vi.fn().mockResolvedValue({ creado }) },
    obtener: { execute: vi.fn().mockResolvedValue({ vista: true }) },
    auditar: { execute: vi.fn().mockResolvedValue('a') },
    agregar: { execute: vi.fn().mockResolvedValue('b') },
    marcar: { execute: vi.fn().mockResolvedValue('c') },
    sinDif: { execute: vi.fn().mockResolvedValue('d') },
    confirmar: { execute: vi.fn().mockResolvedValue('e') },
    url: { execute: vi.fn().mockResolvedValue('f') },
    responder: { execute: vi.fn().mockResolvedValue('g') },
    resolver: { execute: vi.fn().mockResolvedValue('h') },
    estado: { execute: vi.fn().mockResolvedValue('i') },
  };
  const limitador = { exigir: vi.fn() };
  const c = new ReportesComparativoController(
    casos.crear as never, casos.obtener as never, casos.auditar as never, casos.agregar as never, casos.marcar as never,
    casos.sinDif as never, casos.confirmar as never, casos.url as never, casos.responder as never, casos.resolver as never, casos.estado as never, limitador as unknown as LimitadorComparativos,
  );
  const res = { status: vi.fn() };
  return { c, casos, limitador, res };
}

describe('HU19 · controlador del reporte comparativo', () => {
  it('el actor sale del token (rol e id), nunca del cuerpo', async () => {
    const { c, casos } = armar(true);
    await c.obtener(user, 's1');
    expect(casos.obtener.execute).toHaveBeenCalledWith({ rol: 'conductor', userId: 'u1' }, 's1');
    await c.obtener({ id: 'u2', role: undefined } as unknown as AuthUser, 's1');
    expect(casos.obtener.execute).toHaveBeenLastCalledWith({ rol: '', userId: 'u2' }, 's1');
  });

  it('POST: 201 si nació ahora, 200 si ya existía; devuelve la vista', async () => {
    for (const [creado, estado] of [[true, 201], [false, 200]] as const) {
      const { c, res } = armar(creado);
      expect(await c.crear(user, 's1', res as never)).toEqual({ vista: true });
      expect(res.status).toHaveBeenCalledWith(estado);
    }
  });

  it('GET nunca crea el reporte', async () => {
    const { c, casos } = armar(true);
    await c.obtener(user, 's1');
    expect(casos.crear.execute).not.toHaveBeenCalled();
  });

  it('cada ruta pasa por su cubo del límite ANTES de ejecutar nada', async () => {
    const { c, casos, limitador } = armar(true);
    const orden: string[] = [];
    limitador.exigir.mockImplementation((_u: string, tipo: string) => orden.push(`limite:${tipo}`));
    for (const caso of Object.values(casos)) caso.execute.mockImplementation(async () => (orden.push('caso'), 'x'));
    await c.obtener(user, 's1');
    await c.auditar(user, 's1', 'd1', { accion: 'confirmar' });
    await c.agregar(user, 's1', { angulo: 'capo', tipo: 'rayon' });
    await c.confirmarSinDiferencias(user, 's1');
    await c.marcar(user, 's1', 'capo', { marca: 'igual' });
    await c.confirmar(user, 's1');
    await c.url(user, 's1', 'f1');
    await c.responder(user, 's1', { decision: 'validar' });
    await c.resolver(user, 's1', { motivo: 'motivo suficiente' });
    await c.estado(user, 's1');
    expect(orden).toEqual([
      'limite:lectura', 'caso', 'limite:escritura', 'caso', 'limite:escritura', 'caso', 'limite:escritura', 'caso',
      'limite:escritura', 'caso', 'limite:escritura', 'caso', 'limite:fotos', 'caso', 'limite:escritura', 'caso', 'limite:escritura', 'caso', 'limite:lectura', 'caso',
    ]);
  });

  it('si el límite corta, no se ejecuta el caso de uso', async () => {
    const { c, casos, limitador } = armar(true);
    limitador.exigir.mockImplementation(() => {
      throw new Error('429');
    });
    await expect(async () => c.confirmar(user, 's1')).rejects.toThrow('429');
    expect(casos.confirmar.execute).not.toHaveBeenCalled();
  });

  it('GET /estado pasa el actor del token y el servicio, y NUNCA crea el reporte', async () => {
    const { c, casos } = armar(true);
    await c.estado({ id: 'u9', role: 'cliente' } as AuthUser, 's1');
    expect(casos.estado.execute).toHaveBeenCalledWith({ rol: 'cliente', userId: 'u9' }, 's1');
    expect(casos.crear.execute).not.toHaveBeenCalled();
  });

  it('responder y resolver pasan el actor del token, el servicio de la ruta y el cuerpo tal cual (los valida el caso de uso)', async () => {
    const { c, casos } = armar(true);
    const cuerpo = { decision: 'desacuerdo', comentario: 'no', marcas: [{ diferenciaId: 'd1' }] };
    await c.responder({ id: 'u9', role: 'cliente' } as AuthUser, 's1', cuerpo);
    expect(casos.responder.execute).toHaveBeenCalledWith({ rol: 'cliente', userId: 'u9' }, 's1', cuerpo);
    await c.resolver({ id: 'a1', role: 'admin' } as AuthUser, 's1', { motivo: 'motivo suficiente' });
    expect(casos.resolver.execute).toHaveBeenCalledWith({ rol: 'admin', userId: 'a1' }, 's1', { motivo: 'motivo suficiente' });
  });

  it('marcar manda la marca del cuerpo y el ángulo de la ruta', async () => {
    const { c, casos } = armar(true);
    await c.marcar(user, 's1', 'capo', { marca: 'pendiente' });
    expect(casos.marcar.execute).toHaveBeenCalledWith({ rol: 'conductor', userId: 'u1' }, 's1', 'capo', 'pendiente');
  });
});

describe('HU19 · el controlador cumple las reglas de seguridad (lectura de código)', () => {
  const codigo = fuente.replace(/\/\/.*$/gm, '');
  const rutas = codigo.split(/\n  @(?=Get\(|Post\(|Patch\()/).slice(1);

  it('hay once rutas', () => {
    expect(rutas).toHaveLength(11);
  });

  it('todas aceptan los tres roles (el caso de uso decide 404/403/409) y pasan por el límite', () => {
    for (const r of rutas) {
      expect(r).toContain('@Roles(...TODOS)');
      expect(r).toContain('this.limitador.exigir(');
    }
  });

  it('la clase permite políticas pendientes, usa su filtro propio y valida cada identificador como UUID', () => {
    expect(codigo).toContain('@PermitePoliticasPendientes()');
    expect(codigo).toContain('@UseFilters(FiltroErroresComparativo)');
    expect(codigo).not.toMatch(/@Param\('(id|diferenciaId|fotoId)'\)/);
    expect(codigo).toContain("@Controller('servicios/:id/reporte-comparativo')");
  });

  it('responder y resolver son POST con código 200 y cuerpo tipado por un DTO con lista blanca', () => {
    for (const nombre of ['responder', 'resolver']) {
      const r = rutas.find((x) => x.startsWith(`Post('${nombre}')`))!;
      expect(r, nombre).toContain('@HttpCode(HttpStatus.OK)');
      expect(r, nombre).toContain('@Body()');
    }
    expect(codigo).toContain('ResponderReporteDto');
    expect(codigo).toContain('ResolverDesacuerdoDto');
  });

  it('la ruta fija «angulos/confirmar-sin-diferencias» va antes que «angulos/:angulo»', () => {
    expect(codigo.indexOf("'angulos/confirmar-sin-diferencias'")).toBeLessThan(codigo.indexOf("'angulos/:angulo'"));
  });

  it('el actor no se lee del cuerpo ni de parámetros', () => {
    expect(codigo).not.toMatch(/cuerpo\.(userId|rol|usuario)/);
    expect(codigo).toContain("const actorDe = (user: AuthUser): Actor => ({ rol: user.role ?? '', userId: user.id });");
  });
});
