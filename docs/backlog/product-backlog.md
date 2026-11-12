# UNIVERSIDAD DE CALDAS - PROYECTO INTEGRADOR
## PRODUCT BACKLOG COMPLETO
**Plataforma de servicio de lavado de vehículos a domicilio con orquestación de IA**

* **Equipo:** Equipo 5
* **Empresa aliada:** Credilondon
* **Versión:** 3.0 (Consolidada - Octubre 2026)

---

### Control de Cambios

| Versión | Fecha | Resumen de Cambios |
| :--- | :--- | :--- |
| **v2.0 / v2.1** | 24/09 | Ajustes de verificación del conductor (RUNT, Policía, SIMIT) e integración de reconocimiento facial con prueba de vida (HU31). |
| **v2.2** | 30/09 | Incorporación de Épica 11 (PQRS - HU30), Épica 12 (Privacidad - HU32/HU33) y Épica de experiencia/UI (HU36-HU39). |
| **v3.0** | Actual | Reestructuración de Épica 8 (Pagos y Finalización): unificación de pago y confirmación en HU21 (Megapagos agregador, PSE y Bre-B), asignación de HU22 a confirmación de entrega y cierre definitivo del servicio (anteriormente HU43), nómina quincenal (HU40/HU41) y devoluciones por cancelación (HU42). |

---

## Épica 1: Registro y Perfil Asistido por IA (Cliente y Conductor)

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU01** | Como usuario, quiero registrarme e iniciar sesión con correo/contraseña o Google para acceder de forma segura. | `Must Have` | Autenticación JWT con refresh tokens; RBAC; aceptación explícita de términos y política de privacidad. | N/A (Flujo tradicional) |
| **HU02** | Como cliente o conductor, quiero tomar una foto a mi cédula para extraer mis datos automáticamente y agilizar el registro. | `Must Have` | Extracción de nombres, apellidos y número de cédula; pre-llenado de campos; alerta si la imagen es ilegible. | **OCR de documentos.**<br>*Verificación humana obligatoria:* El usuario debe revisar y confirmar los datos antes de guardar. |
| **HU31** | Como cliente o conductor, quiero verificar mi identidad tomándome una foto del rostro justo después de la foto de la cédula, para comprobar que soy el titular del documento. | `Must Have` | Paso obligatorio del registro: Cuenta (HU01) → Cédula (HU02) → Rostro (HU31) → Tarjeta de propiedad (HU03) / Licencia (HU04). Captura guiada con óvalo y prueba de vida (parpadear o girar la cabeza). Comparación del rostro con la foto de la cédula. Autorización previa de datos biométricos (Ley 1581 de 2012). | **Reconocimiento facial y prueba de vida.**<br>*Verificación humana obligatoria:* El administrador revisa y aprueba/rechaza casos con baja coincidencia o tras 3 intentos fallidos. |
| **HU03** | Como cliente, quiero escanear la tarjeta de propiedad de mi vehículo para clasificar sus datos y verificar su autenticidad en el RUNT. | `Must Have` | Se habilita solo tras verificar la identidad (HU31). Extracción de placa, marca, modelo y color; póliza vigente; soporte multivehículo. Consulta automatizada en el RUNT con la placa y cédula. | **OCR vehicular y Bot RUNT.** |
| **HU04** | Como conductor, quiero subir mi foto y licencia mediante OCR para habilitar mi disponibilidad operativa. | `Must Have` | Se habilita solo tras verificar la identidad (HU31). Extracción de número y vigencia de la licencia. El perfil pasa a estado *"Pendiente de verificación"* disparando la consulta de antecedentes (HU27). | **OCR de licencias.** |
| **HU27** | Como administrador, quiero que la licencia de conducción se verifique automáticamente en el RUNT para asegurar su vigencia y estado. | `Must Have` | Consulta automática al portal RUNT con la cédula y licencia. Extracción del estado (Activa), categoría y suspensiones. Resolución automática del captcha del portal. | **Bot de consulta automatizada + Anti-captcha.**<br>*Verificación humana obligatoria:* El administrador aprueba/rechaza ante hallazgos o fallas de red. |
| **HU34** | Como administrador, quiero consultar automáticamente los antecedentes penales y medidas correctivas del conductor en la Policía Nacional. | `Must Have` | Consulta automática con el número de cédula al portal de la Policía Nacional. Verificación de antecedentes judiciales activos y Registro de Medidas Correctivas (Ley 1801). Manejo automatizado de captchas. | **Script de consulta automatizada + Anti-captcha.**<br>*Verificación humana obligatoria:* Evaluación del administrador antes de la aprobación final. |
| **HU35** | Como administrador, quiero consultar automáticamente las multas y comparendos del conductor en el SIMIT para verificar paz y salvo. | `Must Have` | Verificación automática en SIMIT con la cédula del conductor. Identificación de comparendos pendientes, acuerdos de pago en mora o estado Paz y Salvo. | **Bot de consulta SIMIT + Recognizer.**<br>*Verificación humana obligatoria:* El administrador analiza la gravedad de la multa para autorizar o bloquear. |

