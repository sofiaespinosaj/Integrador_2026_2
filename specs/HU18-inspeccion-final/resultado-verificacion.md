# HU18 — Resultado de la verificación final (T45) y pruebas de cierre

Medido el 2026-10-22 sobre la rama `feature/HU18-fotos-finales` (HEAD `2e75230`, ya fusionada con `develop`). Todo lo de abajo es **lectura de código y comandos de verificación** (`tsc`, pruebas, lint, `git diff`); no se ejecutó SQL, ni `build`, ni los scripts de integración, ni `push`.

## 1. Revisión final (T45)

### Antes y después (línea base de T01)
| Medida | Línea base (T01) | Ahora | ¿Empeoró? |
|---|---|---|---|
| Backend: `tsc --noEmit` | 0 errores | 0 errores | No |
| Backend: pruebas (archivos / pruebas) | 178 / 4 298 | 182 / 4 401, todas pasan | No (+4 archivos, +103 pruebas) |
| Backend: `oxlint src/ test/` | 0 | 0 | No |
| App: `tsc --noEmit` | 0 errores | 0 errores | No |
| App: pruebas (archivos / pruebas) | 111 / 1 871 | 127 / 2 107, todas pasan | No (+16 archivos, +236 pruebas) |
| App: `expo lint` | 0 | 0 | No |
| `cuenta.controller.spec.ts` (límite de `DELETE /cuenta`) | — | 8/8 verde | — |

`oxlint` sobre `scripts/probar-flujo-hu18.mjs`, `hu18-seguridad.mjs` y `hu18-seguridad.spec.ts`: 0 advertencias. (`npm run lint` no incluye `scripts/`; otros scripts de HU13 y HU29 tienen advertencias propias que no son de esta rama.)

### La inspección inicial no cambió
Diff contra `origin/develop` de los archivos de la inicial: **0 líneas** en `inspecciones.controller.ts`, `abrir-inspeccion.use-case.ts`, `obtener-inspeccion.use-case.ts`, `cerrar-inspeccion.use-case.ts` (backend) y en `ListaAngulos.tsx`, `ResumenInspeccion.tsx`, `app/inspeccion/[servicioId].tsx`, `useInspeccion.ts` y `useAvanceInspeccion.ts` (app).

**Pruebas existentes editadas: una**, aprobada de antemano: `reportes-inicial/infrastructure/precondicion-reporte-aceptado.spec.ts` (una expresión que lista las dependencias de la precondición, que ahora son dos). Ninguna prueba de la inspección inicial se editó.

Archivos compartidos con la inicial que **sí** cambiaron, todos parametrizados por tipo con el valor por defecto igual al de HU13:
- Backend: `acceso.ts`, `confirmar-toma.use-case.ts`, `descartar-toma.use-case.ts`, `errores-inspeccion.ts`, `inspecciones.repositorio.ts`, `obtener-url-foto.use-case.ts`, `subir-toma.use-case.ts` (además, la revisión de visión pasa a ser solo de la inicial), `reglas-captura.ts`, `supabase-inspecciones.repositorio.ts`, `inspecciones.module.ts` y `testing/repositorio-en-memoria.ts`.
- App: `useSubirToma.ts`, `errores.ts`, `inspeccionApi.ts`, `CapturaAngulo.tsx` y `RevisionToma.tsx`.

### Archivos de otras HU tocados
HU09 (`servicios.module.ts`, `supabase-motor-estados.gateway.ts`, `mensajes-transicion.ts`), HU13 (los de arriba), HU15 (un spec), HU16 (`PanelConductor.tsx`, `ModuloServiciosAsignados.tsx`, `PantallaDetalleServicioConductor.tsx`), HU17 (`notificacionesLavado.ts`, `NotificacionesLavadoContext.tsx`), HU33 (migración `20261021000150_hu33_c_quitar_fk_lavaderos.sql` y sus SQL), `app/_layout.tsx` y `backend/package.json` (script `test:hu18`). No se tocaron `cuenta.controller.ts`, `app.module.ts`, `main.ts`, `docker-compose.yml`, `.env.example` ni nada de `reportes-inicial` salvo el spec.

