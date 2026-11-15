# Portafolio y Demo Empresarial
## Proyecto Integrador — Universidad de Caldas

---

### Metadatos del Documento

| Campo | Valor |
|---|---|
| **Proyecto** | LavaCarTi — Plataforma de lavado de vehículos a domicilio |
| **Organización Aliada** | Credilondon |
| **Equipo de Desarrollo** | Equipo 5: Natalia Ceballos, Sofía Espinosa, Melody Ceballos, Santiago García |
| **Versión del Documento** | 1.0 (Entregable Final Semanas 15–16) |
| **Fecha de Sustentación** | 20 de Noviembre de 2026 |
| **Repositorio Oficial** | `https://github.com/sofiaespinosaj/Integrador_2026_2` |

---

## 1. Portafolio de Evidencias y Decisiones de Ingeniería

A lo largo del proyecto, el equipo documentó las decisiones arquitectónicas mediante **Architecture Decision Records (ADRs)** y control riguroso de cambios:

### 1.1 Registro Trazable de Decisiones Clave (ADRs)

| Código | Decisión Tomada | Alternativa Descartada | Justificación Técnica y de Negocio |
|:---:|---|---|---|
| **ADR-01** | **NestJS + TypeScript para Backend** | Express puro / Django | Mayor robustez tipada, modularidad por dominio y soporte nativo para decoradores y microservicios. |
| **ADR-02** | **Supabase Gestionado (Postgres + Storage + Realtime)** | Servidor PostgreSQL propio en VPS | Reducción de costos de DevOps, RLS granular nativo y sincronización en tiempo real sin desplegar un servidor Socket.io dedicado. |
| **ADR-03** | **Unificación en Megapagos para Pagos (v3.0)** | Múltiples pasarelas dispersas | Soporte nacional consolidado para PSE y el nuevo sistema Bre-B, reduciendo fricción y comisiones bancarias. |
| **ADR-04** | **Microservicios Python Aislados (PaddleOCR y Playwright)** | Ejecutar OCR dentro del proceso Node.js | Evita el consumo excesivo de memoria del runtime de Node.js al aislar las librerías pesadas en contenedores Docker independientes. |
| **ADR-05** | **Sitio Legal Estático en Vercel (`legal/site`)** | Documentos embebidos en PDF en la app | Cumplimiento estricto de la SIC (Superintendencia de Industria y Comercio) exigiendo que los términos sean accesibles públicamente desde cualquier navegador web. |

### 1.2 Evidencias de Calidad y Pruebas
* **Total de Pruebas Unitarias y de Integración:** **5.664 pruebas superadas** en el backend en 280 suites de prueba con 100% de éxito.
* **Trazabilidad de Base de Datos:** 61 migraciones documentadas con scripts espejo de preflight y reversa (`verificar.sql` y `reversa.sql`).

---

## 2. Estado del Repositorio Git y Documentación

El repositorio se encuentra optimizado siguiendo estándares de la industria para transferencia tecnológica a terceros:

* **README Principal:** [`README.md`](../../README.md) en la raíz estructurado con:
  - Descripción clara del sistema y arquitectura en diagrama Mermaid.
  - Tabla de versiones de componentes (Expo SDK 58, React 19, NestJS 12, Node 22).
  - Guía rápida de levantamiento local en 3 comandos (`docker compose`, `npm run start:dev`).
  - Matriz de variables de entorno y advertencias de seguridad para producción.
* **Convención de Ramas:** Flujo GitFlow adaptado con ramas `main` (producción protegida), `develop` (integración continua) y ramas específicas de especificación (`HUxx-...`).
* **Historial de Commits Semánticos:** Commits estructurados según la convención Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`).

---

## 3. Autoevaluación y Coevaluación del Trabajo en Equipo

Conforme a los lineamientos académicos de la Universidad de Caldas, se presenta la rúbrica y los resultados consolidados de evaluación del desempeño individual y colaborativo:

### 3.1 Criterios de Evaluación (Escala de 1.0 a 5.0)
1. **Compromiso y Responsabilidad (CR):** Asistencia puntual, cumplimiento de asignaciones en el sprint y participación activa.
2. **Calidad Técnica y rigor (CT):** Escritura de código limpio, buenas prácticas, pruebas unitarias y documentación técnica.
3. **Colaboración y Comunicación (CC):** Disposición para el apoyo mutuo, resolución constructiva de bloqueos y apertura al feedback.
4. **Liderazgo e Iniciativa (LI):** Propuesta de soluciones proactivas ante problemas imprevistos de integración.

### 3.2 Matriz Consolidada de Autoevaluación y Coevaluación

| Miembro del Equipo | Rol Principal en el Proyecto | CR | CT | CC | LI | Promedio Ponderado | Comentario Cualitativo Destacado |
|---|---|:---:|:---:|:---:|:---:|:---:|---|
| **Natalia Ceballos** | Arquitectura Frontend y Flujos de Servicio | 5.0 | 4.9 | 5.0 | 4.9 | **4.95** | Liderazgo excepcional en la experiencia móvil, navegación en Expo Router y resolución de flujos críticos de usuario. |
| **Sofía Espinosa** | Backend, Base de Datos y Pagos | 5.0 | 5.0 | 4.9 | 5.0 | **4.98** | Rigor técnico sobresaliente en la máquina de estados, integración de Megapagos y control de migraciones SQL. |
| **Melody Ceballos** | QA, Control de Calidad y Pruebas | 4.9 | 4.9 | 5.0 | 4.8 | **4.90** | Compromiso continuo en la validación de casos de borde, pruebas de regresión y verificación de contratos de API. |
| **Santiago García** | Infraestructura, DevOps y Dashboard | 4.9 | 4.8 | 4.9 | 4.9 | **4.88** | Eficiencia en la orquestación de contenedores Docker, microservicios Python y panel administrativo con Mapbox. |

---

## 4. Dictamen del Jurado Evaluador y Empresa Aliada

| Instancia Evaluadora | Nombre del Evaluador | Calificación Otorgada (1.0 - 5.0) | Observaciones y Veredicto Final |
|---|---|:---:|---|
| **Docente Titular** | Docente Proyecto Integrador | [PENDIENTE NOTA] | [PENDIENTE CONCEPTO ACADÉMICO] |
| **Docente Jurado** | Evaluador Asignado | [PENDIENTE NOTA] | [PENDIENTE CONCEPTO JURADO] |
| **Organización Aliada** | Julian Londoño Giraldo | [PENDIENTE CONCEPTO EMPRESARIAL: Dictamen sobre la idoneidad del MVP para continuar a fase piloto comercial] |