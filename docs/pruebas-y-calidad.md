# Pruebas y calidad

> Líneas base medidas el **2026-11-12** sobre `develop` (rama `docs/readme-y-documentacion-tecnica`, sin cambios de código), en Windows 11, **una medición a la vez y sin servicios reales**. Todo lo que no se ejecutó dice «no ejecutado».

## 1. Resumen de líneas base (medidas)

| Componente | Comprobación | Comando | Resultado | Duración |
|---|---|---|---|---|
| Backend | Tipos | `npx tsc --noEmit -p tsconfig.json` | **Sin errores** | ~32 s |
| Backend | Lint | `npm run lint` (`oxlint src/ test/`) | **0 hallazgos** (salida vacía, código 0) | segundos |
| Backend | Pruebas unitarias | `npm test` (`vitest run`) | **280 archivos, 5664 pruebas, todas en verde** | 132 s |
| Backend | E2E con mocks | `npm run test:e2e` | **19 archivos: 9 pasan, 10 fallan; 397 pruebas: 367 pasan, 30 fallan** | 60 s |
| App móvil | Tipos | `npx tsc --noEmit` | **Sin errores** | — |
| App móvil | Lint | `npx expo lint` | **0 hallazgos** (código 0) | — |
| App móvil | Pruebas | `npx vitest run` | **178 archivos, 2728 pruebas, todas en verde** | 19 s |
| App móvil | Compilación | `npx expo export --platform android` | **Correcto**: 1 bundle Hermes de 7.5 MB (salida enviada a una carpeta temporal) | 73 s |
| Panel admin | Pruebas | `npx vitest run` | **16 archivos, 70 pruebas, todas en verde** | 22 s |
| Panel admin | Lint | `npx oxlint` | **0 hallazgos** (código 0) | — |
| Panel admin | Tipos / build | `npx tsc -b` (parte de `npm run build`) | **Falla**: `Cannot find module 'mapbox-gl'` en `src/components/mapa/MapaConductoresEnVivo.tsx:2`. `mapbox-gl` está declarado en `dashboard/package.json` pero **no está instalado en esta copia** (`node_modules` incompleto). Se resuelve con `npm install`; **(por confirmar)** que con la dependencia instalada compile |
| `runt_service` | Pruebas Python | `pytest` | **No ejecutado** (requiere instalar Playwright, EasyOCR y Redis; ver §3) | — |
| `ocr_service` | Pruebas Python | — | **No hay pruebas** | — |
| Sitio legal | Build | `npm run build --prefix legal/site` | **No ejecutado** (lo ejecuta Vercel; hay una prueba que vigila el número de documentos, dentro de la suite del backend) | — |

### Fallas del e2e (30), tal como se midieron

Las pruebas e2e usan valores falsos de Supabase (`vitest.config.e2e.ts`) y **no tocan servicios reales**. Fallan 30 de 397:

| Archivo | Fallas | Síntoma dominante |
|---|---:|---|
| `test/cuenta.e2e-spec.ts` | 12 | `expected 503 to be 200` y tiempos de espera de 5 s |
| `test/admin-trazabilidad.e2e-spec.ts` | 5 | Tiempos de espera (roles que deberían dar 403) |
| `test/inspecciones.e2e-spec.ts` | 4 | — |
| `test/servicios-detalle-contrato.e2e-spec.ts` | 3 | La respuesta trae campos nuevos que el contrato de la prueba no lista (`acciones`, `creadoAt`, …) |
| `test/servicios-contrato.e2e-spec.ts`, `servicios-lista.e2e-spec.ts` | 2 + 2 | Idem (contrato de campos desactualizado) |
| `test/auth.e2e-spec.ts`, `cuenta-desactivada.e2e-spec.ts`, `servicios-crear-contrato.e2e-spec.ts`, `servicios-reglas.e2e-spec.ts` | 1 + 1 + 1 + 1 | `429` esperado y `409` obtenido, `Hook timed out`, o contrato de campos |

Lectura (no se investigó a fondo ni se corrigió nada): los **503** coinciden con un guard de estado de cuenta que intenta leer una base falsa; los **tiempos de espera** pueden deberse a la carga de la máquina (60 s en total, 5 s por prueba) y los fallos de **contrato de campos** indican pruebas e2e que no se actualizaron cuando los endpoints ganaron campos. La última modificación de `backend/test/` en git es del 2026-11-04. **(por confirmar)** la causa de cada una; la suite unitaria (5664) sí está en verde.

