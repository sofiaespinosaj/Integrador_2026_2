export const ROLES = ['cliente', 'conductor', 'admin', 'lavadero'] as const;
export type Rol = (typeof ROLES)[number];

// Roles que una persona puede elegir al registrarse. `admin` nunca (RF-06).
export const ROLES_REGISTRABLES = ['cliente', 'conductor', 'lavadero'] as const;
export type RolRegistrable = (typeof ROLES_REGISTRABLES)[number];

