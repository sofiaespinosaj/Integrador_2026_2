# PR · feat(HU19): reporte comparativo inicial vs. final y entrega del vehículo (19-A + 19-B)

> **Borrador (T64). El PR no está abierto y debe abrirse como BORRADOR (Draft PR).** Rama `feature/HU19-reporte-comparativo-entrega` → `develop`. **Un solo PR** para 19-A y 19-B. Cuando se abra, pegar desde el siguiente título. Se pasa a «listo para revisar» cuando estén hechos T61 (integración), T62 (migración E), T44 y T63 (pruebas manuales, incluida la de GPS M-12) y los avisos enviados. **El push y el merge los decide Sofía (punto de control T65).**

## Resumen

Con la inspección final cerrada y el servicio «en camino de regreso», el conductor abre el **reporte comparativo**: por ángulo, el par de fotos «antes y después» y las diferencias, que propone una IA (si está encendida) o registra el conductor a mano; el conductor las **confirma, corrige, descarta o agrega** y **confirma el reporte**. El porcentaje de coincidencia es `(C − N) / C × 100` a un decimal. **La IA nunca da el veredicto.**

Después, **el cliente** ve solo lo que el conductor confirmó (nunca IA, confianza ni borradores) y responde **una sola vez**: valida (con o sin observaciones) o no está de acuerdo (comentario obligatorio). Un **administrador** resuelve los desacuerdos con un motivo. El botón «Confirmar entrega» queda **bloqueado** hasta que el reporte esté validado o resuelto (dos capas: backend y `ES426` en la base), y HU21 recibe la **señal de cobro**. El alcance termina en `vehiculo_entregado`; el pago (HU21) y el cierre (HU22) son de Natalia y no se implementan.

**La IA está apagada por defecto.** Se enciende solo por `.env` (`COMPARATIVO_IA_ACTIVA`, `VISION_*`, `COMPARATIVO_PROMPT_CALIBRADO`) y por cuenta (`COMPARATIVO_IA_CLIENTES_PERMITIDOS`: vacía = ninguna; `*` solo tras la respuesta escrita de Kavantic y los textos legales). Sin IA el reporte nace en **modo manual completo** y el servicio nunca se bloquea.

## Qué incluye

| Capa | Cambios |
|---|---|
| **Base** | Tablas `reportes_comparativos`, `comparativo_angulos`, `comparativo_diferencias` con triggers de inmutabilidad y SQLSTATE `H1901`–`H1910`; funciones `hu19_*` (`SECURITY DEFINER`, solo `service_role`): creación, auditoría, confirmación, `hu19_responder_reporte`, `hu19_resolver_desacuerdo`, `hu19_senal_cobro`, `hu19_metricas_servicio`; CHECK de `notificaciones.tipo` con 4 tipos nuevos; `anonimizar_cuenta` extendida; bloque `ES426` en `cambiar_estado_servicio`. |
| **Backend** | Módulo `reportes-comparativo` (Clean Architecture): puerto `ComparadorEstadoVehiculo` (adaptador compatible con OpenAI y simulado); **11 rutas** bajo `servicios/:id/reporte-comparativo` (crear, leer, estado, auditar, confirmar, responder, resolver, URL de fotos); vistas por rol (el administrador ve además quién y cuándo auditó cada diferencia); avisos al conductor y al cliente; el desacuerdo del cliente aparece en la alerta «reporte escalado» del panel de HU26; `SenalCobroHu19` exportada para HU21; precondición de entrega `PrecondicionReporteComparativoValidado`; barrido cada 30 s; límites por usuario (lectura 60, escritura 20, fotos 120 por minuto). |
| **App** | Conductor: pantalla `reporte-comparativo/[servicioId]` (ocupación por botón, sin bloquear los demás). Cliente: `servicios/[id]/reporte-final` y banner en el detalle. Botón de entrega del conductor con el reporte como requisito. La bandeja acepta los 4 avisos nuevos. |
| **Pruebas** | Suites unitarias; `npm run test:hu19` (integración, IA apagada, 19-A y 19-B); `prueba-ejecutable.sql` (32 claves) y `prueba-ejecutable-19b.sql` (32 claves). |
| **Documentos** | Specs, avisos, guías de integración y calibración, pruebas manuales M-01 a M-15 (con la de GPS obligatoria) y resultados de migraciones en `specs/HU19-reporte-comparativo-entrega/`. |

