# Product Backlog

**Plataforma de servicio de lavado de vehículos a domicilio con orquestación de IA**

Equipo: Equipo 5 · Empresa aliada: Credilondon
Versión 1 — 12/09 · Documento de product backlog

Estructura del Backlog priorizado bajo la metodología MoSCoW, incorporando los criterios de aceptación y los puntos de verificación humana obligatorios para los componentes de IA.

## Épica 1: Registro y Perfil Asistido por IA (Cliente y Conductor)

| ID | Historia de Usuario (HU) | Prioridad (MoSCoW) | Criterios de Aceptación | Componente de IA y Verificación Humana |
|---|---|---|---|---|
| HU01 | Como usuario, quiero registrarme e iniciar sesión con correo/contraseña o Google para acceder de forma segura. | Must Have | Autenticación JWT con refresh tokens; RBAC; aceptación explícita de términos y política de privacidad. | N/A (Flujo tradicional) |
| HU02 | Como cliente o conductor, quiero tomar una foto a mi cédula para extraer mis datos automáticamente y agilizar el registro. | Must Have | Extracción de nombres, apellidos y número de cédula; pre-llenado de campos; alerta si la imagen es ilegible. | OCR de documentos. Verificación humana obligatoria: el usuario debe revisar y confirmar los datos antes de guardar. |
| HU03 | Como cliente, quiero escanear la tarjeta de propiedad de mi vehículo para clasificar sus datos y asociarlo a mi cuenta. | Must Have | Extracción de placa, marca, modelo y color; inclusión de campo informativo de póliza vigente; soporte multivehículo. | OCR vehicular. Verificación humana obligatoria: confirmación manual de los datos por el cliente antes del registro. |
| HU04 | Como conductor, quiero subir mi foto y licencia mediante OCR para habilitar mi disponibilidad operativa. | Must Have | Extracción de número y vigencia de licencia; estado de disponibilidad activable; aprobación del perfil por el administrador. | OCR de licencias. Verificación humana obligatoria: revisión del usuario y validación administrativa. |

## Épica 2: Solicitud de Servicio y Catálogo

| ID | Historia de Usuario (HU) | Prioridad (MoSCoW) | Criterios de Aceptación | Componente de IA y Verificación Humana |
|---|---|---|---|---|
| HU05 | Como cliente, quiero seleccionar el tipo de lavado (básico a premium "10/10") para adaptar el servicio a mi vehículo. | Must Have | Catálogo dinámico con descripción y precios; selección de vehículo previamente registrado. | N/A |
| HU06 | Como cliente, quiero ingresar dirección, hora e instrucciones de acceso para coordinar la recogida sin contratiempos. | Must Have | Campo amplio para indicaciones de acceso (ej. llaves en portería); selección de fecha y hora. | N/A |
| HU07 | Como cliente, quiero elegir un lavadero del catálogo o permitir la asignación automática por cercanía. | Should Have | Perfil visible del lavadero (fotos, ubicación, servicios); asignación automática por distancia si no se elige manualmente. | Algoritmo de asignación basado en geolocalización. |

## Épica 3: Asignación, Confirmación y Máquina de Estados

| ID | Historia de Usuario (HU) | Prioridad (MoSCoW) | Criterios de Aceptación | Componente de IA y Verificación Humana |
|---|---|---|---|---|
| HU08 | Como sistema, quiero asignar al conductor disponible más adecuado según distancia y capacidad para agilizar la recogida. | Must Have | Notificación en tiempo real al conductor; cambio automático de estado al aceptar la solicitud. | Lógica de orquestación de asignación. |
| HU09 | Como cliente o administrador, quiero ver la transición en tiempo real de los 10 hitos para garantizar la trazabilidad. | Must Have | Transición fluida entre los 10 estados operativos del ciclo; almacenamiento automático de fecha y hora (timestamp) por cambio de estado. | N/A (Orquestación backend) |
| HU10 | Como cliente, quiero visualizar la pantalla de confirmación con los datos del conductor asignado para tener tranquilidad. | Must Have | Muestra vehículo, dirección, lavadero asignado y foto del conductor sin exponer datos sensibles innecesarios. | N/A |

## Épica 4: Recogida del Vehículo y Seguimiento GPS en Tiempo Real

