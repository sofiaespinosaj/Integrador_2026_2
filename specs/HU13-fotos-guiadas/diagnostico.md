# HU13 — Diagnóstico (Fase 0)

Rama: `feature/HU13-fotos-guiadas`, creada y subida desde `develop` en el commit **33b0b70** (PR #24, HU08).
Nada de código ni de base de datos se tocó. Lo marcado **[por confirmar]** depende del resultado de `consultas/00-diagnostico.sql`, que debes ejecutar tú.

## 1. Estado de `origin` y de las HU en curso

- **HU29 ya está fusionada**: `origin/feature/HU29-cancelacion-cobro` es ancestro de `develop` (0 commits por delante). También HU25. Sus migraciones `20261011000000_hu29_a…` y `20261011000100_hu29_b…` están en el repositorio; **si están ejecutadas en la base [por confirmar]** (sección 8 de la consulta).
- Última migración del repo: `20261012000000_hu08_conductores_cercanos.sql`. Las mías deben ser posteriores.
- **No hay trabajo previo de fotos, cámara de inspección ni HU15/16/18 en ninguna rama remota.** No hay conflicto probable. Ramas no fusionadas relevantes: ninguna toca inspección.
- Árbol local: `.gitignore` modificado, `.agents/` y `skills-lock.json` sin seguimiento. No se tocan ni se commitean.

## 2. Mapa: cómo se llega hoy a `inspeccion_inicial` y qué hay de fotos

| Tema | Hallazgo | Dónde |
|---|---|---|
| Matriz | El conductor asignado avanza de a un paso del hito 2 al 10: `en_camino_recogida → inspeccion_inicial` es una fila `conductor`. El admin puede saltar con motivo. | `backend/src/servicios/domain/matriz-transiciones.ts:62-80`, tabla `transiciones_estado` (`origen, destino, rol, requiere_motivo`) |
| Endpoint | `POST /servicios/:id/transicion` (rol conductor o admin), usa `cambiar_estado_servicio` (HU09). | `transicion-servicio.controller.ts:20` |
| **UI actual** | **La app NO tiene hoy ningún botón que lleve el servicio a `inspeccion_inicial`**: `en_camino_recogida` e `inspeccion_inicial` solo aparecen como etiquetas (`conductor.ts:104`, `estados.ts:6`). Solo se llega por API o script. | grep en `frontend/src` |
| Panel | `ModuloInspeccionIA` ya existe con el botón «Nueva Inspección» («Captura guiada con IA»), pero hoy abre un modal «Próximamente… (HU18)». Un test de fuente exige `<ModuloInspeccionIA`. | `PanelConductor.tsx:216-228`, `PanelConductor.fuente.test.ts:62` |
| Cámara | `expo-camera` (`CameraView`), `expo-image-picker` y `expo-image-manipulator` **ya instalados** y en `node_modules`. Hay dos cámaras con guía visual para reutilizar como patrón: `CamaraTarjeta.tsx` y `CamaraCedula.tsx`. | `frontend/package.json:12,19,20` |
| Compresión | `manipulateAsync` con JPEG, redimensiona a 1920 px de ancho y `compress: 0.95`, con respaldo si falla. | `vehiculosApi.ts:49-58` |
| Subida | `FormData` + `FileInterceptor('file')` (multer) hacia el backend, que reenvía al microservicio OCR. **La tarjeta de propiedad no se guarda en Storage**: se procesa y se descarta. | `vehiculos.controller.ts:104`, `ocr.controller.ts:26` |
| Storage | **El backend no tiene ningún patrón de subida a Storage.** Lo único con Storage es el borrado del bucket `identidad` (retención 30 días de biométricos). No hay migración de buckets ni políticas de `storage.objects` en `supabase/migrations`. Por tanto el bucket y sus políticas serían los primeros del repo. | `supabase-retencion.repository.ts:7,55-62` |
| Backend, imágenes | **Sin librería de imágenes** (no hay `sharp`, `jimp`, `pngjs`, `jpeg-js`). Solo `multer` y `file-type` (este último en `node_modules`, **no declarado en `package.json`**, es transitivo). | `backend/package.json` |
| SVG | **`react-native-svg` NO está instalado.** Las siluetas se harían con vistas de RN o hay que pedir la dependencia. | `frontend/package.json` |
| Legal | La política de datos ya lista «Inspecciones: fotos del vehículo, kilometraje, reportes inicial y final…» (§ datos) y «Inspecciones, evidencias y chat: **[PLAZO]**» (§10). Promete «almacenamiento privado con enlaces firmados y temporales» (§11). La política de servicio dice que el cliente acepta el reporte antes de que se traslade el vehículo. No toco `legal/`. | `legal/politica-tratamiento-datos.md:48,121,129`; `legal/README.md:50` |
| Pruebas | Existen pruebas de fuente (`*.fuente.test.ts`) con chequeo de reloj, p. ej. `HojaCancelacion.fuente.test.ts`, `PoliticaServicio.fuente.test.ts`; backend usa vitest, con `*.fuente.spec.ts` y scripts `probar-flujo-hu*.mjs` que **sí escriben en la base** (no se ejecutan sin tu permiso). | `backend/package.json:24-28` |

## 3. Lo reutilizable

`expo-camera` + `CamaraTarjeta` (patrón de guía y permisos), `expo-image-manipulator` (compresión), `multer`/`FileInterceptor`, guards globales (sesión, `EstadoCuentaGuard`, roles, políticas) y la disciplina de migraciones/verificación/reversa de HU09/HU29, además de `Roles('conductor')`, `CurrentUser` y la forma de pruebas de fuente.

## 4. Discrepancias

1. **El backlog dice «guiada» y el panel dice «6 ángulos… (HU18)»**, pero el criterio de la HU13 lista ≥ 9 ángulos. Hay que alinear el texto del modal (se reemplaza igual).
2. **Nadie puede llevar el servicio a `inspeccion_inicial` desde la app.** La HU13 necesita ese estado; sin un botón «Llegué / Iniciar inspección» el flujo no se puede probar en Expo Go. Esto es lo más importante de resolver (ver P1).
3. El panel y los textos hablan de «IA» («Captura guiada con IA»); esta HU **no usa IA entrenada**. Hay que corregir ese texto para no prometer de más.
4. El backend **no puede medir nitidez ni exposición sin decodificar píxeles**, y no tiene dependencia para eso (ver P3).
5. `legal/` ya promete enlaces firmados temporales; hoy no existe ninguna implementación.

## 5. Riesgos

- **Evidencia y privacidad**: fotos con placas, personas e interior; deben ir a bucket privado, nombres opacos, sin EXIF de ubicación, sin rutas en logs.
- **Dependencia faltante para medir calidad en el servidor** (decodificar JPEG). Sin tocar `package.json` no se puede hacer bien (P3).
- **Tamaño del cuerpo**: hay que revisar el límite de multer y del proxy para fotos de 1–3 MB; no hay límite configurado en `main.ts` (se usa el predeterminado de multer, que no limita).
- **Cambios a archivos de otras HU**: `PanelConductor.tsx` (reemplazar el modal «Próximamente» por navegación), `PanelConductor.fuente.test.ts` (si cambia lo que exige), y probablemente `conductor.ts` / `usePanelConductor.ts` para exponer la acción «Iniciar inspección». Se mantendrán mínimos; a avisar al responsable de HU25/HU29.
- **Subida desde segundo plano**: Expo Go no permite subidas en background reales sin módulos nativos; la garantía será «no se pierde la foto local y se reintenta al volver».
- Crecimiento de Storage (ver estimación en P12).

## 6. Dependencias de negocio (Credilondon)

1. Lista de ángulos **obligatorios** vs opcionales (¿cuántas fotos de ruedas?, ¿baúl y asientos omitibles?).
2. **Plazo de conservación** de las fotos de inspección (hoy `[PLAZO]` en la política de datos §10).
3. Uso de las fotos como **evidencia** en disputas y texto de **consentimiento/aviso** al cliente de que se fotografía su vehículo (legal, yo decido).
4. Qué pasa con las fotos cuando se **anonimiza** una cuenta (HU33).

## 7. Preguntas abiertas con recomendación

**P1 — ¿Cómo llega el servicio a `inspeccion_inicial`?** Recomiendo un botón mínimo «Llegué al vehículo / Iniciar inspección» en el servicio activo del conductor que llama a `POST /servicios/:id/transicion` (ya existe y valida el estado). Sin tocar la matriz ni `cambiar_estado_servicio`. Es un cambio pequeño en el panel; si prefieres que lo haga la HU25, dímelo y la HU13 asume que el servicio ya está en el estado.

**P2 — Decisión 1, plantilla de ángulos.** Propuesta (datos, no `if`): `frente`, `trasera`, `lateral_izquierdo`, `lateral_derecho`, `capo`, `rueda_delantera_izquierda`, `rueda_delantera_derecha`, `rueda_trasera_izquierda`, `rueda_trasera_derecha`, `tablero`, `asientos`, `baul`, `habitaculo`(HU18, opcional). Obligatorios: los 4 laterales/extremos, capó y tablero; ruedas (4) obligatorias; **asientos, baúl y habitáculo opcionales** (motos y camionetas sin baúl). Todo es **decisión de Credilondon**. La tabla guarda `tipo_inspeccion (inicial|final)` + `angulo` desde ya. Versión de plantilla como número.

**P3 — Decisión 4, dónde se mide la calidad.** Dos opciones:
- **A) Backend** (mi recomendación de diseño): requiere **una dependencia para decodificar imágenes** (`jpeg-js`, ~0 binarios, JS puro, o `sharp`, nativo y más rápido pero con binario). Se prueba sin celular y el umbral vive en un solo lugar. Costo: tu aprobación de 1 paquete + más CPU del contenedor.
- **B) App**: `expo-image-manipulator` **no entrega píxeles** (solo redimensiona/recorta), así que tampoco permite medir nitidez sin otra dependencia. Descartada.
- **Recomiendo A con `jpeg-js`** (pura JS, sin binarios, compatible con Docker actual; trabaja a ~1024 px tras reducir, suficiente para Laplaciano y exposición). Necesito tu autorización para instalarla con npm 11. Sin ella, solo podría validar tamaño/resolución leyendo la cabecera.

