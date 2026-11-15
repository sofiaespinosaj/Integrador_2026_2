# Bitácora de Verificación de Artefactos Generados por IA
## Proyecto Integrador — Universidad de Caldas

---

### Metadatos del Documento

| Campo | Valor |
|---|---|
| **Proyecto** | LavaCarTi — Plataforma de lavado de vehículos a domicilio con orquestación de IA |
| **Equipo de Desarrollo** | Equipo 5: Natalia Ceballos, Sofía Espinosa, Melody Ceballos, Santiago García |
| **Organización Aliada** | Credilondon |
| **Versión** | 1.0  |
| **Fecha de corte** | 13 de Noviembre de 2026 |
| **Herramientas de IA utilizadas** | Claude Code, GitHub Copilot, Cursor IDE, ChatGPT-4o |
| **Pila Tecnológica Auditada** | NestJS 12, Expo / React Native 58, Supabase PostgreSQL, Python FastAPI (PaddleOCR, Playwright) |

---

## 1. Propósito y Marco de Verificación

El presente documento constituye la **Bitácora de Verificación de Artefactos Generados por IA** correspondiente a las **Semanas 5 a 8** del ciclo de desarrollo del proyecto **LavaCarTi**. Durante esta etapa, el equipo integrador adoptó herramientas de inteligencia artificial generativa como aceleradores de desarrollo de software (arquitectura, lógica de dominio, persistencia, validaciones y suites de pruebas).

Para garantizar la calidad de la solución, la seguridad de la información y la robustez técnica requerida por la empresa aliada **Credilondon**, ningún artefacto de código, esquema o configuración generado por IA fue integrado a la rama principal (`develop`) sin superar el protocolo de verificación en tres niveles:
1. **Verificación Estática y Sintáctica:** Compilación estricta de TypeScript (`tsc --noEmit`), linter (`oxlint` / `eslint`) y verificación de tipos en NestJS y Expo.
2. **Verificación de Seguridad y Reglas de Negocio:** Análisis de políticas de seguridad a nivel de filas (RLS en Supabase), manejo de secretos (variables de entorno sin valores en texto plano) y aislamiento de datos bancarios/personales.
3. **Verificación Dinámica y Automatizada:** Ejecución de suites de pruebas unitarias y de integración con Vitest, pruebas de reversa SQL y validación en dispositivos físicos.

---

## 2. Registro Continuo por Incremento Funcional (Semanas 5–8)

A continuación se detalla el registro trazable de cada incremento funcional, especificando qué generó la IA, cómo fue verificado por el equipo de ingeniería y qué elementos fueron corregidos o descartados.

### Incremento 1: Autenticación, Registro Asistido y Verificación de Identidad (Semanas 5–6)
* **Historias de Usuario asociadas:** `HU01-auth`, `HU02-ocr-cedula`, `HU31-reconocimiento-facial-didit`.

| Dimensión | Detalle del Incremento |
|---|---|
| **Qué se generó con IA** | - Estructura base de los DTOs de registro (`RegistroClienteDto`, `RegistroConductorDto`) con decoradores de `class-validator`.<br>- Scripts de migración SQL para perfiles de usuario y roles (`cliente`, `conductor`, `lavadero`, `admin`).<br>- Función cliente para consumir el webhook de verificación de identidad con el proveedor Didit.<br>- Servicio en FastAPI (`ocr_service`) consumiendo PaddleOCR para procesar imágenes de cédulas colombianas. |
| **Qué se verificó por el equipo** | - **Verificación de seguridad:** Se validó que las credenciales de Supabase (`SUPABASE_SERVICE_ROLE_KEY`) nunca se expusieran en el frontend móvil.<br>- **Pruebas de RLS:** Verificación en PostgreSQL de que un usuario con rol `cliente` no pudiera consultar la tabla de conductores ni sus documentos de identidad.<br>- **Validación funcional:** Se cargaron imágenes reales de cédulas con diferentes calidades y resoluciones para medir la precisión de extracción de nombres, apellidos y número de documento. |
| **Qué se corrigió o descartó** | - **Corregido:** La IA propuso un endpoint público para recibir el callback de Didit sin validación de firma criptográfica. El equipo implementó manualmente la comprobación de cabecera con `DIDIT_WEBHOOK_SECRET` y validación de hash HMAC.<br>- **Descartado:** La IA generó una lógica para almacenar la foto del rostro en Base64 directamente dentro de una columna JSON de PostgreSQL. Se descartó por problemas de rendimiento e impacto en la base de datos; en su lugar, se rediseñó para almacenar la imagen en un bucket privado de Supabase Storage con URL firmada temporal. |

---

### Incremento 2: Solicitud de Servicio, Catálogo y Máquina de Estados (Semanas 6–7)
* **Historias de Usuario asociadas:** `HU05-tipo-lavado`, `HU06-solicitud-servicio`, `HU08-asignacion-conductor`, `HU09-transicion-estados`.