| ID | Historia de Usuario (HU) | Prioridad (MoSCoW) | Criterios de Aceptación | Componente de IA y Verificación Humana |
|---|---|---|---|---|
| HU11 | Como conductor, quiero activar el permiso de geolocalización al aceptar un servicio, para transmitir mi posición únicamente en las etapas necesarias. | Must Have | Permisos de ubicación solicitados al aceptar el servicio; rastreo activo solo durante los tramos de desplazamiento (hacia el vehículo, hacia el lavadero y de regreso); desactivación respetando la privacidad del conductor. | N/A (Geolocalización / GPS del conductor) |
| HU12 | Como cliente, quiero visualizar en un mapa la ubicación del conductor y el recorrido en tiempo real para tener certeza sobre el traslado de mi vehículo. | Must Have | Mapa interactivo visible desde la app cliente; despliegue del marcador de posición aproximada del conductor; visualización del estado actual y tramo correspondiente del servicio. | N/A |

## Épica 5: Inspección Inicial del Vehículo y Reporte con IA

| ID | Historia de Usuario (HU) | Prioridad (MoSCoW) | Criterios de Aceptación | Componente de IA y Verificación Humana |
|---|---|---|---|---|
| HU13 | Como conductor, quiero tomar fotografías guiadas desde ángulos definidos antes de mover el vehículo, para documentar el estado físico de la unidad. | Must Have | Interfaz guiada por cuadrículas o plantillas para capturar frente, trasera, laterales, capó, ruedas, tablero, asientos y baúl; validación de calidad y encuadre antes de continuar. | Visión por computadora para validación de calidad de imagen. Verificación humana: el conductor confirma la claridad de las tomas. |
| HU14 | Como sistema, quiero extraer el kilometraje desde la foto del tablero para realizar una validación cruzada con el dato suministrado por el cliente. | Must Have | Reconocimiento automático de dígitos sobre la imagen del odómetro; comparación frente al kilometraje aproximado ingresado al solicitar el servicio; alerta en caso de discrepancias. | OCR / Visión por Computadora. Verificación humana obligatoria: el conductor debe validar y ajustar la lectura del kilometraje antes de guardar. |
| HU15 | Como conductor y cliente, queremos obtener un "Reporte de estado inicial" automatizado que detecte daños preexistentes, para evitar disputas tras el servicio. | Must Have | Detección visual de rayones, golpes, abolladuras, partes faltantes y alteraciones de pintura con su nivel de confianza; generación del reporte inicial en PDF/Pantalla; opción para revisión por parte del cliente. | Visión por Computadora (Detección y clasificación de daños). Verificación humana obligatoria: el conductor debe auditar, corregir o confirmar el reporte de la IA antes del traslado. |

## Épica 6: Traslado, Custodia y Proceso en Lavadero

| ID | Historia de Usuario (HU) | Prioridad (MoSCoW) | Criterios de Aceptación | Componente de IA y Verificación Humana |
|---|---|---|---|---|
| HU16 | Como conductor, quiero registrar la llegada al lavadero y permanecer a cargo de la supervisión, para documentar el proceso de lavado sin depender de personal externo. | Must Have | Cambio de estado a "En lavadero" y "Lavado en proceso"; la custodia operativa permanece asignada al conductor; registro de fecha y hora (timestamp) de ingreso; habilitación de cámara para que el conductor tome y cargue fotos/videos de evidencia del proceso. | Visión por computadora para validación de formato y calidad de imagen. Verificación humana: el conductor confirma la claridad de las tomas antes de enviarlas al cliente. |
| HU17 | Como cliente, quiero recibir actualizaciones y evidencias del avance del lavado para realizar seguimiento del proceso en tiempo casi real. | Must Have | Carga de fotografías o clips cortos y notas del estado "Lavado en proceso"; despliegue de notificaciones al cliente; transición del estado a "Lavado terminado". | Visión por computadora para validación de formato de archivos. Verificación humana: confirmación del operador o conductor antes de publicar la evidencia al cliente. |

## Épica 7: Inspección Final, Comparación por IA y Devolución

