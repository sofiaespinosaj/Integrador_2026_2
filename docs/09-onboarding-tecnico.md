# Onboarding técnico

Guía para entender el código implementado y extenderlo sin romper sus límites. Este documento describe el estado del repositorio observado en el código fuente; algunas guías generales, en particular el README de la raíz y el documento de arquitectura, todavía reflejan una etapa anterior del proyecto.

## 1. Arquitectura y estructura

### Vista del sistema

El producto se ejecuta como una solución distribuida pequeña:

- **Frontend móvil:** React Native con Expo SDK 57 y Expo Router. Presenta registro, login, perfil y captura de cédula.
- **Backend:** API NestJS organizada como **monolito modular**. Los módulos `auth` y `ocr` se despliegan juntos y comparten el proceso HTTP.
- **OCR:** microservicio Python independiente, con FastAPI y PaddleOCR.
- **Identidad y datos:** Supabase Auth y PostgreSQL/PostgREST administrados externamente. No hay una base de datos propia en Docker Compose.

El bloque `workspaces` visible en el lockfile adjunto pertenece al paquete transitivo `es-toolkit`; no convierte al repositorio en un monorepo npm ni define sus módulos.

### Estilo arquitectónico

En el backend se aplica una separación **inspirada en Clean Architecture y Hexagonal/Ports and Adapters**, por módulo:

```text
backend/src/<modulo>/
  domain/          # tipos, reglas y puertos del dominio
  application/     # servicios/casos de uso y contratos usados por ellos
  infrastructure/  # proveedores concretos, HTTP y Supabase
  presentation/    # controladores, DTOs, guards y decoradores HTTP
```

No es Clean Architecture estricta en todas partes: por ejemplo, las excepciones HTTP de Nest se usan en servicios y adaptadores, y el módulo OCR declara su puerto en `domain/`. Es una arquitectura práctica con inversión de dependencias en puntos como `AuthGateway`, no una separación completa de todo framework.

| Ruta | Responsabilidad |
|---|---|
| `backend/src/app.module.ts`, `main.ts` | composición de módulos, providers globales e inicio HTTP |
| `backend/src/auth/domain/` | usuario/sesión, roles y regla de contraseña |
| `backend/src/auth/application/` | `AuthService` y puerto `AuthGateway` |
| `backend/src/auth/infrastructure/` | integración con Supabase y verificación JWT por JWKS |
| `backend/src/auth/presentation/` | endpoints, DTOs, decoradores y autorización |
| `backend/src/ocr/` | caso de uso, puerto, adaptador HTTP y endpoint de OCR |
| `backend/src/common/`, `config/` | filtro HTTP, validación global y validación de entorno |
| `frontend/src/app/` | rutas/pantallas de Expo Router |
| `frontend/src/core/` | utilidades compartidas, incluida la API HTTP |
| `frontend/src/features/` | lógica por funcionalidad (auth, OCR), organizada por capas |
| `ocr_service/app/core/` | motor PaddleOCR |
| `ocr_service/app/services/` | extracción y parseo de datos de identificación |
| `ocr_service/app/schemas/` | modelos Pydantic de entrada/salida |
| `infra/migrations/` | migraciones SQL existentes para ejecutar en Supabase |
| `specs/`, `docs/` | requisitos, diseño, decisiones y documentación del proyecto |

La composición Nest liga las abstracciones a implementaciones concretas en `auth.module.ts` y `ocr.module.ts`. La aplicación móvil no accede a PostgreSQL directamente; usa la API salvo el canje OAuth de Google, que se realiza con Supabase desde la app.

## 2. Código y nomenclatura

### Convenciones observadas

