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
import type { AuthUser } from '../../auth/domain/auth-user.js';
import {
  CODIGO_ELIMINACION_FALLIDA,
  CODIGO_ELIMINACION_NO_DISPONIBLE,
  MENSAJES,
  MSG_ADMIN_NO_ELIMINA,
  MSG_SESION_EXPIRADA,
  type CodigoBloqueo,
} from '../domain/codigos.js';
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
  ) {}

  async ejecutar(user: AuthUser, canal: CanalSolicitud = 'app'): Promise<ResultadoEliminacion> {
    // El rol del token puede estar desactualizado: el administrador se decide con el de Supabase.
    const rol = await this.auth.getUserRole(user.id);
    if (rol === 'admin') throw new ForbiddenException(MSG_ADMIN_NO_ELIMINA);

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
        throw bloqueo(inicio.codigo);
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

      paso = 'anonimizar';
      const anonimizada = await this.repo.anonimizar(user.id, solicitudId);
      // Una petición en vuelo pudo crear un servicio: la función ya devolvió la cuenta a su estado anterior.
      if ('bloqueo' in anonimizada) throw bloqueo(anonimizada.bloqueo);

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

  // Mejor esfuerzo: un fallo de Didit NO bloquea la eliminación; los ids pendientes ya están guardados en la solicitud
  // y la tarea programada los reintenta hasta confirmar.
  private async borrarEnDidit(solicitudId: string): Promise<void> {
    let sesiones: string[];
    try {
      sesiones = await this.repo.sesionesPendientes(solicitudId);
    } catch {
      return;
    }
    let fallo: string | null = null;
    for (const sesion of sesiones) {
      try {
        await this.didit.borrarSesion(sesion);
        await this.repo.confirmarSesionDidit(solicitudId, sesion);
      } catch (error) {
        fallo = descripcion(error);
      }
    }
    if (fallo !== null) {
      await this.repo.falloDidit(solicitudId, fallo).catch(() => undefined);
      this.logger.warn(`Didit no confirmó todos los borrados de la solicitud ${solicitudId} (${fallo})`);
    }
  }
}

function bloqueo(codigo: CodigoBloqueo): ConflictException {
  return new ConflictException({ message: MENSAJES[codigo], code: codigo });
}

function descripcion(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 200);
}