### Llaves, URLs, datos personales y logs
- **Diff completo:** sin llaves, tokens, contraseñas, claves privadas, `.env`, fotos ni correos reales. Los correos que aparecen son de prueba (`example.com`, `x.test`) y la URL `https://otraotraotraotra.supabase.co` es un dato de prueba de la guardia de base.
- **Referencia al proyecto de Supabase:** `qtzpdrhbfhlpjihljgop` aparece fija en `hu18-seguridad.mjs` (guardia de la base esperada) y en `guia-integracion.md`. No es un secreto, pero no estaba en `develop`.
- **Consola:** ningún `console.*` ni `debugger` en el código nuevo.
- **Logs del backend:** el único log nuevo es `INSPECCION_FINAL_CERRADA inspeccion=<id> excepciones=<n>` (`cerrar-inspeccion-final.use-case.ts`): código, id interno y conteo; sin rutas, URLs ni datos de personas.

## 2. Pruebas de cierre

Resultados que reportó Sofía el 2026-10-22: `test:hu13` 56/59 y `test:hu15` 26/52. Análisis de **solo lectura**; separo lo comprobado en el código de lo que son hipótesis.

### 2.1 `test:hu13` — TimeoutError en la sección del administrador

**Qué petición es.** `probar-flujo-hu13.mjs:816` es `const lectura = await verInspeccion(A.token, S)` (línea 456: `GET /servicios/:id/inspeccion`) hecha por el **administrador** desechable recién creado por `conAdmin` (línea 815). Ojo: el tiempo de espera de esa petición es **30 s** (`AbortSignal.timeout(30_000)` en `http_`, línea 95), no 60 s. Los **60 s** son de `subirFoto` (líneas 464 y 473, `esperaMs = 60_000`), la subida de fotos. El mensaje de Node ("The operation was aborted due to timeout") no dice los segundos.

**El camino en el backend** es `InspeccionesController.obtener` (`inspecciones.controller.ts:71-75`, `@Roles('conductor','admin')`) → `ObtenerInspeccionUseCase.execute` (`obtener-inspeccion.use-case.ts:13-18`) → `cargarServicioAutorizado` (`acceso.ts`) → `repositorio.obtenerServicio` / `obtenerInspeccion(servicioId)` / `listarTomas` → `construirVista`.

**¿Lo cambió la rama?** Los cambios son de **forma, no de comportamiento**:
- `inspecciones.controller.ts`, `obtener-inspeccion.use-case.ts` y `cerrar-inspeccion.use-case.ts`: **0 líneas** de diferencia con `develop`.
- `acceso.ts`: solo añade un parámetro `tipo = 'inicial'` a `cargarTomaDelServicio` (que esta ruta no usa) y un `exigir(decision, tipo = 'inicial')` que para la inicial hace lo mismo que antes.
- `supabase-inspecciones.repositorio.ts`: `obtenerInspeccion(servicioId, tipo = 'inicial')` hace exactamente la misma consulta (`.eq('tipo', 'inicial')`) cuando no se pasa el tipo.
- Es una ruta **solo de base de datos**: ni visión, ni worker de calidad de imagen, ni red externa.

**Conclusión:** no encuentro ninguna relación causal entre un cambio de la rama y que ese GET se cuelgue. Es una petición con tres consultas a Supabase que, con 30 s de margen, solo se cuelga si el **servidor no estaba respondiendo** o si la **red hacia Supabase estaba caída o lenta**.

**Hipótesis (no comprobadas, para descartar en este orden):**
1. **El backend se reinició o estaba compilando durante la corrida.** El `ECONNRESET` al subir una foto es típico de un proceso que se reinicia. Si tu backend corre con `npm run start:dev` (modo *watch*) o si construiste/reiniciaste el contenedor, cada guardado de `backend/src` lo reinicia. Esta sesión tocó `backend/src` en la rama entre las 14:40 (fusión con `develop`, que trajo los módulos de lavaderos de HU20) y las 15:03 (commits `1abf017`, `f322ac9`, `2ef3523` y `5382c72`). Si la corrida de `test:hu13` cayó en esa franja, es la explicación más simple.
2. **Red:** la IP del Wi-Fi hoy es la del *hotspot* del teléfono (`172.20.10.x`), con latencia y cortes mayores. Afecta al backend → Supabase igual que a las subidas.
3. **Subidas lentas por la revisión de visión de HU13.** Con `VISION_BASE_URL`, `VISION_MODEL` y `VISION_API_KEY` con valor y `VISION_ACTIVA` sin definir, el revisor está **activo** (`inspecciones.module.ts:44-52`) y cada foto hace una llamada externa de hasta 12 s (`revisor-contenido-vision.ts:20`). No cuelga un GET, pero hace las subidas más lentas y propensas a agotar los 60 s. Es comportamiento de HU13 en `develop`, sin cambios de la rama.

