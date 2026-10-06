import { BadRequestException, ConflictException, InternalServerErrorException, Logger } from '@nestjs/common';
import type { AuthUser, Sesion, SesionAuth } from '../domain/auth-user.js';
import type { AuthGateway } from './auth.gateway.js';
import type { EstadoCuentaRepository } from '../../cuenta/application/estado-cuenta.repository.js';
import type { AceptacionesService } from '../../legal/application/aceptaciones.service.js';
import type { Documento, TipoDocumento } from '../../legal/domain/documento.js';
import { AuthService } from './auth.service.js';

const SESION: SesionAuth = {
  accessToken: 'access',
  refreshToken: 'refresh',
  expiresAt: 1_900_000_000,
  user: { id: 'user-1', email: 'a@b.co', role: 'cliente' },
};

function gatewayFalso() {
  return {
    createUser: vi.fn().mockResolvedValue({ id: 'user-1' }),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    signIn: vi.fn().mockResolvedValue(SESION),
    refresh: vi.fn().mockResolvedValue(SESION),
    signOut: vi.fn().mockResolvedValue(undefined),
    getUserRole: vi.fn().mockResolvedValue(null),
    setUserRole: vi.fn().mockResolvedValue(undefined),
    updateUserProfile: vi.fn().mockResolvedValue(undefined),
    getPerfil: vi.fn().mockResolvedValue(null),
  };
}

const ACEPTA: TipoDocumento[] = ['terminos', 'privacidad'];
const DOCS: Documento[] = [
  { tipo: 'terminos', slug: 'terminos-clientes', titulo: 'Términos', version: '2.0', vigenteDesde: '2026-10-01' },
  { tipo: 'privacidad', slug: 'politica-tratamiento-datos', titulo: 'Privacidad', version: '2.0', vigenteDesde: '2026-10-01' },
];

function aceptacionesFalso() {
  return {
    prepararAlta: vi.fn().mockResolvedValue(DOCS),
    registrarEnAlta: vi.fn().mockResolvedValue(undefined),
    pendientes: vi.fn().mockResolvedValue([]),
  };
}

const SESION_AL_DIA: Sesion = { ...SESION, user: { ...SESION.user, profileCompleted: false, identidadVerificada: false, politicasPendientes: [], estadoCuenta: 'activa' } };

