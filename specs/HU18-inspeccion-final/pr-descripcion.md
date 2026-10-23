# PR · feat(HU18): captura guiada de la inspección final del vehículo

> **Borrador (T44). El PR no está abierto y debe abrirse como BORRADOR (Draft PR).** Rama `feature/HU18-fotos-finales` → `develop`. Cuando se abra, pegar desde el siguiente título. Actualizar las cifras tras la revisión final (T45). Se pasa a «listo para revisar» cuando estén T40 (pruebas manuales) y los avisos.

## Resumen

Al regresar con el vehículo, el conductor fotografía de nuevo cada ángulo, guiado por la foto inicial del mismo ángulo. Esas fotos quedan en una **inspección final** inmutable que la HU19 usará para comparar. Si un ángulo no se puede fotografiar, el conductor registra una **excepción** con un motivo de una lista cerrada (tope provisional de 3). Sin la final cerrada, el conductor **no puede marcar `vehiculo_entregado`** (candado en el backend y en la base); la administración conserva la salida con motivo (≥ 10 caracteres).

**Este PR también lleva una corrección de HU33** (`fix(HU33)`, commit `64beb8b`, migración `20261021000150_hu33_c_quitar_fk_lavaderos.sql`): quita la FK `lavaderos.usuario_id → auth.users`, que impedía eliminar **cualquier** cuenta y bloqueaba la comprobación de D21. Va aquí porque la HU18 la necesitaba para su prueba de eliminación; autorizada por la dueña de HU33 y avisada (aviso 8). Si se prefiere, puede revisarse y fusionarse aparte.

**Qué no hace:** sin IA, sin kilometraje, sin geovalla, sin cola sin conexión, sin pantalla para el bypass del administrador. El plazo de retención de las fotos queda pendiente (legal). Detalle en [README.md](README.md).

## Qué incluye

| Capa | Cambios |
|---|---|
| **Base** | Tabla `inspeccion_excepciones`; funciones `hu18_registrar_excepcion`, `hu18_retirar_excepcion`, `hu18_cerrar_inspeccion_final`, `hu18_comparativo_final`; triggers propios, entre ellos `hu18_inspeccion_final_antes_update` (D21); bloque `ES425` en `cambiar_estado_servicio`. |
| **Backend** | 10 rutas nuevas bajo `servicios/:id/inspeccion-final`; la inspección inicial de HU13 se parametriza por tipo con valores por defecto idénticos; `PrecondicionInspeccionFinalCerrada` en `servicios` (gancho que dejó HU09). |
| **App** | Pantalla `inspeccion-final/[servicioId]` (lista, captura con guía ampliable, revisión, excepción, cierre); tarjeta del conductor; botón «Confirmar Entrega del Vehículo» que **falla cerrado**. |
| **Corrección de HU33** | Migración `20261021000150_hu33_c_quitar_fk_lavaderos.sql` (y su verificación y reversa en `specs/HU33-eliminacion-cuenta/sql/`). |
| **Otros** | Aviso del cliente en `lavado_terminado`: «Revisa la evidencia del lavado» (HU17); `npm run test:hu18` (integración); specs, avisos y guías en `specs/HU18-inspeccion-final/`. |

## Migraciones y orden

Ya **ejecutadas por Sofía en la base compartida**. Orden de los archivos en `supabase/migrations/`:

| # | Archivo | Qué hace | Ejecutada |
|---|---|---|---|
| 1 | `20261021000000_hu18_a_excepciones.sql` (A) | Tabla de excepciones, triggers, RLS y permisos. Objetos nuevos. | Antes de B (fecha sin registrar en el repo) |
| 2 | `20261021000100_hu18_b_funciones.sql` (B) | Funciones `hu18_*`. Objetos nuevos. | 2026-10-21 |
| 3 | `20261021000150_hu33_c_quitar_fk_lavaderos.sql` (HU33) | Quita la FK `lavaderos.usuario_id → auth.users` que impedía eliminar cualquier cuenta. | 2026-10-21 |
| 4 | `20261021000200_hu18_c_candado_es425.sql` (C) | Bloque `ES425` en `cambiar_estado_servicio` (objeto **compartido** de HU09/HU15). Guardia por md5. | 2026-10-22 |

Cada una trae su `-verificar.sql` y su reversa (`specs/HU18-inspeccion-final/sql/`; la de HU33 en `specs/HU33-eliminacion-cuenta/sql/reversas/`). **Nadie debe ejecutar reversas sin hablar con Sofía.**

## Riesgos