---

## Épica 2: Solicitud de Servicio y Catálogo

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU05** | Como cliente, quiero seleccionar el tipo de lavado (básico a premium "10/10") para adaptar el servicio a mi vehículo. | `Must Have` | Catálogo dinámico con descripción y precios; selección de vehículo previamente registrado. | N/A |
| **HU06** | Como cliente, quiero crear, consultar, editar y cancelar mis solicitudes de reserva de lavado para coordinar el servicio. | `Must Have` | **Create:** Instrucciones de acceso y vehículo obligatorio.<br>**Read:** Tarjeta de resumen con estado actual.<br>**Update:** Edición permitida antes de que el conductor inicie desplazamiento.<br>**Delete:** Cancelación sujeta a política de tiempos (2 horas). | N/A |
| **HU07** | Como cliente, quiero elegir un lavadero del catálogo o permitir la asignación automática por cercanía. | `Should Have` | Perfil visible del lavadero (fotos, ubicación, servicios); asignación automática por distancia si no se elige manualmente. | **Algoritmo de geolocalización.** |
| **HU28** | Como cliente, quiero leer y aceptar la política del servicio antes de solicitar el lavado, para conocer mis compromisos. | `Must Have` | Aceptación obligatoria (casilla no premarcada). Aclara que el cliente debe auditar y aprobar el reporte de estado inicial (HU15) para permitir el traslado del vehículo. Registrar versión de política (HU32). | N/A |
| **HU29** | Como cliente, quiero cancelar un servicio solicitado y conocer si se me cobrará la tarifa de desplazamiento. | `Must Have` | Cancelación $\ge 2$ horas antes: sin penalización.<br>Cancelación $< 2$ horas antes: cobro de tarifa de desplazamiento.<br>Muestra tiempo restante y valor a cobrar. Notifica y libera al conductor. | N/A |

---

## Épica 3: Asignación, Confirmación y Máquina de Estados

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU08** | Como sistema, quiero asignar al conductor disponible más adecuado según distancia y capacidad para agilizar la recogida. | `Must Have` | Notificación en tiempo real al conductor; cambio automático de estado al aceptar la solicitud. | **Lógica de orquestación de asignación.** |
| **HU09** | Como cliente o administrador, quiero ver la transición en tiempo real de los hitos operativos para garantizar la trazabilidad. | `Must Have` | Transición fluida entre los estados del ciclo; almacenamiento de fecha/hora (timestamp) por cada cambio de estado. | N/A (Orquestación backend) |
| **HU10** | Como cliente, quiero visualizar los datos del conductor asignado para tener tranquilidad durante el servicio. | `Must Have` | Muestra foto, nombre, vehículo y lavadero asignado sin exponer información privada sensible. | N/A |

---

## Épica 4: Recogida del Vehículo y Seguimiento GPS en Tiempo Real

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU11** | Como conductor, quiero activar el permiso de geolocalización y ponerme "En línea" para indicar mi disponibilidad operativa. | `Must Have` | Verificación de permisos y GPS activo. Transmisión periódica de posición en estado disponible e itinerante durante el servicio (camino al vehículo, traslado al lavadero y regreso). | N/A (GPS / Geolocalización) |
| **HU12** | Como cliente, quiero visualizar en un mapa la ubicación del conductor y el recorrido en tiempo real. | `Must Have` | Mapa interactivo visible en la app del cliente; marcador de posición aproximada del conductor; despliegue del hito actual. | N/A |
| **HU14** | Como cliente, quiero buscar y seleccionar mi dirección de recogida mediante autocompletado y un mapa interactivo. | `Must Have` | Autocompletado de direcciones de Colombia. Validación geográfica: si la dirección no corresponde al área de cobertura (ej. Manizales), muestra aviso y bloquea la solicitud. Pin ajustable en mapa. | N/A |

---

