# HUM4 — Notas o Recomendaciones Especiales del Cliente al Solicitar un Servicio · Requisitos

## 1. Declaración de la Historia de Usuario
**Como** cliente de LavaCarTI,  
**quiero** registrar notas o recomendaciones especiales durante la solicitud o confirmación de mi servicio de lavado,  
**para** que el conductor y el personal administrativo conozcan detalles puntuales sobre el cuidado o tratamiento de mi vehículo.

---

## 2. Reglas de Negocio
- **RN-01 (Opcionalidad):** El campo de notas es totalmente opcional. Si el cliente no escribe nada o envía texto en blanco, el valor debe almacenarse como `null`.
- **RN-02 (Longitud máxima):** La longitud de las notas no puede exceder los 300 caracteres, asegurando instrucciones concisas y directas.
- **RN-03 (Persistencia):** El texto viaja con la solicitud (`POST /servicios` y `POST /servicios/con-pago`) y se guarda en la columna `notas` de `public.servicios`.
- **RN-04 (Visibilidad para el Conductor):** En la pantalla de detalle del servicio del conductor (`PantallaDetalleServicioConductor`), las notas deben destacarse de forma prominente. Si no hay notas, se muestra un indicador por defecto (*"Sin instrucciones especiales"*) o se oculta elegantemente.
- **RN-05 (Visibilidad Administrativa):** En el dashboard web del administrador (`ServicioDetallePage`), el equipo administrativo puede auditar las notas registradas para resolver dudas o disputas de servicio.

---

## 3. Criterios de Aceptación
1. **CA-01 (Migración SQL):** Columna `notas text null` en `public.servicios` con constraint de longitud máxima <= 300 caracteres.
2. **CA-02 (Backend DTO y Repositorio):** `CrearServicioDto`, `ActualizarServicioDto`, `ServiciosRepositorio` y `AdminDashboardRepositorio` soportan `notas`.
3. **CA-03 (App Cliente - Formulario & Resumen):** Campo de texto multilínea rotulado *"Recomendaciones o notas especiales para el lavado (Opcional)"* con contador de caracteres hasta 300 en el flujo previo a solicitar el lavado (`solicitar/resumen.tsx`), y visualización en la confirmación.
4. **CA-04 (App Conductor - Detalle del Servicio):** Visualización destacada en `PantallaDetalleServicioConductor`.
5. **CA-05 (Dashboard Web - Detalle Administrativo):** Visualización en `ServicioDetallePage` de las notas o mensaje informativo en caso de ausencia.

