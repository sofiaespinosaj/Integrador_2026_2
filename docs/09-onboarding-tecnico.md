# Onboarding técnico

Guía para entender el código implementado y extenderlo sin romper sus límites. Este documento describe el estado del repositorio observado en el código fuente y las revisiones arquitectónicas; algunas guías generales, en particular el README de la raíz y el documento de arquitectura, todavía reflejan una etapa anterior del proyecto.

> **Actualizado (2026-10-07)** tras auditoría técnica profunda de los módulos más recientes (ej. `vehiculos`, HU03, HU04, HU05): módulos, rutas, guards, Compose, migraciones, pruebas y riesgos identificados. 

## 1. Arquitectura y estructura

### Vista del sistema

El producto se ejecuta como una solución distribuida pequeña:

- **Frontend móvil:** React Native con Expo SDK 57 y Expo Router. Presenta registro, login, aceptación de políticas (HU32), verificación de identidad con Didit, perfil, captura de cédula, tarjeta de propiedad y licencia de conducción, y la reserva de lavado (selección de tipo de lavado y vehículo, HU05). Se prueba en Expo Go.
- **Backend:** API NestJS organizada como **monolito modular**. Los módulos `auth`, `ocr`, `didit`, `legal`, `retencion`, `vehiculos` y `servicios` se despliegan juntos y comparten el proceso HTTP.
- **OCR:** microservicio Python independiente, con FastAPI y PaddleOCR (cédula y tarjeta de propiedad).
- **RUNT:** microservicio Python (`runt_service/`) que consulta el RUNT con una cola en Redis; el backend le encola las consultas (`HttpRuntGateway`).
- **Identidad y datos:** Supabase Auth y PostgreSQL/PostgREST administrados externamente. No hay una base de datos propia en Docker Compose (Compose solo levanta `backend`, `ocr-service`, `runt-service` y `redis`).

### Estilo arquitectónico

En el backend se aplica una separación explícita **basada en Clean Architecture y Arquitectura Hexagonal (Ports and Adapters)**, agrupada por dominios (Domain-Driven Design):

```text
backend/src/<modulo>/
  domain/          # El corazón. Tipos, reglas lógicas puras y puertos (interfaces/gateways)
  application/     # Casos de uso (*.use-case.ts) y orquestación del negocio
  infrastructure/  # Implementaciones concretas de los puertos (Supabase, HTTP externo)
  presentation/    # Controladores API, DTOs, guards y decoradores
```

| Ruta | Responsabilidad |
|---|---|
| `backend/src/app.module.ts`, `main.ts` | composición de módulos, providers globales (Filtros, Pipes, Guards) e inicio HTTP. |
| `backend/src/auth/` | Gestión de sesión/usuario (domain), `AuthService` (application), validación JWT via JWKS (infrastructure) y Endpoints/Guards (presentation). |
| `backend/src/ocr/` | orquestación, puerto, adaptador HTTP y endpoint de envío a microservicio Python. |
| `backend/src/didit/` | verificación de identidad y de licencia integrado con proveedor Didit. |
| `backend/src/legal/` | documentos legales versionados, aceptaciones y autorización por `PoliticasGuard` / `RequiereAceptacionGuard`. |
| `backend/src/vehiculos/` | Ejemplo representativo de la arquitectura: OCR avanzado, casos de uso distribuidos por acción (`confirmar`, `actualizar`, `eliminar`), repositorios abstractos y uso intensivo de Supabase service_role. |
| `backend/src/servicios/` | catálogo de tipos de lavado y vehículos (HU05). |
| `backend/src/common/` | Filtro de manejo global de excepciones (`HttpExceptionFilter`) y `ValidationPipe`. |
| `frontend/src/features/` | lógica del móvil organizada por funcionalidades (auth, vehiculos, etc.) y capas. |
| `supabase/` e `infra/` | migraciones SQL versionadas (ejecutadas manualmente por administrador). |

La inyección de dependencias de Nest liga las abstracciones del dominio a las implementaciones concretas de infraestructura en cada `*.module.ts`.

## 2. Código y nomenclatura

### Convenciones observadas

- **TypeScript:** 
  - Clases, Módulos y Decoradores usan `PascalCase` (ej. `VehiculosController`, `ActualizarVehiculoUseCase`, `SupabaseVehiculosRepositorio`).
  - Variables, métodos de clase, dependencias y funciones usan `camelCase` (ej. `confirmarVehiculo`, `userId`, `placaNueva`).
- **Archivos TypeScript:** 
  - Utilizan `kebab-case` nativo del framework (`actualizar-vehiculo.use-case.ts`, `tarjeta-propiedad.entity.ts`).
  - Llevan sufijos comunes y descriptivos: `*Controller`, `*UseCase`, `*Gateway`, `*Repositorio` (o `*Repository`), `*Dto`.
  - Las Interfaces del Dominio se nombran **sin** el prefijo "I" de TypeScript (ej. se usa `VehiculosRepositorio` en vez de `IVehiculosRepositorio`, y luego se inyecta como clase abstracta).