## Épica 5: Inspección Inicial del Vehículo y Reporte con IA

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU13** | Como conductor, quiero tomar fotografías guiadas desde ángulos definidos antes de mover el vehículo. | `Must Have` | Interfaz guiada por cuadrículas/plantillas (frente, trasera, laterales, capó, ruedas, tablero, asientos y baúl). Validación de calidad y encuadre. | **Visión por Computadora (Calidad de toma).**<br>*Verificación humana:* El conductor confirma la claridad. |
| **HU15** | Como conductor y cliente, queremos obtener un "Reporte de estado inicial" automatizado que detecte daños preexistentes. | `Must Have` | Detección de rayones, abolladuras y alteraciones de pintura con porcentaje de confianza. Generación de reporte en PDF/Pantalla. El cliente **debe verificar y aceptar obligatoriamente** el reporte en la app; la etapa *"En camino al lavadero"* permanece bloqueada hasta dicha aprobación. | **Visión por Computadora (Detección de daños).**<br>*Verificación humana obligatoria:* Conductor audita el reporte; cliente verifica y confirma en su app antes del traslado. |

---

## Épica 6: Traslado, Custodia y Proceso en Lavadero

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU16** | Como conductor, quiero registrar la llegada al lavadero y permanecer a cargo de la supervisión durante el lavado. | `Must Have` | Cambio de estado a *"En lavadero"* y *"Lavado en proceso"*. La custodia operativa permanece en el conductor. Habilitación de cámara para fotos/videos de evidencia. | *Verificación humana:* Conductor confirma la calidad de la evidencia antes de enviarla. |
| **HU17** | Como cliente, quiero recibir actualizaciones y evidencias del avance del lavado para realizar el seguimiento en tiempo real. | `Must Have` | Carga de fotografías o videoclips cortos del estado *"Lavado en proceso"*. Envío de notificaciones push y transición a *"Lavado terminado"*. | *Verificación humana:* Confirmación del operario/conductor antes de publicar. |

---

## Épica 7: Inspección Final, Comparación por IA y Devolución

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU18** | Como conductor, quiero tomar las fotografías de la inspección final desde los mismos ángulos iniciales para documentar el estado al regreso. | `Must Have` | Captura guiada replicando ángulos iniciales con la foto previa como referencia ampliable. Validación de calidad visual. Excepciones justificadas por lista cerrada (máximo 3). | N/A en captura.<br>*Verificación humana obligatoria:* Conductor valida nitidez antes de cerrar la inspección. |
| **HU19** | Como cliente y conductor, queremos un reporte comparativo automatizado por IA entre el estado inicial y final del vehículo. | `Must Have` | Comparación ángulo por ángulo (inicial vs. final). Clasificación de elementos intactos, rayones preexistentes y posibles nuevos daños con nivel de confianza. El conductor audita el borrador. El cliente consulta y valida el reporte antes de recibir el vehículo; en caso de desacuerdo, escala al administrador. La entrega por parte del conductor requiere que el reporte esté validado por el cliente o resuelto por el administrador. Como salida de emergencia, el administrador puede registrar la entrega con un motivo escrito (mínimo 10 caracteres) aunque el reporte no esté validado; esa entrega queda marcada como excepcional y **no habilita el cobro**. | **Visión por Computadora (Análisis comparativo).**<br>*Verificación humana obligatoria:* Conductor audita; cliente valida antes de la recepción; administrador resuelve discrepancias. |

---