**Restos:** quedaron **3 cuentas `hu13-` vivas**. Para barrerlas (solo las que cumplen prefijo, dominio, marca y registro): `npm run test:hu13 -- --limpiar --confirmo`. Después conviene repetir `test:hu13` con el backend estable.

### 2.2 `test:hu15` — el reporte nace «generando» (IA) en vez de «borrador_manual»

**Qué decide si hay IA** (`reportes-inicial/infrastructure/configuracion-danos.ts`, `crearConfiguracionDanos`):

| Condición | Resultado |
|---|---|
| `DANOS_IA_ACTIVA` (sin espacios, en minúsculas) distinta de `true` — **por omisión** | **apagado** (línea: `if (texto(env, 'DANOS_IA_ACTIVA').toLowerCase() !== 'true') return apagado();`) |
| `DANOS_IA_ACTIVA=true` pero falta alguna de `VISION_BASE_URL`, `VISION_MODEL`, `VISION_API_KEY` | **apagado** (avisa `DANOS_IA_CONFIG_INCOMPLETA`) |
| `DANOS_IA_ACTIVA=true`, las tres con valor, pero `VISION_BASE_URL` no es https o trae usuario/clave | **apagado** (`DANOS_IA_CONFIG_INVALIDA`) |
| `DANOS_IA_ACTIVA=true`, las tres con valor y `VISION_BASE_URL` https válida | **activo** |

- **`VISION_ACTIVA` no interviene** (lo dice el comentario del archivo y no se lee ahí): es solo de la revisión de contenido de HU13.
- **Tener `VISION_*` con valor no enciende la IA de HU15** por sí solo: hace falta además `DANOS_IA_ACTIVA=true`.
- El caso de uso `procesador-reportes.service.ts:116`: `if (!this.detector.activo) return this.terminarManual(inicial.id, 'ia_apagada', false);` → con el detector apagado el reporte pasa a `borrador_manual` con motivo `ia_apagada`; con el detector activo queda «generando» y `generado_por = 'ia'`.
- La configuración se calcula **una sola vez al arrancar** (`reportes-inicial.module.ts:52`, el comentario lo confirma).

**Lo que dice tu `backend/.env` hoy** (solo las banderas, sin las llaves): `DANOS_IA_ACTIVA=false`; `VISION_ACTIVA` sin definir; las tres `VISION_*` con valor. Con eso la IA de HU15 debería estar **apagada**.

**Pero el backend que respondió tenía la IA encendida.** Entonces el proceso en marcha **no está usando los valores actuales del `.env`**. Cómo puede pasar (en orden de probabilidad):
1. **Contenedor Docker creado cuando `DANOS_IA_ACTIVA` valía `true`.** `docker-compose.yml` (servicio `backend`, `env_file: ./backend/.env`, líneas 77-78) carga ese archivo, y Docker lo lee **al crear el contenedor**: `docker restart` **no** lo vuelve a leer. Además `app.module.ts:31-35` carga `.env` con `ConfigModule`, pero las variables que Docker ya puso en `process.env` **ganan** a las del archivo, y la imagen final del `Dockerfile` solo copia `package*.json` y `dist/` (el `.env` no va dentro), así que dentro del contenedor mandan las variables que Docker inyectó. Así que un `restart` mantiene el valor viejo.
2. **Proceso ya iniciado antes de editar el `.env`** (por ejemplo `start:dev`): lee las variables una vez al arrancar.
3. **Una variable de entorno de la terminal** (`DANOS_IA_ACTIVA=true` exportada) que gana al archivo.

**Por qué todo falla en cadena.** Con el reporte «generando», el resto de las comprobaciones (agregar hallazgos, enviar, ajustar…) responden `REPORTE_GENERANDO`. Es consecuencia de ese único problema de entorno, no de 26 fallos distintos.

