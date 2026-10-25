// HU19 · RH19-31b — Alcance de la IA POR CUENTA. PURO: sin base ni red. La variable `COMPARATIVO_IA_CLIENTES_PERMITIDOS` es una lista de ids de
// cliente separados por coma:
//   · vacía, ausente o solo espacios  → la IA no se aplica a ningún servicio;
//   · ids                              → solo a los servicios de esos clientes (se recortan espacios y se ignoran las entradas vacías);
//   · «*» (solo o junto a ids)         → a todos. Es el paso explícito que levanta la regla de proceso de RH19-34 (respuesta de Kavantic y textos legales).
// Una entrada que no es un UUID ni «*» se IGNORA y solo se cuenta: nunca se registran ni se devuelven los ids. La decisión es por servicio, al crear
// el reporte, con el cliente del servicio.

export interface PoliticaIaPorCuenta {
  readonly todos: boolean;
  readonly ids: ReadonlySet<string>;
  // Cuántas entradas se ignoraron por no ser un UUID (solo el conteo).
  readonly invalidas: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function leerPoliticaIaPorCuenta(valor: string | null | undefined): PoliticaIaPorCuenta {
  const entradas = (typeof valor === 'string' ? valor : '')
    .split(',')
    .map((e) => e.trim())
    .filter((e) => e !== '');
  const ids = new Set<string>();
  let todos = false;
  let invalidas = 0;
  for (const entrada of entradas) {
    if (entrada === '*') todos = true;
    else if (UUID.test(entrada)) ids.add(entrada.toLowerCase());
    else invalidas += 1;
  }
  return Object.freeze({ todos, ids, invalidas });
}

// ¿Se puede aplicar la IA al servicio de este cliente? Un id vacío o que no es un texto nunca está permitido, ni siquiera con «*».
export function iaPermitidaParaCliente(politica: PoliticaIaPorCuenta, clienteId: unknown): boolean {
  if (typeof clienteId !== 'string' || clienteId.trim() === '') return false;
  if (politica.todos) return true;
  return politica.ids.has(clienteId.trim().toLowerCase());
}
