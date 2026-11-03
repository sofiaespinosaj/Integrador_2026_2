import { describe, expect, it } from 'vitest';
import { CerrojoPorUsuario } from './cerrojo-por-usuario.js';

describe('HU44 · CerrojoPorUsuario', () => {
  it('ejecuta en orden las operaciones del MISMO usuario', async () => {
    const cerrojo = new CerrojoPorUsuario();
    const orden: string[] = [];
    const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const a = cerrojo.ejecutar('u1', async () => {
      orden.push('a:inicio');
      await pausa(15);
      orden.push('a:fin');
    });
    const b = cerrojo.ejecutar('u1', async () => {
      orden.push('b:inicio');
      orden.push('b:fin');
    });
    await Promise.all([a, b]);
    expect(orden).toEqual(['a:inicio', 'a:fin', 'b:inicio', 'b:fin']);
  });

  it('no bloquea a usuarios distintos', async () => {
    const cerrojo = new CerrojoPorUsuario();
    const orden: string[] = [];
    let liberar!: () => void;
    const lento = cerrojo.ejecutar('u1', () => new Promise<void>((r) => (liberar = r)).then(() => void orden.push('u1')));
    await cerrojo.ejecutar('u2', async () => void orden.push('u2'));
    expect(orden).toEqual(['u2']);
    liberar();
    await lento;
    expect(orden).toEqual(['u2', 'u1']);
  });

  it('una operación que falla no bloquea a la siguiente y propaga su error', async () => {
    const cerrojo = new CerrojoPorUsuario();
    await expect(cerrojo.ejecutar('u1', async () => Promise.reject(new Error('falló')))).rejects.toThrow('falló');
    await expect(cerrojo.ejecutar('u1', async () => 'bien')).resolves.toBe('bien');
  });

  it('libera la memoria cuando no queda trabajo', async () => {
    const cerrojo = new CerrojoPorUsuario();
    await cerrojo.ejecutar('u1', async () => undefined);
    await cerrojo.ejecutar('u2', async () => Promise.reject(new Error('x'))).catch(() => undefined);
    expect(cerrojo.pendientes()).toBe(0);
  });
});