**Cómo comprobarlo y arreglarlo (lo haces tú; yo no ejecuté nada):**
- Ver qué valor tiene el proceso real: en el contenedor `docker exec <contenedor-backend> printenv DANOS_IA_ACTIVA` (o mirar `docker inspect` → `Env`); con `start:dev`, reiniciarlo.
- Si el contenedor tiene `true`: **recrearlo** para que relea el archivo (`docker compose up -d --force-recreate backend`), no solo `docker restart`.
- Dejar la prueba reproducible: con `DANOS_IA_ACTIVA=false` (o sin definir) la corrida debe nacer en `borrador_manual`.
- Restos: `npm run test:hu15 -- --limpiar --confirmo`.
- Recomendación para las corridas de integración: poner también `VISION_ACTIVA=false` para que HU13 no envíe las fotos sintéticas a un proveedor externo mientras se prueba.

### 2.3 Lo que la rama cambió (y no) en esos caminos

| Archivo o área | Cambió la rama frente a `develop` |
|---|---|
| `reportes-inicial/**` | **Solo** `precondicion-reporte-aceptado.spec.ts` (una expresión; aprobada). Ninguna línea de `configuracion-danos.ts`, `reportes-inicial.module.ts`, `procesador-reportes.service.ts` ni `reportes.repositorio.ts`. |
| Configuración de IA y entorno | **Nada**: `docker-compose.yml`, `.env.example`, `app.module.ts` y `main.ts` sin diferencias. |
| `package.json` | Una línea: el script `test:hu18`. |
| `inspecciones.module.ts` | Sí cambia (cableado de la final), pero **no** las líneas de `VISION_*` ni del revisor de HU13. |
| Revisión de visión de HU13 (`subir-toma.use-case.ts`) | Sí: ahora solo la **inicial** la usa (`CONTEXTO_INSPECCION[tipo].revisaContenido`), para cumplir «sin IA» en la final. La inicial se comporta igual y tiene su prueba de no regresión (`subir-toma.contenido.final.spec.ts`). |

**Conclusión:** ninguno de los dos problemas se explica por código de esta rama. El de HU15 es la configuración del proceso en marcha frente al `.env`; el de HU13 es un servidor que no respondió durante la corrida (reinicio, compilación o red). Ninguno de los dos se confirmó ejecutando algo: son lo más probable según el código y la configuración.

## 3. Consulta de tiempo (criterio 36, D19) — ejecutada por Sofía

`consultas/01-telemetria.sql`, sección 2, sobre el servicio de la prueba real (final cerrada con las 10 obligatorias confirmadas y sin excepciones):

| Campo | Valor |
|---|---|
| `entro_en_camino_regreso` | 2026-10-22 18:56:06.893985+00 |
| `cerrada_at` | 2026-10-22 21:41:17.904627+00 |
| `diferencia` | 02:45:11.010642 |

Coincide con lo calculado a mano a partir de `historial_estados` (el servicio entró a `en_camino_regreso` varias veces por el armado de la prueba; la consulta toma la **última entrada anterior al cierre**, igual que el campo `hitos` del backend). La diferencia es larga porque es un servicio de prueba, no una entrega real. **Criterio 36 comprobado.**

## 4. Pruebas de cierre repetidas con el entorno alineado — reportadas por Sofía (2026-10-22)

Tras alinear el entorno del backend (contenedor recreado con `DANOS_IA_ACTIVA=false`), Sofía reportó que **pasan todas**: `test:hu15` pasa completo, `test:hu13` pasa completo (la corrida previa había dado 61/62 con la única falla de 3 cuentas `hu13-` de una corrida anterior cortada, no registradas en el registro local) y `test:hu18` pasa 61/61. Con esto se confirma lo analizado en la sección 2: los fallos de `test:hu13` (56/59) y `test:hu15` (26/52) eran de entorno (backend sin responder en esa corrida y contenedor con la IA encendida), no de código de la rama.

Nota para quien limpie cuentas de prueba a mano: en `auth.users` los metadatos del rol y de la marca están en `raw_app_meta_data` (por ejemplo `u.raw_app_meta_data->>'hu13_prueba'`), no en `app_metadata` (ese nombre es del cliente de JS).

## 5. Qué sigue
1. Alinear el entorno del backend (recrear el contenedor, o reiniciar `start:dev`) y confirmar `DANOS_IA_ACTIVA=false`.
2. Limpiar con `--limpiar --confirmo` de `test:hu13` y `test:hu15`.
3. Repetir `test:hu13` y `test:hu15` con el backend estable y sin tocar `backend/src` mientras corren.
4. Ejecutar `test:hu18` con las comprobaciones nuevas (esperado 61/61 con C y eliminación).
5. T40 (pruebas manuales) y los avisos.
