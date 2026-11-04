# HU44 — Revisión final, avisos al equipo y descripción del PR

## Estado frente a la spec

| Requisito | Estado |
|---|---|
| RF-01, RF-02, RF-13 foto propia (ver, cambiar, quitar) | ✅ código · probado en dispositivo por Sofía (cambiar, quitar, tomar) |
| RF-03, RF-04 almacenamiento privado, validación y límites | ✅ código y pruebas unitarias · `test:hu44` y `test:rls:hu44` (los corre Sofía) |
| RF-05, RF-06, RF-07 conductor asignado visible para el cliente | ✅ código · probado en dispositivo por Sofía (la foto se ve y desaparece tras «vehículo entregado») |
| RF-08, RF-09, RF-14 resumen detrás de puerto e interruptor | ✅ código y pruebas · **implementación REAL (D-14) desde `verificaciones_conductor`**, la simulada queda sin cablear · falta M-14 con el interruptor encendido y un conductor con las tres consultas aprobadas (Sofía) |
| RF-10 eliminación de cuenta | ✅ código · falta `test:hu33` (Sofía) y M-18 |
| RF-11 textos legales | 🟡 **aplicados en `legal/`** (política 2.1 y aviso 1.3, sobre foto de perfil); **falta `legal:sync` y avisar a Santiago (T-28)**. La autorización separada del resumen y su referencia quedan en `legal-borrador.md` hasta aprobar un tipo de documento nuevo |
| RF-12 (administrador) | Eliminado por decisión de Sofía |

## Mediciones finales frente a la línea base

| Medición | Línea base | Final | |
|---|---|---|---|
| Backend `tsc --noEmit` | 0 errores | 0 errores | = |
| Backend `vitest run` | 253 archivos · 5180 pruebas | 266 archivos · **5439** pruebas | ✅ |
| Backend `oxlint src/ test/` | 0 / 0 | 0 / 0 | = |
| Frontend `tsc --noEmit` | 0 errores | 0 errores | = |
| Frontend `vitest run` | 164 archivos · 2500 pruebas | 171 archivos · **2651** pruebas | ✅ |
| Frontend `expo lint` | exit 0, sin avisos | exit 0, sin avisos | = |
| Frontend `expo export --platform android` | exit 0 | exit 0 | = |

## Archivos compartidos tocados (avisos A-1 a A-10, los envía Sofía)

| Archivo | Cambio | Avisar a |
|---|---|---|
| `frontend/src/features/servicios/presentation/MapaSeguimientoCliente.tsx` | Foto en la mini-tarjeta (el ícono se reemplaza por `AvatarConductor`; foto + nombre abren la ventana) y en el marcador del mapa (`conductorFotoUrl` en el payload; `<img>` con el DOM, solo `https`). Cambio aditivo | **HU12** (seguimiento), HU36 |
| `frontend/src/app/(app)/perfil.tsx` | +1 import, +1 componente bajo el encabezado (solo cliente y conductor) | HU40, HU39 y quien edite el perfil |
| `frontend/app.json` | Plugin `expo-image-picker`; el texto de permiso de cámara de `expo-camera` ahora dice lo mismo (documentos y foto de perfil) | Quien genere builds (cambio nativo) |
| `backend/src/app.module.ts` | Importa `PerfilFotoModule` | Todos |
| `backend/src/cuenta/**` | Paso nuevo `foto_perfil` en `EliminarCuentaUseCase`; `CuentaModule` importa `PerfilFotoModule` | **HU33** |
| `backend/scripts/probar-flujo-hu33.mjs` | Cuenta con foto de perfil y «limpieza en 0» de `fotos_perfil` y `perfiles-fotos` | HU33 |
| `backend/.env.example` | `RESUMEN_REGULATORIO_ACTIVO=false` | Quien despliegue |
| `backend/package.json` | Scripts `test:hu44` y `test:rls:hu44` | Todos |
| Base | Tabla `fotos_perfil` y bucket `perfiles-fotos` (migraciones `20261102000000` y `…0100`, ya ejecutadas) | Todos |
| `legal/politica-tratamiento-datos.md` (2.0 → 2.1), `legal/aviso-privacidad.md` (1.2 → 1.3), `legal/README.md`, `backend/scripts/legal-sync.spec.ts` (versiones esperadas) | Foto de perfil en la política y el aviso. **Subir la versión obliga a aceptar de nuevo** a todos los usuarios al correr `legal:sync` | **HU32**, Santiago |
| **No se tocaron** | `servicios/[id]/index.tsx`, `tema`, `anonimizar_cuenta` | |

## Avisos adicionales

