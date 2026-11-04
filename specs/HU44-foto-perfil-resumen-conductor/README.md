# HU44 — Foto de perfil y resumen del conductor asignado

Rama: `feature/HU44-foto-perfil-resumen-conductor` · Specs: [requirements](requirements.md) · [design](design.md) · [tasks](tasks.md) · [legal-borrador](legal-borrador.md) · [resultado-migraciones](resultado-migraciones.md) · [revision-final](revision-final.md)

## Qué hace

1. **Foto de perfil propia (cliente y conductor):** se toma con la cámara o se elige de la galería, se recorta cuadrada, se redimensiona y se sube sin EXIF. Se puede **cambiar** y **quitar**. Vive en el bucket **privado** `perfiles-fotos` (ruta `<user_id>/<uuid>.jpg`) y se entrega solo por URL firmada de vida corta.
2. **El cliente ve a su conductor:** en el detalle del servicio, la mini-tarjeta del conductor (debajo del mapa) muestra su **foto y nombre completo**; el marcador del conductor en el mapa también lleva su foto; tocar la foto o el nombre abre una **ventana emergente**. Solo mientras el servicio está en un estado con conductor visible (los mismos del rastreo de HU12); después de la entrega, nada.
3. **Resumen de verificación (simulado, apagado por defecto):** «Antecedentes judiciales: 0 · RUNT: Licencia vigente · SIMIT: 0 multas», con el pie «Verificado al aprobar su cuenta» y el rótulo «Información de demostración». Detrás de un puerto, un interruptor de entorno y la condición `verificado`.
4. **Eliminar cuenta (HU33):** borra la foto de perfil (archivo y fila) antes de anonimizar.

## Mapa del código

| Dónde | Qué |
|---|---|
| `supabase/migrations/20261102000000_hu44_a_fotos_perfil.sql` · `…0100_hu44_b_bucket_perfiles.sql` | Tabla `fotos_perfil` (solo `service_role`, `CHECK` que obliga a que la ruta empiece por el `user_id`) y bucket privado. **Ya ejecutadas** y verificadas |
| `backend/src/perfil-foto/` | `domain` (reglas, errores, resumen), `application` (casos de uso y puertos), `infrastructure` (Supabase, limitador, simulado), `presentation` (controladores y filtro) |
| `GET/PUT/DELETE /perfil/foto` | La foto propia. `PUT` = multipart con un solo campo `file` (JPEG ≤ 2 MB, 200–4096 px); 10 operaciones por hora por usuario (subir y quitar comparten el contador) |
| `GET /servicios/:id/conductor` | Solo el rol `cliente` dueño del servicio. Responde nombre completo, `fotoUrl` (120 s) y `resumenRegulatorio` (o `null`) |
| `backend/src/cuenta/` | Paso nuevo `foto_perfil` en `EliminarCuentaUseCase` |
| `frontend/src/features/perfil-foto/` | Avatar del perfil, hoja «Tomar / Elegir / Quitar», hook y API, avatar y ventana del conductor, resumen |
| `frontend/src/features/servicios/presentation/MapaSeguimientoCliente.tsx` | Foto en la mini-tarjeta y en el marcador (cambio mínimo y aditivo) |
| `frontend/src/app/(app)/perfil.tsx` · `frontend/app.json` | `<AvatarPerfil/>` (solo cliente y conductor) · plugin `expo-image-picker` |

## Variable de entorno

`RESUMEN_REGULATORIO_ACTIVO` (en `backend/.env`; documentada **apagada** en `.env.example`). Solo el valor exacto `true` la enciende. **Encenderla exige recrear el contenedor** (`docker compose up -d --force-recreate backend`); reiniciarlo no basta.

## Puntos de extensión: pasar el resumen a datos reales (HU27, HU34, HU35)

Los textos del resumen viven en **un solo archivo**: `backend/src/perfil-foto/infrastructure/resumen-regulatorio.SIMULADO.ts`. Una prueba de contrato (backend y frontend) falla si aparecen en cualquier otro. Para pasar a datos reales:

