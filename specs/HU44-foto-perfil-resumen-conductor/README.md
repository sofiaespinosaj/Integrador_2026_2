# HU44 — Foto de perfil y resumen del conductor asignado

Rama: `feature/HU44-foto-perfil-resumen-conductor` · Specs: [requirements](requirements.md) · [design](design.md) · [tasks](tasks.md) · [legal-borrador](legal-borrador.md) · [resultado-migraciones](resultado-migraciones.md) · [revision-final](revision-final.md)

## Qué hace

1. **Foto de perfil propia (cliente y conductor):** se toma con la cámara o se elige de la galería, se recorta cuadrada, se redimensiona y se sube sin EXIF. Se puede **cambiar** y **quitar**. Vive en el bucket **privado** `perfiles-fotos` (ruta `<user_id>/<uuid>.jpg`) y se entrega solo por URL firmada de vida corta.
2. **El cliente ve a su conductor:** en el detalle del servicio, la mini-tarjeta del conductor (debajo del mapa) muestra su **foto y nombre completo**; el marcador del conductor en el mapa también lleva su foto; tocar la foto o el nombre abre una **ventana emergente**. Solo mientras el servicio está en un estado con conductor visible (los mismos del rastreo de HU12); después de la entrega, nada.
3. **Resumen de verificación (REAL, apagado por defecto):** «Antecedentes judiciales: 0 · RUNT: Licencia vigente · SIMIT: 0 multas», con el pie «Verificado al aprobar su cuenta» y la fecha de la consulta más reciente. **Sale de `verificaciones_conductor`**: solo se muestra si la **última** consulta de Policía, SIMIT y RUNT está `aprobado` (D-14, adoptada el 2026-11-03). Detrás de un puerto, del interruptor `RESUMEN_REGULATORIO_ACTIVO` y de la condición `verificado`.
4. **Eliminar cuenta (HU33):** borra la foto de perfil (archivo y fila) antes de anonimizar.

## Mapa del código

| Dónde | Qué |
|---|---|
| `supabase/migrations/20261102000000_hu44_a_fotos_perfil.sql` · `…0100_hu44_b_bucket_perfiles.sql` | Tabla `fotos_perfil` (solo `service_role`, `CHECK` que obliga a que la ruta empiece por el `user_id`) y bucket privado. **Ya ejecutadas** y verificadas |
| `backend/src/perfil-foto/` | `domain` (reglas, errores, resumen y `textos-resumen.ts`, el único archivo con los textos), `application` (casos de uso y puertos), `infrastructure` (Supabase, limitadores y resumen real), `presentation` (controladores y filtro) |
| `GET/PUT/DELETE /perfil/foto` | La foto propia. `PUT` = multipart con un solo campo `file` (JPEG ≤ 2 MB, 200–4096 px); 10 operaciones por hora por usuario (subir y quitar comparten el contador) |
| `GET /servicios/:id/conductor` | Solo el rol `cliente` dueño del servicio. Responde nombre completo, `fotoUrl` (120 s) y `resumenRegulatorio` (o `null`) |
| `backend/src/cuenta/` | Paso nuevo `foto_perfil` en `EliminarCuentaUseCase` |
| `frontend/src/features/perfil-foto/` | Avatar del perfil, hoja «Tomar / Elegir / Quitar», hook y API, avatar y ventana del conductor, resumen |
| `frontend/src/features/servicios/presentation/MapaSeguimientoCliente.tsx` | Foto en la mini-tarjeta y en el marcador (cambio mínimo y aditivo) |
| `frontend/src/app/(app)/perfil.tsx` · `frontend/app.json` | `<AvatarPerfil/>` (solo cliente y conductor) · plugin `expo-image-picker` |

## Variable de entorno

`RESUMEN_REGULATORIO_ACTIVO` (en `backend/.env`; documentada **apagada** en `.env.example`). Solo el valor exacto `true` la enciende. **Encenderla exige recrear el contenedor** (`docker compose up -d --force-recreate backend`); reiniciarlo no basta.

## Cómo funciona el resumen real y cómo evolucionarlo (HU27, HU34, HU35)

**Hoy (D-14 adoptada):** `ResumenRegulatorioReal` (`infrastructure/resumen-regulatorio.real.ts`) lee de `verificaciones_conductor` solo `fuente`, `resultado` y `consultado_at` (nunca el `detalle` ni la evidencia). Toma la **última** consulta de `policia`, `simit` y `runt`; si las tres están `aprobado`, devuelve el resumen con `simulado: false` y `verificadoAl` = la más reciente; si falta una fuente, hay `con_hallazgos` o `error_consulta`, devuelve `null` y **no se muestra nada**. Una consulta nueva con hallazgos reemplaza a una aprobada anterior.

**Textos:** viven en `domain/textos-resumen.ts` (único archivo; una prueba de contrato, en backend y frontend, falla si aparecen en cualquier otro). Con las tres fuentes aprobadas, «0 antecedentes» y «0 multas» son ciertos.

**Para evolucionar** (p. ej. exigir también `revisado_at` por la verificación humana de HU34/HU35, o la vigencia de la licencia de `licencias_conduccion`): editar `ResumenRegulatorioReal.obtener` o crear otra clase que implemente `ResumenRegulatorioConductor` y cambiar **una línea** en `perfil-foto.module.ts`. La app no cambia.

**Probar (M-14):** `sql/conductores-con-resumen-real.sql` (solo lectura) lista qué conductores `verificado` mostrarían el resumen. Los conductores de prueba de los scripts `test:hu*` no tienen consultas guardadas, así que **no** lo muestran.

## ✅ Checklist de salida a producción del resumen de verificación

**No se enciende `RESUMEN_REGULATORIO_ACTIVO` en producción hasta cumplir los cuatro:**

