# Referencia de la API REST

> Generada **leyendo los controladores** de `backend/src/**/presentation/*.controller.ts` (35 controladores, **189 endpoints**; el conteo coincide con el de decoradores `@Get/@Post/@Put/@Patch/@Delete`).
> Los cuerpos y consultas salen de los DTO (`class-validator`). Los **cuerpos de respuesta no están descritos en un esquema** (no hay OpenAPI): para cada endpoint, ver los tipos de `domain/` del módulo.

## 1. Convenciones

| Tema | Detalle (leído en el código) |
|---|---|
| Base | `http://<host>:3000` (puerto por `PORT`, escucha en `0.0.0.0`). No hay prefijo global ni versión en la ruta |
| Autenticación | `Authorization: Bearer <access_token>` de Supabase Auth. El backend lo valida con el JWKS público de `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`. Sin token o expirado → `401` |
| Rutas públicas (`@Public()`) | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `GET /legal`, `GET /legal/:documento`, `GET /pagos/megapagos/retorno` (+ `/:idRequest`), `POST /didit/licencia/webhook` |
| Roles | `cliente`, `conductor`, `lavadero`, `admin`. El rol sale del token (`app_metadata.role`), nunca del cuerpo. Un usuario sin rol solo accede a rutas con `@AllowWithoutRole()` |
| Validación | `ValidationPipe` global: `whitelist` + `forbidNonWhitelisted` + `transform`. Un campo no declarado → `400 El campo "x" no está permitido`. Solo se devuelve el **primer** mensaje, en español |
| Forma del error | `{ "statusCode": number, "message": string }`; si la excepción trae código estable: `{ "statusCode", "message", "code" }` (y `cotizacion` solo en `CANCELACION_CAMBIO`). Un error no controlado → `500 {"message":"Ocurrió un error inesperado. Intenta de nuevo"}` sin detalles (`common/http-exception.filter.ts`) |
| CORS | Solo si `DASHBOARD_ORIGIN` tiene valor (lista separada por comas). Métodos `GET, HEAD, POST, PATCH, DELETE, OPTIONS`; cabeceras `Authorization` y `Content-Type`. **No incluye `PUT`** aunque existen rutas `PUT` (`/perfil/foto`, `/vehiculos/:id`); no afecta a la app móvil, pero sí a un cliente web |
| Identificadores | UUID. Casi todas las rutas con `:id` validan UUID (`idValido` / `ParseUUIDPipe`) → `400` si no lo es. Excepciones: `/vehiculos/:id` y `/reportes-inicial/notificaciones/:id/leida` no usan el pipe en el controlador **(por confirmar)** |
| Subida de archivos | `multipart/form-data`, campo `file`. Foto de perfil: 2 MiB. Fotos de inspección: `LIMITES_ARCHIVO.maxBytes` (valor **(por confirmar)**: no se localizó la constante en la lectura) y bucket de 5 MiB. Certificación bancaria: bucket de 5 MiB. OCR de cédula/tarjeta: `FileInterceptor('file')` sin límite explícito en el controlador (**(por confirmar)** el límite efectivo) |

### Códigos de error estables (`code`)

Solo estos errores llevan `code` (el resto es `{statusCode, message}`):

| HTTP | `code` | Cuándo | Dónde se origina |
|---|---|---|---|
| 403 | `POLITICA_SERVICIO_PENDIENTE` | El cliente no aceptó la versión vigente de la política de servicio (`POST /servicios`, `/servicios/con-pago`) | `legal/presentation/requiere-aceptacion.guard.ts` |
| 409 | `VERSION_NO_VIGENTE` | La versión que el usuario aceptó ya no es la vigente (`POST /aceptaciones` con `version`) | `legal/application/aceptaciones.service.ts:91` |
| 403 | `AVISO_CHAT_PENDIENTE` | No aceptó el aviso del chat (enviar mensaje, ver historial, marcar leído) | `chat/application/aviso-chat.ts` |
| 403 | `CUENTA_DESACTIVADA` | Cuenta desactivada (salvo rutas con `@PermiteCuenta`) | `cuenta/presentation/estado-cuenta.guard.ts:63` |
| 409 | `SERVICIO_EN_CURSO`, `SERVICIOS_SOLICITADOS`, `PAGO_PENDIENTE` | `DELETE /cuenta` o revocar biometría bloqueados (se evalúan en ese orden) | `cuenta/application/eliminar-cuenta.use-case.ts:125` |
| (por confirmar) | `ELIMINACION_EN_CURSO`, `ELIMINACION_FALLIDA`, `ELIMINACION_NO_DISPONIBLE`, `REACEPTACION_BIOMETRICA_PENDIENTE`, `REACTIVACION_INCOMPLETA`, `ESTADO_CUENTA_NO_DISPONIBLE` | Eliminación y reactivación de cuenta (HU33). No se leyó el estado HTTP de cada uno | `cuenta/domain/codigos.ts` |
| 409 | `CANCELACION_CAMBIO` | El costo de cancelar cambió desde que el cliente lo vio; el cuerpo trae `cotizacion` | `servicios/application/cancelar-servicio.use-case.ts:41` |
| (por confirmar) | `SERVICIO_YA_AVANZO` | El servicio ya no es cancelable | `servicios/domain/cancelacion.ts` |
| 403 | `FOTO_CONDUCTOR_REQUERIDA` | El conductor intenta ponerse en línea o recibir ofertas sin foto de perfil (solo con `FOTO_CONDUCTOR_OBLIGATORIA=true`) | `perfil-foto/application/foto-obligatoria-conductor.ts:32` |
| varios | códigos de inspección y reportes (`FOTO_ILEGIBLE`, `INSPECCION_CERRADA`, `REPORTE_NO_ADMITE_CAMBIOS`, `DEMASIADAS_PETICIONES`, …) | Los módulos `inspecciones`, `reportes-inicial` y `reportes-comparativo` tienen sus propios filtros de error con códigos de dominio; el catálogo y su estado HTTP están en `*/application/errores-*.ts` **(por confirmar: no se transcribió uno por uno)** | `inspecciones/`, `reportes-*` |

### Límites de tasa (`@nestjs/throttler`)

Definidos en `app.module.ts`; **solo aplican donde la ruta usa `@UseGuards(ThrottlerGuard)`** (por IP). Al excederlos: `429 {"message":"Demasiados intentos. Intenta de nuevo en unos minutos"}`.

| Nombre | Límite | Rutas que lo usan |
|---|---|---|
| `registro` | 10 por hora | `POST /auth/register` |
| `login` | 5 por 15 min | `POST /auth/login`; `DELETE /cuenta` reutiliza este cubo con el límite `CUENTA_ELIMINAR_LIMITE` (5 por defecto) |
| `didit_session` | 5 por 15 min | `POST /didit/licencia/session` |
| `simit_consultar` | 5 por 15 min | `POST /didit/licencia/disparar-simit` |
| `runt_consultar` | 5 por 15 min | `POST /didit/licencia/disparar-runt` |
| `pqrs_radicar` | 30 por min | `POST /pqrs` |
| `chat_envio` | 30 por min | `POST /servicios/:id/chat/mensajes` |
| `tracking_servicio` | 60 por min | `GET /servicios/:id/tracking`, `GET /servicios/:id/evidencias` |
| `pagos_iniciar` | 10 por 15 min | `POST /servicios/con-pago`, `POST /pagos/servicio/:id/reintentar` |
| `pagos_consulta` | 30 por min | `GET /pagos/megapagos/retorno`, `GET /pagos/servicio/:id/estado` |
| `devoluciones_radicar` | 10 por min | `GET …/cotizar-devolucion`, `POST …/radicar-devolucion` |
| `admin_mutaciones` | 30 por min (10 por min en «dispersar») | mutaciones de devoluciones, cuentas bancarias y nómina del panel |

