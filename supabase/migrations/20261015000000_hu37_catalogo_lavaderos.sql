-- ============================================================
-- HU37 — Catálogo y Paquetes de Lavaderos Aliados
--
-- 1. Ampliación de tabla public.lavaderos:
--    - foto_url: imagen de referencia del establecimiento
--    - visible_en_catalogo: boolean para discriminar lavaderos aliados
--      explorables del lavadero por defecto del flujo express.
-- 2. El lavadero existente ('LavaShow') se preserva en la BD con
--    visible_en_catalogo = false para servir de lavadero por defecto express.
-- 3. Ampliación de tabla public.tipos_lavado:
--    - lavadero_id: FK hacia lavaderos(id) nullable (null = global express)
--    - duracion_minutos: integer con duración estimada del servicio
-- 4. Semillas de 3 lavaderos aliados en Manizales y sus paquetes propios.
-- ============================================================

begin;

-- 1. Columnas en lavaderos
alter table public.lavaderos
  add column if not exists foto_url text,
  add column if not exists visible_en_catalogo boolean not null default true;

-- 2. Marcar lavadero previo como no visible en catálogo (reservado para flujo express)
update public.lavaderos
set visible_en_catalogo = false
where id = '673fb252-dc53-4fc5-ab24-d333a0d36ab8' or nombre = 'LavaShow';

-- 3. Columnas en tipos_lavado
alter table public.tipos_lavado
  add column if not exists lavadero_id uuid references public.lavaderos(id) on delete cascade,
  add column if not exists duracion_minutos integer not null default 45;

-- 4. Inserción de 3 lavaderos aliados en Manizales (idempotente)
insert into public.lavaderos (id, nombre, direccion, latitud, longitud, telefono, horarios, estado, foto_url, visible_en_catalogo)
values
  (
    'a1111111-1111-4111-8111-111111111111',
    'AutoSpa Palogrande',
    'Cra 23 # 62-10, Palogrande, Manizales',
    5.0560,
    -75.4890,
    '3101234567',
    'Lunes a Sábado: 07:00 - 18:00',
    'activo',
    'https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?auto=format&fit=crop&w=800&q=80',
    true
  ),
  (
    'a2222222-2222-4222-8222-222222222222',
    'EcoWash La Sultana',
    'Calle 68 # 12-45, La Sultana, Manizales',
    5.0485,
    -75.4780,
    '3119876543',
    'Lunes a Sábado: 08:00 - 17:30',
    'activo',
    'https://images.unsplash.com/photo-1601362840469-51e4d8d58785?auto=format&fit=crop&w=800&q=80',
    true
  ),
  (
    'a3333333-3333-4333-8333-333333333333',
    'Centro de Estética Automotriz San Jorge',
    'Cra 21 # 48-30, San Jorge, Manizales',
    5.0620,
    -75.4950,
    '3123456789',
    'Lunes a Domingo: 07:30 - 18:00',
    'activo',
    'https://images.unsplash.com/photo-1507136566006-cfc505b114fc?auto=format&fit=crop&w=800&q=80',
    true
  )
on conflict (id) do update set
  nombre = excluded.nombre,
  direccion = excluded.direccion,
  latitud = excluded.latitud,
  longitud = excluded.longitud,
  telefono = excluded.telefono,
  horarios = excluded.horarios,
  estado = excluded.estado,
  foto_url = excluded.foto_url,
  visible_en_catalogo = excluded.visible_en_catalogo;

-- 5. Paquetes propios por lavadero aliado (idempotente)
insert into public.tipos_lavado (id, nombre, descripcion, precio_base, duracion_minutos, lavadero_id, activo)
values
  -- Paquetes AutoSpa Palogrande
  (
    'b1111111-1111-4111-8111-111111111111',
    'Lavado Espuma Activa & Secado Micra',
    'Lavado con shampoo pH neutro, desmanchado de rines y secado con toalla de microfibra.',
    35000,
    40,
    'a1111111-1111-4111-8111-111111111111',
    true
  ),
  (
    'b1111111-2222-4111-8111-111111111111',
    'Detailing Cerámico & Encerado',
    'Descontaminado de pintura, aplicación de cera selladora líquida y aspirado profundo interior.',
    65000,
    60,
    'a1111111-1111-4111-8111-111111111111',
    true
  ),
  (
    'b1111111-3333-4111-8111-111111111111',
    'Spa Total Interior + Motor',
    'Limpieza detallada de tapicería, hidratación de plásticos, lavado de motor en seco y ozonización.',
    95000,
    90,
    'a1111111-1111-4111-8111-111111111111',
    true
  ),

  -- Paquetes EcoWash La Sultana
  (
    'b2222222-1111-4222-8222-222222222222',
    'Lavado Ecológico en Seco',
    'Limpieza exterior sin consumo de agua potable, abrillantado y limpieza básica de vidrios.',
    32000,
    35,
    'a2222222-2222-4222-8222-222222222222',
    true
  ),
  (
    'b2222222-2222-4222-8222-222222222222',
    'Limpieza a Vapor & Desinfección',
    'Limpieza profunda de conductos de aire acondicionado y tapicería a vapor termal bactericida.',
    58000,
    50,
    'a2222222-2222-4222-8222-222222222222',
    true
  ),

  -- Paquetes Centro de Estética Automotriz San Jorge
  (
    'b3333333-1111-4333-8333-333333333333',
    'Lavado Express San Jorge',
    'Lavado exterior a presión, shampoo con brillo y aspirado de alfombras y baúl.',
    38000,
    45,
    'a3333333-3333-4333-8333-333333333333',
    true
  ),
  (
    'b3333333-2222-4333-8333-333333333333',
    'Lavado Chasis & Grafito Protector',
    'Lavado a fondo de bajos y chasis, desengrase y aplicación de protector contra óxido.',
    70000,
    75,
    'a3333333-3333-4333-8333-333333333333',
    true
  )
on conflict (id) do update set
  nombre = excluded.nombre,
  descripcion = excluded.descripcion,
  precio_base = excluded.precio_base,
  duracion_minutos = excluded.duracion_minutos,
  lavadero_id = excluded.lavadero_id,
  activo = excluded.activo;

commit;
