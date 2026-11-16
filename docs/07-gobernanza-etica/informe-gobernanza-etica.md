# Informe de Gobernanza Ética y Responsable de Inteligencia Artificial
## Proyecto Integrador — Universidad de Caldas

---

### Metadatos del Documento

| Campo | Valor |
|---|---|
| **Proyecto** | LavaCarTi — Plataforma de lavado de vehículos a domicilio |
| **Organización Aliada** | Credilondon |
| **Equipo de Desarrollo** | Equipo 5: Natalia Ceballos, Sofía Espinosa, Melody Ceballos, Santiago García |
| **Versión del Documento** | 1.0 (Entregable Semana 13) |
| **Fecha de Publicación** | 13 de Noviembre de 2026 |
| **Marco Jurídico de Referencia** | Ley Estatutaria 1581 de 2012, Decreto 1377 de 2013 (Habeas Data Colombia), Marco Ético de IA para Colombia (MinTIC / Conpes 3975) |

---

## 1. Alcance y Principios Rectores de Gobernanza

El proyecto **LavaCarTi** incorpora tecnologías de Inteligencia Artificial (reconocimiento óptico de caracteres OCR, biometría facial con prueba de vida, scraping asistido para consultas de antecedentes y procesamiento de imágenes para inspección de daños). Con el fin de evitar vulneraciones a los derechos fundamentales de los usuarios, salvaguardar el buen nombre institucional de **Credilondon** y cumplir con la legislación colombiana, el sistema se rige bajo cuatro principios éticos irrenunciables:

```mermaid
flowchart TD
    P1["1. Supervisión Humana Obligatoria<br/>(Human-in-the-Loop)"] --- P2["2. Transparencia y Explicabilidad<br/>(Cero decisiones de 'caja negra')"]
    P3["3. Minimización y Privacidad<br/>(Solo datos estrictamente necesarios)"] --- P4["4. Equidad y No Discriminación<br/>(Auditoría continua de sesgos)"]
```

---

## 2. Auditoría de Sesgos y Riesgos de Seguridad en Componentes de IA

### 2.1 Auditoría por Componente de Inteligencia Artificial

| Componente de IA | Tecnología Empleada | Riesgo Ético / Sesgo Potencial Identificado | Medida de Mitigación y Control Implementada |
|---|---|---|---|
| **OCR de Cédulas y Licencias** | PaddleOCR 2.9 / EasyOCR | **Sesgo por estado físico del documento:** Mayor tasa de fallo en cédulas antiguas, desgastadas o plastificadas frente a la cédula digital nueva.<br>**Falsos rechazos:** Exclusión de usuarios en zonas de baja iluminación. | - Pre-procesamiento de imagen con normalización de contraste y ecualización de histograma.<br>- **Regla de confirmación:** Los datos extraídos por OCR se presentan al usuario como sugerencia editable; el usuario siempre confirma o corrige manualmente sus datos antes del guardado. |
| **Biometría Facial y Prueba de Vida** | Didit Identity Provider | **Sesgo demográfico:** Variabilidad en la tasa de coincidencia facial ante diferentes tonalidades de piel o condiciones lumínicas atípicas.<br>**Riesgo de suplantación:** Ataques de presentación mediante fotos estáticas o pantallas de celular. | - Protocolo de prueba de vida activa (*liveness detection*: parpadeo / movimiento angular guiado).<br>- Umbral de coincidencia balanceado: ante baja confianza, el sistema **no bloquea** la cuenta; envía el caso a la bandeja de revisión manual del administrador. |
| **Scraper de Antecedentes (RUNT / Policía / SIMIT)** | Python Playwright + Reconocedor de Captchas | **Riesgo de falsos positivos:** Homónimos o inconsistencias de sincronización en bases de datos estatales que puedan derivar en un bloqueo injusto del conductor. | - La consulta automatizada es solo un filtro informativo preliminar.<br>- **Regla no delegable:** Ningún conductor es rechazado automáticamente. Todo hallazgo de infracción o medida correctiva debe ser evaluado por un evaluador humano de Credilondon. |
| **Inspección de Daños Vehiculares** | Clasificador y Comparador de Imágenes JPEG | **Sesgo por suciedad vs daño estructural:** Confusión entre manchas superficiales de lodo y rayones profundos en la carrocería. | - El algoritmo no genera penalizaciones financieras automáticas.<br>- El cliente y el conductor firman un reporte fotográfico comparativo mutuo; la imagen visual es la prueba documental, no el veredicto del algoritmo. |