Cuando una ruta no omite los demás cubos con `@SkipThrottle`, todos los cubos no omitidos corren a la vez sobre ella; el efecto práctico de esa combinación es **(por confirmar)** con una prueba. Además, `main.ts` **no** configura `trust proxy`: detrás de un balanceador, el límite por IP podría contar todas las peticiones como una sola IP **(por confirmar)**.

## 2. Endpoints por módulo

Columnas: **Acceso** = roles de `@Roles`, `público` o `admin (AdministradorGuard)`; **OK** = código HTTP de éxito (el que fija `@HttpCode`, o el de Nest por defecto: 201 para `POST`, 200 para el resto); **Entrada** = DTO de cuerpo (`B:`) o de consulta (`Q:`, ver el apéndice; `?x` es un parámetro de consulta suelto); **Notas** = condiciones adicionales (aceptación legal exigida, límites, subida de archivos).

### Autenticación

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| POST | `/auth/register` | público | 201 | B: RegisterDto | — |
| POST | `/auth/login` | público | 200 | B: LoginDto | — |
| POST | `/auth/refresh` | público | 200 | B: RefreshDto | — |
| POST | `/auth/logout` | cualquier usuario autenticado (incl. sin rol) | 204 | — | permite políticas pendientes; permite cuenta: desactivada, eliminando |
| POST | `/auth/complete-registration` | cualquier usuario autenticado (incl. sin rol) | 200 | B: CompleteRegistrationDto | permite políticas pendientes |
| POST | `/auth/profile` | cualquier rol autenticado | 200 | B: UpdateProfileDto | — |
| PATCH | `/auth/profile/telefono` | cualquier rol autenticado | 204 | B: UpdateTelefonoDto | — |

### Sesión

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/me` | cualquier rol autenticado | 200 | — | permite cuenta: desactivada, eliminando |

### Documentos legales

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/legal` | público | 200 | — | — |
| GET | `/legal/:documento` | público | 200 | — | — |