## 2. Qué pruebas hay

### Backend (`backend/`)

| Tipo | Cuántas | Dónde | Qué cubre | Qué no cubre |
|---|---|---|---|---|
| Unitarias | 280 archivos / 5664 pruebas | `backend/src/**/*.spec.ts` y `backend/scripts/*.spec.ts` | Casos de uso con dobles de prueba, reglas de dominio, guards, filtros, DTO, la matriz de estados, y «pruebas de fuente» que leen el SQL de las migraciones para comprobar contratos (p. ej. `cancelacion-sql.fuente.spec.ts`, `migracion-hu21.fuente.spec.ts`) | Nada contra base de datos ni proveedores reales |
| E2E con mocks (supertest) | 19 archivos / 397 pruebas | `backend/test/*.e2e-spec.ts` | HTTP real sobre la app Nest con dobles: `auth`, `cuenta`, `cuenta-desactivada`, `legal`, `inspecciones`, `admin-trazabilidad` y 13 archivos de `servicios` (crear, editar, listar, cancelar, cotizar, política, reglas, transición, trazabilidad, contratos) | Por nombre de archivo, **no hay e2e de**: pagos, chat, reportes inicial/comparativo, lavaderos, vehículos, Didit, PQRS, datos bancarios, panel admin, recordatorios |
| Integración con servicios reales | 13 comandos `test:*` | `backend/scripts/probar-*.mjs` | Ver §3 | Requieren Supabase real |

### App móvil (`frontend/`)

178 archivos / 2728 pruebas (Vitest) en `frontend/src/**/*.test.ts(x)`: lógica de dominio, hooks y «pruebas de fuente» que verifican que ciertos componentes (por ejemplo `AvisoChatModal`, `ModalSolicitudDevolucion`) contienen lo requerido. **No hay pruebas de componentes renderizados ni E2E móviles (Detox/Maestro)** en el repositorio.

### Panel admin (`dashboard/`)

16 archivos / 70 pruebas (Vitest + Testing Library + jsdom): páginas (Devoluciones, Nómina, PQRS, Lavaderos, Monitoreo, Detalle de servicio), clientes de API y utilidades de exportación (PDF, chat).

### Python

`runt_service/tests/` (3 archivos: `test_flow.py`, `test_policia.py`, `test_schemas.py`, con `pytest` en `requirements.txt`). `ocr_service`: ninguna.

## 3. Cómo correrlas

Desde cada carpeta (`backend/`, `frontend/`, `dashboard/`) tras `npm install`:

| Qué | Comando | ¿Necesita servicios reales? |
|---|---|---|
| Unitarias backend | `npm test` (`npm run test:watch`, `npm run test:cov`) | No |
| E2E backend | `npm run test:e2e` | No (usa valores falsos) |
| Tipos | `npx tsc --noEmit` (backend: `-p tsconfig.json`) | No |
| Lint | `npm run lint` (backend, panel: oxlint) · `npm run lint` en `frontend/` = `expo lint` | No |
| Pruebas app / panel | `npm test` | No |
| Compilación app | `npx expo export --platform android` | No |
| Integración (abajo) | `npm run test:hu*` / `npm run test:rls*` desde `backend/` | **Sí**: `backend/.env` con las claves de Supabase y, para los `test:hu*`, **el backend levantado** (`HU45_API_URL`, por defecto `http://localhost:3000`; el equipo usa el puerto 3100 para no tocar el 3000) |

### Pruebas de integración contra Supabase real (`backend/scripts`)

Todas **escriben en la base** (crean cuentas y datos temporales con correo `…@example.com` y los borran al terminar), cargan `backend/.env` con `process.loadEnvFile` y usan la clave de servicio. Algunas exigen el indicador `--confirmo`. **No correrlas contra producción ni sin avisar al equipo** (la base de desarrollo es compartida).