### 2.2 Principio de Human-in-the-Loop (Fronteras No Delegables)
Se definieron formalmente las siguientes **barreras absolutas** donde la IA tiene prohibido tomar decisiones autónomas:
1. **Denegación de acceso o expulsión de conductores:** Solo un administrador humano de Credilondon puede suspender definitivamente una cuenta.
2. **Cobro de indemnizaciones por daños:** La IA no dictamina responsabilidades financieras; solo provee las fotografías emparejadas para el peritaje humano.
3. **Aprobación de datos bancarios:** La vinculación de cuentas para nómina requiere cotejo de certificación bancaria por personal administrativo.

---

## 3. Protección de Datos Personales (Ley 1581 de 2012)

El tratamiento de información personal en LavaCarTi se ajusta de manera estricta al Régimen General de Protección de Datos Personales de Colombia.

### 3.1 Clasificación y Tratamiento de Datos

| Naturaleza del Dato | Ejemplos en LavaCarTi | Nivel de Riesgo | Protocolo de Seguridad Técnico y Jurídico |
|---|---|:---:|---|
| **Datos Sensibles (Biometría)** | Fotografía del rostro, vector biométrico de prueba de vida. | **Crítico** | - Consentimiento previo, explícito e informado ([`legal/autorizacion-biometricos.md`](../../legal/autorizacion-biometricos.md)).<br>- Almacenamiento en bucket privado de Supabase Storage con URLs temporales firmadas (la duración depende de cada módulo; por ejemplo 5 y 10 minutos en las certificaciones bancarias). Las fotos biométricas se borran a los 30 días (tarea programada `retencion-biometricos`).<br>- Prohibición de uso para fines distintos a la verificación de identidad. |
| **Datos Privados / Sensibles (Antecedentes)** | Consultas de antecedentes judiciales, medidas correctivas Ley 1801, multas SIMIT. | **Alto** | - Autorización firmada por el conductor previa al escaneo ([`legal/autorizacion-antecedentes-conductores.md`](../../legal/autorizacion-antecedentes-conductores.md)).<br>- Acceso restringido exclusivamente al rol `admin` de Credilondon mediante políticas RLS. |
| **Datos Financieros** | Números de cuenta bancaria para liquidación a lavaderos y conductores. | **Alto** | - Cifrado bidireccional en reposo utilizando **AES-256-GCM** mediante llave secreta `BANCARIO_ENCRYPTION_KEY`.<br>- Las cuentas se guardan cifradas; sin la clave no se pueden leer desde la base de datos. |
| **Datos Públicos / Semiprivados** | Placa del vehículo, marca, modelo, nombres, teléfono de contacto. | **Medio** | - Uso restringido al contexto operativo del servicio activo.<br>- El chat oculta los números de teléfono escritos en los mensajes (`reglas-chat.ts`). *(El ocultamiento de apellidos al terminar el ciclo no se verificó en el código: por confirmar.)* |

### 3.2 Trazabilidad del Consentimiento y Derecho al Olvido (Habeas Data)
* **Aceptación Registrada:** Cada usuario registra en la base de datos la fecha, hora exacta (UTC), dirección IP y versión del documento legal aceptado (tabla `aceptaciones_politica`: tipo y versión del documento, que referencia a `documentos_legales`; la IP y la hora exacta dependen del esquema base, que no está en el repositorio: por confirmar).
* **Sitio Legal Público:** Toda la documentación legal se encuentra accesible en la web pública del proyecto: `https://lavado-legal.vercel.app`.
* **Mecanismo de Revocatoria y Supresión (`HU33-eliminacion-cuenta`):** Cualquier usuario puede solicitar la baja de su cuenta. El flujo de eliminación y revocación está descrito en `specs/HU33-eliminacion-cuenta` (tablas `solicitudes_eliminacion` y `estado_cuenta`); qué datos se conservan y por cuánto tiempo debe confirmarse con asesoría legal.

