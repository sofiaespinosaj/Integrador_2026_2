// HU09: matriz de transiciones del servicio como DATO ÚNICO. La base tiene la misma tabla (`transiciones_estado`,
// migración 2); `matriz-transiciones.spec.ts` compara esta constante con la cuadrícula del diseño y con el hash que
// verifica la migración, para que las dos no diverjan.

// Orden del enum `estado_servicio` de la base. Los 10 primeros son los «hitos» (estados operativos).
export const HITOS = [
  'solicitado',
  'conductor_asignado',
  'en_camino_recogida',
  'inspeccion_inicial',
  'en_camino_lavadero',
  'en_lavadero',
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
  'vehiculo_entregado',
] as const;

export const ESTADOS_SERVICIO = [...HITOS, 'servicio_finalizado', 'cancelado'] as const;
export type EstadoServicio = (typeof ESTADOS_SERVICIO)[number];

// Quién puede pedir una transición al motor. El cliente no figura: cancela por sus rutas actuales (HU29).
// `sistema` es interno (HU22): nunca llega por HTTP.
export const ROLES_MOTOR = ['admin', 'conductor', 'sistema'] as const;
export type RolMotor = (typeof ROLES_MOTOR)[number];

export const MOTIVO_MIN = 10;
export const MOTIVO_MAX = 500;

// Nombres en español para los mensajes (los mismos que `NOMBRES_ESTADO` de la app).
export const NOMBRES_ESTADO: Record<EstadoServicio, string> = {
  solicitado: 'Solicitado',
  conductor_asignado: 'Conductor asignado',
  en_camino_recogida: 'En camino a recoger tu vehículo',
  inspeccion_inicial: 'Inspección inicial',
  en_camino_lavadero: 'En camino al lavadero',
  en_lavadero: 'En el lavadero',
  lavado_en_proceso: 'Lavado en proceso',
  lavado_terminado: 'Lavado terminado',
  en_camino_regreso: 'En camino de regreso',
  vehiculo_entregado: 'Vehículo entregado',
  servicio_finalizado: 'Finalizado',
  cancelado: 'Cancelado',
};

export interface Transicion {
  origen: EstadoServicio;
  destino: EstadoServicio;
  rol: RolMotor;
  requiereMotivo: boolean;
}

// Posición (1 a 12) de cada estado en el enum: las reglas se escriben por posición, igual que la migración 2.
const posicion = (estado: EstadoServicio): number => ESTADOS_SERVICIO.indexOf(estado) + 1;
const estadoEn = (n: number): EstadoServicio => ESTADOS_SERVICIO[n - 1];

// Las 86 transiciones permitidas:
//  · conductor asignado: de a un paso, del hito 2 al 10;
//  · admin: asigna (1→2) y finaliza (10→finalizado) sin motivo; cancela desde los hitos 1, 2 y 3, y corrige entre los
//    hitos 2 a 10 (retroceder, saltar o avanzar), siempre con motivo;
//  · sistema: solo finaliza (10→finalizado).
// Sin salida desde `servicio_finalizado` ni `cancelado`, ni siquiera para el admin.
export function generarMatriz(): readonly Transicion[] {
  const filas: Transicion[] = [];
  const agregar = (o: number, d: number, rol: RolMotor, requiereMotivo: boolean) =>
    filas.push({ origen: estadoEn(o), destino: estadoEn(d), rol, requiereMotivo });

  for (let o = 1; o <= 12; o += 1) {
    for (let d = 1; d <= 12; d += 1) {
      if (o === d) continue;
      if (o >= 2 && o <= 9 && d === o + 1) agregar(o, d, 'conductor', false);
      if (o === 1 && d === 2) agregar(o, d, 'admin', false);
      if (o === 10 && d === 11) {
        agregar(o, d, 'admin', false);
        agregar(o, d, 'sistema', false);
      }
      if (o <= 3 && d === 12) agregar(o, d, 'admin', true);
      if (o >= 2 && o <= 10 && d >= 2 && d <= 10) agregar(o, d, 'admin', true);
    }
  }
  return filas.sort(
    (a, b) =>
      posicion(a.origen) - posicion(b.origen) ||
      posicion(a.destino) - posicion(b.destino) ||
      (a.rol < b.rol ? -1 : a.rol > b.rol ? 1 : 0),
  );
}

export const MATRIZ: readonly Transicion[] = generarMatriz();

const INDICE = new Map(MATRIZ.map((t) => [`${t.origen}>${t.destino}:${t.rol}`, t]));

// Acepta cualquier texto para poder probar también el rol `cliente` y estados que no existen (devuelven undefined).
export function buscarTransicion(origen: string, destino: string, rol: string): Transicion | undefined {
  return INDICE.get(`${origen}>${destino}:${rol}`);
}

export function esEstadoServicio(valor: unknown): valor is EstadoServicio {
  return typeof valor === 'string' && (ESTADOS_SERVICIO as readonly string[]).includes(valor);
}

// La asignación es la única transición que lleva un conductor como parámetro.
export function esAsignacion(origen: string, destino: string): boolean {
  return origen === 'solicitado' && destino === 'conductor_asignado';
}

// Forma canónica `origen>destino:rol:requiereMotivo` separada por comas, en el orden de la matriz. Su md5 es el hash que
// verifica `M2-verificar.sql` (la prueba lo calcula; el dominio no depende de `node:crypto`).
export function formaCanonicaMatriz(): string {
  return MATRIZ.map((t) => `${t.origen}>${t.destino}:${t.rol}:${t.requiereMotivo}`).join(',');
}

// Motivo recortado; nulo si queda vacío.
export function normalizarMotivo(motivo: string | null | undefined): string | null {
  const limpio = (motivo ?? '').trim();
  return limpio === '' ? null : limpio;
}

export type ResultadoMotivo = { valido: true; motivo: string | null } | { valido: false };

// Con `requerido`, el motivo debe tener entre MOTIVO_MIN y MOTIVO_MAX caracteres; si no es requerido, es opcional pero
// nunca más largo que MOTIVO_MAX.
export function validarMotivo(motivo: string | null | undefined, requerido: boolean): ResultadoMotivo {
  const limpio = normalizarMotivo(motivo);
  if (limpio !== null && limpio.length > MOTIVO_MAX) return { valido: false };
  if (requerido && (limpio === null || limpio.length < MOTIVO_MIN)) return { valido: false };
  return { valido: true, motivo: limpio };
}