## Épica 8: Finalización del Servicio y Pagos

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU21** | Como cliente, quiero seleccionar el método de pago virtual y abonar el valor total del servicio por adelantado durante el agendamiento, para que el sistema procese la transacción vía Megapagos, confirme la reserva de forma automática y habilite la asignación de un conductor. | `Must Have` | **Paso de pago en la reserva:** Durante el flujo de creación del servicio (pantalla de confirmación/resumen), se habilita la sección "Método de pago".<br>**Opciones disponibles:** Se muestra habilitada la opción "Pago Virtual / Pasarela Digital". La opción "Efectivo" se muestra deshabilitada con un aviso de "Próximamente".<br>**Redirección a Megapagos:** Al presionar "Pagar y Agendar", la aplicación redirige al usuario a la pasarela de Megapagos (modelo agregador) para completar el pago mediante PSE (con selección de banco, tipo de persona y documento) o Bre-B (con código QR y llave alfanumérica).<br>**Estado inicial y retención de conductor:** Si el cliente no completa la transacción en Megapagos, el servicio permanece en estado de pago "Pendiente de pago" (pendiente) y no se asigna a ningún conductor.<br>**Endpoint y mecanismo seguro en backend:** Endpoints dedicados (`GET /pagos/megapagos/retorno` y consulta cifrada `/transaction/get-info`) que reciben la respuesta de Megapagos tras completar el pago y sincronizan el estado en tiempo real devolviendo a la app vía deep link (`lavacarti://pago-completado`). Si el cliente no regresa a la app, un cron automático de conciliación en el backend consulta periódicamente los pagos pendientes y los confirma o vence.<br>**Confirmación de pago y avance de estado:** Al confirmarse la transacción aprobada, el estado de pago del servicio cambia a "Pagado" (pagado) y el cliente lo ve reflejado en la app como "Servicio Confirmado / En Búsqueda de Conductor"; únicamente en ese momento el servicio es elegible para el cron de asignación de conductores.<br>**Comprobante de pago:** El comprobante de pago digital lo emite y envía por correo electrónico la pasarela (Megapagos envía su comprobante al correo del pagador y, en PSE, la entidad bancaria envía el suyo). El backend garantiza que los datos y el correo remitidos a la pasarela provengan del perfil real del cliente (sin datos inventados).<br>**Registro auditable:** Registro persistente del `transaccion_id`, `id_request`, `idempotency_key` y método de pago asociado al servicio en la base de datos (con historial auditable en `pagos_intentos`), sin sobrescribir transacciones previas ni mutar filas de pagos de otros conceptos. | N/A (Orquestación backend y pasarela) |
| **HU22** | Como conductor y sistema, queremos confirmar la entrega conforme del vehículo al cliente, para cambiar el estado del servicio a 'Servicio Finalizado', cerrar el seguimiento en tiempo real y abonar el ingreso al saldo acumulado del conductor/lavadero. | `Must Have` | **Disparador del flujo:** Se activa inmediatamente cuando el cliente aprueba el reporte final de inspección y firma/valida la recepción conforme (HU19).<br>**Cambio de estado:** La máquina de estados en el backend actualiza el servicio de "En camino de regreso" a "Servicio Finalizado".<br>**Acreditación de saldo:** El valor neto del servicio (tarifa total menos la comisión del administrador) se suma automáticamente al saldo acumulado pendiente de liquidación del conductor y del lavadero (para ser cobrado en la nómina de la HU41).<br>**Cierre de canales:** El chat in-app (HU23) se deshabilita y pasa a modo "Solo lectura"; el tracking GPS en vivo finaliza.<br>**Registro auditable:** Se guarda el timestamp exacto de finalización y las coordenadas GPS del punto de entrega. | N/A |
| **HU40** | Como conductor o encargado de lavadero, quiero registrar mis datos bancarios en mi perfil para recibir mis ingresos acumulados vía nómina. | `Must Have` | Formulario en perfiles (HU20/HU25). Campos obligatorios: Titular, Tipo/Nº de Documento, Banco, Tipo/Nº de Cuenta, Correo de Notificación. Adjunto de certificación bancaria. Cifrado seguro en base de datos (`AES-256`). Bloqueo de disponibilidad si no está registrado. | N/A |
| **HU41** | Como administrador, quiero un panel de gestión centralizado para auditar y verificar las cuentas bancarias de conductores/lavaderos, liquidar la nómina mensual fija de conductores y los saldos por lavada a lavaderos aliados, y exportar las dispersiones masivas. | `Must Have` | **Auditoría de Cuentas Bancarias (HU40):** Bandeja para auditar cuentas pendientes de conductores y lavaderos; visualización segura de la certificación bancaria en PDF mediante URLs firmadas; botones de acción para *Aprobar* (desbloqueando la disponibilidad operativa del conductor o lavadero) o *Rechazar* con motivo obligatorio.<br>**Nómina Mensual de Conductores:** Reporte mensual consolidado con los conductores activos de planta, salario base mensual acordado, deducciones y total neto a dispersar en sus cuentas aprobadas; exportación de archivo plano bancario y marcado de periodo mensual liquidado.<br>**Liquidación por Servicios a Lavaderos Aliados:** Consolidación de ingresos variables por lavada de servicios finalizados conforme en el rango de fechas seleccionado; total acumulado por establecimiento aliado, detalle bancario y marcado de liquidación enviada.<br>**Integración con Reembolsos (HU42):** Acceso y sincronización directa con el módulo de Devoluciones por cancelación para tramitar reembolsos a clientes. | N/A |
| **HU42** | Como cliente, quiero radicar una solicitud de devolución de dinero cuando cancelo un servicio pagado por adelantado, para que la administración gestione el reembolso en mi cuenta según la política de tiempos y penalizaciones. | `Must Have` | **Cancelación anticipada (> 2 horas antes):** El sistema indica que tiene derecho a la devolución del 100% del dinero abonado.<br>**Cancelación tardía (≤ 2 horas antes):** El sistema indica que se aplicará una penalización por cancelación (15% por defecto, o el porcentaje configurable definido por la administración en base de datos) sobre el valor abonado, mostrando claramente el monto neto a devolver.<br>**Formulario de solicitud unificado y autocompletado:** El cliente confirma la solicitud completando sus datos bancarios (reutilizando el formulario de la HU40 con titular, tipo y número de documento precargados y bloqueados como solo lectura desde su perfil oficial verificado para prevención de fraude; el cliente únicamente selecciona entidad financiera, tipo de cuenta y digita/confirma su número de cuenta).<br>**Cifrado de datos financieros:** El número de cuenta bancaria se cifra en base de datos mediante AES-256-GCM y nunca se expone en texto plano.<br>**Generación de radicado y aviso oficial:** Se genera un número de radicado único (`DEV-YYYYMMDD-XXXXX`) y se despliega el aviso mandatorio: *"Su solicitud de reembolso ha sido enviada. El dinero será devuelto a su cuenta en aproximadamente 15 días hábiles."* con opción de copiar el radicado.<br>**Notificaciones automáticas:** Al enviar el formulario, el sistema envía inmediatamente un correo electrónico al Administrador con los detalles completos de la cancelación y genera una alerta/ticket en el panel web administrativo (HU41).<br>**Validación defensiva fail-closed:** La solicitud de devolución solo se habilita para servicios con estado de pago confirmado (`estado_pago === 'pagado'`).<br>**Idempotencia estricta:** Si el cliente reintenta la petición o consulta posteriormente, el sistema no duplica radicados ni reenvía correos repetitivos; retorna la solicitud ya radicada.<br>**Radicación extemporánea o posterior:** Si el cliente cancela pero interrumpe la app antes de ingresar su cuenta, el servicio permanece cancelado y mantiene en su pantalla de detalle el acceso *"Completar datos de reembolso. la hu"*. | N/A |

