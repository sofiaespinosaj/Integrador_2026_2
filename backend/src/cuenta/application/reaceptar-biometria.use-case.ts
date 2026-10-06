import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { AceptacionesService } from '../../legal/application/aceptaciones.service.js';
import { CuentaRepository } from './cuenta.repository.js';

export const MSG_NO_DESACTIVADA = 'Tu cuenta no está desactivada';

// Nueva aceptación de la autorización biométrica de una cuenta desactivada (HU33, RF-74, design.md §5.6, opción A).
// `aceptaciones_politica` no admite repetir la misma versión, así que:
//  1. se asegura la aceptación de la versión vigente con el mecanismo de siempre (409 VERSION_NO_VIGENTE si la que la persona vio
//     ya no es la vigente; si ya estaba aceptada, no duplica);
//  2. la REACEPTACIÓN queda registrada con fecha y versión en estado_cuenta y en una solicitud de tipo «reactivacion»: esa es
//     la evidencia, y el guard exige esa fecha para dejar usar la verificación de identidad.
@Injectable()
export class ReaceptarBiometriaUseCase {
  constructor(
    private readonly repo: CuentaRepository,
    private readonly aceptaciones: AceptacionesService,
  ) {}

  async ejecutar(user: AuthUser, accessToken: string, version: string): Promise<{ ok: true }> {
    if (user.role !== 'cliente' && user.role !== 'conductor') {
      throw new ForbiddenException('No tienes permiso para esta acción');
    }
    await this.aceptaciones.aceptar(accessToken, user.id, user.role, 'biometria', version);
    const registrada = await this.repo.registrarReaceptacion(user.id, version);
    if (!registrada) throw new ConflictException(MSG_NO_DESACTIVADA);
    return { ok: true };
  }
}