**P4 — Decisión 3, evidencia inalterable. ⚠ SUPERADA por la Adenda §8.A (las tablas ya existen; se extienden, no se crean).** Tablas `inspecciones` (cabecera: servicio, tipo, estado `en_curso|cerrada`, cerrada_por, cerrada_at) y `inspeccion_fotos` (servicio, tipo, ángulo, intento, ruta opaca, métricas jsonb, aceptable, problemas, estado `subida|confirmada|descartada`, confirmada_por/at, `con_advertencias`, `created_at` del servidor). Un trigger impide `UPDATE` de campos de evidencia y `DELETE` una vez `confirmada`; el reemplazo es una **nueva fila con `intento + 1`** y la anterior queda `reemplazada`. Cliente sin acceso, admin lectura, escritura solo por backend (service role) con RLS que además deja al conductor asignado leer lo suyo.

**P5 — Decisión 5, confirmar con advertencias.** Recomiendo **sí**, con confirmación explícita y registro (`con_advertencias = true` + lista de problemas), porque a veces el entorno impide mejor foto. Para fallas **duras** (archivo corrupto, no imagen, resolución muy baja) **no** se permite confirmar.

**P6 — Decisión 8, cuenta anonimizada (HU33).** Recomiendo **conservar las fotos del servicio** mientras dure el plazo de evidencia, sin vínculo a la identidad (el servicio ya queda anonimizado); decisión de negocio/legal. No se cambia HU33.