| Comando | Qué prueba |
|---|---|
| `npm run test:rls` | Encadena `probar-rls-hu32`, `hu05`, `hu06`, `hu28`: políticas RLS de legal, vehículos/tipos de lavado, servicios y política de servicio |
| `npm run test:rls:hu40` | RLS de datos bancarios |
| `npm run test:rls:hu44` | RLS de fotos de perfil |
| `npm run test:rls:hu45` | RLS del aviso del chat |
| `npm run test:hu09` | Matriz de transiciones contra la base (HTTP) |
| `npm run test:hu13` | Inspección con fotos guiadas |
| `npm run test:hu15` | Reporte de estado inicial |
| `npm run test:hu18` | Inspección final |
| `npm run test:hu19` | Reporte comparativo (la parte de IA solo con proveedor real y autorización) |
| `npm run test:hu28` | Política de servicio |
| `npm run test:hu29` | Cancelación y cobro |
| `npm run test:hu33` | Eliminación de cuenta (pide subir `CUENTA_ELIMINAR_LIMITE` solo en un backend de prueba) |
| `npm run test:hu44` | Foto de perfil del conductor |
| `npm run test:hu45` | Aviso del chat |

**Sin script de integración** (por nombres de archivo): pagos Megapagos (HU21), finalización y liquidación (HU22), lavaderos (HU24/37), PQRS (HU30), nómina y devoluciones (HU41/42), recordatorios (HU39), mapa de conductores (HUM3). Algunos tienen solo `specs/HU*/sql/verificar.sql` (manuales).

Python (no ejecutado): `cd runt_service && pip install -r requirements.txt && pytest` — **(por confirmar)** que corre sin Redis/Playwright.

## 4. CI/CD

- **No existe.** `.github/workflows/` solo contiene un `README.md` que dice «Pendiente de configuración» (conforme a la sección 4.7 de los Lineamientos). No hay workflows de GitHub Actions, ni `Jenkinsfile`, ni configuración de otro CI en el repositorio.
- Lo único automatizado es el despliegue del sitio legal en Vercel (`vercel.json`), fuera del repositorio de CI.
- Sin CI no hay ejecución obligatoria de `tsc`, lint y pruebas antes de fusionar a `develop`; las líneas base de arriba las mantiene el equipo a mano.
- Propuesta mínima (no implementada): un workflow que en cada pull request ejecute, para `backend`, `frontend` y `dashboard`: `npm ci`, `tsc`, lint y `npm test`, más `npm run test:e2e` tras corregir las 30 fallas. Las pruebas de integración contra Supabase **no** deberían entrar al CI sin una base de pruebas aislada.

## 5. Hallazgos de calidad

- 30 pruebas e2e rotas (§1). La suite unitaria y las de la app/panel están limpias.
- El panel no compila sin `npm install` completo (falta `mapbox-gl` en esta copia).
- Sin pruebas de los módulos de pagos, chat, reportes y nómina a nivel HTTP (solo unitarias).
- Los scripts de integración dependen de una base compartida: no son repetibles en un entorno aislado.
- Hay `Logger` de Nest (88 instancias en `backend/src`, ningún `console.log`) y un filtro global de errores que no filtra detalles internos; **no** hay logs en formato JSON, métricas ni trazas.

## Cómo se verificó

| Bloque | Cómo |
|---|---|
| Líneas base de la tabla §1 | **Ejecutado** (una a la vez): `tsc`, `oxlint`, `vitest run`, `vitest run --config vitest.config.e2e.ts` en `backend`; `tsc`, `expo lint`, `vitest run`, `expo export --platform android` en `frontend`; `vitest run`, `oxlint`, `tsc -b` en `dashboard`. No se ejecutó nada contra Supabase, Megapagos ni Didit |
| Causas de las fallas e2e | Leído de la salida de la corrida; no se investigaron en el código **(por confirmar)** |
| Qué cubren las pruebas y la lista de `test:*` | Leído en el código: `backend/package.json`, nombres de archivos de `backend/test` y `backend/scripts`, cabeceras de `hu45-entorno.mjs` y `probar-rls-hu32.mjs`. El contenido de cada script de integración no se leyó entero |
| Pruebas de Python | Leído en el código (existencia de `runt_service/tests/`); no ejecutado |
| CI/CD | Leído en el código: contenido de `.github/` y búsqueda de archivos de CI en el repositorio |