- **TypeScript:** clases y tipos/interfaces en `PascalCase` (`AuthService`, `AuthGateway`, `RegisterDto`); métodos, propiedades, funciones y variables en `camelCase` (`completeRegistration`, `accessToken`).
- **Archivos TypeScript:** mayormente `kebab-case` (`auth.service.ts`, `process-id-image.use-case.ts`). Clases de DTO llevan el sufijo `Dto`; controladores, `Controller`; guards, `Guard`; casos de uso suelen describirse con `use-case` en el nombre de archivo.
- **Python:** clases en `PascalCase` (`IDParser`, `ExtractedData`); funciones, variables y campos en `snake_case` (`extract_id_data`, `document_number`).
- **Rutas HTTP:** kebab-case cuando hay varias palabras (`/auth/complete-registration`, `/ocr/process-id`).
- No se usa el prefijo `I` para interfaces TypeScript. `AuthGateway` es una clase abstracta que funciona como puerto inyectable.
- Los tipos de roles son literales controlados (`cliente`, `conductor`, `admin`); solo `cliente` y `conductor` son registrables por el flujo público.

### Principios visibles

- **Responsabilidad única:** controladores traducen HTTP a llamadas de aplicación; los casos de uso coordinan reglas; gateways aíslan integraciones externas.
- **Inversión de dependencias:** `AuthService` depende de `AuthGateway`, ligado a `SupabaseAuthGateway` en el módulo. El caso OCR depende de `OCRGateway`, implementado por `HttpOCRGateway`.
- **DRY:** normalización y reglas comunes como validación de DTO, forma de errores y renovación de sesión están centralizadas.
- **Seguridad por defecto:** autenticación y validación se aplican globalmente, con excepción explícita para endpoints públicos.

La evidencia de SOLID es parcial y no debe tomarse como garantía de cumplimiento total. Hay responsabilidades de persistencia y mapeo concentradas en `SupabaseAuthGateway`; las mejoras deben mantener el alcance de cada módulo sin crear capas ceremoniales innecesarias.

## 3. Reglas de negocio

La lógica de aplicación del backend vive principalmente en `application/`; las reglas más reutilizables y tipos de negocio viven en `domain/`. La lógica propia del reconocimiento OCR está en `ocr_service/app/services/id_parser.py`, no en el controlador FastAPI.

Ejemplos existentes:

- La contraseña debe tener entre 8 y 72 caracteres, con al menos una letra y un dígito (`auth/domain/password.ts`). El DTO de registro transforma el correo a minúsculas y sin espacios, valida el rol registrable y exige aceptación de términos y privacidad (`RegisterDto`).
- `AuthService.register()` crea la cuenta, obtiene una sesión e inserta aceptaciones; si una etapa posterior falla, intenta borrar el usuario creado porque Auth y PostgreSQL no comparten una transacción.
- `completeRegistration()` impide asignar de nuevo un rol ya existente, registra aceptaciones de forma idempotente y luego asigna el rol.
- `ProcessIdImageUseCase` rechaza archivos ausentes, MIME no admitido y archivos mayores a 5 MB antes de llamar al gateway OCR. El parser de Python repara confusiones OCR comunes y extrae número, nombres, fechas y otros campos.

Ejemplo reducido del patrón caso de uso → puerto:

```ts
async updateProfile(user: AuthUser, perfil: PerfilUsuario): Promise<void> {
  await this.gateway.updateUserProfile(user, perfil);
}
```

El servicio conserva el flujo de aplicación y deja el detalle del proveedor al gateway.

## 4. Persistencia y base de datos

- El backend usa `@supabase/supabase-js`. Las lecturas/escrituras PostgreSQL se realizan con la API PostgREST (`from(...).select()`, `upsert()`, etc.); las operaciones de usuarios/tokens usan Supabase Auth.
- No hay ORM, Query Builder propio ni patrón Active Record. Tampoco hay una implementación general de Unit of Work ni transacciones distribuidas.
- `SupabaseAuthGateway` actúa como adaptador de infraestructura, pero sus métodos realizan las consultas concretas directamente; no hay un repositorio genérico por entidad.
- Las aceptaciones de políticas se insertan con un cliente publishable y el bearer token del usuario, de forma que PostgreSQL aplique RLS. Algunas operaciones administrativas y el guardado de perfil usan el cliente con service role, que omite RLS y solo debe existir en el backend.
- Los perfiles se escriben en `clientes` o `conductores` según el rol y también se reflejan en `user_metadata` de Supabase Auth para actualizar los datos de sesión.
- El esquema base y las políticas RLS están gestionados en Supabase y no están reconstruidos por la configuración de Docker del repo. La migración SQL versionada actual agrega columnas de identidad a ambas tablas.

