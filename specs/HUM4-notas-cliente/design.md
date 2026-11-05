# HUM4 — Notas o Recomendaciones Especiales del Cliente al Solicitar un Servicio · Diseño Técnico

## 1. Arquitectura de Datos (PostgreSQL / Supabase)
- **Tabla:** `public.servicios`
- **Columna añadida:** `notas text null`
- **Constraint:** `servicios_notas_length_check CHECK (notas IS NULL OR length(notas) <= 300)`

## 2. Capa Backend (NestJS)
- **`reglas-solicitud.ts`**: Constante `notasMax: 300` en `REGLAS_SOLICITUD`.
- **`servicio.ts`**: Propiedad opcional `notas?: string;` en `SolicitudNuevoServicio` y `notas: string | null;` en `DatosNuevoServicio`, `ServicioCreado`, `ServicioDetalle`, `CambiosServicio`.
- **`crear-servicio.dto.ts`**: Campo `notas?: string` decorado con `@IsOptional()`, `@Transform(recortarOAusente)`, `@MaxLength(300)`, `@IsString()`.
- **`actualizar-servicio.dto.ts`**: Campo `notas?: string | null` opcional para permitir actualizar o limpiar notas.
- **`crear-servicio.use-case.ts`**: Mapeo de `notas: solicitud.notas ?? null`.
- **`supabase-servicios.repositorio.ts`**: Inclusión de `notas` en `COLUMNAS_SERVICIO`, `COLUMNAS_DETALLE`, mapper `filaAServicio`, `filaADetalle`, e inserción `crear`.
- **`didit-licencia.service.ts`**: Inclusión de `notas` en las consultas de `obtenerServicioActivo` y `obtenerHistorialServicios`.
- **`admin-dashboard`**: Inclusión de `notas` en `ServicioDetalleAdmin` y `supabase-admin-dashboard.repositorio.ts`.

## 3. Capa App Móvil (React Native Expo)
- **`SolicitudContext` & `solicitar/resumen.tsx`**: Campo multilínea con `CampoTexto` rotulado *"Recomendaciones o notas especiales para el lavado (Opcional)"*, placeholder orientativo, límite 300 caracteres y contador dinámico.
- **`confirmacion.tsx` & `tarjeta.ts`**: Visualización de la fila si existen notas.
- **`PantallaDetalleServicioConductor.tsx`**: Tarjeta destacada con ícono para las notas del cliente, o mensaje *"Sin instrucciones especiales"* si está vacío.

## 4. Capa Dashboard Web (React + Vite)
- **`ServicioDetalleAdmin` (tipos.ts)**: Atributo `notas: string | null`.
- **`ServicioDetallePage.tsx`**: Caja estilizada destacando las recomendaciones o indicando su ausencia.