## Migraciones y orden

| # | Archivo | Qué hace | Estado | Objeto compartido |
|---|---|---|---|---|
| 1 | `20261024000000_hu19_a_tablas.sql` (A) | Tablas, triggers, RLS sin políticas, permisos. | Ejecutada 2026-10-23 | No |
| 2 | `20261024000100_hu19_b_funciones.sql` (B) | Funciones `hu19_*` de 19-A. | Ejecutada | No |
| 3 | `20261024000110_hu19_b2_porcentaje.sql` (B2) | `hu19_porcentaje`. | Ejecutada | No |
| 4 | `20261024000200_hu19_c_anonimizar.sql` (C) | `anonimizar_cuenta` pone en NULL los comentarios de HU19 (guard md5 `3c000832…` → `fc42536a…`). | Ejecutada | **Sí** (HU33-A, HU15-D, HU19-C) |
| 5 | `20261026000000_hu19_d_validacion_y_cobro.sql` (D) | Validación, resolución, señal de cobro, métricas, CHECK de `notificaciones.tipo`. | **Ejecutada 2026-10-24**; `D-verificar` ok, `prueba-ejecutable-19b` ok | `notificaciones` (aditivo) |
| 6 | `20261026000100_hu19_e_candado_es426.sql` (E) | Bloque `ES426` en `cambiar_estado_servicio` (guard md5 HU18-C `3f92d5c3…` → `71d0e921…`; matriz de 86 filas intacta). | **Ejecutada 2026-10-24 (T62)**; `E-verificar` `todo_ok = true`, md5 `71d0e921…` | **Sí** (`cambiar_estado_servicio`) |
| — | `sql/A2-contingencia-fk-diferibles.sql` (A2) | Contingencia, **no se ejecutó ni hace falta**; por eso vive en `specs/` y no en `supabase/migrations`. | — | — |

Cada una trae `-verificar.sql` y reversa en `specs/HU19-reporte-comparativo-entrega/sql/`. **Nadie ejecuta reversas sin hablar con Sofía.** Antes de la E se repite `consultas/00-previas-solo-lectura.sql` por si otra HU cambió la función.

## Riesgos

1. **Migración C (`anonimizar_cuenta`) y E (`cambiar_estado_servicio`) modifican funciones compartidas.** Mitigación: guard por md5, `-verificar.sql`, reversa lista y, con C aplicada, `test:hu15 --con-eliminacion` 67/67 y `test:hu33` 107/107. Tras la E se repiten `test:hu19` y `test:hu18`.
2. **Orden de despliegue (cumplido):** el backend se desplegó antes de la E; así el candado de la base no actúa sin que el backend traduzca `ES426`.
3. **Archivos de otras historias tocados, con cambios mínimos:** `AppModule`, `.env.example`, `package.json`, `hu15-seguridad.mjs` (+ `.d.mts` y su prueba), `servicios.module.ts` (importa el módulo y suma una **tercera** precondición de transición), `mensajes-transicion.ts`, `supabase-motor-estados.gateway.ts` (traduce `ES426`), `app/_layout.tsx`, tarjeta y panel del conductor, `PantallaDetalleServicioConductor.tsx`, `servicios/[id]/index.tsx`, `reporte-inicial/domain/notificaciones.ts` y, de HU26, `admin-dashboard/infrastructure/supabase-admin-dashboard.repositorio.ts` (la alerta «reporte escalado» suma los desacuerdos del comparativo). **Tres pruebas existentes se ajustaron** (composición exacta de las precondiciones de HU15 y HU18, y `accionesTarjeta.final.test.ts`). Ninguna inspección final (HU18) se edita: solo se importa el puerto `almacen-fotos` y una prueba de código lo vigila (CA-5, CA-25).
4. **IA y datos reales:** hasta la respuesta escrita de Kavantic y los textos legales, la IA se usa solo con fotos de prueba y cuentas propias. La calibración (T18–T22) corre en paralelo y no bloquea el PR.
5. **El administrador resuelve por API** (sin pantalla): documentado en el README; HU26 podría ofrecer la pantalla. El desacuerdo sí le llega: aparece en la alerta «reporte escalado» del panel.
6. **El administrador puede entregar con motivo (bypass) sin reporte validado** (decisión D8, `entregado_por_bypass`): no habilita el cobro. El texto de la HU19 en `docs/backlog/product-backlog.md` se redactó para reflejarlo (la entrega la exige validada o resuelta, con esa salida de emergencia del administrador). **Falta la confirmación escrita del PO**; exigir antes `POST …/resolver` obligaría a cambiar la precondición y la migración E, y además a permitir resolver un reporte sin respuesta.
7. **iOS sin probar:** el Expo Go de iPhone exige SDK 58 y el proyecto está en SDK 57. Android sí se probó.
8. **GPS de regreso:** se comprueba solo en teléfono real (M-12, obligatoria); si falla se abre una corrección mínima con aviso a HU11/HU12.

