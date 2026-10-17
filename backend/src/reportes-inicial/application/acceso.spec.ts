import { autorizarAccesoReporte, type Actor, type OperacionReporte, type ResultadoAcceso } from './acceso.js';

// HU15 · T10 · RH15-50. Tabla de acceso (requirements §2.10). Regla única: ajeno o inexistente → 404 (se comprueba PRIMERO y no revela nada);
// rol equivocado sobre su propio servicio → 403; el administrador solo lee.
const SERVICIO = { conductorUserId: 'u-cond', clienteUserId: 'u-cli' };
const conductor: Actor = { rol: 'conductor', userId: 'u-cond' };
const otroConductor: Actor = { rol: 'conductor', userId: 'u-otro' };
const cliente: Actor = { rol: 'cliente', userId: 'u-cli' };
const otroCliente: Actor = { rol: 'cliente', userId: 'u-otro-cli' };
const admin: Actor = { rol: 'admin', userId: 'u-adm' };

type Fila = [string, Actor, Record<OperacionReporte, ResultadoAcceso>];

const FILAS: Fila[] = [
  ['conductor asignado', conductor, { conductor: 'OK', cliente: 'PROHIBIDO', lectura: 'OK' }],
  ['cliente dueño', cliente, { conductor: 'PROHIBIDO', cliente: 'OK', lectura: 'OK' }],
  ['administrador', admin, { conductor: 'PROHIBIDO', cliente: 'PROHIBIDO', lectura: 'OK' }],
  ['otro conductor', otroConductor, { conductor: 'NO_ENCONTRADO', cliente: 'NO_ENCONTRADO', lectura: 'NO_ENCONTRADO' }],
  ['otro cliente', otroCliente, { conductor: 'NO_ENCONTRADO', cliente: 'NO_ENCONTRADO', lectura: 'NO_ENCONTRADO' }],
];

describe('autorizarAccesoReporte · rol × propiedad × operación', () => {
  describe.each(FILAS)('%s', (_nombre, actor, esperado) => {
    it.each(['conductor', 'cliente', 'lectura'] as const)('operación «%s»', (operacion) => {
      expect(autorizarAccesoReporte(actor, SERVICIO, operacion)).toBe(esperado[operacion]);
    });
  });

  it('un servicio inexistente es 404 para conductor, cliente y administrador (el mismo resultado que uno ajeno)', () => {
    for (const actor of [conductor, cliente, admin]) {
      for (const operacion of ['conductor', 'cliente', 'lectura'] as const) {
        expect(autorizarAccesoReporte(actor, null, operacion), `${actor.rol} ${operacion}`).toBe('NO_ENCONTRADO');
      }
    }
  });

  it('un rol desconocido o vacío nunca puede nada (403), exista o no el servicio', () => {
    for (const rol of ['', 'superusuario', 'Conductor', 'CLIENTE', ' admin']) {
      for (const servicio of [SERVICIO, null]) {
        expect(autorizarAccesoReporte({ rol, userId: 'u-cond' }, servicio, 'lectura'), `«${rol}»`).toBe('PROHIBIDO');
      }
    }
  });

  it('un servicio sin conductor asignado no deja entrar a nadie por «ser el conductor»', () => {
    const sinConductor = { conductorUserId: null, clienteUserId: 'u-cli' };
    expect(autorizarAccesoReporte({ rol: 'conductor', userId: '' }, sinConductor, 'conductor')).toBe('NO_ENCONTRADO');
    expect(autorizarAccesoReporte(conductor, sinConductor, 'lectura')).toBe('NO_ENCONTRADO');
    expect(autorizarAccesoReporte(cliente, sinConductor, 'lectura')).toBe('OK');
  });

  it('un user id vacío no coincide con un campo nulo', () => {
    const sinNadie = { conductorUserId: null, clienteUserId: null };
    expect(autorizarAccesoReporte({ rol: 'cliente', userId: '' }, sinNadie, 'cliente')).toBe('NO_ENCONTRADO');
  });

  it('el id de un conductor no sirve como cliente ni al revés (el rol del token manda)', () => {
    expect(autorizarAccesoReporte({ rol: 'cliente', userId: 'u-cond' }, SERVICIO, 'lectura')).toBe('NO_ENCONTRADO');
    expect(autorizarAccesoReporte({ rol: 'conductor', userId: 'u-cli' }, SERVICIO, 'lectura')).toBe('NO_ENCONTRADO');
  });
});
