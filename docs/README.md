# Índice de la documentación

Punto de entrada: [README de la raíz](../README.md) (qué es, cómo levantarlo, estado). Los documentos técnicos de la primera sección se generaron leyendo el código el 2026-11-12 y son la referencia vigente; el resto es del curso o de cada historia de usuario.

## 1. Documentación técnica del MVP (vigente)

| Documento | Qué contiene |
|---|---|
| [arquitectura.md](arquitectura.md) | Diagrama de componentes, máquina de estados del servicio, secuencias de los flujos críticos, roles y permisos, justificación de la pila |
| [modelo-de-datos.md](modelo-de-datos.md) | Diccionario de datos de las 61 migraciones, ER por dominio, funciones, buckets de Storage, migraciones «NO EJECUTADA» y prefijos duplicados |
| [api.md](api.md) | Referencia de los 189 endpoints, errores estables, límites de tasa, webhooks, tareas programadas y DTO |
| [variables-entorno.md](variables-entorno.md) | Variables por componente (defecto, secreta, qué pasa si falta, valor seguro) y revisión de los `.env.example` |
| [despliegue.md](despliegue.md) | Orden de despliegue, requisitos de cómputo estimados, puertos, HTTPS, webhooks, tareas programadas, healthchecks, backups, rollback y lista previa a producción |
| [pruebas-y-calidad.md](pruebas-y-calidad.md) | Tipos de pruebas, líneas base medidas, cómo correrlas y estado de CI/CD |

## 2. Documentación previa en `docs/` (conservada, sin modificar)

| Documento | Estado |
|---|---|
| [09-onboarding-tecnico.md](09-onboarding-tecnico.md) | Guía de incorporación actualizada el 2026-10-07; describe el estado de entonces (menciona Expo SDK 57; hoy el `package.json` declara 58). Útil para entender capas y módulos; para datos actuales usar los documentos de la sección 1 |
| [03-arquitectura/documento-arquitectura.md](03-arquitectura/documento-arquitectura.md) | Versión 0.1 (2026-09-14): decisión de pila y ADR-001, con secciones «pendiente de redacción». Superado por [arquitectura.md](arquitectura.md) |
| [03-arquitectura/flujo-n8n-chatbot-rag.md](03-arquitectura/flujo-n8n-chatbot-rag.md) | Diseño del flujo n8n del chatbot (v1.2.0). Es la única documentación del chatbot: los flujos exportados no están en el repo |
| [chatbot-base-conocimiento.md](chatbot-base-conocimiento.md) | Base de conocimiento que consulta el chatbot |
| [backlog/product-backlog.md](backlog/product-backlog.md) | Product Backlog (épicas, HU, MoSCoW) |
| [migraciones/HU16-preflight-y-reversa.md](migraciones/HU16-preflight-y-reversa.md) | Comprobación previa y reversa de la migración de HU16 |

## 3. Entregables del curso (Cierre de Proyecto)

Documentos del curso. Los datos técnicos se contrastaron con el código y con los documentos de la sección 1; lo que no se pudo comprobar en el repositorio está marcado **[PENDIENTE]** o **(por confirmar)**:

