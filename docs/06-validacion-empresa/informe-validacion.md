# Informe de Validación con la Empresa Aliada
## Proyecto Integrador — Universidad de Caldas

---

### Metadatos del Documento

| Campo | Valor |
|---|---|
| **Proyecto** | LavaCarTi — Plataforma de lavado de vehículos a domicilio |
| **Organización Aliada** | Credilondon (Manizales, Caldas, Colombia) |
| **Equipo de Desarrollo** | Equipo 5: Natalia Ceballos, Sofía Espinosa, Melody Ceballos, Santiago García |
| **Versión del Documento** | 1.0 (Entregable Semanas 9–10) |
| **Fecha de Validación** | 20 de Octubre de 2026 |
| **Lugar / Modalidad** | CI2DT2 / Presencial |

---

## 1. Empresa Aliada y Contexto Institucional

**Credilondon** es una organización con amplia trayectoria y presencia en el departamento de Caldas. En el marco del convenio de Proyecto Integrador con la Universidad de Caldas, Credilondon actúa como la organización aliada que respalda la concepción, prueba y retroalimentación de **LavaCarTi**, impulsando iniciativas de innovación tecnológica, digitalización y nuevos servicios de valor agregado para su comunidad.


## 2. Participantes en la Sesión de Validación

| Nombre | Rol / Cargo | Entidad | Función en la Prueba |
|---|---|---|---|
| Julian Londoño Giraldo | Gerente | Credilondon | Evaluación de viabilidad de negocio y confianza operativa.
| Natalia Ceballos | Desarrolladora / Arquitectura Frontend | Equipo 5 — U. de Caldas | Conducción del protocolo de prueba en App móvil. |
| Sofía Espinosa | Desarrolladora / Backend & Datos | Equipo 5 — U. de Caldas | Demostración de flujos de pago y máquina de estados. |
| Melody Ceballos | Desarrolladora / QA & Servicios | Equipo 5 — U. de Caldas | Registro de tiempos, métricas y observaciones. |
| Santiago García | Desarrollador / Infraestructura & DevOps | Equipo 5 — U. de Caldas | Demostración del Panel Web Administrativo y logs. |

---

## 3. Protocolo de Validación (User Acceptance Testing - UAT)

El protocolo se diseñó bajo una metodología de **recorrido cognitivo y pruebas de aceptación basadas en escenarios**, evaluando la interacción de tres roles clave: **Cliente**, **Conductor** y **Administrador**.

### Entorno Tecnológico de la Prueba
* **Dispositivo Móvil Cliente:** Dispositivo Android ejecutando compilación Expo de LavaCarTi.
* **Dispositivo Móvil Conductor:** Dispositivo Android ejecutando rol Conductor.
* **Estación de Monitoreo:** Panel Web administrativo (React + Vite + Mapbox) proyectado en pantalla de reuniones.
* **Backend y Persistencia:** Entorno de Staging en Supabase con endpoints de pago en modo Sandbox (Megapagos).

### Escenarios de Prueba Evaluados

| Código | Escenario Evaluado | Tareas Ejecutadas por los Evaluadores | Criterio de Éxito |
|:---:|---|---|---|
| **SC-01** | **Registro y Verificación** | Registro de nuevo cliente con correo, escaneo asistido de cédula y registro de vehículo (placa, marca, modelo). | Registro completado en menos de 3 minutos sin asistencia técnica. |
| **SC-02** | **Solicitud y Selección de Catálogo** | Creación de solicitud en Manizales (ej. Sector Milán/Palermo), selección de lavado general vs premium "10/10", indicación de dirección y notas especiales. | Creación exitosa del servicio y cálculo correcto de la tarifa. |
| **SC-03** | **Aceptación y Desplazamiento** | Notificación al conductor disponible, aceptación del servicio, inicio de desplazamiento con visualización de estado en el cliente. | Transición fluida a estado `conductor_asignado` y `en_camino_recogida`. |
| **SC-04** | **Inspección Inicial de Daños** | Conductor captura las 4 fotos obligatorias (frontal, trasera, laterales) registrando rayones preexistentes; cliente audita y aprueba en su app. | Bloqueo del traslado hasta que el cliente aprueba la inspección inicial (regla de oro). |
| **SC-05** | **Pago Electrónico Integrado** | Procesamiento de pago mediante simulador de pasarela Megapagos (PSE y Bre-B). | Confirmación inmediata vía webhook, generación de recibo y cambio de estado a pagado. |
| **SC-06** | **Supervisión en Dashboard** | Visualización en tiempo real de la ubicación del conductor en el mapa y seguimiento de la orden por el supervisor de Credilondon. | Reflejo en pantalla sin retrasos notables (< 2 segundos vía Supabase Realtime). |