---

## 4. Consideraciones de Propiedad Intelectual

### 4.1 Titularidad del Código Generado con Asistentes de IA
De acuerdo con la doctrina jurídica internacional y la Dirección Nacional de Derecho de Autor (DNDA) de Colombia:
- El código asistido por herramientas generativas (Claude Code, GitHub Copilot) no constituye una obra derivada de la IA, sino una obra creada por el equipo de desarrollo de la Universidad de Caldas, donde los miembros del equipo ejercieron el criterio directivo, la selección, la arquitectura, la depuración y la validación.
- Los derechos morales corresponden a los autores humanos (Natalia Ceballos, Sofía Espinosa, Melody Ceballos, Santiago García).
- Los derechos patrimoniales y de explotación comercial se enmarcan en el acuerdo marco de cooperación tecnológica suscrito con **Credilondon**.

### 4.2 Licencias de Componentes y Modelos de Código Abierto

| Software / Librería | Licencia de Origen | Compatibilidad Comercial | Observación de Uso en LavaCarTi |
|---|:---:|:---:|---|
| **PaddleOCR / PaddlePaddle** | Apache License 2.0 | Totalmente compatible | Permite uso comercial y modificación sin exigir apertura del código fuente propietario. |
| **EasyOCR** | Apache License 2.0 | Totalmente compatible | Permite integración embebida en el microservicio Python. |
| **NestJS / TypeScript** | MIT License | Totalmente compatible | Sin restricciones de uso en el backend. |
| **Expo / React Native** | MIT License | Totalmente compatible | Libre distribución del cliente móvil compilado. |

---

## 5. Plan de Sostenibilidad Técnica del MVP

Para evitar que el MVP se convierta en una carga económica insostenible o que colapse tras la entrega académica, se estableció un plan de optimización de costos y recursos:

### 5.1 Eficiencia Energética y de Cómputo (Green AI)
* **Inferencia en CPU ligera:** Los modelos de visión (PaddleOCR y EasyOCR) fueron optimizados para ejecutarse en entornos con CPU estándar sin requerir tarjetas gráficas dedicadas (GPUs Nvidia en la nube), lo que evita depender de GPU. *(Las cifras de costo de hosting son estimaciones del equipo, no mediciones: ver `business-case.md` §4.)*
* **Procesamiento Asíncrono:** La manipulación de imágenes y extracción de texto se ejecuta mediante trabajadores aislados en segundo plano, evitando picos de CPU que degraden la experiencia del usuario.

### 5.2 Estrategia de Degradación Grácil (Graceful Degradation)
El sistema está diseñado para que la caída de un servicio de IA **nunca detenga la operación comercial**:
* Si el servicio OCR (`ocr_service`) no responde: la aplicación móvil activa inmediatamente un formulario manual de captura sin bloquear el registro.
* Si el scraper de antecedentes (`runt_service`) experimenta lentitud por bloqueos en los portales gubernamentales: la solicitud del conductor queda en estado *"Pendiente de revisión manual"* y el administrador recibe una notificación para verificarlo directamente en el navegador.

---

## 6. Dictamen Final y Compromisos de Cumplimiento

El Equipo 5 declara que el MVP de LavaCarTi se diseñó siguiendo los principios éticos, de privacidad y de gobernanza descritos. **Es una declaración del equipo: los documentos legales siguen siendo borradores pendientes de revisión legal (ver `legal/README.md`) y la conformidad con la Ley 1581 no ha sido certificada por Credilondon ni por un abogado.**

1. **No Discriminación:** El sistema garantiza igualdad de trato en tarifas y asignación de servicios sin distinción de perfil socioeconómico.
2. **Auditoría Periódica:** Se establece el compromiso de revisar trimestralmente las métricas de aprobación de identidad y el funcionamiento de los avisos legales.