## Avisos al equipo

Quince avisos en [`avisos-equipo.md`](avisos-equipo.md). **Los envía Sofía; ninguno se ha enviado.** Antes de fusionar: 1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13 y 14 (el 15, prefijo repetido con HU40, ya se resolvió: HU40 renombró su migración a `20261025…`). El aviso 6 incluye el ajuste de `probar-flujo-hu18.mjs`. Los de HU21/HU22 (10 y 11), al terminar.

## Cómo verificar

| Qué | Cómo |
|---|---|
| Backend | En `backend/`: `npx tsc --noEmit`, `npx vitest run`, `npx oxlint src/ test/`. |
| App | En `frontend/`: `npx tsc --noEmit`, `npx vitest run`, `npx expo lint`. |
| Integración | `npm run build` + `docker restart lavacarti-backend`; luego `npm run test:hu19 -- --prueba-en-seco`, `-- --confirmo`, `-- --confirmo --con-eliminacion` (**sin `*`**). Tras la E, repetir y correr `npm run test:hu18`. |
| Base | `D-verificar.sql`, `prueba-ejecutable-19b.sql`, y tras la E `E-verificar.sql`. |
| Manual | [`pruebas-manuales.md`](pruebas-manuales.md): M-01 a M-15; M-12 (GPS) obligatoria; M-03 (IA encendida) espera la calibración. |

## Resultados (2026-10-24, rama al día con `origin/develop` `5b736ef`, que ya trae HU40)

| Suite | Resultado |
|---|---|
| Backend | 226 archivos, **4 967 pruebas**, `tsc` 0, `oxlint src/ test/` 0 errores y 0 advertencias; los scripts de HU19 y HU18 también en 0 |
| App | 147 archivos, **2 365 pruebas**, `tsc` 0, `expo lint` sin avisos |
| `prueba-ejecutable.sql` (19-A) | **32/32** |
| `prueba-ejecutable-19b.sql` (tras D y E) | **ok, 32 claves, 0 omitidas, 0 fallos** (`ES426` incluido) |
| `test:hu19` 19-A (antes de extenderlo) | 32/32 en seco · 55/55 · 61/61 con eliminación; limpieza en 0 |
| `test:hu19` con 19-B | **35/35** en seco · **120/120** con eliminación (también tras la E) |
| Cambios posteriores a esa corrida de `test:hu19` (alerta en el panel, autor y hora de la auditoría, limpieza de lint del script) | Cubiertos por pruebas unitarias; **repetir `npm run test:hu19 -- --confirmo --con-eliminacion` tras `npm run build` y `docker restart lavacarti-backend`** |
| Integración de HU vecinas con A, B, B2 y C | `test:hu13` 62/62 · `test:hu15` 67/67 · `test:hu18` 56/56 · `test:hu33` 107/107 |
| Prueba de punta a punta manual con IA (Sofía) | El cliente acepta el reporte y el conductor puede pasar a entregar el vehículo |
| Pruebas manuales M-01 a M-15 | **Pendientes de Sofía (T44, T63)** |

🤖 Generated with [Claude Code](https://claude.com/claude-code)
