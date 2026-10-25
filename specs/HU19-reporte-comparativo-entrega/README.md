# HU19 · Reporte comparativo y entrega del vehículo

Rama `feature/HU19-reporte-comparativo-entrega` (bloques 19-A y 19-B en **un solo PR**). Proyecto Integrador II, Equipo 5 (empresa aliada Credilondon).

**Estado (2026-10-24): código completo de 19-A y 19-B.** Hechos por Sofía: `test:hu19` 120/120 (T61) y las **seis migraciones ejecutadas**, E incluida (T62). Faltan: las pruebas manuales M-01 a M-06 (T44) y M-07 a M-15 (T63, con la de GPS M-12 obligatoria), `test:hu18` tras la E y enviar los avisos. Después, el punto de control T65 decide el merge. El PR **no está abierto**.

Esta historia absorbe lo que antes era la HU20 de retorno y validación (la HU20 vigente es «Registro de Lavadero Aliado y Catálogo de Servicios»). Todo se nombra «HU19». El alcance termina en `vehiculo_entregado`; el cierre a `servicio_finalizado` es de HU22, tras el pago de HU21.

## Regla de proceso: IA y datos de usuarios reales

La IA de esta historia **se usa en desarrollo y demostración** con el proveedor `VISION_*` actual, sin esperar la respuesta de Kavantic. Se enciende **solo con el `.env`** (`DANOS_IA_ACTIVA`, `COMPARATIVO_IA_ACTIVA`, `VISION_*` y `COMPARATIVO_PROMPT_CALIBRADO`); no hay bloqueo de código por esto.

- Mientras la **respuesta escrita de Kavantic** (retención, entrenamiento, país, contrato) y la **actualización de los textos legales** estén pendientes, la IA se usa **solo con fotos de prueba y cuentas propias**.
- Ambas cosas son condición previa de **uso con datos de usuarios reales**.
- **Alcance por cuenta:** `COMPARATIVO_IA_CLIENTES_PERMITIDOS` (ids de cliente separados por coma) limita la IA a esas cuentas; **vacía o ausente = la IA no se aplica a ningún servicio**. El valor `*` (todos) es el paso explícito que levanta esta regla y **se usa solo tras la respuesta de Kavantic y los textos legales**. La decisión es por servicio, al crear el reporte; si no está permitido, el reporte nace en modo manual. `test:hu19` se corre sin `*`.
- El modo manual y los topes de costo siguen vigentes: la IA puede fallar o estar apagada y el servicio nunca se bloquea.

## Qué hace 19-A (el conductor) y 19-B (el cliente, la entrega y el cobro)

Con la inspección final cerrada y el servicio «en camino de regreso», el conductor abre el **reporte comparativo** (antes y después, ángulo por ángulo): el par de fotos, las diferencias propuestas (por la IA, si está encendida) o registradas a mano, y las acciones confirmar, corregir, descartar, agregar, marcar «sin diferencias» y **confirmar el reporte**. El porcentaje es `(C − N) / C × 100` a un decimal y el cliente solo verá lo que el conductor confirme (19-B). La IA **nunca decide**; sin IA (apagada, fallida, sin cupo o fuera de la lista de cuentas) el reporte nace en **modo manual completo**.

| Qué | Dónde |
|---|---|
| Base (A, B, B2, C) | `supabase/migrations/20261024*` — resultado en [`resultado-migraciones-19A.md`](resultado-migraciones-19A.md) |
| Base 19-B (D, E) | `supabase/migrations/20261026*` — D y E ejecutadas; resultado en [`resultado-migraciones-19B.md`](resultado-migraciones-19B.md) |
| Backend | `backend/src/reportes-comparativo/` (11 rutas bajo `servicios/:id/reporte-comparativo`, barrido cada 30 s) |
| App | `frontend/src/features/reporte-comparativo/`; conductor: `app/reporte-comparativo/[servicioId].tsx`; cliente: `app/(app)/servicios/[id]/reporte-final.tsx` |
| Integración | `npm run test:hu19` — guía en [`guia-integracion.md`](guia-integracion.md) |
| Pruebas manuales | [`pruebas-manuales.md`](pruebas-manuales.md) |
| Calibración de la IA | [`guia-calibracion.md`](guia-calibracion.md) (T18–T22, en paralelo) |
| Cifras de verificación | [`linea-base.md`](linea-base.md) |

### 19-B en breve