---

## Épica 9: Comunicación y Chat Directo

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU23** | Como cliente y conductor, queremos un chat dentro de la app habilitado durante el servicio para coordinar detalles de entrega. | `Must Have` | Habilitado desde que el conductor acepta la asignación hasta la finalización del servicio (pasa a solo lectura). Mensajería en tiempo real sin exponer números telefónicos personales. Historial almacenable para auditoría administrativa. | N/A |

---

## Épica 10: Paneles de Gestión y Supervisión

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU20** | Como administrador o encargado de lavadero, quiero registrar la información operativa y catálogo de un lavadero aliado. | `Must Have` | Formulario para registrar nombre comercial, NIT, dirección, coordenadas GPS, teléfono, horario de atención y fotos del local. Modulo para definir los servicios ofrecidos (básico, premium, etc.), con duraciones estimadas y tarifas asociadas. Asociación o creación de credenciales con rol "Encargado de lavadero" (RBAC). El lavadero pasa a estado "Activo" y se despliega inmediatamente en el catálogo de búsqueda de los clientes (HU07 / HU37). | N/A |
| **HU24** | Como encargado de lavadero (o administrador de la plataforma), quiero acceder a un panel de gestión operativo para actualizar la información del establecimiento, administrar el catálogo de servicios (tipos de lavado) y visualizar los servicios activos e históricos. | `Should Have` | Gestión de Información del Establecimiento (Perfil del Lavadero). CRUD de Tipos de Lavado (Catálogo de Servicios. Visualización de Servicios (Activos e Historial) y Privacidad. Creación y Gestión de Lavaderos por el Administrador General (B2B sin MVP de vinculación). | N/A |
| **HU25** | Como conductor, quiero un panel operativo para gestionar mi disponibilidad, aceptar servicios y realizar inspecciones. | `Must Have` | Módulo de servicios asignados/disponibles; conmutador de disponibilidad "En línea" con GPS; acceso a cámara de inspección y reportes de IA. | Visualización de reportes de OCR y Visión por Computadora. |
| **HU26** | Como administrador, quiero un panel web con métricas operativas y supervisión para controlar la calidad de la plataforma. | `Must Have` | Dashboard con KPIs (servicios por estado, tiempos promedios, ingresos, conductores activos, PQRS). Línea de tiempo de hitos por servicio (HU09). Bandeja de alertas por baja confianza de IA. Aprobación/rechazo manual de conductores (HU27) y resolución de PQRS (HU30). Acceso exclusivo Web/Admin. | *Verificación humana:* El administrador supervisa alertas de baja confianza e interviene en disputas. |

---

## Épica 11: PQRS (Peticiones, Quejas, Reclamos y Sugerencias)

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU30** | Como cliente o conductor, quiero radicar una PQRS desde la app para recibir respuesta de la administración. | `Must Have` | Formulario accesible desde el menú (Tipo, Asunto, Descripción, Servicio relacionado, Adjuntos). Generación de número de radicado. Bandeja de gestión en el panel web del administrador con cambio de estados (*Radicada, En gestión, Respondida, Cerrada*) y notificaciones push. | N/A |

---

## Épica 12: Privacidad y Protección de Datos

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU32** | Como usuario, quiero leer y aceptar las políticas de la plataforma para saber cómo se tratan mis datos personales y biométricos. | `Must Have` | Publicación de Términos, Política de Tratamiento de Datos (Ley 1581/2012), Autorización Biométrica explícita y Políticas de Servicio en URL pública y en la app. Registro versionado con timestamp. Eliminación automática de fotos biométricas (cédula y rostro) 30 días después de la verificación. | *Verificación humana:* Revisión de textos legales por el equipo legal/aliados. |
| **HU33** | Como usuario, quiero eliminar mi cuenta y revocar el uso de mis datos desde la app o un enlace web (Requisito Google Play). | `Must Have` | Opción *"Eliminar mi cuenta"* in-app y portal web público. Si existen registros históricos de servicios, la cuenta se **anonimiza** (remueve nombres, cédula, teléfono y fotos de Auth, conservando transacciones numéricas). Bloqueado si hay servicios en curso. | *Verificación humana:* Auditoría de solicitudes por el administrador. |

---

## Épica 13: Experiencia de Usuario y Asistentes Inteligentes

| ID | Historia de Usuario | Prioridad | Criterios de Aceptación | Componente de IA y Verificación Humana |
| :--- | :--- | :--- | :--- | :--- |
| **HU36** | Como cliente, quiero contar con una pantalla de inicio moderna para explorar ofertas y solicitar servicios intuitivamente. | `Must Have` | Interfaz institucional (Azul/Blanco). Encabezado personalizado, banner promocional dinámico, selector de vehículo guardado, carrusel horizontal de servicios y barra fija de navegación inferior (*Bottom Nav*). | N/A (UI/UX Mobile) |
| **HU37** | Como cliente, quiero explorar la lista de lavaderos aliados y consultar sus paquetes para seleccionar el de mi preferencia. | `Must Have` | Listado de establecimientos con fotos, dirección y calificación. Vista detallada con duraciones estimadas, precios y selección directa para la reserva. | N/A |
| **HU38** | Como cliente, quiero interactuar con un asistente virtual conversacional para resolver dudas y consultar el estado de mi servicio. | `Must Have` | Chatbot con arquitectura RAG / LLM capacitado sobre preguntas frecuentes, cobertura y tarifas. Capacidad para reportar la fase operativa del servicio activo. Botón de transferencia directa a PQRS (HU30) si no resuelve la inquietud. | **IA: Modelo de Lenguaje Conversacional (LLM) con RAG.**<br>*Verificación humana:* Supervisión periódica de logs por administración. |
| **HU39** | Como cliente, quiero recibir notificaciones inteligentes en el momento óptimo según mis hábitos y el pronóstico del clima. | `Must Have` | Algoritmo que analiza el historial de lavados anteriores, frecuencia habitual del usuario y días promedio entre servicios. Cruce de datos con la API meteorológica local (pronóstico de lluvia/sol) para evitar sugerir lavados en días lluviosos. Envío de notificación correo/in-app con un mensaje sugerido (ej. "Han pasado 14 días desde tu último lavado y se prevé un fin de semana soleado. ¿Agendamos el nuevo servicio?"). Al tocar la notificación in app, se redirecciona a la pantalla de reserva (HU06). Permite al cliente desactivar las recomendaciones inteligentes desde la configuración de su perfil. | **IA: Modelo de Aprendizaje Automático (ML) predictivo + Series Temporales.** |