**P7 — Decisión 11, políticas pendientes del conductor.** Recomiendo **bloquear** la captura si el conductor tiene políticas obligatorias sin aceptar (igual que en el resto del servicio), porque capturar es una operación del servicio y no un cierre de emergencia como cancelar. Me confirmas.

**P8 — Decisión 7, EXIF.** Recomiendo quitar el EXIF de ubicación **en la app al comprimir** (`manipulateAsync` regenera el JPEG sin EXIF) y en el servidor **rechazar/ignorar** lo que llegue; la hora y el servicio los pone el servidor, así que no se pierde valor como evidencia.

**P9 — Decisión 13, entregas.** Recomiendo: **E1** modelo de datos + bucket + RLS + backend de subida/validación con pruebas (más botón «Iniciar inspección»); **E2** captura guiada en la app y confirmación; **E3** calibración con tus ~30 fotos, README y cierre.

**P10 — Siluetas.** `react-native-svg` no está instalado: propongo **siluetas con vistas de RN** (contornos con bordes y radios, originales y genéricos) para no agregar dependencia. Si prefieres SVG, hay que instalarla.

**P11 — Estimación de espacio (decisión 12).** 10–16 fotos × 0,8–1,5 MB (JPEG a 1600 px, calidad 0,8) ≈ **8–24 MB por servicio**. A 500 servicios/mes ≈ 4–12 GB/mes. Revisar el plan de Supabase Storage antes del piloto.

