import type { FilaEstadoCuenta } from '../domain/estado-cuenta.js';

// Puerto de solo lectura sobre estado_cuenta. Lo usan el guard (cada petición) y AuthService (login y /me).
// Sin fila = null (la cuenta se trata como `activa`). Un error se propaga: quien llama decide (el guard falla cerrado).
export abstract class EstadoCuentaRepository {
  abstract estadoDe(userId: string): Promise<FilaEstadoCuenta | null>;
}
