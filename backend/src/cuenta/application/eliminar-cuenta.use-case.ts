import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGateway } from '../../auth/application/auth.gateway.js';
// HU44: el mismo borrado de «Quitar foto» (idempotente) se usa al eliminar la cuenta.
import { BorrarFotoPerfil } from '../../perfil-foto/application/borrar-foto-perfil.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import {
  CODIGO_ELIMINACION_FALLIDA,
  CODIGO_ELIMINACION_NO_DISPONIBLE,
  MENSAJES,
  mensajeBloqueo,
  MSG_ADMIN_NO_ELIMINA,
  MSG_SESION_EXPIRADA,
  type CodigoBloqueo,
} from '../domain/codigos.js';
import { borrarSesionesDeSolicitud } from './borrar-sesiones-didit.js';
import { CuentaNoEnEliminacionError, CuentaRepository, type CanalSolicitud, type PasoEliminacion, type RolCuenta } from './cuenta.repository.js';
import { DiditBorradoGateway } from './didit-borrado.gateway.js';

export interface ResultadoEliminacion {
  estado: 'completada';
  // true: Didit aún no confirmó el borrado de alguna sesión; la persona no debe leer «ya se borraron».
  diditPendiente: boolean;
}

// Elimina la cuenta de quien llama (design.md §4.4). El id sale SOLO del token. Es repetible: si se corta en cualquier
// paso, la misma llamada continúa donde quedó y termina con el mismo resultado.
@Injectable()
export class EliminarCuentaUseCase {
  private readonly logger = new Logger(EliminarCuentaUseCase.name);

  constructor(
    private readonly repo: CuentaRepository,
    private readonly auth: AuthGateway,
    private readonly didit: DiditBorradoGateway,
    private readonly fotoPerfil: BorrarFotoPerfil,
  ) {}

  async ejecutar(user: AuthUser, canal: CanalSolicitud = 'app'): Promise<ResultadoEliminacion> {
    // El rol del token puede estar desactualizado: el administrador se decide con el de Supabase.
    const rol = await this.auth.getUserRole(user.id);
    if (rol === 'admin') throw new ForbiddenException(MSG_ADMIN_NO_ELIMINA);
    if (rol === 'lavadero') {
      throw new ForbiddenException(
        'Los establecimientos lavaderos aliados deben gestionar el retiro de la plataforma a través de soporte comercial.',
      );
    }

    // Dos llamadas simultáneas de la misma cuenta: la que llega tarde se encuentra con que la otra ya terminó. En vez de un 500
    // se vuelve a evaluar desde el principio una vez (eliminada → 401; si la otra la devolvió a su estado, continúa o se bloquea).
    const resultado = await this.intentar(user, rol, canal);
    if (resultado !== 'repetir') return resultado;
    const segundo = await this.intentar(user, rol, canal);
    if (segundo !== 'repetir') return segundo;
    throw new InternalServerErrorException({ message: MENSAJES.ELIMINACION_FALLIDA, code: CODIGO_ELIMINACION_FALLIDA });
  }

  private async intentar(user: AuthUser, rol: RolCuenta | null, canal: CanalSolicitud): Promise<ResultadoEliminacion | 'repetir'> {
    const inicio = await this.repo.iniciarEliminacion(user.id, rol, canal);
    switch (inicio.tipo) {
      case 'bloqueo':
        throw bloqueo(inicio.codigo, rol);
      case 'esquema_no_listo':
        throw new ServiceUnavailableException({
          message: MENSAJES.ELIMINACION_NO_DISPONIBLE,
          code: CODIGO_ELIMINACION_NO_DISPONIBLE,
        });
      case 'eliminada':
        throw new UnauthorizedException(MSG_SESION_EXPIRADA);
      case 'iniciada':
        break;
    }

    const solicitudId = inicio.solicitudId;
    let paso: PasoEliminacion = 'didit';
    try {
      await this.borrarEnDidit(solicitudId);

      // HU44 · RF-10: la foto de perfil (archivo en Storage y fila) se borra ANTES de anonimizar. Es idempotente y no depende de las filas
      // personales (lista la carpeta del usuario), así que un reintento tras un corte la termina. Si falla, la solicitud queda «fallida» en
      // este paso y la persona conserva su cuenta para reintentar.
      paso = 'foto_perfil';
      await this.fotoPerfil.ejecutar(user.id);

      paso = 'anonimizar';
      const anonimizada = await this.repo.anonimizar(user.id, solicitudId);
      // Una petición en vuelo pudo crear un servicio: la función ya devolvió la cuenta a su estado anterior.
      if ('bloqueo' in anonimizada) throw bloqueo(anonimizada.bloqueo, rol);

      paso = 'auth';
      await this.auth.deleteUser(user.id);

      paso = 'cerrar';
      await this.repo.cerrarEliminacion(user.id, solicitudId);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (error instanceof CuentaNoEnEliminacionError) return 'repetir';
      await this.repo.marcarFallida(solicitudId, paso).catch(() => undefined);
      // Solo identificadores: ni correo, ni nombre, ni ids de sesión de Didit.
      this.logger.error(`Eliminación fallida (solicitud ${solicitudId}, paso ${paso}): ${descripcion(error)}`);
      throw new InternalServerErrorException({ message: MENSAJES.ELIMINACION_FALLIDA, code: CODIGO_ELIMINACION_FALLIDA });
    }

    // Si no se puede leer, se asume pendiente: nunca se afirma un borrado que no se confirmó.
    const diditPendiente = await this.repo.diditPendiente(solicitudId).catch(() => true);
    return { estado: 'completada', diditPendiente };
  }

  // Mejor esfuerzo (compartido con la revocación): un fallo de Didit NO bloquea la eliminación; los ids pendientes ya están
  // guardados en la solicitud y la tarea programada los reintenta hasta confirmar.
  private borrarEnDidit(solicitudId: string): Promise<void> {
    return borrarSesionesDeSolicitud(this.repo, this.didit, this.logger, solicitudId);
  }
}

function bloqueo(codigo: CodigoBloqueo, rol: RolCuenta | null): ConflictException {
  return new ConflictException({ message: mensajeBloqueo(codigo, rol), code: codigo });
}

function descripcion(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 200);
}