## 8. Adenda (aprobación del diagnóstico y resultado de la consulta 00)

### A. Las tablas ya existen en la base
La consulta 00 mostró `inspecciones` (tipo enum, kilometraje_ia, reporte_ia, nivel_confianza, requiere_revision_humana, observaciones_conductor, kilometraje_confirmado, confirmado_conductor_at, correcciones_cliente, aceptado_cliente_at, porcentaje_coincidencia), `inspeccion_fotos` (inspeccion_id, angulo, foto_url, created_at) y `evidencias_lavado`. Reglas: **no se crean tablas con esos nombres** y **no se tocan** las columnas de IA/kilometraje (HU14/15/19). El modelo se rediseña **extendiendo** de forma compatible hacia atrás cuando llegue el resultado de `consultas/01-tablas-existentes.sql`. **Pendiente: el JSON de esa consulta.**

### B. Uso actual de esas tablas en el repositorio
Solo `backend/scripts/probar-flujo-hu33.mjs` (líneas 441-444, 484-488, 613-639): inserta `inspecciones` (`servicio_id`, `tipo: 'inicial'`, `reporte_ia`, `observaciones_conductor`, `correcciones_cliente`), `inspeccion_fotos` (`inspeccion_id`, `angulo: 'frontal'`, `foto_url`) y `evidencias_lavado`, y verifica que la anonimización (HU33) borra el **texto libre** del cliente/conductor y **conserva el reporte y las fotos**. Además, el borrado en cascada desde `servicios` (línea 145). Las specs de HU33 (`design.md`, `diagnostico.md`) las citan para anonimización. **Ningún código de backend ni de app las usa.** Consecuencias: `angulo` ya se escribe como `'frontal'` (hay que decidir si el identificador estable de la plantilla es `frontal` o `frente`; depende de si la consulta 01 muestra un CHECK) y todo `ALTER` debe dejar ese script funcionando (columnas nuevas nulables o con default).

### C. Cómo se llega a `en_camino_recogida`
**La app tampoco tiene ese botón**: no hay ninguna llamada a `/servicios/:id/transicion` en `frontend/src`; los estados solo se muestran. En el backend `en_camino_recogida` solo aparece en la matriz, en las reglas de cancelación (HU29) y en `didit-licencia.service.ts`. Conforme a lo acordado: **no se construye** ese botón en la HU13; para las pruebas manuales el servicio se mueve con el endpoint del admin. La HU13 solo agrega «Iniciar inspección» (`en_camino_recogida → inspeccion_inicial`), que queda inalcanzable desde la app hasta que otra HU entregue el paso previo; **se avisa al equipo**.

### D. Decisiones registradas
- **P1** sí (solo el último paso; ver C). **P2** obligatorios: frente, trasera, 2 laterales, capó, tablero y 4 ruedas; opcionales: asientos, baúl y habitáculo (lista final de Credilondon).
- **P3** sí a `jpeg-js`, y **antes de instalar** reporto licencia, última publicación y `npm audit`; versión exacta; límites de resolución y memoria del decodificador; solo JPEG con firma `FF D8 FF` comprobada a mano (sin declarar `file-type`); medir el costo en el hilo principal con fotos de 1600–1920 px y proponer tope de concurrencia; instalar con `npx npm@11 install` solo en la tarea correspondiente.
- **P5** sí, salvo fallas duras. **P6** de acuerdo.
- **P7 (ajustado)**: las políticas pendientes bloquean solo el **inicio** de la inspección (la transición, que ya sigue las reglas globales). Captura, confirmación y cierre de una inspección ya iniciada llevan `@PermitePoliticasPendientes()` para no dejar el vehículo de un cliente a medias; el `EstadoCuentaGuard` sigue aplicando. Con prueba de contrato y la razón documentada.
- **P8 (reforzado)**: la app quita el EXIF y además el **servidor elimina los segmentos APP1/EXIF** recorriendo los segmentos del JPEG, sin recodificar; prueba con un JPEG sintético que traiga EXIF con GPS.
- **P9** tres entregas. **P10** siluetas con vistas de React Native, sin dependencias.
- **Storage**: el backend sube con la llave de servicio; bucket nuevo privado **sin políticas de subida para usuarios**; lectura por URL firmada de vida corta emitida por el backend; tope de **5 MB** y de campos en el interceptor.
- **Modal «Nueva Inspección»**: texto fiel (captura guiada con revisión de calidad; sin prometer IA entrenada).