| ID | Historia de Usuario (HU) | Prioridad (MoSCoW) | Criterios de Aceptación | Componente de IA y Verificación Humana |
|---|---|---|---|---|
| HU18 | Como conductor, quiero tomar las fotografías de la inspección final desde los mismos ángulos iniciales para que la IA elabore el "Reporte de estado final". | Must Have | Interfaz de captura guiada replicando las tomas iniciales (frente, trasera, laterales, capó, habitáculo y tablero); lectura del kilometraje final. | Visión por Computadora / OCR. Verificación humana obligatoria: el conductor debe auditar y corregir la lectura y tomas antes de procesar el reporte. |
| HU19 | Como cliente y conductor, queremos un reporte comparativo automatizado por IA que identifique cambios visuales entre la entrega inicial y la final para prevenir disputas. | Must Have | Comparación de las imágenes iniciales vs. finales; clasificación de elementos intactos, alteraciones de pintura, rayones preexistentes y posibles nuevos daños; cálculo del porcentaje de coincidencia. | Visión por Computadora (Análisis comparativo de imágenes y detección de discrepancias). Verificación humana obligatoria: revisión previa por el conductor y consulta disponible para el cliente antes de la firma final. |
| HU20 | Como cliente, quiero rastrear el retorno del vehículo y validar el reporte final para autorizar la recepción de mi vehículo. | Must Have | Reactivación del seguimiento GPS del conductor en la etapa "En camino de regreso"; consulta del reporte final comparativo desde la app; transición de estado a "Vehículo entregado" y "Servicio finalizado". | N/A |

## Épica 8: Finalización del Servicio y Pagos

| ID | Historia de Usuario (HU) | Prioridad (MoSCoW) | Criterios de Aceptación | Componente de IA y Verificación Humana |
|---|---|---|---|---|
| HU21 | Como cliente, quiero realizar el pago digital centralizado de mi servicio y solicitar factura electrónica si lo requiero. | Must Have | Integración con pasarela de pago (Mercado Pago / PayU); cobro centralizado en la plataforma; opción para marcar la emisión de factura electrónica al finalizar. | N/A |
| HU22 | Como sistema, quiero actualizar automáticamente el estado del servicio a "Servicio finalizado" tras la confirmación del pago y la entrega. | Must Have | Cierre automático del flujo del servicio; registro del tiempo total invertido; cambio a estado final sin permitir modificaciones posteriores. | N/A (Orquestación backend) |

## Épica 9: Comunicación y Chat Directo

| ID | Historia de Usuario (HU) | Prioridad (MoSCoW) | Criterios de Aceptación | Componente de IA y Verificación Humana |
|---|---|---|---|---|
| HU23 | Como cliente y conductor, queremos un chat interno vinculado al servicio activo para coordinar aspectos de acceso, llaves y novedades. | Must Have | Canal de mensajería habilitado solo durante la ejecución del servicio; almacenamiento seguro del historial de mensajes; notificaciones push/internas. | N/A (Chatbot/IA conversacional diferido a Fase 2). |

## Épica 10: Paneles de Gestión y Supervisión

| ID | Historia de Usuario (HU) | Prioridad (MoSCoW) | Criterios de Aceptación | Componente de IA y Verificación Humana |
|---|---|---|---|---|
| HU24 | Como encargado de lavadero, quiero un panel de gestión para visualizar los servicios asignados, actualizar estados y cargar evidencias del lavado.<br><br>*DEPENDE DE SI SE DEJA EN EL MVP — NO CREO* | Should Have | Visualización de vehículos asignados sin acceso a datos personales innecesarios del cliente (RBAC); carga de fotografías/videos del proceso; actualización a "Lavado terminado". | Visión por computadora para validación de formato/calidad de evidencia. Verificación humana: confirmación del operario antes de publicar. |
| HU25 | Como conductor, quiero un panel operativo para gestionar mi disponibilidad, aceptar servicios, realizar inspecciones y ver los reportes de IA. | Must Have | Módulo con servicios disponibles/asignados; botón para activar/desactivar disponibilidad y GPS; vista previa de reportes fotográficos e historial propio. | Visualización de reportes de OCR y visión por computadora. Verificación humana: validación del conductor en cada transición de custodia. |
| HU26 | Como administrador, quiero un panel de control global con módulo de revisión manual para supervisar la operación e intervenir cuando la IA reporte baja confianza. | Must Have | Gestión de usuarios, vehículos, conductores y lavaderos; historial de auditoría de transiciones y timestamps; módulo de revisión manual (Human-in-the-Loop) para auditar y aprobar reportes de IA con métricas de baja certeza. | Sistema de puntuación de certeza/confianza del modelo. Verificación humana obligatoria: auditoría del administrador en casos de discrepancia o baja confianza. |