- **Rutas HTTP:** Utilizan `kebab-case` regular (`/vehiculos/runt-consultar`).

### Principios de Diseño:

- **Single Responsibility (SRP):** Es muy visible en la capa de `application/`, donde cada acción es un archivo (ej. `eliminar-vehiculo.use-case.ts` existe única y exclusivamente para esa tarea). Los controladores derivan a los Casos de Uso, no tienen lógica.
- **Inversión de Dependencia (DIP):** Todo Caso de Uso importa y utiliza únicamente las abstracciones/interfaces de `domain/` (Los "puertos"). La inyección provee por debajo la `infrastructure/` en runtime (ej: inyectar `SupabaseVehiculosRepositorio` hacia donde se pide el abstracto `VehiculosRepositorio`).
- **DRY:** Las validaciones de los controladores delegadas a `class-validator` en los DTO, y las reglas globales re-usables.

## 3. Reglas de negocio

La lógica pura y la orquestación transaccional del sistema reside estrictamente en **`application/`** (`*.use-case.ts`). El controlador es "tonto" intencionalmente.

Ejemplo ilustrativo - `ConfirmarVehiculoUseCase`:

1.  Se validan reglas sincrónicas "puras" (ej: chequear que ningún campo obligatorio del OCR esté vacío al confirmar).
2.  Delegación asincrónica (BD): se llama al puerto `existePlaca(datos.placa)` y, de existir, arroja `ConflictException`.
3.  Persistencia vinculada al usuario: se guardan los datos forzando internamente la escritura referenciada al `userId` del JWT del token, previniendo suplantación en el Body.

```ts
export class ConfirmarVehiculoUseCase {
  constructor(private readonly repositorio: VehiculosRepositorio) {}
  async execute(userId: string, datos: DatosTarjetaPropiedad): Promise<ConfirmarVehiculoResult> {
    validarCamposCompletosTarjeta(datos); // 1. Regla sincrónica
    if (await this.repositorio.existePlaca(datos.placa)) { // 2. Regla asincrónica
      throw new ConflictException(`La placa ${datos.placa} ya existe.`); 
    }
    const { id } = await this.repositorio.guardar(userId, datos); // 3. Guardado seguro por userId
    return { id, mensaje: 'Registrado' };
  }
}
```

## 4. Persistencia y base de datos

- **Mecanismos:** Se utiliza la librería oficial de `@supabase/supabase-js`, operando a modo de Query Builder en vez de recurrir a ORMs pesados (como Prisma o TypeORM).
- **Patrón Principal:** Uso estricto del patrón **Repositorio**. Las operaciones se aíslan completamente en las carpetas de infraestructura.
- **Seguridad (RLS vs Backend):** 
  - La mayoría de las interacciones en backend (ej. módulo Vehículos) se saltan RLS utilizando directamente el `SUPABASE_SERVICE_ROLE_KEY` del lado del servidor.
  - Esto es seguro, ya que las políticas de filtrado (a quién le pertenece qué) se garantizan programáticamente usando el `userId` provisto incuestionablemente por el Token de autorización (JWT), nunca del payload del frontend.
  - Ciertas partes (ej: las Aceptaciones de políticas) siguen operando con _publishable key_ + Bearer Token delegándole el trabajo RLS a Postgres. Conviene siempre revisar qué conexión (user-based o service_role-based) estipula el módulo puntual antes de meter mano.

Ejemplo de Infraestructura interstando (`supabase-vehiculos.repositorio.ts`):
```ts
const { data, error } = await this.admin
  .from('vehiculos')
  .insert(payload)
  .select('id')
  .single();

// Gestión precisa de Errores PostgreSQL (Deuda menor: están harcodeados en string literal)
if (error?.code === '23505') throw new ConflictException(`La placa ya está registrada.`);
```

## 5. API, rutas y errores

Los controladores gestionan las comunicaciones HTTP.

- Los payloads entrantes se tipifican y auto-validan mediante `class-validator` y `class-transformer` dentro de objetos Data Transfer Object (`*Dto`).
- **Manejo Global de Errores (Filtros):** El proyecto rara vez usa un mega bloque `try..catch` en la API. Si ocurre un error, en cualquier capa se arrojan Excepciones propias de NestJS (ej. `new NotFoundException()`).
- Existe un filtro global configurado (`HttpExceptionFilter` provisto en `APP_FILTER`), el cual unifica, moldea y retorna un estándar ordenado JSON con el HTTP Status correspondiente hacia la App. Así mismo se mapean errores de Postgres como Violación de Foreign Key (código sql `23503`) o Campos duplicados (`23505`) a nivel de infraestructura para elevarlos limpios al frontend.

## 6. Autenticación y autorización

