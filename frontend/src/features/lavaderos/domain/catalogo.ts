import type { LavaderoSalida, TipoLavadoLavadero } from './lavadero';

export const LAVADEROS_FALLBACK: LavaderoSalida[] = [
  {
    id: 'a1111111-1111-4111-8111-111111111111',
    nombre: 'AutoSpa Palogrande',
    direccion: 'Cra 23 # 62-10, Palogrande, Manizales',
    latitud: 5.056,
    longitud: -75.489,
    telefono: '3101234567',
    horarios: 'Lunes a Sábado: 07:00 - 18:00',
    estado: 'activo',
    fotoUrl: 'https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'a2222222-2222-4222-8222-222222222222',
    nombre: 'EcoWash La Sultana',
    direccion: 'Calle 68 # 12-45, La Sultana, Manizales',
    latitud: 5.0485,
    longitud: -75.478,
    telefono: '3119876543',
    horarios: 'Lunes a Sábado: 08:00 - 17:30',
    estado: 'activo',
    fotoUrl: 'https://images.unsplash.com/photo-1601362840469-51e4d8d58785?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'a3333333-3333-4333-8333-333333333333',
    nombre: 'Centro de Estética Automotriz San Jorge',
    direccion: 'Cra 21 # 48-30, San Jorge, Manizales',
    latitud: 5.062,
    longitud: -75.495,
    telefono: '3123456789',
    horarios: 'Lunes a Domingo: 07:30 - 18:00',
    estado: 'activo',
    fotoUrl: 'https://images.unsplash.com/photo-1507136566006-cfc505b114fc?auto=format&fit=crop&w=800&q=80',
  },
];

export const TIPOS_LAVADERO_FALLBACK: Record<string, TipoLavadoLavadero[]> = {
  'a1111111-1111-4111-8111-111111111111': [
    {
      id: 'b1111111-1111-4111-8111-111111111111',
      nombre: 'Lavado Espuma Activa & Secado Micra',
      descripcion: 'Lavado con shampoo pH neutro, desmanchado de rines y secado con toalla de microfibra.',
      precioBase: 35000,
      duracionMinutos: 40,
      lavaderoId: 'a1111111-1111-4111-8111-111111111111',
    },
    {
      id: 'b1111111-2222-4111-8111-111111111111',
      nombre: 'Detailing Cerámico & Encerado',
      descripcion: 'Descontaminado de pintura, aplicación de cera selladora líquida y aspirado profundo interior.',
      precioBase: 65000,
      duracionMinutos: 60,
      lavaderoId: 'a1111111-1111-4111-8111-111111111111',
    },
    {
      id: 'b1111111-3333-4111-8111-111111111111',
      nombre: 'Spa Total Interior + Motor',
      descripcion: 'Limpieza detallada de tapicería, hidratación de plásticos, lavado de motor en seco y ozonización.',
      precioBase: 95000,
      duracionMinutos: 90,
      lavaderoId: 'a1111111-1111-4111-8111-111111111111',
    },
  ],
  'a2222222-2222-4222-8222-222222222222': [
    {
      id: 'b2222222-1111-4222-8222-222222222222',
      nombre: 'Lavado Ecológico en Seco',
      descripcion: 'Limpieza exterior sin consumo de agua potable, abrillantado y limpieza básica de vidrios.',
      precioBase: 32000,
      duracionMinutos: 35,
      lavaderoId: 'a2222222-2222-4222-8222-222222222222',
    },
    {
      id: 'b2222222-2222-4222-8222-222222222222',
      nombre: 'Limpieza a Vapor & Desinfección',
      descripcion: 'Limpieza profunda de conductos de aire acondicionado y tapicería a vapor termal bactericida.',
      precioBase: 58000,
      duracionMinutos: 50,
      lavaderoId: 'a2222222-2222-4222-8222-222222222222',
    },
  ],
  'a3333333-3333-4333-8333-333333333333': [
    {
      id: 'b3333333-1111-4333-8333-333333333333',
      nombre: 'Lavado Express San Jorge',
      descripcion: 'Lavado exterior a presión, shampoo con brillo y aspirado de alfombras y baúl.',
      precioBase: 38000,
      duracionMinutos: 45,
      lavaderoId: 'a3333333-3333-4333-8333-333333333333',
    },
    {
      id: 'b3333333-2222-4333-8333-333333333333',
      nombre: 'Lavado Chasis & Grafito Protector',
      descripcion: 'Lavado a fondo de bajos y chasis, desengrase y aplicación de protector contra óxido.',
      precioBase: 70000,
      duracionMinutos: 75,
      lavaderoId: 'a3333333-3333-4333-8333-333333333333',
    },
  ],
};

export function formatearDuracionMinutos(minutos: number): string {
  if (minutos <= 0) return '0 min';
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto > 0 ? `${horas}h ${resto}m` : `${horas} h`;
}
