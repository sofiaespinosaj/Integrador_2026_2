import { SetMetadata } from '@nestjs/common';
import type { Rol } from '../../domain/rol.js';

export const ROLES_KEY = 'roles';

// Solo los roles indicados pueden usar la ruta; los demás reciben 403.
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES_KEY, roles);
