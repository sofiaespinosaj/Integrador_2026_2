# HUM3 — Diseño de Arquitectura e Implementación

## 1. Componentes Técnicos

### 1.1 Base de Datos (PostgreSQL & Supabase Realtime)
- **Publicación Realtime:** `ubicaciones_conductor` añadida a la publicación `supabase_realtime` (complementando a `conductores`).
- **Función RPC:** `obtener_conductores_disponibles_mapa()` para resolver en una sola consulta lateral la posición más reciente de cada conductor disponible.
- **Índice Compuesto:** `idx_ubicaciones_conductor_reciente` sobre `(conductor_id, created_at desc)`.

### 1.2 Backend (NestJS)
- **Controlador:** `@Get('conductores/en-vivo')` en `AdminDashboardController` protegido con `AdministradorGuard`.
- **Servicio y Repositorio:** `AdminDashboardService.listarConductoresDisponiblesEnVivo()` y `SupabaseAdminDashboardRepositorio.listarConductoresDisponiblesEnVivo()` con fallback resiliente.

### 1.3 Dashboard Web (React + Vite + Mapbox GL JS)
- **Mapbox GL JS:** Canvas administrado mediante `useRef<mapboxgl.Map>` y marcadores DOM dinámicos con `useRef<Map<string, mapboxgl.Marker>>`.
- **Hook `useConductoresEnVivo`:** Sincronización en tiempo real vía WebSockets escuchando eventos `INSERT` en `ubicaciones_conductor` y `UPDATE` en `conductores`.
- **UI:** Vista `MonitoreoConductoresPage` con barra de estado Realtime, contador de conductores en línea, buscador interactivo y panel lateral.