Ejemplo real abreviado del upsert idempotente de aceptaciones:

```ts
await this.nuevoCliente(accessToken)
  .from('aceptaciones_politica')
  .upsert(filas, {
    onConflict: 'user_id,tipo,version',
    ignoreDuplicates: true,
  });
```

Antes de cambiar tablas o columnas, confirmar el esquema remoto, RLS, restricciones/índices y si el adaptador usa service role o el token de usuario. Añadir la migración SQL al repositorio y coordinar su ejecución; no asumir que ejecutar el backend aplica SQL automáticamente.

## 5. API, rutas y errores

NestJS usa controladores con prefijo `@Controller(...)`, métodos decorados (`@Get`, `@Post`) y DTOs de clases validadas. Los controladores deben ser delgados: validar/extraer petición, invocar servicio o caso de uso y devolver su resultado.

Rutas principales observadas:

| Ruta | Acceso | Propósito |
|---|---|---|
| `POST /auth/register` | pública, rate limit | registro con correo y contraseña |
| `POST /auth/login` | pública, rate limit | inicio de sesión |
| `POST /auth/refresh` | pública | rotación de refresh token |
| `POST /auth/logout` | JWT, sin exigir rol | cierre/revocación de sesión |
| `POST /auth/complete-registration` | JWT, permite usuario sin rol | completar rol y aceptaciones de Google |
| `POST /auth/profile` | JWT y rol existente | persistir perfil |
| `GET /me` | JWT y rol existente | datos del usuario autenticado |
| `GET /admin/ping` | JWT y rol admin | ejemplo de RBAC |
| `POST /ocr/process-id` | pública | envío multipart para extracción de cédula |

El `ValidationPipe` global transforma DTOs, permite solo propiedades declaradas y rechaza campos desconocidos. Esto evita, por ejemplo, aceptar `role` arbitrario en un cuerpo de registro. El filtro global normaliza errores a `{ statusCode, message }` y oculta detalles de errores inesperados; mensajes de validación y negocio están en español.

Ejemplo de contrato HTTP:

```ts
@Post('login')
@Public()
@UseGuards(ThrottlerGuard)
login(@Body() dto: LoginDto): Promise<Sesion> {
  return this.auth.login(dto.email, dto.password);
}
```

La ruta pública debe marcarse expresamente. No se serializan entidades ORM: las respuestas derivan de tipos/interfaces de dominio o de respuesta y los DTOs definen el contrato de entrada.

## 6. Autenticación y autorización

- Supabase Auth es quien emite access y refresh tokens; el backend no firma JWT.
- `JwtAuthGuard` es global. Para rutas privadas extrae `Authorization: Bearer ...` y delega la verificación a `JwksTokenVerifier`, que usa claves públicas JWKS remotas de Supabase y valida emisor/audiencia/expiración.
- `@Public()` excluye una ruta de autenticación. Las rutas públicas no deben usar datos de identidad confiables del cuerpo para simular un usuario.
- Después del JWT, `RolesGuard` aplica autorización. `@Roles('admin')` restringe a rol; `@AllowWithoutRole()` se reserva para flujos autenticados que todavía no tienen rol. El rol de negocio se lee de `app_metadata.role`, no del claim `role` de PostgreSQL.
- La App guarda tokens en SecureStore nativo (con alternativa web en `localStorage`). El cliente Axios adjunta el bearer y comparte una única promesa de refresh para evitar reutilizar concurrentemente un refresh token rotatorio. Reintenta una petición fallida por 401 una sola vez.
- Login y registro están limitados por IP mediante `@nestjs/throttler`: 5 intentos de login/15 min y 10 registros/hora. El almacenamiento en memoria es apropiado para una instancia MVP, no para escalar réplicas.
- Google OAuth se canjea desde la app mediante Supabase y PKCE; luego la sesión se maneja igual que las demás.

