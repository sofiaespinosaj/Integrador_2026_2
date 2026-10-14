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

**P4 — Decisión 3, evidencia inalterable.** Tablas `inspecciones` (cabecera: servicio, tipo, estado `en_curso|cerrada`, cerrada_por, cerrada_at) y `inspeccion_fotos` (servicio, tipo, ángulo, intento, ruta opaca, métricas jsonb, aceptable, problemas, estado `subida|confirmada|descartada`, confirmada_por/at, `con_advertencias`, `created_at` del servidor). Un trigger impide `UPDATE` de campos de evidencia y `DELETE` una vez `confirmada`; el reemplazo es una **nueva fila con `intento + 1`** y la anterior queda `reemplazada`. Cliente sin acceso, admin lectura, escritura solo por backend (service role) con RLS que además deja al conductor asignado leer lo suyo.

**P5 — Decisión 5, confirmar con advertencias.** Recomiendo **sí**, con confirmación explícita y registro (`con_advertencias = true` + lista de problemas), porque a veces el entorno impide mejor foto. Para fallas **duras** (archivo corrupto, no imagen, resolución muy baja) **no** se permite confirmar.

**P6 — Decisión 8, cuenta anonimizada (HU33).** Recomiendo **conservar las fotos del servicio** mientras dure el plazo de evidencia, sin vínculo a la identidad (el servicio ya queda anonimizado); decisión de negocio/legal. No se cambia HU33.

**P7 — Decisión 11, políticas pendientes del conductor.** Recomiendo **bloquear** la captura si el conductor tiene políticas obligatorias sin aceptar (igual que en el resto del servicio), porque capturar es una operación del servicio y no un cierre de emergencia como cancelar. Me confirmas.

**P8 — Decisión 7, EXIF.** Recomiendo quitar el EXIF de ubicación **en la app al comprimir** (`manipulateAsync` regenera el JPEG sin EXIF) y en el servidor **rechazar/ignorar** lo que llegue; la hora y el servicio los pone el servidor, así que no se pierde valor como evidencia.

**P9 — Decisión 13, entregas.** Recomiendo: **E1** modelo de datos + bucket + RLS + backend de subida/validación con pruebas (más botón «Iniciar inspección»); **E2** captura guiada en la app y confirmación; **E3** calibración con tus ~30 fotos, README y cierre.

**P10 — Siluetas.** `react-native-svg` no está instalado: propongo **siluetas con vistas de RN** (contornos con bordes y radios, originales y genéricos) para no agregar dependencia. Si prefieres SVG, hay que instalarla.

**P11 — Estimación de espacio (decisión 12).** 10–16 fotos × 0,8–1,5 MB (JPEG a 1600 px, calidad 0,8) ≈ **8–24 MB por servicio**. A 500 servicios/mes ≈ 4–12 GB/mes. Revisar el plan de Supabase Storage antes del piloto.

## 8. Lo que necesito de ti para seguir

1. Ejecutar `consultas/00-diagnostico.sql` y pegar el JSON.
2. Responder P1, P3 (¿autorizas `jpeg-js` con `npx npm@11 install`?), P5, P7 y P10; las demás las tomo como recomendadas salvo que digas lo contrario.
3. Confirmar si quiero que **mida la línea base** (tsc, pruebas y lint) ahora: no ejecuté nada por tu regla de no correr nada sin preguntarte.

**Me detengo aquí, sin crear `requirements.md`, hasta tu aprobación.**