- [ ] **1. Texto legal vigente (R-02).** Política 2.1 y aviso 1.3 ya están en `legal/` (foto de perfil); falta `legal:sync`. **No sincronizarlos tal cual:** dicen «opcional … quitarla» para todos y desde RF-15 no es exacto para el conductor (corregir o publicar con HU45; `legal-borrador.md` §8). Para el resumen falta además la **autorización separada** (`legal-borrador.md` §4), que necesita un tipo de documento nuevo (`resumen_verificacion`: migración, backend y casilla en el registro del conductor), y que la política la mencione (§1.2 y §1.5 del borrador). Decidir si la autorización es voluntaria u obligatoria (Q-L1) y, si es voluntaria, que el servidor exija la aceptación del conductor (Q-L3).
- [ ] **2. Interruptor.** `RESUMEN_REGULATORIO_ACTIVO=true` encendido **a propósito**, solo en el entorno decidido y con el contenedor recreado.
- [x] **3. Puerto real o condición estricta.** Hecho: `ResumenRegulatorioReal` con la condición estricta D-14; el rótulo de demostración ya no sale (`simulado: false`).
- [ ] **4. Acuerdo de equipo sobre quién escribe `estado_verificacion = 'verificado'`.** Hoy lo escriben Didit (al aprobar la identidad, antes de licencia, Policía, SIMIT o RUNT), el orquestador de HU34 (solo si las tres fuentes salen aprobadas) y el panel de administrador (sin consultar nada). Mientras eso no se defina, «verificado» no garantiza las tres consultas (R-01).

## Foto obligatoria del conductor (RF-15) — apagada por defecto

Cambio del 2026-11-04 por la auditoría de Melody. Dos partes:

- **A (vale desde ya, sin interruptor):** el conductor **no puede quitar** su foto (`DELETE /perfil/foto` → `403 CONDUCTOR_NO_PUEDE_QUITAR`; la app no le muestra «Quitar foto»). Solo puede **cambiarla**, y el cambio nunca lo deja sin foto: se sube la nueva, se cambia la fila y solo entonces se borra la anterior.
- **B (detrás de `FOTO_CONDUCTOR_OBLIGATORIA`, solo el valor exacto `true`; recrear el contenedor para cambiarla):** un conductor sin foto no puede ponerse «disponible» (`403 FOTO_CONDUCTOR_REQUERIDA`) ni recibe **ofertas nuevas** del cron de asignación. No afecta servicios ya asignados o en curso ni cambia la disponibilidad de nadie. Falla cerrado si no puede comprobar la foto.

Código: `perfil-foto/application/foto-obligatoria-conductor.ts` (la regla, en un solo lugar); los puntos de contacto con otras HU son una línea en `didit-licencia.service.ts` (`actualizarDisponibilidad`, rama «en línea») y el filtro `soloConFoto` / `conductoresAptos` en `asignacion.cron.ts`.

**Retirar una foto indebida (RF-16):** `npm run soporte:foto-hu44 -- --usuario <uuid> --motivo "<texto>"` simula; con `--confirmo` borra. No es una pantalla de administrador.

### ✅ Checklist antes de encender `FOTO_CONDUCTOR_OBLIGATORIA`

- [ ] **1. Conteo.** Correr `sql/conductores-sin-foto.sql` (consulta 1: conteos; consulta 2: ids) y decidir con ese número. Quienes no tengan foto no podrán ponerse en línea ni recibir ofertas nuevas.
- [ ] **2. Aviso a los conductores** para que suban su foto **antes** de encender (la app ya se lo permite).
- [ ] **3. Texto legal (HU45, `legal-borrador.md` §8):** Política de datos, Aviso de privacidad y Términos del Conductor dicen que la foto es requisito para el conductor.
- [ ] **4. Encendido a propósito:** `FOTO_CONDUCTOR_OBLIGATORIA=true` solo en el entorno decidido y con `docker compose up -d --force-recreate backend`.

## Cómo probar

| Qué | Comando (desde `backend/` salvo indicación) | Quién |
|---|---|---|
| Unitarias backend / frontend | `npx vitest run` (backend) · `npx vitest run` (en `frontend/`) | cualquiera, una suite a la vez |
| Integración de la foto y del conductor asignado | `HU44_API_URL=http://localhost:3100 npm run test:hu44 -- --confirmo` | Sofía (escribe en la base compartida con cuentas desechables y limpia) |
| RLS de `fotos_perfil` y del bucket | `npm run test:rls:hu44 -- --confirmo` | Sofía |
| Eliminación de cuenta con foto | `npm run test:hu33` | Sofía |
| Cuántos conductores quedarían excluidos (RF-15) | `sql/conductores-sin-foto.sql` (solo lectura, dos consultas por separado) | Sofía |
| Retirar una foto indebida (RF-16) | `npm run soporte:foto-hu44 -- --usuario <uuid> --motivo "<texto>"` (simula; `--confirmo` borra) | quien tenga la llave de servicio |
| Pruebas en dispositivo | `tasks.md` → «Dispositivo real» (M-01 a M-20) | Sofía |

## Decisiones clave (resumen)

Tabla `fotos_perfil` en vez de columnas (D-1: la RLS de `clientes`/`conductores` deja actualizar al dueño); no se usa `foto_perfil_url` (D-2: son enlaces `http` de Didit); bucket propio (D-3); subida por el backend con `analizarJpeg` de HU13 (D-5, D-7); limitador por usuario en memoria (D-8); foto del conductor en la mini-tarjeta y el marcador, sin tarjeta aparte (D-10 revisada); interruptor apagado por defecto (D-13); condición estricta (D-14) **adoptada** con la implementación real.
