// Mínimo 8 caracteres con al menos una letra y un número (RF-08). 72 = límite de bcrypt en Supabase.
export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
export const MSG_PASSWORD = 'La contraseña debe tener mínimo 8 caracteres e incluir letras y números';
