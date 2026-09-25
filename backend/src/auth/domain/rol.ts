export const ROLES = ['cliente', 'conductor', 'admin'] as const;
export type Rol = (typeof ROLES)[number];

// Roles que una persona puede elegir al registrarse. `admin` nunca (RF-06).
export const ROLES_REGISTRABLES = ['cliente', 'conductor'] as const;
export type RolRegistrable = (typeof ROLES_REGISTRABLES)[number];