| Dimensión | Detalle del Incremento |
|---|---|
| **Qué se generó con IA** | - Máquina de estados finita para el ciclo de vida del lavado (10 hitos: `solicitado`, `conductor_asignado`, `en_camino_recogida`, `vehiculo_recogido`, `en_lavadero`, `lavado_en_proceso`, `lavado_completado`, `en_camino_entrega`, `entregado`, `finalizado`).<br>- Lógica de bloqueo de edición de servicios una vez el conductor inicia desplazamiento.<br>- Pantallas en React Native (Expo Router) para el catálogo de tipos de lavado (`básico`, `general`, `especial 10/10`).<br>- Migraciones para las tablas `servicios`, `estados_servicio_historial` y triggers de auditoría con timestamps UTC. |
| **Qué se verificó por el equipo** | - **Verificación de tipos y navegación:** Validación de rutas dinámicas en Expo Router (`/servicios/[id]`) y tipos estrictos de navegación.<br>- **Determinismo de la máquina de estados:** Se ejecutaron pruebas unitarias de transición para certificar que ningún servicio pudiera saltar de `solicitado` directamente a `lavado_en_proceso` sin pasar por la inspección previa. |
| **Qué se corrigió o descartó** | - **Corregido:** La IA asumió que Expo SDK 58 utilizaba react-navigation tradicional con hooks obsoletos. Se corrigieron los imports y la navegación declarativa usando `expo-router`.<br>- **Corregido:** Se detectó una condición de carrera generada en la asignación concurrente de conductores. El equipo reemplazó la consulta sugerida por una transacción atómica con bloqueo pesimista (`SELECT ... FOR UPDATE SKIP LOCKED` / actualización atómica en PostgreSQL).<br>- **Descartado:** La IA intentó generar un algoritmo de cálculo de distancias usando llamadas continuas al API de Google Maps en cada render; se descartó por costos y se reemplazó por cálculo geoespacial Haversine en el backend y Mapbox para la visualización en panel. |

---

### Incremento 3: Inspección Visual Fotográfica y Detección de Daños (Semana 7)
* **Historias de Usuario asociadas:** `HU13-fotos-guiadas`, `HU15-reporte-estado-inicial`, `HU18-inspeccion-final`, `HU19-reporte-comparativo-entrega`.

| Dimensión | Detalle del Incremento |
|---|---|
| **Qué se generó con IA** | - Componente de cámara móvil para captura guiada de ángulos obligatorios del vehículo (frontal, trasera, lateral izquierda, lateral derecha, entre otros).<br>- Módulo de backend en NestJS para la validación de calidad de imágenes JPEG (resolución mínima, tamaño de archivo, formato).<br>- Lógica de procesamiento en segundo plano (`validador-calidad-en-trabajador.ts`) para no bloquear el hilo principal de Node.js al manipular buffers de imagen.<br>- Scripts de generación de pares fotográficos y comparación de estados entre inspección inicial y final. |
| **Qué se verificó por el equipo** | - **Gestión de memoria:** Se auditaron fugas de memoria (*heap overflow*) al procesar múltiples imágenes simultáneas en el backend.<br>- **Consumo en dispositivos móviles:** Verificación de subida en conexiones celulares lentas (3G/4G) y reintentos automáticos. |
| **Qué se corrigió o descartó** | - **Corregido:** La librería sugerida por la IA para manipulación de imagen (`sharp` con dependencias nativas C++) causaba errores de compilación al correr en contenedores Alpine y en Windows. El equipo sustituyó la implementación por un trabajador dedicado basado en `jpeg-js` puro, limitando el montículo a 256 MB por trabajador.<br>- **Corregido:** La IA había nombrado arbitrariamente los campos como "fotos finales" en varios módulos; se homogeneizó la convención a `inspeccion_final` y `reporte_comparativo` para mantener consistencia con los lineamientos del dominio. |

---

### Incremento 4: Pagos, Políticas de Cancelación y Cierre de Servicio (Semana 8)
* **Historias de Usuario asociadas:** `HU21-pagos-megapagos`, `HU22-finalizacion-servicio`, `HU29-cancelacion-cobro`, `HU42-devolucion-cancelacion`.

| Dimensión | Detalle del Incremento |
|---|---|
| **Qué se generó con IA** | - Integración con el agregador de pagos Megapagos (soporte de medios PSE y Bre-B).<br>- Lógica de cálculo de penalización por cancelación: sin cobro con anticipación $\ge 2$ horas, cobro de tarifa de desplazamiento si la cancelación ocurre con $< 2$ horas.<br>- Flujo de reversas y devoluciones en caso de servicios cancelados antes de la recogida.<br>- Cifrado simétrico AES-256 para almacenamiento de números de cuenta de conductores y lavaderos (`BANCARIO_ENCRYPTION_KEY`). |
| **Qué se verificó por el equipo** | - **Pruebas de idempotencia:** Verificación de que el webhook de pagos de Megapagos pudiera recibir notificaciones duplicadas sin procesar dos veces el mismo cobro.<br>- **Pruebas de criptografía:** Se validó que ningún dato bancario pudiera desencriptarse sin la clave maestra del servidor y que esta no estuviera presente en el repositorio. |
| **Qué se corrigió o descartó** | - **Corregido:** La IA planteó la fórmula de penalización calculando diferencias de fechas con la hora local del dispositivo móvil del cliente, lo que permitía manipular la hora del teléfono para evitar la penalización. Se corrigió forzando a que la validación temporal se realice exclusivamente contra el reloj del servidor UTC (`NOW() AT TIME ZONE 'UTC'`).<br>- **Descartado:** La IA generó un webhook que retornaba `200 OK` antes de persistir la transacción en la base de datos. Se refactorizó para asegurar persistencia transaccional antes de confirmar la recepción a la pasarela. |