### E. Archivos de otras HU que se tocarían (para avisar)
- `frontend/src/features/conductor/presentation/PanelConductor.tsx` (HU25): reemplazar el modal «Próximamente… (HU18)» por la navegación a la inspección.
- `frontend/src/features/conductor/presentation/ModuloInspeccionIA.tsx` (HU25): subtítulo «Captura guiada con IA» → texto fiel.
- `frontend/src/features/conductor/presentation/PanelConductor.fuente.test.ts` (HU25): ajustar lo que exige.
- Posible: `usePanelConductor.ts` / `domain/conductor.ts` (HU25/HU29) solo si hace falta exponer el servicio activo en `inspeccion_inicial`; se evitará si basta con un módulo nuevo.
- Base: ningún cambio a funciones o triggers existentes; solo `ALTER` de `inspecciones` e `inspeccion_fotos` (cambio de esquema: **puerta y aviso al equipo**) y un bucket nuevo.

## 9. Línea base medida (rama `feature/HU13-fotos-guiadas` = `develop` en 33b0b70, 13-oct-2026)

| Medición | Resultado | Nota |
|---|---|---|
| App · `tsc --noEmit` | **0 errores** | |
| App · `vitest run` | **964 pasan, 3 fallan** (62 archivos, 1 con fallos) | Fallan 3 pruebas de fuente en `home/application/solicitar.fuente.test.ts` (Inicio vs. Reservar lavado), de otra HU. La cifra de 829 ya no aplica. |
| App · `expo lint` | **9 errores y 17 advertencias** | En `perfil.tsx`, `legal/[doc].tsx`, `usePanelConductor.ts:93`, `AsignacionCard.tsx`, `ubicacionConductor.ts`, `useHomeCliente.ts`, `MapaPinFijo.tsx`, `PantallaEscanearTarjeta.tsx` y pruebas de otras HU. Ninguno es de HU13. (La cifra previa era 7 y 9.) |
| App · `expo export --platform android` | **OK** (exit 0) | Salida en carpeta temporal fuera del repo. |
| Backend · `tsc --noEmit` | **0 errores** | Tras `npx npm@11 install` sin nombres de paquetes (instaló `ioredis`, ya declarado); `package.json` y `package-lock.json` **no cambiaron**. Antes: 4 errores por `ioredis` ausente. |
| Backend · `vitest run` | **2029 pasan, 0 fallan** (68 archivos) | Antes 2006 y 4 suites sin cargar. |
| Backend · lint (oxlint) | **0 errores, 5 advertencias** | Todas de otras HU (`supabase-vehiculos.repositorio.ts`, `didit-licencia.service.spec.ts`, `asignacion.cron.ts`…). |
| Backend · `test:e2e` | **382 pasan, 2 fallan** (18 archivos) | Con mocks y credenciales falsas. Fallan: `auth.e2e-spec.ts` «429 en el registro número 11» (el 429 llega antes: es el «fallo previo por 429») y `servicios-crear.e2e-spec.ts` «lavaderoId → 400 por campo no permitido» (responde «El lavadero no es válido»; viene de HU06/HU07). Ninguno es de HU13. |

### Avisos para otros equipos (no se corrigen en la HU13)
- **App, `home/application/solicitar.fuente.test.ts`**: 3 pruebas de fuente fallan en `develop` (Inicio vs. «Reservar lavado»). Cifras de la app: 964 pasan, 3 fallan.
- **App, `expo lint`**: subió de 7 a **9 errores** (17 advertencias) por código de otras HU: `perfil.tsx`, `legal/[doc].tsx`, `usePanelConductor.ts:93`, `AsignacionCard.tsx`, entre otros.
- **Backend e2e**: los 2 fallos de arriba (registro 429 y `lavaderoId`).