- **A-5 (HU27, HU34, HU35):** el resumen **lee `verificaciones_conductor`** (solo `fuente`, `resultado`, `consultado_at`) y exige las tres fuentes aprobadas en su última consulta; no cambien esos valores de `fuente`/`resultado` sin avisar. R-01 queda cubierto por esta condición: aunque Didit o el panel pongan `verificado` sin consultas, el resumen no sale.
- **A-6 URGENTE (HU34 + Sofía):** rotar las credenciales de Twilio, anti-captcha y `RUNT_SERVICE_API_KEY` expuestas en `specs/HU34-antecedentes-policia/design.md` y en el historial (incluida `origin/main`). Detalle en `design.md` R-07.
- **Hallazgos fuera de HU44 (para el equipo):**
  - `estado_verificacion` es un **enum** con solo `pendiente`, `verificado` y `rechazado`: el DTO del panel acepta `aprobado` y el repositorio escribe `suspendido`, que fallarían en la base.
  - La política `cliente_ve_su_conductor` permite a un cliente leer por PostgREST **toda la fila** de su conductor (incluidos cédula y enlaces de Didit si las columnas son legibles): revisar.
  - HU39 envía recordatorios mientras la política de datos dice «no enviamos comunicaciones comerciales (… recordatorios de lavado)»; HU21 cobra con Megapagos y los textos legales nombran Mercado Pago (ver `legal-borrador.md` §6).
- **A-7 (Santiago):** `legal-borrador.md` con los cambios «texto actual → texto nuevo», el documento nuevo de autorización del resumen y las preguntas Q-L1 a Q-L7.

## Riesgos que siguen abiertos

R-01 y R-02 (altas) quedan **mitigadas** por el interruptor apagado y el checklist del README, no resueltas. R-07 (credenciales) es urgente y es de Sofía. R-10 (Expo Go en iPhone) por verificar por Sofía. R-13 (recorte en Android 13+) resuelto con el recorte de respaldo; M-03 lo comprueba en dispositivo.

## Descripción propuesta del PR (contra `develop`; la abre Sofía)

**Título:** `feat(HU44): foto de perfil y conductor asignado visible para el cliente`

**Resumen**
- Foto de perfil opcional para cliente y conductor (cámara o galería, recorte cuadrado, sin EXIF), con «Cambiar» y «Quitar», en un bucket privado con URL firmada.
- El cliente ve la foto y el nombre completo de su conductor asignado en la mini-tarjeta, en el marcador del mapa y en una ventana emergente; solo mientras el servicio está en curso.
- Resumen de verificación del conductor **real**: sale de `verificaciones_conductor` y solo se muestra si la última consulta de Policía, SIMIT y RUNT está aprobada; detrás de `RESUMEN_REGULATORIO_ACTIVO` (apagado por defecto).
- La eliminación de cuenta (HU33) borra la foto.

**Base de datos:** migraciones `20261102000000_hu44_a_fotos_perfil.sql` y `20261102000100_hu44_b_bucket_perfiles.sql` (ya ejecutadas; reversas y verificaciones en `specs/HU44…/sql/`).

**Pruebas:** backend 5439, frontend 2651, `tsc`, lint y export en verde; `test:hu44`, `test:rls:hu44` y `test:hu33` ejecutadas por Sofía (pegar resultados); pruebas en dispositivo M-01 a M-20.