- **El cliente** ve el reporte solo desde que el conductor lo confirma (nunca la IA, la confianza ni los borradores), con las dos fotos por ángulo y el enlace al reporte inicial. Responde **una sola vez**: valida (con o sin observaciones) o «No estoy de acuerdo» (comentario obligatorio).
- **Estados:** `generando` → `borrador_ia`/`borrador_manual` → `confirmado_conductor` → `validado_cliente` | `con_desacuerdo` → `resuelto_admin`.
- **El administrador resuelve** un desacuerdo por API, sin pantalla: `POST /servicios/:id/reporte-comparativo/resolver` con `{"motivo": "…"}` (10 a 500 caracteres); el reporte pasa a `resuelto_admin` y se avisa al cliente y al conductor. Para entregar **sin** reporte validado, el administrador usa la transición del servicio con motivo (≥ 10): queda `entregado_por_bypass = true` y **no** habilita el cobro.
- **Candado de entrega, dos capas:** la precondición del backend (409 `MSG_REPORTE_COMPARATIVO_NO_VALIDADO`, falla cerrado) y `ES426` en `cambiar_estado_servicio` (migración E). El botón del conductor también lo refleja.
- **Contrato con HU21:** `hu19_senal_cobro`, `SenalCobroHu19` y `GET …/estado` → `{estado, cobroHabilitado, entregadoPorBypass, validadoAt}`; `cobroHabilitado` exige reporte validado o resuelto **y** vehículo entregado.
- **GPS de regreso:** se comprueba en un teléfono real (M-12); no se cambió código de HU11/HU12.

### Cómo verificar

| Qué | Cómo |
|---|---|
| Backend | `backend/`: `npx vitest run`, `npx tsc --noEmit`, `npx oxlint src/ test/` |
| App | `frontend/`: `npx vitest run`, `npx tsc --noEmit`, `npx expo lint` |
| Integración | Tras `npm run build` + `docker restart lavacarti-backend`: `npm run test:hu19 -- --prueba-en-seco`, `-- --confirmo`, `-- --confirmo --con-eliminacion` (**sin `*`**) — [`guia-integracion.md`](guia-integracion.md) |
| Base | `D-verificar.sql`, `prueba-ejecutable-19b.sql`; tras la E: `E-verificar.sql` y repetir `test:hu19` y `test:hu18` |

## Documentos

[`diagnostico.md`](diagnostico.md) · [`requirements.md`](requirements.md) · [`design.md`](design.md) · [`avisos-equipo.md`](avisos-equipo.md). [`tasks.md`](tasks.md).

## Puntos conocidos (no son defectos)

- **Un administrador puede entregar con motivo (≥ 10) sin reporte validado** (bypass, decisión D8): queda `entregado_por_bypass = true` y **no** habilita el cobro. El backlog (`docs/backlog/product-backlog.md`, HU19) lo recoge así. Falta la confirmación escrita del PO.
- **Autor y hora de la auditoría:** el administrador los ve en cada diferencia (`corregidoPor`, `corregidoAt`, hora del servidor), junto al valor de la IA.
- **Desacuerdos:** llegan al administrador en la alerta «reporte escalado» del panel de HU26; se resuelven por API (`POST …/resolver`).
- **`PATCH …/diferencias/:id` con `comentario: null`** no borra el comentario anterior (igual que omitir el campo); para vaciarlo se envía una cadena vacía.
- **El barrido de 30 s** crea reportes de cualquier servicio que cumpla la condición: un backend local apuntando a la base compartida también lo hace (es idempotente y la IA viene apagada).
- **Botón de entrega del conductor:** con el reporte en `confirmado_conductor` se vuelve a comprobar al recuperar el foco de la pantalla o con «Reintentar»; no se refresca solo.
- **Fechas de las migraciones D y E** (`20261026…`) son posteriores a su ejecución real (2026-10-24): si alguien crea una migración con fecha intermedia, queda fuera de orden. Se mantienen para no renombrar migraciones ya aplicadas.
- **Datos de prueba** de las corridas de integración (reportes, ángulos y diferencias de cuentas desechables) pueden quedar en la base compartida si una corrida se interrumpe: `--limpiar --confirmo` los barre.

## Mejoras futuras (fuera de alcance)

- **PDF descargable del reporte comparativo** (decisión D14). Hoy el reporte, como el inicial de HU15, se consulta en pantalla. Un PDF exigiría un generador nuevo, decidir qué datos incluye (sin confianza ni borradores) y la política de retención del archivo.
- Segunda ronda de ajuste tras un desacuerdo, y panel de HU26 con las métricas de `consultas/01-telemetria.sql` (incluida una pantalla para que el administrador resuelva desacuerdos, hoy solo por API).
- Máscara de placas antes de enviar las fotos a un proveedor externo.