describe('AuthService', () => {
  let gateway: ReturnType<typeof gatewayFalso>;
  let aceptaciones: ReturnType<typeof aceptacionesFalso>;
  let estados: { estadoDe: ReturnType<typeof vi.fn> };
  let service: AuthService;

  beforeEach(() => {
    gateway = gatewayFalso();
    aceptaciones = aceptacionesFalso();
    estados = { estadoDe: vi.fn().mockResolvedValue(null) };
    service = new AuthService(
      gateway as unknown as AuthGateway,
      aceptaciones as unknown as AceptacionesService,
      estados as unknown as EstadoCuentaRepository,
    );
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  describe('register', () => {
    it('valida las aceptaciones antes de crear la cuenta; si faltan, no crea nada (RF-09)', async () => {
      aceptaciones.prepararAlta.mockRejectedValue(new BadRequestException('Debes aceptar los términos y condiciones'));
      await expect(service.register('a@b.co', 'Lavado2026', 'cliente', ['privacidad'])).rejects.toThrow(
        BadRequestException,
      );
      expect(aceptaciones.prepararAlta).toHaveBeenCalledWith('cliente', ['privacidad']);
      expect(gateway.createUser).not.toHaveBeenCalled();
      expect(aceptaciones.registrarEnAlta).not.toHaveBeenCalled();
    });

    it('crea el usuario con el rol, inicia sesión e inserta las aceptaciones con el token del usuario', async () => {
      await expect(service.register('a@b.co', 'Lavado2026', 'conductor', ACEPTA)).resolves.toEqual(SESION_AL_DIA);
      expect(gateway.createUser).toHaveBeenCalledWith('a@b.co', 'Lavado2026', 'conductor');
      expect(gateway.signIn).toHaveBeenCalledWith('a@b.co', 'Lavado2026');
      expect(aceptaciones.registrarEnAlta).toHaveBeenCalledWith('access', 'user-1', DOCS);
      expect(gateway.deleteUser).not.toHaveBeenCalled();
    });

    it('si el correo ya existe, propaga el 409 sin borrar nada', async () => {
      gateway.createUser.mockRejectedValue(new ConflictException('Ya existe una cuenta con este correo'));
      await expect(service.register('a@b.co', 'Lavado2026', 'cliente', ACEPTA)).rejects.toThrow(ConflictException);
      expect(gateway.signIn).not.toHaveBeenCalled();
      expect(gateway.deleteUser).not.toHaveBeenCalled();
    });

    it.each([
      ['falla el inicio de sesión', (g: ReturnType<typeof gatewayFalso>) => g.signIn],
      ['falla la inserción de aceptaciones', () => aceptaciones.registrarEnAlta],
    ] as const)('si %s, borra el usuario creado y responde 500 (RF-05)', async (_caso, paso) => {
      paso(gateway).mockRejectedValue(new Error('falla'));
      const promesa = service.register('a@b.co', 'Lavado2026', 'cliente', ACEPTA);
      await expect(promesa).rejects.toThrow(InternalServerErrorException);
      await expect(promesa).rejects.toThrow('No se pudo completar el registro. Intenta de nuevo');
      expect(gateway.deleteUser).toHaveBeenCalledWith('user-1');
    });

    it('si además falla el borrado, responde igual 500 (y lo registra en el log)', async () => {
      aceptaciones.registrarEnAlta.mockRejectedValue(new Error('falla'));
      gateway.deleteUser.mockRejectedValue(new Error('también falla'));
      await expect(service.register('a@b.co', 'Lavado2026', 'cliente', ACEPTA)).rejects.toThrow(
        InternalServerErrorException,
      );
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.stringContaining('No se pudo borrar el usuario user-1'),
      );
    });
  });

  it('login delega en el gateway', async () => {
    await expect(service.login('a@b.co', 'x')).resolves.toEqual(SESION_AL_DIA);
    expect(gateway.signIn).toHaveBeenCalledWith('a@b.co', 'x');
  });

  it('login agrega los documentos pendientes de re-aceptar (RF-12)', async () => {
    aceptaciones.pendientes.mockResolvedValue([{ tipo: 'privacidad' }]);
    const sesion = await service.login('a@b.co', 'x');
    expect(sesion.user.politicasPendientes).toEqual(['privacidad']);
    expect(aceptaciones.pendientes).toHaveBeenCalledWith('user-1', 'cliente');
  });

  it('una cuenta sin rol no tiene pendientes y no se consultan', async () => {
    gateway.signIn.mockResolvedValue({ ...SESION, user: { ...SESION.user, role: null } });
    const sesion = await service.login('a@b.co', 'x');
    expect(sesion.user.politicasPendientes).toEqual([]);
    expect(aceptaciones.pendientes).not.toHaveBeenCalled();
  });

  describe('perfil e identidad desde las tablas (DD-8, RF-26)', () => {
    it('con fila en su tabla: perfil completo, identidad y datos de la tabla', async () => {
      gateway.getPerfil.mockResolvedValue({ identidadVerificada: true, names: 'SOFIA', documentNumber: '1032456789' });
      const sesion = await service.login('a@b.co', 'x');
      expect(gateway.getPerfil).toHaveBeenCalledWith('user-1', 'cliente');
      expect(sesion.user).toEqual({
        id: 'user-1',
        email: 'a@b.co',
        role: 'cliente',
        profileCompleted: true,
        identidadVerificada: true,
        names: 'SOFIA',
        documentNumber: '1032456789',
        politicasPendientes: [],
        estadoCuenta: 'activa',
      });
    });

    it('con fila pero sin verificar: perfil completo e identidad sin verificar', async () => {
      gateway.getPerfil.mockResolvedValue({ identidadVerificada: false, names: 'SOFIA' });
      const sesion = await service.refresh('refresh');
      expect(sesion.user).toMatchObject({ profileCompleted: true, identidadVerificada: false });
    });

    it('sin rol no consulta el perfil', async () => {
      gateway.signIn.mockResolvedValue({ ...SESION, user: { ...SESION.user, role: null } });
      await service.login('a@b.co', 'x');
      expect(gateway.getPerfil).not.toHaveBeenCalled();
    });
  });

  it('refresh delega en el gateway', async () => {
    await expect(service.refresh('refresh')).resolves.toEqual(SESION_AL_DIA);
    expect(gateway.refresh).toHaveBeenCalledWith('refresh');
  });

  it('logout revoca la sesión del access token', async () => {
    await service.logout('access');
    expect(gateway.signOut).toHaveBeenCalledWith('access');
  });

  describe('completeRegistration', () => {
    const SIN_ROL: AuthUser = { id: 'user-1', email: 'a@gmail.com', role: null };

    it('si faltan aceptaciones, 400 sin registrar nada ni asignar el rol', async () => {
      aceptaciones.prepararAlta.mockRejectedValue(new BadRequestException('Debes aceptar los términos y condiciones'));
      await expect(service.completeRegistration(SIN_ROL, 'access', 'cliente', [])).rejects.toThrow(BadRequestException);
      expect(aceptaciones.registrarEnAlta).not.toHaveBeenCalled();
      expect(gateway.setUserRole).not.toHaveBeenCalled();
    });

    it('registra las aceptaciones y después asigna el rol (D-6)', async () => {
      await expect(service.completeRegistration(SIN_ROL, 'access', 'conductor', ACEPTA)).resolves.toEqual({
        user: { ...SIN_ROL, role: 'conductor', profileCompleted: false, identidadVerificada: false, politicasPendientes: [], estadoCuenta: 'activa' },
      });
      expect(aceptaciones.registrarEnAlta).toHaveBeenCalledWith('access', 'user-1', DOCS);
      expect(gateway.setUserRole).toHaveBeenCalledWith('user-1', 'conductor');
      const ordenAceptaciones = aceptaciones.registrarEnAlta.mock.invocationCallOrder[0];
      const ordenRol = gateway.setUserRole.mock.invocationCallOrder[0];
      expect(ordenAceptaciones).toBeLessThan(ordenRol);
    });

    it('409 si la cuenta ya tiene rol en Supabase, sin tocar nada (RF-31)', async () => {
      gateway.getUserRole.mockResolvedValue('cliente');
      await expect(service.completeRegistration(SIN_ROL, 'access', 'conductor', ACEPTA)).rejects.toThrow(
        'Tu registro ya está completo',
      );
      expect(aceptaciones.registrarEnAlta).not.toHaveBeenCalled();
      expect(gateway.setUserRole).not.toHaveBeenCalled();
    });

    it('si fallan las aceptaciones, no asigna el rol (la cuenta sigue sin rol)', async () => {
      aceptaciones.registrarEnAlta.mockRejectedValue(new Error('RLS'));
      await expect(service.completeRegistration(SIN_ROL, 'access', 'cliente', ACEPTA)).rejects.toThrow('RLS');
      expect(gateway.setUserRole).not.toHaveBeenCalled();
    });

    it('un reintento después de fallar la asignación del rol vuelve a intentar todo', async () => {
      gateway.setUserRole.mockRejectedValueOnce(new Error('falla'));
      await expect(service.completeRegistration(SIN_ROL, 'access', 'cliente', ACEPTA)).rejects.toThrow('falla');
      await expect(service.completeRegistration(SIN_ROL, 'access', 'cliente', ACEPTA)).resolves.toBeDefined();
      expect(aceptaciones.registrarEnAlta).toHaveBeenCalledTimes(2);
      expect(gateway.setUserRole).toHaveBeenCalledTimes(2);
    });
  });

  describe('estado de la cuenta (HU33)', () => {
    const fila = (estado: string) => ({ estado, biometriaRevocadaAt: null, biometriaReaceptadaAt: null });

    it('sin fila en estado_cuenta → activa (en el login y en la sesión de un usuario sin rol)', async () => {
      const conRol = await service.login('a@b.co', 'Lavado2026');
      expect(conRol.user.estadoCuenta).toBe('activa');
      const sinRol = await service.usuarioDeSesion({ id: 'user-1', email: 'a@b.co', role: null });
      expect(sinRol.estadoCuenta).toBe('activa');
    });

    it.each(['desactivada', 'eliminando'])('devuelve el estado «%s» para que la app muestre su pantalla', async (estado) => {
      estados.estadoDe.mockResolvedValue(fila(estado));
      await expect(service.login('a@b.co', 'Lavado2026')).resolves.toMatchObject({ user: { estadoCuenta: estado } });
      await expect(service.refresh('refresh')).resolves.toMatchObject({ user: { estadoCuenta: estado } });
    });

    it('si el estado ya lo leyó el guard, no lo vuelve a leer', async () => {
      const u = await service.usuarioDeSesion(SESION.user, 'desactivada');
      expect(u.estadoCuenta).toBe('desactivada');
      expect(estados.estadoDe).not.toHaveBeenCalled();
    });

    it('una cuenta eliminada no tiene sesión: 401', async () => {
      estados.estadoDe.mockResolvedValue(fila('eliminada'));
      await expect(service.login('a@b.co', 'Lavado2026')).rejects.toThrow('Tu sesión expiró. Inicia sesión de nuevo');
    });

    it('si no se puede leer el estado, el error se propaga (falla cerrado): no se entrega una sesión a ciegas', async () => {
      estados.estadoDe.mockRejectedValue(new Error('No se pudo leer el estado de la cuenta (08006)'));
      await expect(service.login('a@b.co', 'Lavado2026')).rejects.toThrow('No se pudo leer el estado de la cuenta');
    });
  });

  describe('updateProfile', () => {
    it('delega en el gateway con el perfil de usuario completo', async () => {
      const perfil = {
        names: 'JUAN CARLOS',
        lastNames: 'PEREZ',
        documentNumber: '1032456789',
        birthDate: '10-MAY-1995',
        bloodType: 'O+',
        expeditionDate: '02-DIC-2015',
        expeditionPlace: 'BOGOTA D.C.',
        gender: 'M',
      };
      await service.updateProfile(SESION.user, perfil);
      expect(gateway.updateUserProfile).toHaveBeenCalledWith(SESION.user, perfil);
    });
  });
});