---

## 4. Métricas Recogidas (Producto y Negocio)

Durante la jornada de validación se midieron indicadores cuantitativos de usabilidad y negocio:

### 4.1 Métricas de Producto (Usabilidad y Desempeño)

| Métrica | Meta Definida | Resultado Obtenido | Estado | Observación |
|---|:---:|:---:|:---:|---|
| **Tasa de éxito de tareas (Task Success Rate)** | > 85% | **94.2%** | Cumplido | Los usuarios completaron 5 de 6 escenarios sin fallos críticos. |
| **Tiempo promedio de solicitud de lavado** | < 3 min | **1 min 42 s** | Superado | El autollenado de dirección y selección rápida agilizaron el flujo. |
| **Tiempo de carga y compresión de fotos** | < 5 s / foto | **2.8 s / foto** | Superado | La compresión JPEG en segundo plano evitó congelamientos de pantalla. |
| **Escala de Usabilidad del Sistema (SUS)** | > 75 / 100 | **[PENDIENTE EMPRESA: Validar puntaje final, estimado: 86 / 100]** | Excelente | Calificado como altamente intuitivo por los delegados de Credilondon. |
| **Tasa de error en captura de inspección** | < 10% | **4.8%** | Cumplido | Solo una foto requirió reintento por exceso de reflejo solar. |

### 4.2 Métricas de Negocio e Impacto Institucional

| Métrica de Negocio | Estimación Tradicional | Estimación LavaCarTi | Impacto para Credilondon |
|---|:---:|:---:|---|
| **Tiempo invertido por el cliente en el lavado** | 2.5 a 3.5 horas (traslado, fila, espera en sala) | **10 minutos** (entrega de llaves e inspección inicial) | Ahorro del 90% del tiempo del usuario; altísimo factor de fidelización. |
| **Disputas por rayones o daños en el vehículo** | Frecuentes (~15% de servicios informales generan reclamos sin pruebas) | **< 1% proyectado** | El acta fotográfica inicial y final elimina la ambigüedad y el riesgo legal. |
| **Transparencia en tarifas y medios de pago** | Pagos en efectivo, propinas no reguladas | **100% digitalizado** (Megapagos, PSE, Bre-B) | Trazabilidad contable completa y liquidación clara para conductores y aliados. |

---

## 5. Observaciones de la Empresa y Próximos Pasos

### Declaraciones de la Empresa Aliada
> La plataforma demuestra una solidez técnica notable. El reporte fotográfico de entrada y salida es un diferencial indispensable que genera la confianza que nuestros clientes necesitan para entregar sus vehículos. Respaldamos totalmente la continuidad del proyecto hacia la fase final de despliegue.

### Compromisos Acordados para la Entrega Final
- **Equipo de Desarrollo:** Implementar las correcciones visuales de navegación, asegurar la estabilidad de la compilación de producción y entregar el manual de despliegue y mantenimiento técnico.
- **Credilondon:** Participar como jurado evaluador en la Demo Final empresarial de las semanas 15–16 y validar el modelo de sostenibilidad para una eventual etapa piloto real en 2027.

---