| Código | Documento | Entregable Oficial | Estado |
|---|---|---|:---:|
| **3.3** | [05-bitacora-verificacion/bitacora-verificacion.md](05-bitacora-verificacion/bitacora-verificacion.md) | Bitácora de verificación de artefactos generados por IA (Semanas 5–8) | **Completado**, contrastado con el código el 2026-11-16 (5.664 pruebas unitarias en verde) |
| **3.4** | [06-validacion-empresa/informe-validacion.md](06-validacion-empresa/informe-validacion.md) | Informe de validación con la empresa aliada Credilondon (Semanas 9–10) | **Borrador**: las métricas y la cita de Credilondon están **[PENDIENTE]** de confirmar con el acta de la sesión |
| **3.5** | [10-documentacion-tecnica-mvp/documentacion-tecnica-mvp.md](10-documentacion-tecnica-mvp/documentacion-tecnica-mvp.md) | Documentación técnica consolidada del MVP y Runbook de operación (Semanas 11–12) | **Completado**, contrastado con el código el 2026-11-16 (resumen: la referencia es la sección 1) |
| **3.6** | [07-gobernanza-etica/informe-gobernanza-etica.md](07-gobernanza-etica/informe-gobernanza-etica.md) | Informe de gobernanza ética y responsable de IA (Semana 13) | **Completado**, con la salvedad de que los documentos legales son borradores sin revisión legal |
| **3.7** | [08-business-case/business-case.md](08-business-case/business-case.md) | Business case y hoja de ruta de escalamiento (Semana 14) | **Completado**; tarifas, costos y break-even son **estimaciones** sin datos reales |
| **3.8** | [11-portafolio-demo/portafolio-demo-empresarial.md](11-portafolio-demo/portafolio-demo-empresarial.md) | Portafolio, guion de demo empresarial y coevaluación (Semanas 15–16) | **Casi completo**: la coevaluación es la valoración del propio equipo; las notas del jurado y de Credilondon siguen **[PENDIENTE]** |
| — | [01-project-charter/project-charter.md](01-project-charter/project-charter.md) | Project Charter inicial | Plantilla previa |
| — | [02-especificacion-ejecutable/especificacion-ejecutable-v1.md](02-especificacion-ejecutable/especificacion-ejecutable-v1.md) | Especificación ejecutable | Plantilla previa |
| — | [04-playbook-ia/playbook-orquestacion-ia.md](04-playbook-ia/playbook-orquestacion-ia.md) | Playbook de orquestación de IA | Plantilla previa |

## 4. Especificaciones por historia de usuario (`specs/`)

Cada carpeta suele traer `requirements.md`, `design.md`, `tasks.md`, y a veces `README.md`, `diagnostico.md`, `revision-final.md` y scripts SQL de verificación y reversa en `sql/`.

| Carpeta | Historia |
|---|---|
| [HU01-auth](../specs/HU01-auth) | Registro e inicio de sesión |
| [HU05-tipo-lavado](../specs/HU05-tipo-lavado) | Selección del tipo de lavado |
| [HU06-solicitud-servicio](../specs/HU06-solicitud-servicio) | Solicitud del servicio (dirección, hora e instrucciones) |
| [HU09-transicion-estados](../specs/HU09-transicion-estados) | Transición en tiempo real de los 10 hitos |
| [HU13-fotos-guiadas](../specs/HU13-fotos-guiadas) | Fotografías guiadas de la inspección inicial |
| [HU15-reporte-estado-inicial](../specs/HU15-reporte-estado-inicial) | Reporte de estado inicial con detección de daños |
| [HU18-inspeccion-final](../specs/HU18-inspeccion-final) | Captura guiada de la inspección final |
| [HU19-reporte-comparativo-entrega](../specs/HU19-reporte-comparativo-entrega) | Reporte comparativo y entrega del vehículo |
| [HU21-pagos-megapagos](../specs/HU21-pagos-megapagos) | Pagos con Megapagos (solo scripts SQL) |
| [HU22-finalizacion-servicio](../specs/HU22-finalizacion-servicio) | Finalización del servicio (solo scripts SQL) |
| [HU28-politica-servicio](../specs/HU28-politica-servicio) | Política de servicio: aceptación previa a solicitar |
| [HU29-cancelacion-cobro](../specs/HU29-cancelacion-cobro) | Cancelación por el cliente y cobro de desplazamiento |
| [HU32-politicas](../specs/HU32-politicas) | Políticas legales, aceptación y verificación de identidad |
| [HU33-eliminacion-cuenta](../specs/HU33-eliminacion-cuenta) | Eliminación de cuenta y revocación de la autorización biométrica |
| [HU34-antecedentes-policia](../specs/HU34-antecedentes-policia) | Consulta en Policía Nacional y orquestación SIMIT + RUNT + Policía |
| [HU36-home-cliente](../specs/HU36-home-cliente) | Pantalla de inicio del cliente |
| [HU42-devolucion-cancelacion](../specs/HU42-devolucion-cancelacion) | Devolución por cancelación (solo scripts SQL) |
| [HU44-foto-perfil-resumen-conductor](../specs/HU44-foto-perfil-resumen-conductor) | Foto de perfil y resumen del conductor asignado |
| [HU45-aviso-chat](../specs/HU45-aviso-chat) | Aviso de privacidad y términos de uso del chat |
| [HUM3-monitoreo-conductores-mapa](../specs/HUM3-monitoreo-conductores-mapa) | Mapa de visibilidad en tiempo real de conductores |
| [HUM4-notas-cliente](../specs/HUM4-notas-cliente) | Notas o recomendaciones especiales del cliente |

