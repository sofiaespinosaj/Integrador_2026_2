# Plataforma de Lavado de Vehículos a Domicilio con Orquestación de IA

Plataforma que conecta clientes, conductores, lavaderos y administradores para gestionar un servicio de lavado de vehículos a domicilio, con componentes de IA (OCR, visión por computadora y orquestación) sujetos a verificación humana obligatoria.

- **Proyecto:** Proyecto Integrador II — Universidad de Caldas
- **Equipo:** Equipo 5
- **Empresa aliada:** Credilondon

## Estado actual

> **Semana 3-4: arquitectura base decidida, pendiente inicialización de código.**
>
> Se cerró el patrón y el stack: **Clean Architecture**, backend en **NestJS** (TypeScript/Node.js), frontend como **app móvil en React Native** (MVP) y base de datos en **Supabase**. El detalle y las decisiones (ADR) están en [`docs/03-arquitectura/documento-arquitectura.md`](docs/03-arquitectura/documento-arquitectura.md). Quedan pendientes de decisión la pasarela de pago (Mercado Pago / PayU) y el proveedor de OCR/visión por computadora. Este repositorio sigue en modo **andamiaje**: estructura de carpetas, documentación base y configuración de referencia. No hay código de aplicación ni dependencias instaladas todavía.

## Estructura del repositorio

```
proyecto-lavado-app/
├── docs/                  # Documentación del curso, organizada por entregable
│   ├── 01-project-charter/
│   ├── 02-especificacion-ejecutable/
│   ├── 03-arquitectura/
│   ├── 04-playbook-ia/
│   ├── 05-bitacora-verificacion/
│   ├── 06-validacion-empresa/
│   ├── 07-gobernanza-etica/
│   ├── 08-business-case/
│   └── backlog/           # Product Backlog (épicas, HUxx, MoSCoW)
├── backend/                # NestJS (Clean Architecture) — pendiente de inicialización
├── frontend/                # React Native (app móvil) — pendiente de inicialización
├── infra/                   # Configuración de infraestructura (docker-compose, etc.)
└── .github/workflows/        # Pipelines de CI/CD (se agregan en la unidad de consolidación del MVP)
```

Cada subcarpeta de `docs/` corresponde a un entregable de los Lineamientos Generales del curso y contiene una plantilla con metadatos y encabezados de sección, pendiente de redacción por el equipo.

## Cómo clonar

```bash
git clone <url-del-repositorio>
cd proyecto-lavado-app
```

## Cómo contribuir

### Ramas

- `main`: rama protegida, solo se actualiza mediante Pull Request revisado.
- `develop`: rama de integración de las funcionalidades en curso.
- `feature/HUxx-nombre-corto`: una rama por cada historia de usuario del [Product Backlog](docs/backlog/product-backlog.md), por ejemplo `feature/HU02-ocr-cedula`.

Flujo sugerido: `feature/HUxx-*` → PR contra `develop` → `develop` → PR contra `main` cuando el incremento esté validado.

### Commits

Este proyecto sigue la convención [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/):

```
<tipo>(<alcance opcional>): <descripción breve>

[cuerpo opcional]
```

Tipos principales: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `style`, `ci`.

Ejemplo: `feat(auth): agregar login con Google OAuth (HU01)`
