# Documento de Arquitectura

## Metadatos

| Campo | Valor |
|---|---|
| Versión | 0.1 (decisión inicial de stack) |
| Fecha | 2026-09-14 |
| Responsable(s) | Equipo 5 |

## 1. Contexto y objetivos arquitectónicos

> Pendiente de redacción. El MVP se construirá inicialmente como **aplicación móvil** (cliente y conductor), según lo definido en la sección 3.2.

## 2. Patrón de arquitectura elegido

**Clean Architecture**, conforme a lo establecido en los Lineamientos Generales del curso.

### 2.1 Alternativas consideradas

> Pendiente de documentar el detalle comparativo (por ejemplo, arquitectura en capas tradicional, hexagonal). Se optó por Clean Architecture por alineación directa con los Lineamientos y por facilitar la separación entre reglas de negocio y los componentes de IA (OCR/visión por computadora), que se tratan como detalles de infraestructura reemplazables.

### 2.2 Decisión y justificación

> Pendiente de ampliar. Justificación preliminar: Clean Architecture aísla los casos de uso (HU01-HU26) de los frameworks (NestJS, React Native, Supabase) y de los proveedores de IA, lo que permite cambiar de proveedor de OCR/visión o de pasarela de pago (aún sin decidir) sin afectar la lógica de dominio.

## 3. Stack tecnológico

### 3.1 Backend

- **Framework:** [NestJS](https://nestjs.com/) (Node.js + TypeScript)
- **Organización interna:** Clean Architecture — capas de *domain*, *application* (casos de uso), *infrastructure* (adaptadores: base de datos, OCR/visión, pasarela de pago) y *presentation* (controladores/API).
- **Estado:** decidido. Aún no inicializado (sin `package.json` ni proyecto Nest generado) — ver [`backend/README.md`](../../backend/README.md).

### 3.2 Frontend

- **Framework:** [React Native](https://reactnative.dev/) + TypeScript.
- **Alcance del MVP:** aplicación **móvil** (cliente y conductor). Los paneles de lavadero/administrador (HU24, HU26) se evaluarán como web o como parte de la misma app móvil en una iteración posterior — pendiente de definir.
- **Estado:** decidido. Aún no inicializado (sin proyecto React Native generado) — ver [`frontend/README.md`](../../frontend/README.md).

### 3.3 Base de datos

- **Motor:** [Supabase](https://supabase.com/) (PostgreSQL gestionado + Auth + Storage).
- **Justificación preliminar:** provee base de datos relacional, autenticación (JWT, login con Google — HU01) y almacenamiento de archivos (fotos/videos de inspección — HU13-HU19) dentro de un mismo servicio gestionado, reduciendo la infraestructura propia a administrar en el MVP.
- **Estado:** decidido. Sin proyecto Supabase ni esquema de datos creado todavía.

### 3.4 Servicios de IA (OCR / visión por computadora)

> Pendiente de decisión (proveedor de OCR/visión para HU02, HU03, HU04, HU14, HU15, HU18, HU19).

### 3.5 Infraestructura y despliegue

> Pendiente de decisión (hosting del backend NestJS, distribución de la app React Native, CI/CD — ver [`.github/workflows/README.md`](../../.github/workflows/README.md)).

## 4. Diagramas

### 4.1 Diagrama de contenedores/componentes

### 4.2 Diagrama de despliegue

### 4.3 Diagrama de la máquina de estados del servicio

## 5. Atributos de calidad (seguridad, escalabilidad, disponibilidad)

## 6. Decisiones de arquitectura (ADR)

### ADR-001: Patrón y stack tecnológico base del MVP

| Campo | Valor |
|---|---|
| Fecha | 2026-09-14 |
| Estado | Aceptada |
| Contexto | Se debía cerrar el patrón de arquitectura y el stack para iniciar la Unidad de arquitectura (semana 3-4), sin haber generado aún ningún proyecto de código. |
| Decisión | Backend en **NestJS** (TypeScript/Node.js) organizado con **Clean Architecture**; frontend como **app móvil en React Native** (TypeScript) para el MVP; base de datos en **Supabase**. |
| Alternativas descartadas | Pendiente de documentar. |
| Consecuencias | El MVP se limita a app móvil (cliente/conductor); los paneles de lavadero/administrador (HU24, HU26) requieren definición adicional de plataforma. La pasarela de pago (Mercado Pago/PayU) y el proveedor de OCR/visión quedan pendientes de una decisión posterior (ver secciones 3.4 y 3.5). |

## 7. Riesgos técnicos y mitigaciones