1. **Migración C modifica `cambiar_estado_servicio`** (HU09, con el bloque `ES424` de HU15). Mitigación: un solo bloque nuevo tras `ES424`, el resto del cuerpo literal, guardia por md5, matriz de 86 filas con el mismo hash (`b4ec1fd26c3f510886b1175a90ef7af2`), `E40`–`E47` en verde y reversa lista. Quien llame al motor desde HU08/HU22 no nota cambios; el **conductor** sí queda frenado si entrega sin final cerrada.
2. **Trigger D21 sobre `inspecciones`** (compartida con HU13/HU15/HU33): una final cerrada no admite cambios, salvo poner en NULL `correcciones_cliente` y/u `observaciones_conductor` (lo que hace `anonimizar_cuenta`). Verificado con la función real (`E60`–`E63`) y con la eliminación de cuenta de la integración.
3. **FK de HU33 (`lavaderos.usuario_id`):** hallazgo encontrado al probar D21; la FK bloqueaba la eliminación de **cualquier** cuenta. Corregida con autorización de la dueña de HU33. Consecuencia: si se elimina a quien figura ahí, el lavadero se conserva con ese uuid ya sin dueño. `test:hu33` sigue en 107/107.
4. **Archivos de otras HU tocados, con cambios mínimos y pruebas existentes sin editar** (salvo una expresión de un spec de HU15 que comprobaba una lista de dependencias): HU09 (`servicios.module.ts`, `supabase-motor-estados.gateway.ts`, `mensajes-transicion.ts`), HU13 (`reglas-captura.ts`, `acceso.ts`, repositorio y casos de uso de subir/confirmar/descartar/URL, `CapturaAngulo`, `RevisionToma`, `useSubirToma`, `inspeccionApi`, `errores.ts`), HU16 (`PanelConductor`, `ModuloServiciosAsignados`, `PantallaDetalleServicioConductor`), HU17 (texto del aviso), `app/_layout.tsx`. `CapturaAngulo` solo gana props opcionales y un ajuste que aplica únicamente a la inspección final: la captura de la inicial queda exactamente como estaba. Ver aviso 4 y 5.
5. **Riesgo aceptado D19 (sin geovalla):** el conductor podría tomar las fotos antes de llegar. Mitigación: la hora de entrada a `en_camino_regreso`, la de cierre y su diferencia son consultables ([`consultas/01-telemetria.sql`](consultas/01-telemetria.sql)).
6. **Tope de excepciones provisional (3):** constante única en el backend; si se necesita más, el bypass del administrador.
7. **Los dos candados dan el mismo 409** y no se distinguen por HTTP; `ES425` se prueba llamando a la función directo.
8. **Tipos de rutas de expo-router:** la ruta nueva obliga a reiniciar Expo con `--clear`; mientras tanto el `as unknown as Href` de `PanelConductor` y `PantallaDetalleServicioConductor` es **temporal**.

9. **Migraciones de HU20 (coordinado).** La rama de HU20 traía `20261021000000_hu20_registro_lavadero.sql`, con el mismo prefijo que nuestra A. Melody (HU20) la renombró a `20261022000000_hu20_registro_lavadero.sql`, posterior a nuestras cuatro, y confirmó que no recrea ninguna FK con `NO ACTION` ni `RESTRICT` sobre `lavaderos.usuario_id` (su migración usa `ON DELETE SET NULL`, que no bloquea la eliminación de cuentas). Además, en la base compartida no existe `supabase_migrations.schema_migrations` (las migraciones se corren por el SQL Editor), así que no hay registro que choque. Es lo que ella declaró: confirmar el archivo renombrado en su rama antes de fusionar.

10. **Sin IA en la final: corrección en un archivo compartido de HU13.** La revisión de contenido con un modelo de visión («¿es un vehículo?») se aplicaba también a las tomas finales: con `VISION_*` configurada, las fotos de la final salían a un proveedor externo, contra D2 y el criterio 5. Se corrigió con un indicador `revisaContenido` en `CONTEXTO_INSPECCION` (`tipo-inspeccion.ts`; inicial `true`, final `false`) y la condición en `subir-toma.use-case.ts`. **La inspección inicial queda igual** (su prueba y el comportamiento de HU13 no cambian). Se agregaron pruebas que fallan si la final vuelve a llamar al revisor o a cualquier IA/red (`inspeccion-final.reglas-de-codigo.spec.ts`).

## Avisos al equipo

Ocho avisos en [`avisos-equipo.md`](avisos-equipo.md) (A y B; C; trigger D21; archivos de HU09; archivos de HU13 y de la app; texto de HU17; nota a Credilondon y la profesora; FK de HU33). **Los envía Sofía; su estado de envío está pendiente de confirmar.** Antes del merge conviene que cada destinatario lo haya recibido.

## Cómo verificar

| Qué | Cómo |
|---|---|
| Backend | En `backend/`: `tsc --noEmit`, `vitest run`, `oxlint src/ test/`. |
| App | En `frontend/`: `tsc --noEmit`, `vitest run`, `expo lint` (con los binarios locales). |
| Base | `sql/A-verificar.sql`, `B-verificar.sql`, `C-verificar.sql` → `todo_ok = true`; `sql/prueba-ejecutable.sql` → `ok = true` (56 claves). |
| Integración | Desde `backend/`: `npm run test:hu18 -- --prueba-en-seco` y luego `-- --confirmo --con-eliminacion` ([guía](guia-integracion.md)). |
| Manual | [`pruebas-manuales.md`](pruebas-manuales.md): M-01 a M-22 en iPhone y Android (T40). |
| No regresión | Las suites de la inspección inicial, del reporte (HU15) y de la cuenta (`test:hu33` 107/107) siguen verdes sin editarlas. |