### Aceptaciones legales

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/aceptaciones/estado` | cualquier rol autenticado | 200 | Q: AceptacionDto | permite políticas pendientes; permite cuenta: desactivada |
| GET | `/aceptaciones/pendientes` | cualquier rol autenticado | 200 | — | permite políticas pendientes; permite cuenta: desactivada |
| POST | `/aceptaciones` | cualquier rol autenticado | 201 | — | permite políticas pendientes; permite cuenta: desactivada |

### Cuenta (eliminar, revocar, reactivar)

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| DELETE | `/cuenta` | cualquier usuario autenticado (incl. sin rol) | 200 | — | permite políticas pendientes; permite cuenta: desactivada, eliminando; límite configurable (`CUENTA_ELIMINAR_LIMITE`) |
| POST | `/cuenta/biometria/revocar` | cliente, conductor | 200 | — | — |
| POST | `/cuenta/biometria/reaceptar` | cliente, conductor | 200 | — | permite cuenta: desactivada |
| POST | `/cuenta/reactivar` | cliente, conductor | 200 | — | permite cuenta: desactivada |

### Vehículos

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| POST | `/vehiculos/runt-consultar` | cualquier rol autenticado | 202 | B: ConsultarRuntDto | — |
| GET | `/vehiculos/runt-status/:jobId` | cualquier rol autenticado | 200 | — | — |
| POST | `/vehiculos/runt-cancelar/:jobId` | cualquier rol autenticado | 200 | — | — |
| GET | `/vehiculos` | cualquier rol autenticado | 200 | — | — |
| POST | `/vehiculos/ocr-tarjeta` | cualquier rol autenticado | 200 | B: Record | aceptación biometria; multipart (archivo) |
| POST | `/vehiculos/confirmar` | cualquier rol autenticado | 201 | B: ConfirmarVehiculoDto | aceptación biometria |
| PUT | `/vehiculos/:id` | cualquier rol autenticado | 200 | B: ConfirmarVehiculoDto | aceptación biometria |
| DELETE | `/vehiculos/:id` | cualquier rol autenticado | 200 | — | aceptación biometria |

### OCR de cédula

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| POST | `/ocr/process-id` | cualquier rol autenticado | 200 | — | aceptación biometria; multipart (archivo) |

### Verificación de identidad y operación del conductor (Didit)

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| POST | `/didit/licencia/session` | cualquier rol autenticado | 200 | — | aceptación biometria |
| POST | `/didit/licencia/verify-status` | cualquier rol autenticado | 200 | B: VerifyLicenciaStatusDto | aceptación biometria |
| GET | `/didit/licencia/detalle` | cualquier rol autenticado | 200 | — | aceptación biometria |
| POST | `/didit/licencia/disparar-simit` | cualquier rol autenticado | 200 | — | aceptación biometria |
| POST | `/didit/licencia/disparar-runt` | cualquier rol autenticado | 200 | — | aceptación biometria |
| PATCH | `/didit/licencia/disponibilidad` | cualquier rol autenticado | 200 | B: CambiarDisponibilidadDto | aceptación biometria |
| GET | `/didit/licencia/servicio-activo` | cualquier rol autenticado | 200 | — | aceptación biometria |
| GET | `/didit/licencia/servicios-historial` | cualquier rol autenticado | 200 | — | aceptación biometria |
| POST | `/didit/licencia/ubicacion` | cualquier rol autenticado | 200 | B: RegistrarUbicacionDto | aceptación biometria |
| POST | `/didit/licencia/webhook` | público | 200 | B: any | aceptación biometria |
| POST | `/didit/session` | cualquier rol autenticado | 200 | — | aceptación biometria; permite cuenta: desactivada |
| POST | `/didit/verify-status` | cualquier rol autenticado | 200 | B: VerifyStatusRequestBody | aceptación biometria; permite cuenta: desactivada |

### Servicios (cliente, conductor, admin)

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/servicios/:id/chat/estado` | cliente, conductor, admin | 200 | — | — |
| GET | `/servicios/:id/chat` | cliente, conductor, admin | 200 | — | — |
| POST | `/servicios/:id/chat/mensajes` | cliente, conductor, admin | 201 | B: EnviarMensajeDto | límite chat_envio (30 / 60000 ms) |
| PATCH | `/servicios/:id/chat/leido` | cliente, conductor, admin | 200 | — | — |
| POST | `/servicios/:id/inspeccion-final` | conductor | 200 | — | permite políticas pendientes |
| GET | `/servicios/:id/inspeccion-final` | conductor, admin | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/inspeccion-final/fotos` | conductor | 201 | B: SubirTomaDto | permite políticas pendientes; multipart (archivo) |
| POST | `/servicios/:id/inspeccion-final/fotos/:fotoId/confirmar` | conductor | 200 | B: ConfirmarTomaDto | permite políticas pendientes |
| POST | `/servicios/:id/inspeccion-final/fotos/:fotoId/descartar` | conductor | 200 | — | permite políticas pendientes |
| GET | `/servicios/:id/inspeccion-final/fotos/:fotoId/url` | conductor, admin | 200 | — | permite políticas pendientes |
| GET | `/servicios/:id/inspeccion-final/angulos/:angulo/foto-inicial` | conductor | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/inspeccion-final/excepciones` | conductor | 201 | B: RegistrarExcepcionDto | permite políticas pendientes |
| POST | `/servicios/:id/inspeccion-final/excepciones/:excepcionId/retirar` | conductor | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/inspeccion-final/cerrar` | conductor | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/inspeccion` | conductor | 200 | — | permite políticas pendientes |
| GET | `/servicios/:id/inspeccion` | conductor, admin | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/inspeccion/fotos` | conductor | 201 | B: SubirTomaDto | permite políticas pendientes; multipart (archivo) |
| POST | `/servicios/:id/inspeccion/fotos/:fotoId/confirmar` | conductor | 200 | B: ConfirmarTomaDto | permite políticas pendientes |
| POST | `/servicios/:id/inspeccion/fotos/:fotoId/descartar` | conductor | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/inspeccion/cerrar` | conductor | 200 | — | permite políticas pendientes |
| GET | `/servicios/:id/inspeccion/fotos/:fotoId/url` | conductor, admin | 200 | — | permite políticas pendientes |
| GET | `/servicios/:id/conductor` | cliente | 200 | — | — |
| POST | `/servicios/:id/reporte-comparativo` | conductor, cliente, admin | 201 | — | permite políticas pendientes |
| GET | `/servicios/:id/reporte-comparativo` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| GET | `/servicios/:id/reporte-comparativo/estado` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| PATCH | `/servicios/:id/reporte-comparativo/diferencias/:diferenciaId` | conductor, cliente, admin | 200 | B: AuditarDiferenciaDto | permite políticas pendientes |
| POST | `/servicios/:id/reporte-comparativo/diferencias` | conductor, cliente, admin | 201 | B: AgregarDiferenciaDto | permite políticas pendientes |
| POST | `/servicios/:id/reporte-comparativo/angulos/confirmar-sin-diferencias` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| PATCH | `/servicios/:id/reporte-comparativo/angulos/:angulo` | conductor, cliente, admin | 200 | B: MarcarAnguloDto | permite políticas pendientes |
| POST | `/servicios/:id/reporte-comparativo/confirmar` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/reporte-comparativo/responder` | conductor, cliente, admin | 200 | B: ResponderReporteDto | permite políticas pendientes |
| POST | `/servicios/:id/reporte-comparativo/resolver` | conductor, cliente, admin | 200 | B: ResolverDesacuerdoDto | permite políticas pendientes |
| GET | `/servicios/:id/reporte-comparativo/fotos/:fotoId/url` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/reporte-inicial` | conductor, cliente, admin | 201 | — | permite políticas pendientes |
| GET | `/servicios/:id/reporte-inicial` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/reporte-inicial/hallazgos` | conductor, cliente, admin | 201 | B: AgregarHallazgoDto | permite políticas pendientes |
| PATCH | `/servicios/:id/reporte-inicial/hallazgos/:hallazgoId` | conductor, cliente, admin | 200 | B: AuditarHallazgoDto | permite políticas pendientes |
| POST | `/servicios/:id/reporte-inicial/enviar` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/reporte-inicial/ajustar` | conductor, cliente, admin | 201 | — | permite políticas pendientes |
| POST | `/servicios/:id/reporte-inicial/responder` | conductor, cliente, admin | 200 | B: ResponderReporteDto | permite políticas pendientes |
| POST | `/servicios/:id/reporte-inicial/visto` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| GET | `/servicios/:id/reporte-inicial/fotos/:fotoId/url` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| GET | `/servicios/:id/cancelacion` | cliente | 200 | — | permite políticas pendientes |
| POST | `/servicios/:id/cancelar` | cliente | 200 | B: CancelarServicioDto | permite políticas pendientes |
| GET | `/servicios/mis-devoluciones` | cliente | 200 | — | — |
| GET | `/servicios/:id/cotizar-devolucion` | cliente | 200 | — | límite devoluciones_radicar (10 / 60000 ms) |
| POST | `/servicios/:id/radicar-devolucion` | cliente | 201 | B: RadicarDevolucionDto | límite devoluciones_radicar (10 / 60000 ms) |
| GET | `/servicios/:id/devolucion` | cliente | 200 | — | — |
| GET | `/servicios/catalogo` | cliente | 200 | — | — |
| GET | `/servicios/vehiculos` | cliente | 200 | — | — |
| GET | `/servicios/reglas` | cliente | 200 | — | — |
| POST | `/servicios` | cliente | 201 | B: CrearServicioDto | aceptación servicio |
| POST | `/servicios/con-pago` | cliente | 201 | B: CrearServicioConPagoDto | aceptación servicio; límite pagos_iniciar (10 / 15 * 60000 ms) |
| GET | `/servicios` | cliente | 200 | Q: ?estado | — |
| GET | `/servicios/:id` | cliente | 200 | — | — |
| GET | `/servicios/:id/trazabilidad` | cliente | 200 | — | — |
| GET | `/servicios/:id/tracking` | cliente | 200 | — | límite tracking_servicio (60 / 60000 ms) |
| PATCH | `/servicios/:id` | cliente | 200 | B: ActualizarServicioDto | — |
| GET | `/servicios/conductor/mis-ganancias` | conductor | 200 | — | — |
| POST | `/servicios/:id/transicion` | conductor, admin | 200 | B: TransicionDto | — |
| POST | `/servicios/:id/confirmar-entrega` | conductor | 200 | B: ConfirmarEntregaDto | — |
| POST | `/servicios/:id/llegada-lavadero` | conductor | 200 | — | — |
| POST | `/servicios/:id/iniciar-lavado` | conductor | 200 | B: IniciarLavadoDto | — |
| POST | `/servicios/:id/evidencia-adicional` | conductor | 201 | B: EvidenciaAdicionalDto | — |
| POST | `/servicios/:id/finalizar-lavado` | conductor | 200 | B: FinalizarLavadoDto | — |
| GET | `/servicios/:id/evidencias` | conductor, admin, cliente | 200 | — | límite tracking_servicio (60 / 60000 ms) |

### Asignación de conductores

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| POST | `/asignaciones/:id/aceptar` | conductor | 200 | — | — |
| POST | `/asignaciones/:id/aceptar-asignacion` | conductor | 200 | — | — |
| POST | `/asignaciones/:id/rechazar` | conductor | 200 | — | — |
| POST | `/asignaciones/:id/rechazar-asignacion` | conductor | 200 | — | — |

### Lavaderos

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/lavaderos` | cualquier rol autenticado | 200 | — | — |
| GET | `/lavaderos/mis-ganancias` | lavadero, admin | 200 | — | — |
| GET | `/lavaderos/mi-lavadero` | lavadero, admin | 200 | — | — |
| PATCH | `/lavaderos/mi-lavadero` | lavadero, admin | 200 | B: ActualizarLavaderoDto | — |
| GET | `/lavaderos/mi-lavadero/servicios` | lavadero, admin | 200 | Q: ?filtro | — |
| POST | `/lavaderos` | lavadero, admin | 201 | B: CrearLavaderoDto | — |
| PATCH | `/lavaderos/:id` | lavadero, admin | 200 | B: ActualizarLavaderoDto | — |
| PATCH | `/lavaderos/:id/estado` | lavadero, admin | 200 | B: ActualizarEstadoLavaderoDto | — |
| GET | `/lavaderos/:id/servicios` | lavadero, admin | 200 | Q: ?filtro | — |
| POST | `/lavaderos/:id/tipos-lavado` | lavadero, admin | 201 | B: CrearTipoLavadoDto | — |
| PATCH | `/lavaderos/:id/tipos-lavado/:tipoId` | lavadero, admin | 200 | B: ActualizarTipoLavadoDto | — |
| DELETE | `/lavaderos/:id/tipos-lavado/:tipoId` | lavadero, admin | 204 | — | — |
| GET | `/lavaderos/:id` | cualquier rol autenticado | 200 | — | — |
| GET | `/lavaderos/:id/tipos-lavado` | cualquier rol autenticado | 200 | — | — |
| POST | `/lavaderos/asignar` | cualquier rol autenticado | 200 | B: AsignarLavaderoDto | — |

### Pagos (Megapagos)

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/pagos/megapagos/bancos` | cliente, admin | 200 | — | — |
| GET | `/pagos/megapagos/retorno/:idRequest` | público | 200 | — | límite pagos_consulta (30 / 60000 ms) |
| GET | `/pagos/megapagos/retorno` | público | 200 | Q: ?idRequest | límite pagos_consulta (30 / 60000 ms) |
| GET | `/pagos/servicio/:id/estado` | cliente, admin | 200 | — | límite pagos_consulta (30 / 60000 ms) |
| POST | `/pagos/servicio/:id/reintentar` | cliente, admin | 201 | B: DatosPagoDto | límite pagos_iniciar (10 / 15 * 60000 ms) |