---

## 3. Evidencia de Pruebas Automatizadas Generadas y Revisadas

El equipo adoptó un enfoque de **pruebas dirigidas por comportamiento y contratos estrictos**. A continuación se presenta el resumen de las suites de prueba ejecutadas en el proyecto (con **Vitest** en Backend y Frontend), las cuales certifican el correcto funcionamiento de los artefactos generados y corregidos:

### 3.1 Resumen de Ejecución de Pruebas Automatizadas (Línea Base)

| Módulo Auditado | Archivo de Prueba | Pruebas | Estado | Aspecto Crítico Verificado |
|---|---|:---:|:---:|---|
| **Inspección y Calidad** | `validador-calidad-en-trabajador.recursos.spec.ts` | 5 | PASÓ | Control de límites de memoria (256 MB montículo), protección ante buffers corruptos. |
| **Reglas de Inspección** | `inspeccion-final.reglas-de-codigo.spec.ts` | 26 | PASÓ | Convenciones de arquitectura y reglas léxicas de dominio en todo el backend. |
| **Módulo Inspección** | `modulo-inspecciones.fuente.spec.ts` | 7 | PASÓ | Aislamiento de dependencias de renderizado en producción. |
| **Reporte Comparativo** | `reportes-comparativo.reglas-de-codigo.spec.ts` | 9 | PASÓ | Reglas de negocio de entrega y comparación visual entre estados. |
| **Generación de Pares** | `comparar-pares-hu19.spec.ts` | 24 | PASÓ | Alineación determinista de fotografías por ángulo de captura. |
| **Imágenes Sintéticas** | `imagenes-sinteticas.spec.ts` | 22 | PASÓ | Procesamiento de kernels, filtros de brillo, contraste y detección de bordes. |
| **Seguridad HU19** | `hu19-seguridad.spec.ts` | 69 | PASÓ | Políticas de acceso, sanitización de payloads y prevención de inyecciones. |
| **Pagos y DTOs** | `datos-pago.dto.spec.ts` | 12 | PASÓ | Validación estricta de montos, códigos de referencia y formatos bancarios. |
| **Caché y Mensajería** | `redis.service.spec.ts` | 7 | PASÓ | Resiliencia y fallback en memoria en caso de desconexión del broker Redis. |
| **Frontend Móvil** | `rutas.fuente.test.ts` | 18 | PASÓ | Integridad de rutas, redirecciones por rol y protección de pantallas privadas. |
| **Total de suites verificadas en backend** | **280 archivos de prueba** | **5.664 tests unitarios/integración** | **100% OK** | **0 fallos, 0 regresiones (Duración: ~72s)** |

---

## 4. Matriz de Control de Calidad sobre Asistentes de IA

| Criterio de Evaluación | Calificación del Asistente | Observación del Equipo de Ingeniería |
|---|:---:|---|
| **Generación de código boilerplate** | 9.5 / 10 | Muy alto desempeño en DTOs, interfaces TypeScript y estructuras CRUD básicas. |
| **Generación de lógica de negocio compleja** | 6.5 / 10 | Requiere supervisión constante. Tendencia a omitir transacciones ACID y asumir datos completos. |
| **Actualización de versiones (Expo / React Native)** | 5.5 / 10 | La IA suele alucinar APIs de versiones obsoletas. Requirió corrección manual recurrente en Expo 58. |
| **Seguridad y Criptografía** | 7.0 / 10 | Conoce los algoritmos (AES, HMAC), pero descuida los puntos de inyección y las llaves hardcodeadas. |
| **Generación de casos de prueba unitarios** | 9.0 / 10 | Excelente para generar casos de borde (*edge cases*) y datos sintéticos de prueba. |

---

## 5. Lecciones Aprendidas y Conclusiones del Periodo

1. **La IA es un copiloto sintáctico, no un arquitecto de dominio:** La asistencia de IA redujo el tiempo de codificación repetitiva en aproximadamente un **40%**, pero demandó un incremento en el rigor de las revisiones de código (*peer review*) y el diseño de pruebas automatizadas.
2. **Importancia del Determinismo en la Persistencia:** Las migraciones SQL generadas por IA debieron acompañarse siempre de scripts de verificación (`verificar.sql`) y scripts de marcha atrás (`reversa.sql`) en cada carpeta de especificación en `specs/`.
3. **Validación de Dependencias:** Toda librería sugerida por la IA fue auditada en cuanto a peso, licencias de código abierto compatibles y compatibilidad cruzada entre entornos de desarrollo (Windows) y contenedores de producción (Linux Alpine).