**Antes de encender el resumen en producción:** checklist de salida del README (texto legal, interruptor, puerto real, acuerdo sobre quién escribe `verificado`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

## Correcciones tras la auditoría previa al PR (2026-11-03)

| Hallazgo | Corrección |
|---|---|
| Código sin uso: `ResumenRegulatorioSimulado` | Eliminado, con sus pruebas. Una prueba de contrato exige que no vuelva a existir. El rótulo «Información de demostración» sigue en la app solo como contrato del servidor (`simulado: true`) |
| Lecturas sin límite de ritmo | `GET /perfil/foto` y `GET /servicios/:id/conductor` tienen un cupo por usuario de 60 por minuto, en memoria (`LimitadorLecturasEnMemoria`), con 429 `DEMASIADAS_CONSULTAS` y `Retry-After`. Sin cubo nuevo de `@nestjs/throttler`: no hay nada que añadir al `@SkipThrottle` de `DELETE /cuenta` |
| Lista de estados duplicada | `ESTADOS_RASTREO_PERMITIDO` se movió a `servicios/domain/estados-rastreo.ts` (HU12) y la usan el seguimiento y `perfil-foto`: una sola lista |
| Cupo de cambios consumido por archivos inválidos | El cupo se comprueba **después** de validar el archivo: los intentos rechazados no cuentan (RF-04.4) |
| Caché del encabezado | `useMiFotoEncabezado` ya no deja de cachear tras una imagen fallida |
| **No corregidos a propósito** | La ruta guardada incluye el `user_id` de Auth (D-4; cambiarla exige otra migración); las pruebas de comportamiento de los hooks (el proyecto no tiene infraestructura de render) |

## Adenda (2026-11-03, a pedido de Sofía): foto de perfil en el encabezado de Inicio

Al lado de la campana del encabezado de Inicio, **tanto del cliente como del conductor**, se muestra la foto de perfil de la persona si la tiene; si no, las iniciales (o el ícono de persona) de siempre. Tocar el avatar sigue llevando a «Mi perfil».

- **Archivos compartidos tocados:** `features/home/presentation/EncabezadoHome.tsx` (HU36) y `features/conductor/presentation/EncabezadoConductor.tsx` (cambio aditivo: el avatar de iniciales pasa a `AvatarEncabezado`; se quita el estilo `avatar` que quedó sin uso). Avisar a los dueños de HU36 y del panel del conductor.
- **Nuevo:** `AvatarEncabezado`, `useMiFotoEncabezado` y `fotoPerfilAviso` en `features/perfil-foto/`.
- **Cómo se mantiene al día:** se pide al abrir Inicio y al volver a él, pero no en cada visita (la URL firmada vive 5 minutos: solo se renueva si cambió la foto —el perfil avisa al subirla o quitarla— o si tiene más de 4 minutos). Si la imagen falla, se pide una URL nueva una vez y, si vuelve a fallar, se ven las iniciales.
- **Prueba en dispositivo (M-21):** con foto, se ve junto a la campana en Inicio de cliente y de conductor; cambiarla o quitarla en el perfil se refleja al volver a Inicio; sin foto, se ven las iniciales.

## Adenda (2026-11-04, auditoría de Melody): foto obligatoria del conductor (RF-15) y soporte (RF-16)

La auditoría pidió que la foto sea obligatoria para el conductor. Decisiones de Sofía: **A** (el conductor no puede quitar su foto) vale desde ya; **B** (exigirla para ponerse «disponible» y recibir ofertas nuevas) va detrás de `FOTO_CONDUCTOR_OBLIGATORIA`, **apagada**, hasta que salga el texto legal (HU45, parte C en `legal-borrador.md` §8). Se agregaron: cambio de foto que nunca deja al conductor sin foto, vía de soporte para retirar fotos indebidas y un filtro del cron que no afecta servicios en curso.

- **Nuevo (módulo `perfil-foto`):** `FotoObligatoriaConductor` (la regla, en un solo lugar), `ConsultaFotosConductores` + adaptador Supabase, `ConfiguracionFotoConductorEntorno`; error `CONDUCTOR_NO_PUEDE_QUITAR` (403) en «Quitar foto».
- **Archivos compartidos tocados (A-11, A-12, A-13):** `didit/application/didit-licencia.service.ts` (una llamada en la rama «en línea» y un parámetro opcional) y `didit.module.ts`; `servicios/infrastructure/asignacion.cron.ts` (filtro `soloConFoto`, parámetro opcional) y `servicios.module.ts`; `.env.example`; `package.json` (script `soporte:foto-hu44`); frontend: `AvatarPerfil.tsx` (prop `permiteQuitar`) y una prop en `perfil.tsx`.
- **No se tocó:** `legal/` ni `legal:sync`. **Aviso:** la Política 2.1 y el Aviso 1.3 ya redactados dicen que la foto es opcional y quitable para todos; no son exactos para el conductor. No sincronizarlos tal cual.
- **Garantías (con pruebas):** apagada no cambia nada ni consulta; encendida, falla cerrado; pausar nunca exige foto; el cron no escribe ni toca servicios en curso; cambiar la foto no deja nunca al conductor sin foto (se sube, se cambia la fila y luego se borra la anterior); `DELETE /perfil/foto` del conductor → 403 sin gastar cupo; la eliminación de cuenta sigue borrando la foto del conductor.
- **Antes de encender B:** `sql/conductores-sin-foto.sql` (conteo de excluidos), aviso a conductores, texto legal. Pruebas en dispositivo M-22, M-23, M-24.
- **Verificación (2026-11-04):** backend `tsc` 0 errores, `vitest` 5511/269 archivos, `oxlint` limpio; frontend `tsc` 0, `vitest` 2666/172, `expo lint` limpio. Los scripts de integración (`test:hu44`, `test:rls:hu44`, `test:hu33`) **no se volvieron a correr** tras este cambio: los corre Sofía.
- **Límites declarados:** el servidor no verifica que la foto sea un rostro ni del conductor; una oferta ya enviada antes de encender la regla (dura 120 s) aún puede aceptarse; el registro del retiro por soporte queda en la consola, no en una tabla de auditoría.