### Datos bancarios

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/datos-bancarios/mi-cuenta` | conductor, lavadero | 200 | — | — |
| POST | `/datos-bancarios` | conductor, lavadero | 200 | B: RegistrarDatosBancariosDto | — |
| POST | `/datos-bancarios/certificacion` | conductor, lavadero | 200 | — | multipart (archivo) |

### Foto de perfil

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/perfil/foto` | cliente, conductor | 200 | — | — |
| PUT | `/perfil/foto` | cliente, conductor | 200 | — | multipart (archivo) |
| DELETE | `/perfil/foto` | cliente, conductor | 200 | — | — |

### PQRS

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| POST | `/pqrs` | cliente, conductor, lavadero | 201 | B: CrearPqrsDto | límite pqrs_radicar (30 / 60000 ms) |
| GET | `/pqrs/mis-pqrs` | cliente, conductor, lavadero | 200 | — | — |
| GET | `/pqrs/servicios-asociables` | cliente, conductor, lavadero | 200 | — | — |
| GET | `/pqrs/:id` | cliente, conductor, lavadero | 200 | — | — |

### Recordatorios predictivos

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/recordatorios/preferencia` | cliente | 200 | — | — |
| PATCH | `/recordatorios/preferencia` | cliente | 200 | B: ActualizarPreferenciaRecordatoriosDto | — |
| GET | `/recordatorios/mis-recordatorios` | cliente | 200 | — | — |
| PATCH | `/recordatorios/:id/leer` | cliente | 200 | — | — |
| POST | `/recordatorios/ejecutar-evaluacion` | admin | 200 | — | — |

### Notificaciones del chat

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/notificaciones` | cliente, conductor | 200 | — | — |