Hay funcionalidades implementadas en el código sin carpeta en `specs/` (por ejemplo lavaderos, PQRS, datos bancarios y nómina, recordatorios predictivos); su única referencia es el [backlog](backlog/product-backlog.md) y el código.

## 5. Documentos legales (`legal/`)

Fuente única de verdad; cada archivo lleva su versión. Son **borradores para revisión legal**. Índice, quién acepta cada uno y pendientes: [legal/README.md](../legal/README.md).

| Documento | Tipo de aceptación |
|---|---|
| [terminos-clientes.md](../legal/terminos-clientes.md) | `terminos` (cliente) |
| [terminos-conductores.md](../legal/terminos-conductores.md) | `terminos_conductor` |
| [politica-tratamiento-datos.md](../legal/politica-tratamiento-datos.md) | `privacidad` |
| [aviso-privacidad.md](../legal/aviso-privacidad.md) | No se acepta (aviso corto) |
| [autorizacion-biometricos.md](../legal/autorizacion-biometricos.md) | `biometria` |
| [autorizacion-antecedentes-conductores.md](../legal/autorizacion-antecedentes-conductores.md) | `antecedentes` |
| [politica-servicio-cancelacion.md](../legal/politica-servicio-cancelacion.md) | `servicio` |
| [aviso-chat.md](../legal/aviso-chat.md) | `chat` |

Sitio público de estos documentos: `https://lavado-legal.vercel.app` (generado desde `legal/site`).

## 6. Otros documentos del repositorio

| Documento | Contenido |
|---|---|
| [backend/README.md](../backend/README.md) | Cómo correr el backend y modelo de autenticación (parte anterior a este índice) |
| [frontend/README.md](../frontend/README.md) | README de la app |
| [ocr_service/README.md](../ocr_service/README.md) | Instalación y uso del servicio OCR |
| [infra/README.md](../infra/README.md) | Marcador: «pendiente de definición» (superado por [despliegue.md](despliegue.md)) |
| [.github/workflows/README.md](../.github/workflows/README.md) | Marcador: CI/CD pendiente |
| [CLAUDE.md](../CLAUDE.md) | Pautas de trabajo con asistentes de código |

## Cómo se verificó

| Bloque | Cómo |
|---|---|
| Lista de documentos y carpetas | Leído en el repositorio: `docs/`, `specs/`, `legal/` y los README de cada componente |
| Descripción de cada especificación | Leído en el código: primer encabezado de `README.md`/`requirements.md`/`design.md` de cada carpeta de `specs/` (HU21, HU22 y HU42 solo contienen `sql/`) |
| Estado de los entregables del curso | Leído en el repositorio: la bitácora y los entregables 3.4 a 3.8 se revisaron y corrigieron el 2026-11-16 contra el código; el Charter, la Especificación ejecutable y el Playbook (28 a 33 líneas) se clasificaron solo por su tamaño, así que que sean plantillas vacías es **(por confirmar)** |
| Vigencia de `09-onboarding-tecnico.md` y `03-arquitectura` | Leído en el repositorio: sus fechas y encabezados |
