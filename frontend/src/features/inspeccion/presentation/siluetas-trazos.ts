import type { SiluetaId } from '../domain/tipos';

// HU13 — Trazos de las siluetas guía, como DATOS (sin React): cada una vive en su propio lienzo (`ancho` x `alto`) y se dibuja con
// líneas finas, sin relleno. Son contornos genéricos y originales; solo orientan el encuadre. SiluetaAngulo los pinta con
// react-native-svg y se pueden revisar fuera de la app generando el SVG con los mismos datos.
export type Trazo =
  | { t: 'path'; d: string; punteado?: boolean }
  | { t: 'circle'; cx: number; cy: number; r: number; punteado?: boolean }
  | { t: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { t: 'rect'; x: number; y: number; w: number; h: number; rx?: number; punteado?: boolean };

export interface DibujoSilueta {
  ancho: number;
  alto: number;
  trazos: readonly Trazo[];
}

const p = (d: string, punteado = false): Trazo => ({ t: 'path', d, punteado });
const c = (cx: number, cy: number, r: number, punteado = false): Trazo => ({ t: 'circle', cx, cy, r, punteado });
const r = (x: number, y: number, w: number, h: number, rx = 0, punteado = false): Trazo => ({ t: 'rect', x, y, w, h, rx, punteado });
const e = (cx: number, cy: number, rx: number, ry: number): Trazo => ({ t: 'ellipse', cx, cy, rx, ry });

// Carro visto de lado (mira a la derecha): carrocería con arcos de rueda, ventanas, puertas, espejo, luces y llantas con rin.
const LATERAL: DibujoSilueta = {
  ancho: 200,
  alto: 90,
  trazos: [
    // Carrocería (con los arcos de las dos ruedas en la parte baja).
    p('M12 70 L12 56 C12 51 15 48 22 47 L50 45 C58 30 70 22 90 22 L124 22 C138 22 148 33 158 44 L182 48 C189 50 192 55 192 62 L192 70 L165 70 A15 15 0 0 0 135 70 L65 70 A15 15 0 0 0 35 70 Z'),
    // Ventanas (trasera, puerta trasera y puerta delantera).
    p('M58 44 C65 32 74 26 90 26 L103 26 L103 44 Z'),
    p('M108 26 L124 26 C134 26 141 34 148 44 L108 44 Z'),
    // Puertas, manijas y espejo.
    p('M105.5 26 L105.5 66', true),
    p('M95 52 L101 52 M114 52 L120 52'),
    p('M146 42 L153 42 L151 46 L146 46 Z'),
    // Línea baja de la carrocería y luces.
    p('M36 62 L68 62 M132 62 L164 62', true),
    p('M13 52 L19 52 L19 58 L13 58 Z'),
    p('M183 53 L190 55 L190 59 L183 58 Z'),
    // Ruedas con rin.
    c(50, 70, 13),
    c(50, 70, 6),
    c(150, 70, 13),
    c(150, 70, 6),
  ],
};

// Carro visto de frente; en la trasera cambian la rejilla por la tapa del baúl y las luces.
const frontal = (trasera: boolean): DibujoSilueta => ({
  ancho: 200,
  alto: 110,
  trazos: [
    // Carrocería y cabina.
    p('M32 86 L32 64 C32 58 36 54 44 52 L58 30 C62 24 68 22 76 22 L124 22 C132 22 138 24 142 30 L156 52 C164 54 168 58 168 64 L168 86 Z'),
    // Parabrisas (o luneta) y línea del capó (o de la tapa del baúl).
    p('M64 32 L136 32 L146 50 L54 50 Z'),
    p('M44 54 L156 54', true),
    // Espejos.
    p('M52 46 L42 46 C38 46 38 52 42 52 L52 52'),
    p('M148 46 L158 46 C162 46 162 52 158 52 L148 52'),
    // Luces.
    p(trasera ? 'M38 60 L62 60 L62 68 L38 68 Z' : 'M38 58 C44 56 56 56 64 60 L64 68 L38 68 Z'),
    p(trasera ? 'M138 60 L162 60 L162 68 L138 68 Z' : 'M162 58 C156 56 144 56 136 60 L136 68 L162 68 Z'),
    // Rejilla (frente) o manija del baúl (trasera) y placa.
    trasera ? r(86, 60, 28, 6, 3) : r(76, 60, 48, 12, 4),
    r(86, 76, 28, 10, 2),
    // Llantas.
    r(36, 86, 16, 18, 4),
    r(148, 86, 16, 18, 4),
  ],
});

// Capó visto desde arriba (el frente del carro queda abajo): capó, base del parabrisas, guardabarros, faros y arcos de rueda.
const CAPO: DibujoSilueta = {
  ancho: 200,
  alto: 130,
  trazos: [
    p('M38 112 L52 38 C54 30 60 26 70 26 L130 26 C140 26 146 30 148 38 L162 112 C162 116 160 118 156 118 L44 118 C40 118 38 116 38 112 Z'),
    // Base del parabrisas y limpiaparabrisas.
    p('M56 32 C82 20 118 20 144 32'),
    p('M62 30 L96 24 M104 24 L138 30', true),
    // Pliegues del capó.
    p('M70 40 L62 108 M130 40 L138 108', true),
    p('M100 40 L100 100', true),
    // Faros y rejilla.
    p('M44 104 C48 100 62 100 66 104 L66 114 L44 114 Z'),
    p('M156 104 C152 100 138 100 134 104 L134 114 L156 114 Z'),
    r(82, 102, 36, 12, 4),
  ],
};

// Rueda de cerca: arco de la carrocería, llanta, rin con rayos y tuercas.
const RUEDA: DibujoSilueta = {
  ancho: 130,
  alto: 130,
  trazos: [
    p('M10 52 A56 56 0 0 1 120 52'),
    c(65, 70, 46),
    c(65, 70, 36),
    c(65, 70, 11),
    p('M65 59 L65 36 M74 64 L96 56 M71 76 L84 94 M59 76 L46 94 M56 64 L34 56'),
    c(65, 70, 3),
    c(65, 62, 1.6),
    c(72, 68, 1.6),
    c(69, 76, 1.6),
    c(61, 76, 1.6),
    c(58, 68, 1.6),
  ],
};

// Tablero visto desde el asiento del conductor: cubierta, volante, tablero de instrumentos, pantalla, ventilas y guantera.
const TABLERO: DibujoSilueta = {
  ancho: 200,
  alto: 100,
  trazos: [
    p('M6 58 C40 34 160 34 194 58 L194 94 L6 94 Z'),
    // Tablero de instrumentos detrás del volante.
    p('M44 46 C52 42 72 42 80 46 L80 58 L44 58 Z'),
    c(54, 52, 5),
    c(70, 52, 5),
    // Volante.
    e(62, 76, 30, 20),
    e(62, 76, 9, 6),
    p('M32 76 L53 76 M71 76 L92 76 M62 82 L62 96'),
    // Pantalla central, ventilas y guantera.
    r(104, 52, 44, 24, 5),
    r(106, 42, 14, 5, 2),
    r(132, 42, 14, 5, 2),
    r(156, 66, 32, 20, 4),
    p('M104 84 L148 84', true),
  ],
};

// Interior visto desde atrás: los dos asientos delanteros con apoyacabezas, respaldo y base.
const asiento = (x: number): readonly Trazo[] => [
  r(x + 15, 10, 30, 18, 8),
  r(x + 2, 32, 56, 46, 12),
  r(x - 2, 82, 64, 14, 7),
  p(`M${x + 14} 40 L${x + 14} 72 M${x + 46} 40 L${x + 46} 72`, true),
];
const INTERIOR: DibujoSilueta = {
  ancho: 200,
  alto: 108,
  trazos: [...asiento(24), ...asiento(114), r(92, 70, 16, 26, 5, true)],
};

// Baúl abierto: tapa levantada, abertura en perspectiva, piso y rueda de repuesto.
const BAUL: DibujoSilueta = {
  ancho: 200,
  alto: 110,
  trazos: [
    p('M22 44 L38 8 L162 8 L178 44'),
    p('M30 44 L44 16 L156 16 L170 44', true),
    p('M26 44 L174 44 L190 100 L10 100 Z'),
    p('M46 56 L154 56 L166 90 L34 90 Z'),
    c(100, 74, 12),
    c(100, 74, 5),
    p('M26 44 L46 56 M174 44 L154 56', true),
  ],
};

export function dibujoDe(silueta: SiluetaId): DibujoSilueta {
  switch (silueta) {
    case 'frente':
      return frontal(false);
    case 'trasera':
      return frontal(true);
    case 'lateral':
      return LATERAL;
    case 'capo':
      return CAPO;
    case 'rueda':
      return RUEDA;
    case 'tablero':
      return TABLERO;
    case 'interior':
      return INTERIOR;
    case 'baul':
      return BAUL;
  }
}