- Supabase Auth emite los access y refresh tokens, no se firman internamente en NestJS.
- **Flujo de Guards (Cascada en `APP_GUARD`):**
  1. `JwtAuthGuard`: Autentica el token interceptado mediante _JWKS_ remotas de Supabase.
  2. `EstadoCuentaGuard`: Verifica disponibilidad lógica del estado.
  3. `RolesGuard`: Aplica RBAC a través del claim `role` extraído de la metadata del JWT, denegando accesos (Decoradores comunes: `@Roles('admin')`, `@Public()`, `@AllowWithoutRole()`).
  4. `PoliticasGuard`: (403 si el usuario tiene documentos/Términos desactualizados, forzándolo a renovarlos. Se ignora usando `@PermitePoliticasPendientes()`).
  5. `RequiereAceptacionGuard`: Requisito granula por endpoint, inyectado via `@RequiereAceptacion('biometria')`.

Los Controladores disponen de un útil decorador inyectable `@CurrentUser()` para asegurar la identidad.

## 7. Flujo de trabajo para una nueva funcionalidad

Si se precisa crear un endpoint "Activar Servicio" con conexión de base de datos desde 0:

1. **Aclarar contrato.** Definir historias, reglas asincrónicas, variables de entorno nuevas.
2. **Crear DTO en `presentation/dto/`**. Usar `class-validator` limitando la comunicación desde el Frontend.
3. **Firmar interfaz en `domain/`**. Modificas los _gateways_ (o su puerto abstracto correspondiente de repositorio) para firmar la nueva función (ej. `abstract actualizar(id: string): Promise<boolean>;`).
4. **Implementar Repositorio en `infrastructure/`**. Añadirle el cuerpo y llamados a base de datos de la función firmada usando el query builder de supabase, traduciendo strings de error complejos en excepciones de entorno HTTP.
5. **Crear Caso de Uso en `application/`**. Creas `<nombre-accion>.use-case.ts`, inyectas por constructor el Repositorio de dominio abstracto y escribes la rutina de reglas de negocio en tu función `execute`.
6. **Levantar en Controlador en `presentation/`**. Crear la ruta (`@Post`, `@Get`), decorar seguridad (`@CurrentUser()`, `@RequiereAceptacion()`), inyectar el _Use Case_ en su constructor y pasar la Data desde el Frontend directo a la rutina.
7. **Enganche de Modulos (`*.module.ts`)**. Incluir en el arreglo `providers` tu nuevo Caso de Uso para que la red neuronal del framework resuelva las dependencias al iniciar el build.

## Riesgos y deuda técnica a tener presentes

- **Deuda de Manejo de Errores Postgres:** Los códigos literales de error del servicio postgre en las clases infraestructura están hardcodeados como strings fijos (Ej: `if (error.code === '23505')`). Sería idóneo trasladarlos en el futuro a un `enum` centralizado para fácil mantenimiento y mayor legibilidad de código.
- **Documentación desactualizada (README):** El README de la raíz no suele incluir las ramificaciones actualizadas del código actual, usar como base primigenia los `README.md` insertados en los respectivos módulos y la lectura per-se de las interfaces de dominio.
- **Datos personales en logs:** El microservicio de Python (`tarjeta_parser.py`) y algunos rincones del de Nest (ej. validaciones Didit) loggean JSONs ricos que pueden contener fragmentos PII.
- **OCR cédula parcialmente desvinculado (HU02):** El endpoint `/api/v1/extract-id` original desde el HTTP gateway se encuentra inconsistente dado cambios pasados de los puertos HTTP expuestos en FastAPI; `extract-tarjeta` corre normal pero el flujo OCR tradicional de cédula requiere reconciliación.
- **Problema con `user_metadata`:** Algunas secciones de guardado primario (como la reserva inicial en el repo de Vehículos, HU03) asumen `fallback` desde el `user_metadata` del JWT/Session rellenando con "CLIENTE" y cédulas genéricas si no existe perfil duro en PostgreSQL. El enfoque debería transicionar a exigir la existencia explícita en cascada real, impidiendo la manipulación desde cookies u OAUTHs desnutridos de front.
- **Falta de uniformidad de seguridad (Llaves Servicio vs. RLS):** Como se observa en la HU03 (Vehiculos), el código se decantó por ignorar el RLS insertando llaves `service_role` backend, protegiendo con decoradores del lado del script, pero módulos tempranos dependían de una sesión `Publishable` acarreando autenticaciones mixtas bajo la misma instancia. Importante confirmar siempre la llave utilizada del builder Supabase.

## Referencias de código

- **Composición Nest y guards globales**: `backend/src/app.module.ts`
- **Excepciones Globales**: `backend/src/common/http-exception.filter.ts`
- **Manejo RBAC/Guards**: `backend/src/auth/presentation/guards/`
- **Ejemplo Práctico de Use Cases y Repositorios Hexagonales (Clean)**: Revisar `backend/src/vehiculos/application/confirmar-vehiculo.use-case.ts` y su contraparte `backend/src/vehiculos/infrastructure/supabase-vehiculos.repositorio.ts`.
- **Estructura RUNT Distribuido**: microservicio en `runt_service/` conectado al `HttpRuntGateway` en `backend/src/vehiculos/infrastructure/`.