**Roles admin y RLS:** hay dos controles que deben permanecer coordinados. La API mira `app_metadata.role`; las políticas de PostgreSQL usan la tabla `administradores` y `es_admin()`. Una persona administradora necesita ambos registros. Las keys de service role nunca deben ir al frontend, a variables `EXPO_PUBLIC_*`, al repositorio ni a logs.

## 7. Flujo de trabajo para una nueva funcionalidad

### Nuevo endpoint de backend con datos

1. **Aclarar contrato y reglas.** Actualizar la historia/requisitos en `specs/` o el backlog: actor, rol, entradas, salidas, errores, datos afectados y reglas de privacidad/RLS. Revisar un endpoint vecino del mismo módulo.
2. **Definir el modelo de entrada.** Crear un DTO en `presentation/dto/` con `class-validator` y mensajes claros. Incluir solo campos aceptables; los campos no declarados son rechazados por el pipe global. Normalizar allí lo que sea parte del contrato HTTP, no reglas complejas de persistencia.
3. **Implementar la decisión en aplicación/dominio.** Añadir un método a un servicio existente o un caso de uso en `application/`. Mantener lógica de negocio fuera del controller y separar las reglas/invariantes reutilizables en `domain/`.
4. **Definir el puerto si hay una dependencia externa o persistencia.** Añadir/actualizar una abstracción como `AuthGateway` u `OCRGateway`. No introducir llamadas Supabase, HTTP o SQL en el controller ni en el dominio.
5. **Implementar el adaptador.** En `infrastructure/`, mapear tipos externos y convertir errores del proveedor en errores de aplicación/HTTP seguros. Si se cambia PostgreSQL: versionar SQL, evaluar índices/constraints y políticas RLS, y usar el cliente de Supabase adecuado. Evitar asumir atomicidad entre Auth y PostgreSQL; establecer compensación o idempotencia donde aplique.
6. **Conectar en el módulo.** Registrar controller, servicio/caso de uso y binding del puerto en `<modulo>.module.ts`. Seguir la inyección por token/clase abstracta existente.
7. **Exponer la ruta con seguridad explícita.** Añadir método al controller con decoradores HTTP. Por defecto queda protegida por guards globales. Usar `@Public()` solo con justificación; usar `@Roles(...)` o `@AllowWithoutRole()` según el flujo. Configurar throttling para acciones sensibles como login o registro.
8. **Añadir pruebas por capa.** Unitarias de reglas/caso de uso con gateway falso; pruebas de controller para código HTTP/multipart/DTO; e2e para contrato y guards. No depender de las credenciales reales de Supabase en tests.
9. **Actualizar consumidores y documentación.** Si la ruta se consume desde móvil, añadir el contrato en `frontend/src/features/<feature>/infrastructure/`, exponer una acción/hook de aplicación y conectarla a la pantalla Expo Router. Actualizar tipos compartidos localmente sin duplicar reglas incompatibles; documentar variables/configuración si cambian.
10. **Validar y revisar el diff.** Ejecutar pruebas, lint y build de los paquetes afectados; revisar que el endpoint, RLS, variables secretas, formato de error y documentación coincidan.

### Comandos habituales

Desde `backend/`:

```powershell
npm test
npm run test:e2e
npm run lint
npm run build
```

Desde `frontend/`:

```powershell
npm test
npm run lint
npx tsc --noEmit
```