1. Crear una clase que implemente `ResumenRegulatorioConductor` (`obtener(conductor): Promise<ResumenRegulatorio>`), p. ej. leyendo `verificaciones_conductor` (`fuente` ∈ `policia | runt | simit`, `resultado` ∈ `aprobado | con_hallazgos | error_consulta`, `consultado_at`) y la licencia. Recibe `conductorId` y `userId`.
2. En `perfil-foto.module.ts` cambiar **una línea**: `{ provide: ResumenRegulatorioConductor, useClass: <la nueva> }`.
3. Devolver `simulado: false` y, si existe, `verificadoAl` (ISO 8601): la app quita el rótulo de demostración y añade la fecha al pie. **La app no cambia.**
4. Condición estricta (alternativa D-14, ver `design.md` §2.1): exigir que la última consulta de cada fuente esté `aprobado` y usar el máximo `consultado_at` como `verificadoAl`. Costo: ≈ 0,5–1 día; los conductores de prueba de los scripts `test:hu*` no tienen filas en `verificaciones_conductor`.

## ✅ Checklist de salida a producción del resumen de verificación

**No se enciende `RESUMEN_REGULATORIO_ACTIVO` en producción hasta cumplir los cuatro:**

- [ ] **1. Texto legal vigente (R-02).** Política (v3.0 propuesta), aviso de privacidad y la **autorización separada del resumen** (`legal-borrador.md`) publicados con `legal:sync` y aceptados. Decidir si la autorización es voluntaria u obligatoria (Q-L1) y, si es voluntaria, que el servidor exija la aceptación del conductor (Q-L3).
- [ ] **2. Interruptor.** `RESUMEN_REGULATORIO_ACTIVO=true` encendido **a propósito**, solo en el entorno decidido y con el contenedor recreado.
- [ ] **3. Puerto real o condición estricta.** Implementación real de `ResumenRegulatorioConductor` (o D-14 adoptada) y **retirado el rótulo de demostración** (`simulado: false`).
- [ ] **4. Acuerdo de equipo sobre quién escribe `estado_verificacion = 'verificado'`.** Hoy lo escriben Didit (al aprobar la identidad, antes de licencia, Policía, SIMIT o RUNT), el orquestador de HU34 (solo si las tres fuentes salen aprobadas) y el panel de administrador (sin consultar nada). Mientras eso no se defina, «verificado» no garantiza las tres consultas (R-01).

## Cómo probar

| Qué | Comando (desde `backend/` salvo indicación) | Quién |
|---|---|---|
| Unitarias backend / frontend | `npx vitest run` (backend) · `npx vitest run` (en `frontend/`) | cualquiera, una suite a la vez |
| Integración de la foto y del conductor asignado | `HU44_API_URL=http://localhost:3100 npm run test:hu44 -- --confirmo` | Sofía (escribe en la base compartida con cuentas desechables y limpia) |
| RLS de `fotos_perfil` y del bucket | `npm run test:rls:hu44 -- --confirmo` | Sofía |
| Eliminación de cuenta con foto | `npm run test:hu33` | Sofía |
| Pruebas en dispositivo | `tasks.md` → «Dispositivo real» (M-01 a M-20) | Sofía |

## Decisiones clave (resumen)

Tabla `fotos_perfil` en vez de columnas (D-1: la RLS de `clientes`/`conductores` deja actualizar al dueño); no se usa `foto_perfil_url` (D-2: son enlaces `http` de Didit); bucket propio (D-3); subida por el backend con `analizarJpeg` de HU13 (D-5, D-7); limitador por usuario en memoria (D-8); foto del conductor en la mini-tarjeta y el marcador, sin tarjeta aparte (D-10 revisada); interruptor apagado por defecto (D-13); condición estricta documentada y **no** adoptada (D-14).
