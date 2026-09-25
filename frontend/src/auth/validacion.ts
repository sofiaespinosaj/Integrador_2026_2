// Misma regla que la API (backend/src/auth/domain/password.ts), RF-08.
export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
export const MSG_PASSWORD = 'La contraseña debe tener mínimo 8 caracteres e incluir letras y números';

// Validación básica en la App; la definitiva la hace la API.
export const esCorreoValido = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
