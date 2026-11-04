# HU44 — Revisión final, avisos al equipo y descripción del PR

## Estado frente a la spec

| Requisito | Estado |
|---|---|
| RF-01, RF-02, RF-13 foto propia (ver, cambiar, quitar) | ✅ código · probado en dispositivo por Sofía (cambiar, quitar, tomar) |
| RF-03, RF-04 almacenamiento privado, validación y límites | ✅ código y pruebas unitarias · `test:hu44` y `test:rls:hu44` (los corre Sofía) |
| RF-05, RF-06, RF-07 conductor asignado visible para el cliente | ✅ código · probado en dispositivo por Sofía (la foto se ve y desaparece tras «vehículo entregado») |
| RF-08, RF-09, RF-14 resumen simulado detrás de puerto e interruptor | ✅ código y pruebas · falta M-14 con el interruptor encendido (Sofía) |
| RF-10 eliminación de cuenta | ✅ código · falta `test:hu33` (Sofía) y M-18 |
| RF-11 textos legales | 🟡 borrador en `legal-borrador.md`; **no se tocó `legal/`**; T-28 es de Sofía y Santiago |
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
| **No se tocaron** | `servicios/[id]/index.tsx`, `tema`, `EncabezadoHome`, `anonimizar_cuenta`, `supabase-servicios.repositorio.ts`, `legal/` | |

## Avisos adicionales

- **A-5 (HU27, HU34, HU35):** el resumen está detrás del puerto `ResumenRegulatorioConductor`; ver «Puntos de extensión» del README. Hoy `verificado` lo escriben Didit, el orquestador y el panel de administrador sin consultas (R-01).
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
- Resumen de verificación del conductor **simulado**, detrás de un puerto y de `RESUMEN_REGULATORIO_ACTIVO` (apagado por defecto), con rótulo «Información de demostración».
- La eliminación de cuenta (HU33) borra la foto.

**Base de datos:** migraciones `20261102000000_hu44_a_fotos_perfil.sql` y `20261102000100_hu44_b_bucket_perfiles.sql` (ya ejecutadas; reversas y verificaciones en `specs/HU44…/sql/`).

**Pruebas:** backend 5439, frontend 2651, `tsc`, lint y export en verde; `test:hu44`, `test:rls:hu44` y `test:hu33` ejecutadas por Sofía (pegar resultados); pruebas en dispositivo M-01 a M-20.

**Antes de encender el resumen en producción:** checklist de salida del README (texto legal, interruptor, puerto real, acuerdo sobre quién escribe `verificado`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