## Resultados

| Medida | Línea base (T01) | Auditoría (`be5b12c`) | Última medición (`05b4141`, tras los arreglos de la auditoría) |
|---|---|---|---|
| Backend: archivos / pruebas | 178 / 4 298 | 180 / 4 365 | 182 / 4 401 |
| Backend: `tsc` / `oxlint` | 0 / 0 | 0 / 0 | 0 / 0 |
| App: archivos / pruebas | 111 / 1 871 | 126 / 2 082 | 127 / 2 107 |
| App: `tsc` / lint | 0 / 0 | 0 / 0 | 0 / 0 |

| Prueba en la base compartida | Resultado |
|---|---|
| `B-verificar` | `todo_ok = true` (la migración A también la ejecutó Sofía; su resultado no quedó registrado en el repo) |
| `C-verificar` | `todo_ok = true`; md5 `3f92d5c3a909d5547f0c92fdc49bd372`; 86 filas; 0 servicios en `en_camino_regreso` |
| `prueba-ejecutable.sql` con C | `ok = true`; 56 claves; sin faltantes, fallos ni omitidas |
| `test:hu18` en seco | PASS 27/27 |
| `test:hu18` completa antes de C | PASS 52/52 y 1 omitida (`ES425`, esperada) |
| `test:hu18` completa después de C | PASS 54/54 y, con la concurrencia y el administrador agregados, **PASS 61/61**; `ES425` en PASS; limpieza en 0 |
| `test:hu33` | 107/107 |

Detalle en [`resultado-migracion-B.md`](resultado-migracion-B.md), [`resultado-migracion-C.md`](resultado-migracion-C.md) y [`resultado-integracion.md`](resultado-integracion.md).

## Lo que no se hizo

- **Pruebas manuales en iPhone y Android (T40):** pendientes (Sofía). M-05 es opcional.
- **Revisión final contra la línea base (T45):** pendiente; las cifras de arriba son de la última medición.
- **Actualizar la fila HU18 del backlog (`docs/backlog/product-backlog.md`, T43):** diferido hasta comunicar el cambio de alcance a Credilondon y a la profesora.
- **Plazo de retención de las fotos:** fuera de la HU18; decisión legal.
- **Pantalla de administración para el bypass:** no existe; se hace por la API con motivo (instructivo en el README).
- **Sin IA, sin kilometraje, sin geovalla, sin cola local sin conexión:** por decisión de alcance (D1, D18, D19).
- **Push:** la rama remota se actualiza con cada entrega; subir lo último antes de abrir el PR.
- **Quitar el cast `as unknown as Href`:** cuando se regeneren los tipos de rutas.
- **Auditoría previa al PR (2026-10-22, sobre `be5b12c`): sin bloqueantes; ya corregido en esta rama:** el tiempo de D19 del backend usa el mismo criterio que la consulta SQL (última entrada anterior al cierre); el criterio 5 se corrigió (la final ya no llama al revisor de visión) y quedó protegido con pruebas de lectura de código, igual que el 25 («fotos finales» solo en la inspección final); se quitaron `TIPOS_INSPECCION` y `esTipoInspeccion`; `test:hu18` agregó la prueba de concurrencia de excepciones y las comprobaciones de solo lectura del administrador; `M-09` se ajustó a la interfaz real.
- **Pendiente tras la auditoría:** criterio 29 (backlog, T43) diferido; se dejaron a propósito la duplicación de `inspeccionFinalApi.ts` y el ternario de `RevisionToma.tsx`. Ya quedó ejecutado y en verde: `test:hu18` con las comprobaciones nuevas (**61/61**, incluidas la concurrencia de excepciones y las de solo lectura del administrador) y la consulta de tiempo del criterio 36 (02:45:11 en el servicio real).

## Checklist antes de fusionar

- [ ] Abrir como **borrador** (Draft PR) y pasarlo a «listo para revisar» al cumplirse los puntos siguientes.
- [ ] Avisos enviados y confirmados (Sofía).
- [ ] T40: tabla de pruebas manuales completa.
- [ ] T45: suites contra la línea base.
- [ ] Rama subida al remoto con los últimos commits (sin push desde `be5b12c`).
- [x] `test:hu18` ejecutado con las comprobaciones nuevas: 61/61 (2026-10-22).
- [ ] Revisión de HU09, HU13, HU15, HU16 y HU17 sobre los archivos tocados.
- [ ] M-20 (no regresión: inspección inicial completa) probado.
- [ ] Rama de HU20 con la migración renombrada confirmada (`20261022000000_…`).