Desde `ocr_service/`, activar el entorno Python del proyecto e instalar `requirements.txt`; ejecutar `pytest` para pruebas de parser. El README específico de HU01 contiene el flujo local de Supabase/Expo y detalles de variables. En Compose raíz se levantan solo backend y OCR; Supabase es externo y la app móvil se ejecuta con Expo.

## Riesgos y deuda técnica a tener presentes

- **Documentación desactualizada:** README raíz y algunos documentos describen el repo como andamiaje sin implementación. Este onboarding y los READMEs de HU deben contrastarse con el código al cambiarlo.
- **Datos personales en logs/archivos OCR:** el gateway Nest registra datos extraídos; FastAPI registra texto y datos parseados, imprime texto y guarda la última imagen en `/tmp/last_received.jpg`. Son datos de cédula: quitar/reducir estos logs y definir retención antes de producción.
- **Límite de upload tardío:** el límite de 5 MB está en el caso de uso, después de `FileInterceptor` que recibe el buffer. Debe limitarse también en Multer/proxy y en FastAPI para controlar consumo de memoria.
- **OCR sin autenticación:** `POST /ocr/process-id` es público y procesa información de identificación. Evaluar abuso, rate limit y controles de exposición antes de producción.
- **Chequeo de cédula duplicada:** `listUsers()` se consulta sin paginación visible; el chequeo puede quedar incompleto al crecer la cantidad de usuarios. La unicidad debe reforzarse con constraints/índices de base de datos como fuente final de verdad.
- **Esquema tolerante a drift:** el fallback de perfil detecta errores buscando la palabra `column` y reintenta con un payload antiguo. Esto puede ocultar una migración pendiente; preferir migraciones verificables y errores explícitos.
- **Operación multi-instancia:** rate limiting en memoria no comparte estado entre réplicas. La revocación de access token tampoco es inmediata: un JWT ya emitido puede seguir válido hasta expirar.
- **Desalineación admin/RLS:** el rol de API y el registro administrativo de base de datos son dos fuentes coordinadas manualmente.
- **Flujo de registro Google y OCR:** revisar `completar-registro.tsx`; el escaneo allí no debe confundirse con persistencia garantizada del perfil. El flujo persistente de perfil está separado.

## Referencias de código

- Composición Nest y guards globales: [backend/src/app.module.ts](../backend/src/app.module.ts)
- Caso de uso de auth y puerto: [backend/src/auth/application/auth.service.ts](../backend/src/auth/application/auth.service.ts), [backend/src/auth/application/auth.gateway.ts](../backend/src/auth/application/auth.gateway.ts)
- Controlador/DTO de auth y adaptador Supabase: [backend/src/auth/presentation/auth.controller.ts](../backend/src/auth/presentation/auth.controller.ts), [backend/src/auth/presentation/dto/register.dto.ts](../backend/src/auth/presentation/dto/register.dto.ts), [backend/src/auth/infrastructure/supabase-auth.gateway.ts](../backend/src/auth/infrastructure/supabase-auth.gateway.ts)
- Guards y manejo global HTTP: [backend/src/auth/presentation/guards/jwt-auth.guard.ts](../backend/src/auth/presentation/guards/jwt-auth.guard.ts), [backend/src/auth/presentation/guards/roles.guard.ts](../backend/src/auth/presentation/guards/roles.guard.ts), [backend/src/common/http-exception.filter.ts](../backend/src/common/http-exception.filter.ts)
- Flujo OCR en Nest/Python: [backend/src/ocr/application/process-id-image.use-case.ts](../backend/src/ocr/application/process-id-image.use-case.ts), [ocr_service/main.py](../ocr_service/main.py), [ocr_service/app/services/id_parser.py](../ocr_service/app/services/id_parser.py)
- Renovación de sesión móvil: [frontend/src/core/api/client.ts](../frontend/src/core/api/client.ts)
- Guía de desarrollo y pruebas HU01: [specs/HU01-auth/README.md](../specs/HU01-auth/README.md)