## 10. Adenda 2: resultado de la consulta 01 y decisiones de seguridad

Las tres tablas (`inspecciones`, `inspeccion_fotos`, `evidencias_lavado`) tienen **0 filas**: se pueden alterar sin migrar datos.

**A. `inspecciones` como cabecera.** Ya tiene `UNIQUE (servicio_id, tipo)` y el enum `tipo` = `inicial|final`. Se usa tal cual. **No** se reutilizan `confirmado_conductor_at` ni las columnas de IA, kilometraje y aceptación (son de HU14/15/19). Se agregan columnas propias, nulables o con default: `estado` (`en_curso|cerrada`, con CHECK, default `en_curso`), `cerrada_por`, `cerrada_at` y `version_plantilla`. Cerrar la inspección en HU13 **no** equivale a la confirmación del reporte de IA de HU15.

**B. `inspeccion_fotos`.** `foto_url` es `text NOT NULL`: guardará la **ruta opaca privada** del bucket (nunca una URL), documentada con `COMMENT ON COLUMN`; no se duplica la columna. `angulo` es `varchar(50)` sin CHECK y el script de HU33 inserta `'frontal'`: el identificador de la plantilla será **`frontal`** (etiqueta «Frente») y **no se agrega CHECK**; el backend valida contra la plantilla. Se agregan con ALTER (nulables o con default): `intento`, `estado` (`subida|confirmada|reemplazada|descartada`, con CHECK), `metricas` jsonb, `aceptable`, `problemas`, `con_advertencias`, `confirmada_por`, `confirmada_at`. Índice único parcial: un solo registro vigente por (`inspeccion_id`, `angulo`), y orden de intentos.

**C. Hueco de seguridad existente que la HU13 cierra.** Hoy: cliente y conductor pueden hacer UPDATE de cualquier columna de `inspecciones` (`participantes_actualizan_inspeccion`); ambos leen las fotos directo (`participantes_ven_fotos`); el conductor inserta fotos por la API saltándose la validación (`conductor_sube_fotos`); `anon` y `authenticated` tienen todos los privilegios de tabla; y `admin_todo` (ALL) permite borrar y modificar evidencia. Diseño, con la disciplina de HU09 sobre `historial_estados`:
1. `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` a `anon` y `authenticated` sobre `inspecciones` e `inspeccion_fotos`.
2. Eliminar las políticas de escritura de `authenticated`: toda escritura va por el backend con la llave de servicio.
3. `SELECT` solo para el conductor asignado del servicio y el administrador. **El cliente no ve nada** en esta HU; la HU15 abrirá su lectura.
4. `admin_todo` pasa a solo `SELECT`.
5. Un trigger de candado impide UPDATE de los campos de evidencia y DELETE de una foto confirmada **incluso con la llave de servicio**, salvo el flujo previsto: reemplazo = fila nueva con `intento + 1` y la anterior pasa a `reemplazada`.
6. Verificación: el script de HU33 usa la llave de servicio, así que no depende de estas políticas; queda sin editar (F). Se entrega verificación (JSON con `todo_ok`, incluido que un token de cliente y uno de otro conductor **no puedan leer ni escribir**) y reversa.
Esto cambia permisos y políticas de tablas compartidas: **puerta de aprobación y aviso al equipo**.

**D. Archivos huérfanos.** El `ON DELETE CASCADE` desde `servicios` borra filas, pero **no los objetos del bucket**. Riesgo: archivos huérfanos con datos de clientes. Mitigación: una tarea de limpieza (barrido de objetos sin fila) y una nota en el README; el plazo de retención es decisión de negocio.

**E. `evidencias_lavado` (HU16/HU17).** No se toca. Observación para ese equipo: su política `conductor_gestiona_evidencias` es `ALL` y permite borrar. Va en el README.

**F. Script de HU33.** `probar-flujo-hu33.mjs` debe seguir funcionando **sin editarlo**: por eso todas las columnas nuevas son nulables o con default, no hay CHECK sobre `angulo` y `foto_url` sigue siendo texto.

## 11. Siguiente paso
Fase 1: `requirements.md`. Me detengo ahí hasta tu aprobación.
