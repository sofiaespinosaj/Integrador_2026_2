import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { BandejaNotificaciones, type NotificacionGuardada } from './notificador-reporte.js';
import { ListarNotificacionesUseCase, MarcarNotificacionLeidaUseCase } from './notificaciones.use-cases.js';

// HU15 · D13 · RH15-81 — La bandeja de notificaciones del usuario: lista las SUYAS (más nuevas primero) y marca una como leída. No se borran.
const ID = '6f1c2a3b-0000-4000-8000-000000000001';
const fila = (extra: Partial<NotificacionGuardada> = {}): NotificacionGuardada => ({
  id: ID,
  servicioId: 's1',
  tipo: 'reporte_enviado',
  titulo: 'Tienes un reporte por revisar',
  texto: 'Tu conductor te envió el reporte.',
  ruta: '/servicios/s1/reporte',
  leida: false,
  creadaAt: '2026-10-18T10:00:00.000Z',
  ...extra,
});

class BandejaFalsa extends BandejaNotificaciones {
  readonly pedidas: Array<{ userId: string; limite: number }> = [];
  readonly marcadas: Array<{ userId: string; id: string }> = [];
  existe = true;
  async listar(userId: string, limite: number): Promise<NotificacionGuardada[]> {
    this.pedidas.push({ userId, limite });
    return [fila()];
  }
  async marcarLeida(userId: string, id: string): Promise<boolean> {
    this.marcadas.push({ userId, id });
    return this.existe;
  }
}
const cliente: Actor = { rol: 'cliente', userId: 'u-cli' };
const conductor: Actor = { rol: 'conductor', userId: 'u-cond' };

describe('ListarNotificacionesUseCase', () => {
  it('lista solo las del usuario que pregunta (cualquier rol), con un tope de 50', async () => {
    const b = new BandejaFalsa();
    expect(await new ListarNotificacionesUseCase(b).execute(cliente)).toEqual([fila()]);
    await new ListarNotificacionesUseCase(b).execute(conductor);
    expect(b.pedidas).toEqual([
      { userId: 'u-cli', limite: 50 },
      { userId: 'u-cond', limite: 50 },
    ]);
  });
});

describe('MarcarNotificacionLeidaUseCase', () => {
  it('marca la suya como leída (la hora la pone la base)', async () => {
    const b = new BandejaFalsa();
    await new MarcarNotificacionLeidaUseCase(b).execute(cliente, ID);
    expect(b.marcadas).toEqual([{ userId: 'u-cli', id: ID }]);
  });

  it('ajena o inexistente → 404 NOTIFICACION_NO_ENCONTRADA (no revela si existe)', async () => {
    const b = new BandejaFalsa();
    b.existe = false;
    await expect(new MarcarNotificacionLeidaUseCase(b).execute(cliente, ID)).rejects.toMatchObject({ code: 'NOTIFICACION_NO_ENCONTRADA' });
  });

  it('un id que no es un uuid → 404 sin preguntar a la base', async () => {
    const b = new BandejaFalsa();
    for (const malo of ['', 'x', "1' or '1'='1", 'a'.repeat(100)]) {
      const e = await new MarcarNotificacionLeidaUseCase(b).execute(cliente, malo).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(ErrorReporte);
      expect((e as ErrorReporte).code).toBe('NOTIFICACION_NO_ENCONTRADA');
    }
    expect(b.marcadas).toEqual([]);
  });
});

describe('ReportesPendientesController (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, '..', 'presentation', 'reportes-pendientes.controller.ts'), 'utf8');

  it('expone GET notificaciones y POST notificaciones/:id/leida para cualquier rol, con el límite por usuario', () => {
    expect(codigo).toContain("@Get('notificaciones')");
    expect(codigo).toContain("@Post('notificaciones/:id/leida')");
    expect(codigo).toContain('this.listarNotificaciones.execute(actorDe(user))');
    expect(codigo).toContain('this.marcarNotificacionLeida.execute(actorDe(user), id)');
    expect(codigo.match(/this\.limitador\.exigir\(user\.id/g)?.length).toBeGreaterThanOrEqual(4);
  });
});