### Reportes iniciales (avisos y pendientes)

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/reportes-inicial/pendientes` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| GET | `/reportes-inicial/avisos` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| GET | `/reportes-inicial/notificaciones` | conductor, cliente, admin | 200 | — | permite políticas pendientes |
| POST | `/reportes-inicial/notificaciones/:id/leida` | conductor, cliente, admin | 204 | — | permite políticas pendientes |

### Administración (panel y operación)

| Método | Ruta | Acceso | OK | Entrada | Notas |
|---|---|---|:-:|---|---|
| GET | `/admin/dashboard/sesion` | admin (AdministradorGuard) | 200 | — | — |
| GET | `/admin/dashboard/metricas` | admin (AdministradorGuard) | 200 | Q: RangoQueryDto | — |
| GET | `/admin/dashboard/alertas` | admin (AdministradorGuard) | 200 | Q: AlertasQueryDto | — |
| GET | `/admin/servicios` | admin (AdministradorGuard) | 200 | Q: ServiciosQueryDto | — |
| GET | `/admin/servicios/:id` | admin (AdministradorGuard) | 200 | — | — |
| GET | `/admin/servicios/:id/reportes` | admin (AdministradorGuard) | 200 | — | — |
| GET | `/admin/servicios/:id/telemetria` | admin (AdministradorGuard) | 200 | — | — |
| GET | `/admin/conductores` | admin (AdministradorGuard) | 200 | Q: ConductoresQueryDto | — |
| GET | `/admin/conductores/en-vivo` | admin (AdministradorGuard) | 200 | — | — |
| GET | `/admin/conductores/:id` | admin (AdministradorGuard) | 200 | — | — |
| PATCH | `/admin/conductores/:id/estado` | admin (AdministradorGuard) | 200 | B: ActualizarEstadoConductorDto | — |
| GET | `/admin/clientes` | admin (AdministradorGuard) | 200 | Q: ClientesQueryDto | — |
| PATCH | `/admin/clientes/:id/estado` | admin (AdministradorGuard) | 200 | B: ActualizarEstadoClienteDto | — |
| GET | `/admin/vehiculos` | admin (AdministradorGuard) | 200 | Q: VehiculosQueryDto | — |
| GET | `/admin/lavaderos` | admin (AdministradorGuard) | 200 | Q: PaginaQueryDto | — |
| GET | `/admin/devoluciones` | admin (AdministradorGuard) | 200 | Q: DevolucionesQueryDto | — |
| GET | `/admin/devoluciones/:id` | admin (AdministradorGuard) | 200 | — | — |
| PATCH | `/admin/devoluciones/:id/gestionar` | admin (AdministradorGuard) | 200 | B: GestionarDevolucionDto | límite admin_mutaciones (30 / 60000 ms) |
| GET | `/admin/cuentas-bancarias` | admin (AdministradorGuard) | 200 | Q: CuentasBancariasQueryDto | — |
| GET | `/admin/cuentas-bancarias/:id/certificado-url` | admin (AdministradorGuard) | 200 | — | — |
| PATCH | `/admin/cuentas-bancarias/:id/aprobar` | admin (AdministradorGuard) | 200 | — | límite admin_mutaciones (30 / 60000 ms) |
| PATCH | `/admin/cuentas-bancarias/:id/rechazar` | admin (AdministradorGuard) | 200 | B: RechazarCuentaBancariaDto | límite admin_mutaciones (30 / 60000 ms) |
| GET | `/admin/nomina/conductores` | admin (AdministradorGuard) | 200 | Q: NominaConductoresQueryDto | — |
| POST | `/admin/nomina/conductores/dispersar` | admin (AdministradorGuard) | 200 | B: DispersarNominaConductorDto | límite admin_mutaciones (10 / 60000 ms) |
| GET | `/admin/nomina/lavaderos` | admin (AdministradorGuard) | 200 | Q: LiquidacionLavaderosQueryDto | — |
| POST | `/admin/nomina/lavaderos/dispersar` | admin (AdministradorGuard) | 200 | B: DispersarLiquidacionLavaderosDto | límite admin_mutaciones (10 / 60000 ms) |
| POST | `/admin/lavaderos` | admin (AdministradorGuard) | 201 | B: CrearLavaderoAdminDto | — |
| PATCH | `/admin/lavaderos/:id` | admin (AdministradorGuard) | 200 | B: ActualizarLavaderoAdminDto | — |
| GET | `/admin/lavaderos/:id/tipos-lavado` | admin (AdministradorGuard) | 200 | — | — |
| POST | `/admin/lavaderos/:id/tipos-lavado` | admin (AdministradorGuard) | 201 | B: CrearTipoLavadoAdminDto | — |
| PATCH | `/admin/lavaderos/:id/tipos-lavado/:tipoId` | admin (AdministradorGuard) | 200 | B: ActualizarTipoLavadoAdminDto | — |
| DELETE | `/admin/lavaderos/:id/tipos-lavado/:tipoId` | admin (AdministradorGuard) | 204 | — | — |
| GET | `/admin/lavaderos/:id/datos-bancarios` | admin (AdministradorGuard) | 200 | — | — |
| POST | `/admin/lavaderos/:id/datos-bancarios` | admin (AdministradorGuard) | 200 | B: GuardarDatosBancariosLavaderoAdminDto | — |
| GET | `/admin/ping` | admin | 200 | — | — |
| GET | `/admin/servicios/:id/chat` | admin (AdministradorGuard) | 200 | — | — |
| GET | `/admin/solicitudes-eliminacion` | admin | 200 | Q: ListarSolicitudesDto | — |
| GET | `/admin/pqrs` | admin (AdministradorGuard) | 200 | Q: ConsultarPqrsDto | — |
| GET | `/admin/pqrs/:id` | admin (AdministradorGuard) | 200 | — | — |
| PATCH | `/admin/pqrs/:id` | admin (AdministradorGuard) | 200 | B: ActualizarPqrsAdminDto | — |
| GET | `/admin/servicios/:id/trazabilidad` | admin (AdministradorGuard) | 200 | — | — |

## 3. Entradas que no son del cliente

### Webhooks y retornos entrantes

| Quién llama | Endpoint | Autenticación | Qué hace | Requiere URL pública |
|---|---|---|---|---|
| **Didit** (webhook) | `POST /didit/licencia/webhook` (`@Public`) | Cabecera `x-didit-signature` o `x-webhook-secret` comparada con `DIDIT_WEBHOOK_SECRET`. Si `DIDIT_WEBHOOK_SECRET` no está definida: con `NODE_ENV=production` **rechaza** el webhook; en cualquier otro valor de `NODE_ENV` (incluido no definirlo) lo **acepta sin verificar** (`didit-licencia.service.ts:500-513`). Ni el Dockerfile ni `docker-compose.yml` fijan `NODE_ENV` | Confirma el resultado de la verificación de licencia | Sí |
| **Megapagos** (retorno del usuario, no es webhook) | `GET /pagos/megapagos/retorno/:idRequest` y `GET /pagos/megapagos/retorno?idRequest=` (`@Public`) | Ninguna; el backend consulta a Megapagos el estado real antes de actuar. Responde HTML con `Content-Security-Policy`, `X-Frame-Options: DENY`, `Cache-Control: no-store` | Sincroniza el intento de pago y muestra una página de cierre | Sí: es el valor de `MEGAPAGOS_RETURN_URL` |
| **n8n / chatbot** | No es un endpoint de este backend: la app llama al webhook de n8n (`EXPO_PUBLIC_CHATBOT_WEBHOOK_URL`) | — | — | La URL de n8n |

No existe un webhook de Megapagos hacia este backend: la confirmación de pagos se apoya en el retorno y en la conciliación programada.

### Tareas programadas (`@nestjs/schedule`)

Se registran dentro del proceso del backend; **todas corren en cada instancia** que se levante (ver [despliegue.md](despliegue.md)).

| Nombre | Frecuencia | Qué hace | Archivo |
|---|---|---|---|
| `hu08-asignacion-conductores` | cada 1 minuto (`*/1 * * * *`) | Busca servicios `solicitado` + `pagado` con recogida en las próximas 2 h y emite ofertas por Realtime | `servicios/infrastructure/asignacion.cron.ts:64` |
| `hu21-conciliacion-pagos` | cada 5 minutos (`*/5 * * * *`) | Confirma o vence los pagos pendientes (lote de 50, los más antiguos primero); no se solapa consigo misma | `pagos/infrastructure/conciliacion-pagos.cron.ts:20` |
| `comparativos-creacion` | cada 30 segundos (`@Interval`) | Barrido que crea reportes comparativos pendientes (20 por pasada) | `reportes-comparativo/infrastructure/barrido-comparativos.ts:39` |
| `recordatorios-predictivos` | 08:00 todos los días, zona `America/Bogota` | Evalúa recordatorios de lavado según historial y clima | `recordatorios/infrastructure/recordatorios.scheduler.ts:22` |
| `retencion-biometricos` | 03:00 todos los días, `America/Bogota` | Borra fotos de cédula y rostro vencidas (`RETENCION_BIOMETRICOS_DIAS`, 30 por defecto) | `retencion/retencion.scheduler.ts:18` |
| `cuenta-mantenimiento` | 03:30 todos los días, `America/Bogota` | Purga cuentas eliminadas (`CUENTA_MARCA_DIAS`, 8 por defecto) | `cuenta/cuenta.scheduler.ts:23` |

También hay un disparo manual: `POST /recordatorios/ejecutar-evaluacion` (solo `admin`).

### Servicios internos que el backend llama

| Servicio | Endpoints (leídos en `runt_service/app/main.py` y `ocr_service/main.py`) | Autenticación |
|---|---|---|
| `ocr_service` (:8000) | `GET /health`, `POST /api/v1/extract-tarjeta` (multipart `file`, `lado` opcional) | Ninguna (CORS `*`) |
| `runt_service` (:8001) | `GET /`, `GET /health`; `POST /runt/consultar`, `GET /runt/status/{job_id}`, `POST /runt/cancel/{job_id}`; ídem para `/simit/…`, `/runt-licencia/…` y `/policia/…` | Cabecera `X-API-Key` en los 12 endpoints de consultar / estado / cancelar (no en `/` ni `/health`); el valor sale de `RUNT_SERVICE_API_KEY` |

## 4. Documentación interactiva (Swagger / OpenAPI)

`@nestjs/swagger` **no** está en `backend/package.json` y `main.ts` no monta `/api` ni `/docs`. No hay OpenAPI generada: **no hay nada que abrir en `/api`**. No se instaló nada.

Recomendación: agregarlo es útil para este proyecto (189 endpoints, panel y app que consumen la API, entregable de documentación de API). Costo estimado (**estimación**, no medida): 1 a 2 días para montar `SwaggerModule`, activar el plugin CLI de Nest (los DTO ya usan `class-validator`, así que infiere la mayoría de los esquemas de entrada) y anotar a mano lo que el plugin no ve (cuerpos de respuesta, errores con `code`, multipart); 1 día más para los DTO con `@Allow()` de los reportes, que habría que tipar. Debe quedar apagado en producción o protegido.

## 5. Por confirmar en esta referencia

- Estado HTTP de los códigos de cuenta marcados arriba y catálogo completo de errores de inspección y reportes.
- Cuerpos de respuesta por endpoint (no hay esquema).
- Límite efectivo de tamaño en OCR de cédula/tarjeta y en `LIMITES_ARCHIVO`.
- Que en producción `NODE_ENV=production` esté realmente definido (el Dockerfile y el Compose no lo fijan; podría estar en `backend/.env`): de eso depende que el webhook de Didit exija el secreto.
- Efecto práctico de combinar varios cubos de `@nestjs/throttler` en una misma ruta, y falta de `trust proxy`.
- `GET /lavaderos`, `GET /lavaderos/:id` y `GET /lavaderos/:id/tipos-lavado` no declaran `@Roles` (acceso: cualquier rol autenticado); `POST /lavaderos/asignar` tampoco. Si es intencional, **(por confirmar)**.

## Cómo se verificó

| Bloque | Cómo |
|---|---|
| Lista de endpoints, roles, guards, `@HttpCode`, `@Throttle` | Leído en el código: los 35 `*.controller.ts` con un analizador propio de solo lectura; el total (189) se contrastó con un conteo de decoradores HTTP |
| Cuerpos y consultas (apéndice) | Leído en el código: archivos `*dto*.ts` de cada módulo (73 clases) |
| Códigos de error y límites de tasa | Leído en el código: `legal/domain/codigos.ts`, `cuenta/domain/codigos.ts`, `servicios/domain/cancelacion.ts`, `chat/application/aviso-chat.ts`, `common/http-exception.filter.ts`, `app.module.ts` |
| Webhooks y tareas programadas | Leído en el código: controladores de `didit` y `pagos`, decoradores `@Cron`/`@Interval` (6 encontrados) |
| Endpoints de `ocr_service` y `runt_service` | Leído en el código: `ocr_service/main.py`, `runt_service/app/main.py` |
| Swagger | Leído en el código: `backend/package.json` y `main.ts` (no hay dependencia ni configuración) |
| Comportamiento real de la API | **No ejecutado**: no se levantó el backend ni se llamó a ningún endpoint. La suite `vitest run` del backend (5664 pruebas) y la e2e con valores falsos se ejecutaron solo como línea base de calidad (ver [pruebas-y-calidad.md](pruebas-y-calidad.md)) |

## 6. Apéndice: cuerpos y consultas (DTO)

Campos con `?` son opcionales. Las reglas son las de `class-validator`; mensajes y literales largos se omiten. Los DTO de `reportes-inicial` y `reportes-comparativo` declaran campos con `@Allow()` (sin tipo ni reglas): la validación real ocurre en el caso de uso, no en el DTO.

**AceptacionDto** (`legal/presentation/dto/aceptacion.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `tipo` | TipoDocumento | uno de TIPOS_DOCUMENTO |

**ActualizarEstadoClienteDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `verificado` | boolean | booleano |

**ActualizarEstadoConductorDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado` | EstadoConductorMutable | uno de [...ESTADOS_CONDUCTOR_MUTABLES] |

**ActualizarEstadoLavaderoDto** (`lavaderos/presentation/dto/actualizar-estado-lavadero.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado` | EstadoLavadero | uno de ['activo', 'inactivo'] |
| `visibleEnCatalogo` | boolean | booleano |

**ActualizarLavaderoAdminDto** (`admin-dashboard/presentation/dto/lavaderos-admin.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `nombre?` | string | texto, largo máx 100 |
| `nit?` | string | texto, largo máx 30 |
| `direccion?` | string | texto, largo máx 200 |
| `telefono?` | string | texto, largo máx 25 |
| `horarios?` | string | texto, largo máx 150 |
| `latitud?` | number | número, mín -90, máx 90 |
| `longitud?` | number | número, mín -180, máx 180 |
| `fotoUrl?` | string | texto, largo máx 500 |
| `estado?` | string | texto |
| `visibleEnCatalogo?` | boolean | booleano |

**ActualizarLavaderoDto** (`lavaderos/presentation/dto/actualizar-lavadero.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `nombre?` | string | texto, largo máx 100 |
| `nit?` | string | texto, largo máx 30 |
| `telefono?` | string | texto, largo máx 25 |
| `horarios?` | string | texto, largo máx 150 |
| `direccion?` | string | texto, largo máx 200 |
| `latitud?` | number | número, mín -90, máx 90 |
| `longitud?` | number | número, mín -180, máx 180 |
| `fotoUrl?` | string | texto, largo máx 500 |
| `estado?` | EstadoLavadero | uno de ['activo', 'inactivo'] |
| `visibleEnCatalogo?` | boolean | booleano |

**ActualizarPqrsAdminDto** (`pqrs/presentation/dto/actualizar-pqrs-admin.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado?` | EstadoPqrs | enum ESTADOS_PQRS |
| `respuesta_admin?` | string | texto, largo máx 4000 |

**ActualizarPreferenciaRecordatoriosDto** (`recordatorios/presentation/dto/actualizar-preferencia.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `recibir_recordatorios_lavado` | boolean | booleano |

**ActualizarServicioDto** (`servicios/presentation/dto/actualizar-servicio.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `direccion?` | string | largo máx REGLAS_SOLICITUD.direccion.max, largo mín REGLAS_SOLICITUD.direccion.min, texto, no vacío |
| `latitud?` | number | número, mín -90, máx 90 |
| `longitud?` | number | número, mín -180, máx 180 |
| `fechaHoraRecogida?` | string | fecha ISO 8601, patrón /Z$/ |
| `indicacionesAcceso?` | string \| null | largo máx REGLAS_SOLICITUD.indicacionesMax, texto |
| `notas?` | string \| null | largo máx REGLAS_SOLICITUD.notasMax, texto |

**ActualizarTipoLavadoAdminDto** (`admin-dashboard/presentation/dto/lavaderos-admin.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `nombre?` | string | texto, largo máx 100 |
| `descripcion?` | string | texto, largo máx 500 |
| `precioBase?` | number | número, mín 0, máx 10_000_000 |
| `duracionMinutos?` | number | entero, mín 5, máx 1440 |
| `activo?` | boolean | booleano |

**ActualizarTipoLavadoDto** (`lavaderos/presentation/dto/actualizar-tipo-lavado.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `nombre?` | string | texto, largo máx 100 |
| `descripcion?` | string | texto, largo máx 500 |
| `precioBase?` | number | número, mín 0, máx 10_000_000 |
| `duracionMinutos?` | number | entero, mín 5, máx 1440 |
| `activo?` | boolean | booleano |

**AgregarDiferenciaDto** (`reportes-comparativo/presentation/dto/agregar-diferencia.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `angulo?` | unknown | — |
| `tipo?` | unknown | — |
| `hallazgoInicialId?` | unknown | — |
| `comentario?` | unknown | — |

**AgregarHallazgoDto** (`reportes-inicial/presentation/dto/agregar-hallazgo.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `fotoId?` | unknown | — |
| `tipo?` | unknown | — |
| `zona?` | unknown | — |
| `comentario?` | unknown | — |

**AlertasQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `tipo?` | TipoAlerta | uno de TIPOS |

**AsignarLavaderoDto** (`lavaderos/presentation/dto/asignar-lavadero.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `lavaderoId?` | string | UUID |
| `latitud?` | number | número, mín -90, máx 90 |
| `longitud?` | number | número, mín -180, máx 180 |

**AuditarDiferenciaDto** (`reportes-comparativo/presentation/dto/auditar-diferencia.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `accion?` | unknown | — |
| `tipoFinal?` | unknown | — |
| `hallazgoInicialId?` | unknown | — |
| `comentario?` | unknown | — |

**AuditarHallazgoDto** (`reportes-inicial/presentation/dto/auditar-hallazgo.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado?` | unknown | — |
| `comentario?` | unknown | — |

**CambiarDisponibilidadDto** (`didit/presentation/dto/cambiar-disponibilidad.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `en_linea` | boolean | booleano |

**CancelarServicioDto** (`servicios/presentation/dto/cancelar-servicio.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `cotizacion?` | CotizacionVistaDto | anidado |

**ClientesQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `buscar?` | string | texto, largo máx 100 |
| `estado?` | string | texto, uno de ['verificado', 'sin_verificar'] |

**CompleteRegistrationDto** (`auth/presentation/dto/complete-registration.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `rol` | RolRegistrable | uno de ROLES_REGISTRABLES |
| `aceptaciones` | TipoDocumento[] | uno de TIPOS_DOCUMENTO, lista |

**ConductoresQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado?` | string | texto, largo máx 30 |
| `disponibilidad?` | string | texto, largo máx 30 |
| `buscar?` | string | texto, largo máx 100 |

**ConfirmarEntregaDto** (`servicios/presentation/dto/confirmar-entrega.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `latitud` | number | número, mín -90, máx 90 |
| `longitud` | number | número, mín -180, máx 180 |

**ConfirmarVehiculoDto** (`vehiculos/presentation/dto/confirmar-vehiculo.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `placa?` | string \| null | texto, patrón /^[A-Z]{3}[0-9]{3}$\|^[A-Z]{3}[0-9]{2}[A-Z]$/ |
| `numeroMotor?` | string \| null | texto, largo máx 50 |
| `chasis?` | string \| null | texto, largo máx 50 |
| `vin?` | string \| null | texto, patrón /^[A-HJ-NPR-Z0-9]{17}$/ |
| `licenciaTransito?` | string \| null | texto, largo máx 30 |
| `cedulaPropietario?` | string \| null | texto, largo máx 20 |
| `marca?` | string \| null | texto, largo máx 60 |
| `linea?` | string \| null | texto, largo máx 80 |
| `modelo?` | number \| null | entero, mín 1900, máx 2100 |
| `cilindraje?` | string \| null | texto, largo máx 20 |
| `color?` | string \| null | texto, largo máx 40 |
| `claseVehiculo?` | string \| null | texto, largo máx 40 |
| `tipoCarroceria?` | string \| null | texto, largo máx 40 |
| `combustible?` | string \| null | texto, largo máx 30 |
| `servicio?` | string \| null | texto, largo máx 30 |
| `capacidadCarga?` | string \| null | texto, largo máx 20 |
| `numeroEjes?` | number \| null | entero, mín 1 |
| `propietarioNombres?` | string \| null | texto, largo máx 120 |
| `fechaExpedicion?` | string \| null | texto, largo máx 20 |
| `fechaMatricula?` | string \| null | texto, largo máx 20 |
| `autoridadTransito?` | string \| null | texto, largo máx 120 |
| `puertas?` | number \| null | número |
| `soatInfo?` | any \| null | — |
| `rtmInfo?` | any \| null | — |
| `confianzaGeneral?` | number \| null | número |

**ConsultarPqrsDto** (`pqrs/presentation/dto/consultar-pqrs.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado?` | EstadoPqrs | enum ESTADOS_PQRS |
| `tipo?` | TipoPqrs | enum TIPOS_PQRS |
| `buscar?` | string | texto, largo máx 100 |
| `page?` | number | entero, mín 1 |
| `limit?` | number | entero, mín 1, máx 100 |

**ConsultarRuntDto** (`vehiculos/presentation/dto/consultar-runt.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `placa` | string | no vacío, texto, largo mín 5, largo máx 6, patrón /^[A-Z0-9]{5,6}$/ |
| `cedula` | string | no vacío, texto, patrón /^\d{5,12}$/ |

**CrearLavaderoAdminDto** (`admin-dashboard/presentation/dto/lavaderos-admin.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `nombre` | string | texto, no vacío, largo máx 100 |
| `nit?` | string | texto, largo máx 30 |
| `direccion?` | string | texto, largo máx 200 |
| `telefono?` | string | texto, largo máx 25 |
| `horarios?` | string | texto, largo máx 150 |
| `latitud?` | number | número, mín -90, máx 90 |
| `longitud?` | number | número, mín -180, máx 180 |
| `fotoUrl?` | string | texto, largo máx 500 |
| `estado?` | string | texto |
| `visibleEnCatalogo?` | boolean | booleano |

**CrearLavaderoDto** (`lavaderos/presentation/dto/crear-lavadero.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `nombre` | string | texto, no vacío, largo máx 100 |
| `nit` | string | texto, no vacío, largo máx 30 |
| `telefono` | string | texto, no vacío, largo máx 25 |
| `horarios` | string | texto, no vacío, largo máx 150 |
| `direccion` | string | texto, no vacío, largo máx 200 |
| `latitud` | number | número, mín -90, máx 90 |
| `longitud` | number | número, mín -180, máx 180 |
| `fotoUrl?` | string | texto, largo máx 500 |

**CrearPqrsDto** (`pqrs/presentation/dto/crear-pqrs.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `tipo` | TipoPqrs | enum TIPOS_PQRS |
| `asunto` | string | texto, no vacío, largo 3, 150 |
| `descripcion` | string | texto, no vacío, largo 10, 3000 |
| `servicio_id?` | string | UUID |

**CrearServicioConPagoDto** (`servicios/presentation/dto/crear-servicio-con-pago.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `pago` | DatosPagoDto | anidado |

**CrearServicioDto** (`servicios/presentation/dto/crear-servicio.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | string | UUID |
| `tipoLavadoId` | string | UUID |
| `vehiculoId` | string | UUID |
| `direccion` | string | largo máx REGLAS_SOLICITUD.direccion.max, largo mín REGLAS_SOLICITUD.direccion.min, texto, no vacío |
| `latitud` | number | número, mín -90, máx 90 |
| `longitud` | number | número, mín -180, máx 180 |
| `fechaHoraRecogida` | string | fecha ISO 8601, patrón /Z$/ |
| `indicacionesAcceso?` | string | largo máx REGLAS_SOLICITUD.indicacionesMax, texto |
| `notas?` | string | largo máx REGLAS_SOLICITUD.notasMax, texto |
| `lavaderoId?` | string | UUID |

**CrearTipoLavadoAdminDto** (`admin-dashboard/presentation/dto/lavaderos-admin.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `nombre` | string | texto, no vacío, largo máx 100 |
| `descripcion?` | string | texto, largo máx 500 |
| `precioBase` | number | número, mín 0, máx 10_000_000 |
| `duracionMinutos` | number | entero, mín 5, máx 1440 |
| `activo?` | boolean | booleano |

**CrearTipoLavadoDto** (`lavaderos/presentation/dto/crear-tipo-lavado.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `nombre` | string | texto, no vacío, largo máx 100 |
| `descripcion` | string | texto, largo máx 500 |
| `precioBase` | number | número, mín 0, máx 10_000_000 |
| `duracionMinutos` | number | entero, mín 5, máx 1440 |
| `activo?` | boolean | booleano |

**CuentasBancariasQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado?` | string | uno de ['todos', 'sin_registrar', 'pendiente', 'aprobado', 'rechazado'] |
| `rol?` | string | uno de ['todos', 'conductor', 'lavadero'] |
| `busqueda?` | string | texto, largo máx 100 |

**DatosPagoDto** (`pagos/presentation/dto/datos-pago.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `metodoPago` | 'pse' \| 'breb' | uno de ['pse', 'breb'] |
| `bancoCodigo?` | string | patrón /^\d{1,10}$/ |
| `personType?` | TipoPersonaPSE | uno de ['person', 'company'] |
| `documentType?` | TipoDocumentoPSE | uno de ['CedulaDeCiudadania', 'TarjetaDeIdentidad', 'Pasaporte', 'NIT'] |
| `numeroDocumento?` | string | patrón /^\d{5,15}$/ |
| `fullname?` | string | largo máx 60, patrón /^[a-zA-ZñÑáéíóúÁÉÍÓÚüÜ ]+$/ |
| `email?` | string | largo máx 120, correo |
| `telefono?` | string | patrón /^\d{10}$/ |
| `address?` | string | largo máx 60, texto |

**DevolucionesQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado?` | string | uno de ['pendiente', 'en_proceso', 'reembolsado', 'rechazado', 'todos'] |
| `busqueda?` | string | texto, largo máx 100 |

**DispersarLiquidacionLavaderosDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `lavaderoId` | string | UUID |
| `periodoNomina?` | string | texto, largo máx 100 |
| `referencia` | string | texto, largo máx 150 |

**DispersarNominaConductorDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `periodo` | string | texto, patrón /^\d{4}-(0[1-9]\|1[0-2])$/ |
| `referencia` | string | texto, largo máx 150 |

**EnviarMensajeDto** (`chat/presentation/dto/enviar-mensaje.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `contenido` | string | texto, no vacío, largo máx 1000 |

**EvidenciaAdicionalDto** (`servicios/presentation/dto/evidencia-adicional.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `archivoPath` | string | texto, largo máx 250, patrón /^servicios\/[a-zA-Z0-9_-]+\/(?!.*\.\.)[a-zA-Z0-9_.-]+\.(jpg\|jpeg\|p…, no vacío |
| `tipo` | 'foto' \| 'video' | uno de ['foto', 'video'], no vacío |
| `nota?` | string | texto, largo máx 500 |

**FinalizarLavadoDto** (`servicios/presentation/dto/finalizar-lavado.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `archivoPath` | string | texto, largo máx 250, patrón /^servicios\/[a-zA-Z0-9_-]+\/(?!.*\.\.)[a-zA-Z0-9_.-]+\.(jpg\|jpeg\|p…, no vacío |
| `tipo?` | 'foto' | uno de ['foto'] |
| `nota?` | string | texto, largo máx 500 |

**GestionarDevolucionDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado` | 'en_proceso' \| 'reembolsado' \| 'rechazad | uno de ['en_proceso', 'reembolsado', 'rechazado'] |
| `referenciaTransferencia?` | string | texto, largo máx 100 |
| `comprobanteUrl?` | string | texto, largo máx 500 |
| `motivoRechazo?` | string | texto, largo máx 500 |

**GuardarDatosBancariosLavaderoAdminDto** (`admin-dashboard/presentation/dto/lavaderos-admin.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `titularNombre` | string | texto, no vacío, largo máx 150 |
| `tipoDocumento` | string | texto, no vacío, largo máx 10 |
| `numeroDocumento` | string | texto, no vacío, largo máx 30 |
| `banco` | string | texto, no vacío, largo máx 80 |
| `tipoCuenta` | string | texto, no vacío, largo máx 40 |
| `numeroCuenta` | string | texto, no vacío, largo máx 50 |
| `correoNotificacion?` | string | texto, largo máx 120 |

**IniciarLavadoDto** (`servicios/presentation/dto/iniciar-lavado.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `evidencias` | EvidenciaItemDto[] | anidado, mín elementos 1, máx elementos 8, lista |

**LiquidacionLavaderosQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `desde?` | string | fecha ISO 8601 |
| `hasta?` | string | fecha ISO 8601 |

**ListarSolicitudesDto** (`cuenta/presentation/dto/listar-solicitudes.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado?` | 'en_proceso' \| 'completada' \| 'fallida'  | uno de ['en_proceso', 'completada', 'fallida', 'rechazada'] |
| `tipo?` | 'eliminacion' \| 'revocacion' \| 'reactiva | uno de ['eliminacion', 'revocacion', 'reactivacion'] |
| `diditPendiente?` | 'true' \| 'false' | uno de ['true', 'false'] |

**LoginDto** (`auth/presentation/dto/login.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `email` | string | correo |
| `password` | string | texto, no vacío |

**MarcarAnguloDto** (`reportes-comparativo/presentation/dto/marcar-angulo.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `marca?` | unknown | — |

**NominaConductoresQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `periodo?` | string | texto, patrón /^\d{4}-(0[1-9]\|1[0-2])$/ |

**PaginaQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `page?` | number | entero, mín 1 |
| `limit?` | number | entero, mín 1, máx PAGINA_LIMITE_MAXIMO |

**RadicarDevolucionDto** (`servicios/presentation/dto/radicar-devolucion.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `banco` | BancoColombia | texto, no vacío, uno de BANCOS_COLOMBIA |
| `tipo_cuenta` | 'Ahorros' \| 'Corriente' \| 'Deposito_Bajo | uno de ['Ahorros', 'Corriente', 'Deposito_Bajo_Monto'] |
| `numero_cuenta?` | string | texto, patrón /^\d{5,20}$/ |
| `confirmacion_cuenta?` | string | texto, patrón /^\d{5,20}$/ |
| `motivo_cancelacion?` | string | texto, largo máx 500 |

**RangoQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `desde?` | string | fecha ISO 8601 |
| `hasta?` | string | fecha ISO 8601 |

**RechazarCuentaBancariaDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `motivo` | string | texto, largo máx 500 |

**RefreshDto** (`auth/presentation/dto/refresh.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `refreshToken` | string | texto, no vacío |

**RegisterDto** (`auth/presentation/dto/register.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `email` | string | correo |
| `password` | string | texto, patrón PASSWORD_REGEX |
| `rol` | RolRegistrable | uno de ROLES_REGISTRABLES |
| `aceptaciones` | TipoDocumento[] | uno de TIPOS_DOCUMENTO, lista |

**RegistrarDatosBancariosDto** (`datos-bancarios/presentation/dto/registrar-datos-bancarios.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `titular_nombre` | string | texto, no vacío, largo 3, 150 |
| `tipo_documento` | TipoDocumentoBancario | texto, uno de TIPOS_DOCUMENTO |
| `numero_documento` | string | texto, no vacío |
| `banco` | BancoColombia | texto, uno de BANCOS_COLOMBIA |
| `tipo_cuenta` | TipoCuentaBancaria | texto, uno de TIPOS_CUENTA |
| `numero_cuenta?` | string | texto, patrón /^[0-9]{5,20}$/ |
| `confirmacion_cuenta?` | string | texto |
| `correo_notificacion` | string | correo, largo máx 120 |

**RegistrarUbicacionDto** (`didit/presentation/dto/registrar-ubicacion.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `latitud` | number | número, mín -90, máx 90 |
| `longitud` | number | número, mín -180, máx 180 |
| `servicio_id?` | string | UUID |

**ResolverDesacuerdoDto** (`reportes-comparativo/presentation/dto/resolver-desacuerdo.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `motivo?` | unknown | — |

**ResponderReporteDto** (`reportes-inicial/presentation/dto/responder-reporte.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `aceptar?` | unknown | — |
| `comentario?` | unknown | — |
| `marcas?` | unknown | — |
| `agregados?` | unknown | — |

**ServiciosQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estado?` | string | uno de [...ESTADOS_SERVICIO] |
| `desde?` | string | fecha ISO 8601 |
| `hasta?` | string | fecha ISO 8601 |
| `cliente?` | string | texto, largo máx 100 |
| `conductor?` | string | texto, largo máx 100 |
| `placa?` | string | texto, largo máx 20 |
| `fecha?` | string | fecha ISO 8601 |

**TransicionDto** (`servicios/presentation/dto/transicion.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `estadoEsperado` | EstadoServicio | uno de ESTADOS_SERVICIO |
| `estadoDestino` | EstadoServicio | uno de ESTADOS_SERVICIO |
| `motivo?` | string | largo máx 1000, texto |
| `conductorId?` | string | UUID |

**UpdateProfileDto** (`auth/presentation/dto/update-profile.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `names` | string | texto, no vacío |
| `lastNames` | string | texto, no vacío |
| `documentNumber` | string | texto, no vacío |
| `birthDate?` | string | texto |
| `bloodType?` | string | texto |
| `expeditionDate?` | string | texto |
| `expeditionPlace?` | string | texto |
| `gender?` | string | texto |

**UpdateTelefonoDto** (`auth/presentation/dto/update-telefono.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `telefono` | string | texto, patrón /^(\+?[0-9]{7,15})?$/ |

**VehiculosQueryDto** (`admin-dashboard/presentation/dto/consultas.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `buscar?` | string | texto, largo máx 100 |

**VerifyLicenciaStatusDto** (`didit/presentation/dto/verify-licencia.dto.ts`)

| Campo | Tipo | Reglas |
|---|---|---|
| `session_id` | string | texto, no vacío |

DTO referenciados sin tabla (clase no encontrada por el analizador; ver el archivo): any, VerifyStatusRequestBody, SubirTomaDto, ConfirmarTomaDto, RegistrarExcepcionDto, Record.
