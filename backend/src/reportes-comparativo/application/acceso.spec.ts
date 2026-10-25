import { describe, expect, it } from 'vitest';
import { RepositorioComparativosEnMemoria } from '../testing/repositorio-en-memoria.js';
import { autorizarAccesoComparativo, cargarReporteDelServicio, cargarServicioAutorizado, exigirBorrador, type Actor, type OperacionComparativo } from './acceso.js';
import { ErrorComparativo } from './errores-comparativo.js';

// La matriz de seguridad de requirements §7: rol × propietario × operación.
const SERVICIO = { conductorUserId: 'u-cond', clienteUserId: 'u-cli' };
const conductor: Actor = { rol: 'conductor', userId: 'u-cond' };
const conductorAjeno: Actor = { rol: 'conductor', userId: 'u-otro' };
const cliente: Actor = { rol: 'cliente', userId: 'u-cli' };
const clienteAjeno: Actor = { rol: 'cliente', userId: 'u-otro' };
const admin: Actor = { rol: 'admin', userId: 'u-adm' };

const OPERACIONES: OperacionComparativo[] = ['conductor', 'cliente', 'admin', 'lectura'];

const ESPERADO: Array<[string, Actor, Record<OperacionComparativo, string>]> = [
  ['conductor asignado', conductor, { conductor: 'OK', cliente: 'PROHIBIDO', admin: 'PROHIBIDO', lectura: 'OK' }],
  ['conductor ajeno', conductorAjeno, { conductor: 'NO_ENCONTRADO', cliente: 'NO_ENCONTRADO', admin: 'NO_ENCONTRADO', lectura: 'NO_ENCONTRADO' }],
  ['cliente dueño', cliente, { conductor: 'PROHIBIDO', cliente: 'OK', admin: 'PROHIBIDO', lectura: 'OK' }],
  ['cliente ajeno', clienteAjeno, { conductor: 'NO_ENCONTRADO', cliente: 'NO_ENCONTRADO', admin: 'NO_ENCONTRADO', lectura: 'NO_ENCONTRADO' }],
  ['administrador', admin, { conductor: 'PROHIBIDO', cliente: 'PROHIBIDO', admin: 'OK', lectura: 'OK' }],
];

describe('HU19 · autorizarAccesoComparativo (matriz §7)', () => {
  for (const [nombre, actor, esperado] of ESPERADO) {
    for (const op of OPERACIONES) {
      it(`${nombre} · ${op} → ${esperado[op]}`, () => {
        expect(autorizarAccesoComparativo(actor, SERVICIO, op)).toBe(esperado[op]);
      });
    }
  }

  it('un servicio inexistente es «no encontrado» para los tres roles: igual que uno ajeno', () => {
    for (const actor of [conductor, cliente, admin]) {
      for (const op of OPERACIONES) expect(autorizarAccesoComparativo(actor, null, op)).toBe('NO_ENCONTRADO');
    }
  });

  it('un rol desconocido o vacío nunca puede nada, aunque el id coincida', () => {
    for (const rol of ['', 'superadmin', 'sistema', 'toString']) {
      for (const op of OPERACIONES) expect(autorizarAccesoComparativo({ rol, userId: 'u-cond' }, SERVICIO, op)).toBe('PROHIBIDO');
    }
  });

  it('un userId vacío nunca coincide, ni con un servicio sin conductor o sin cliente', () => {
    expect(autorizarAccesoComparativo({ rol: 'conductor', userId: '' }, { conductorUserId: '', clienteUserId: null }, 'lectura')).toBe('NO_ENCONTRADO');
    expect(autorizarAccesoComparativo({ rol: 'cliente', userId: '' }, { conductorUserId: null, clienteUserId: '' }, 'lectura')).toBe('NO_ENCONTRADO');
    expect(autorizarAccesoComparativo({ rol: 'conductor', userId: 'u-cond' }, { conductorUserId: null, clienteUserId: null }, 'conductor')).toBe('NO_ENCONTRADO');
  });
});

describe('HU19 · cargarServicioAutorizado', () => {
  const repo = new RepositorioComparativosEnMemoria();
  repo.sembrar({ id: 's1', conductorUserId: 'u-cond', clienteUserId: 'u-cli' });

  const error = async (actor: Actor, id: string, op: OperacionComparativo) => {
    try {
      await cargarServicioAutorizado(repo, actor, id, op);
      return null;
    } catch (e) {
      return e as ErrorComparativo;
    }
  };

  it('devuelve el servicio al que tiene derecho', async () => {
    expect((await cargarServicioAutorizado(repo, conductor, 's1', 'conductor')).id).toBe('s1');
    expect((await cargarServicioAutorizado(repo, admin, 's1', 'lectura')).id).toBe('s1');
  });

  it('el conductor ajeno y el servicio inexistente reciben EXACTAMENTE el mismo 404 (mismo cuerpo)', async () => {
    const ajeno = await error(conductorAjeno, 's1', 'lectura');
    const inexistente = await error(conductor, 'no-existe', 'lectura');
    expect(ajeno!.getStatus()).toBe(404);
    expect(inexistente!.getStatus()).toBe(404);
    expect(ajeno!.getResponse()).toEqual(inexistente!.getResponse());
    expect((await error(clienteAjeno, 's1', 'lectura'))!.getResponse()).toEqual(inexistente!.getResponse());
  });

  it('el rol equivocado sobre su propio servicio es 403', async () => {
    expect((await error(cliente, 's1', 'conductor'))!.getStatus()).toBe(403);
    expect((await error(admin, 's1', 'conductor'))!.getStatus()).toBe(403);
    expect((await error(conductor, 's1', 'cliente'))!.getStatus()).toBe(403);
  });
});

describe('HU19 · el reporte del servicio', () => {
  it('sin reporte es 404 y NO se crea nada', async () => {
    const repo = new RepositorioComparativosEnMemoria();
    repo.sembrar({ id: 's1' });
    await expect(cargarReporteDelServicio(repo, 's1')).rejects.toMatchObject({ code: 'REPORTE_NO_ENCONTRADO' });
    expect(repo.llamadasDeCreacion).toEqual([]);
  });

  it('exigirBorrador distingue generando de los demás estados', () => {
    expect(() => exigirBorrador({ estado: 'borrador_ia' })).not.toThrow();
    expect(() => exigirBorrador({ estado: 'borrador_manual' })).not.toThrow();
    expect(() => exigirBorrador({ estado: 'generando' })).toThrowError(expect.objectContaining({ code: 'REPORTE_GENERANDO' }));
    for (const estado of ['confirmado_conductor', 'validado_cliente', 'con_desacuerdo', 'resuelto_admin'] as const) {
      expect(() => exigirBorrador({ estado })).toThrowError(expect.objectContaining({ code: 'REPORTE_NO_ADMITE_CAMBIOS' }));
    }
  });
});
