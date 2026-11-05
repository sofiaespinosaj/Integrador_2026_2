# HUM3 — Mapa de Visibilidad en Tiempo Real de Conductores · Requisitos

## 1. Declaración de la Historia de Usuario
**Como** Administrador del sistema LavaCarTI,
**quiero** visualizar en un mapa interactivo la ubicación en tiempo real de todos los conductores disponibles,
**para** monitorear la cobertura operativa en la ciudad de Manizales y supervisar la flota lista para atender solicitudes.

---

## 2. Reglas de Negocio
- **RN-01 (Valores de disponibilidad):** El atributo `estado_disponibilidad` en `conductores` soporta los valores: `'inactivo'`, `'ocupado'`, `'disponible'`.
- **RN-02 (Filtro estricto):** Únicamente se representan en el mapa los conductores con `estado_disponibilidad = 'disponible'`. Conductores ocupados o inactivos no deben mostrarse ni tener marcador visible.
- **RN-03 (Desaparición inmediata):** Cuando un conductor cambie de estado (a `'ocupado'`, `'inactivo'`, suspendido o desconectado), su marcador debe removerse automáticamente en tiempo real.
- **RN-04 (Cobertura inicial):** Entorno centrado en el área urbana de Manizales (`latitud: 5.06889`, `longitud: -75.51738`, zoom urbano `13.5`).

---

## 3. Criterios de Aceptación
1. **CA-01 (Sección de Monitoreo):** Enlace visible y accesible en el Sidebar del Dashboard administrativo (`/monitoreo` y alias `/mapa-en-vivo`).
2. **CA-02 (Renderizado Mapbox):** Inicialización de Mapbox GL JS con centro en Manizales y controles de navegación/recentrado.
3. **CA-03 (Marcadores en Tiempo Real):** Marcadores personalizados para conductores disponibles con actualización dinámica vía Supabase Realtime sin recargar el navegador.
4. **CA-04 (Dinámica de Estados):** Transición reactiva y desaparición automática de marcadores al cambiar la disponibilidad.

