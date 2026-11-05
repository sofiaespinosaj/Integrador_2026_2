import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import { esRolConFoto, type ActorFotoPerfil, type RolConFoto } from '../domain/reglas-foto-perfil.js';
import { PerfilDeUsuario } from './puertos.js';

// HU44 · T-05 — Solo `cliente` y `conductor` con su fila de perfil. Administrador, lavadero, cuenta sin rol y usuarios sin perfil → 403.
// (El estado de la cuenta —desactivada, en eliminación— lo hacen cumplir los guards globales, como en el resto del backend.)
export async function exigirActor(actor: ActorFotoPerfil, perfiles: PerfilDeUsuario): Promise<RolConFoto> {
  if (!actor.userId || !esRolConFoto(actor.rol)) throw new ErrorFotoPerfil('PROHIBIDO');
  if (!(await perfiles.existe(actor.userId, actor.rol))) throw new ErrorFotoPerfil('PROHIBIDO');
  return actor.rol;
}
