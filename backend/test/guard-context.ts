import type { ExecutionContext } from '@nestjs/common';

// ExecutionContext mínimo para probar guards: ruta (clase + método) y la petición.
export function contextoDe(
  clase: new (...args: never[]) => object,
  metodo: string,
  req: Record<string, unknown>,
): ExecutionContext {
  const handler = (clase.prototype as Record<string, unknown>)[metodo] as () => unknown;
  return {
    getHandler: () => handler,
    getClass: () => clase,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}
