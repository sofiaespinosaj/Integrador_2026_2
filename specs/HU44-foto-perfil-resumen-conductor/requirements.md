# HU44 — Foto de perfil y resumen del conductor asignado · Requisitos (Fase 1)

Base: `design.md` §1 (diagnóstico) y las decisiones de Sofía del 2026-11-03 (§2 del encargo, no se reabren). Los requisitos se escriben en EARS; cada uno trae criterios numerados Dado/Cuando/Entonces.

**Marcas de estado** (frente a `develop` en `bfd4dce`): ✅ ya implementado · 🟡 parcial · ⬜ falta.
**Entrega:** E1 foto de perfil propia (cambiar y quitar) · E2 conductor asignado visible para el cliente · E3 resumen regulatorio y cierre (HU33/HU32).
**Revisión de Sofía (2026-11-03):** Q-01 sí · Q-02 tabla `fotos_perfil` · Q-03 sí (quitar foto, RF-13) · Q-04 aceptado · Q-05 no (sin endpoint ni pantalla de administrador; RF-12 eliminado) · Q-06 importar `analizarJpeg` sin modificarlo · Q-07 sí (rótulo «Información de demostración»).
**Número de HU:** HU44 queda para esta HU (el backlog llega a HU42; HU43 quedó absorbida por HU22 en la v3.0; HU44 y HU45 no existían en el backlog, specs ni ramas). **HU45 es el siguiente número libre.**

**Historia (propuesta para el backlog, la agrega Sofía):**
> Como cliente o conductor, quiero tener una foto de perfil que pueda cambiar con la cámara o la galería, y como cliente quiero ver la foto, el nombre y un resumen de verificación del conductor que me asignaron, para saber con quién entrego mi vehículo.

---

## 1. Requisitos funcionales

### RF-01 Ver mi foto en el perfil — E1 — ⬜
**EARS:** La pantalla «Mi Perfil» SHALL mostrar la foto de perfil de la persona (cliente o conductor); IF no tiene foto THEN SHALL mostrar sus iniciales (o un ícono si no hay nombre).
1. **Dado** una persona con foto, **cuando** abre su perfil, **entonces** ve su foto en un círculo en la parte superior, tras un indicador de carga breve.
2. **Dado** una persona sin foto, **cuando** abre su perfil, **entonces** ve iniciales (mismo criterio de `iniciales` del Home) y la indicación «Agregar foto».
3. **Dado** que la foto no carga (red, URL vencida), **cuando** se pinta, **entonces** se ve el avatar de iniciales y un reintento al tocar; nunca un hueco, una imagen rota ni la URL.
4. El avatar tiene `accessibilityLabel` («Foto de perfil. Toca para cambiarla») y área táctil ≥ 44 dp.

### RF-02 Cambiar mi foto (cámara o galería) — E1 — ⬜
**EARS:** WHEN la persona toca su avatar, la app SHALL ofrecer «Tomar foto», «Elegir de la galería», «Cancelar» y, si ya tiene foto, «Quitar foto»; la foto elegida SHALL recortarse cuadrada, prepararse, subirse y reflejarse en pantalla sin cerrar sesión ni recargar.
1. **Dado** el avatar, **cuando** se toca, **entonces** aparece una hoja con «Tomar foto», «Elegir de la galería» y «Cancelar», y además «Quitar foto» **solo si la persona ya tiene foto** (RF-13); se cierra tocando fuera, con «Cancelar» o con Atrás de Android.
2. **Dado** «Tomar foto», **cuando** la persona concede el permiso de cámara, **entonces** se abre la cámara del sistema (con la frontal por defecto) y, al aceptar, un recorte cuadrado.
3. **Dado** «Elegir de la galería», **cuando** elige una imagen, **entonces** se abre un recorte cuadrado. **En Android 13+ con el selector de fotos del sistema el recorte nativo puede no aparecer** (R-13): en ese caso la app ofrece su propio recorte cuadrado antes de subir; nunca se sube una imagen que no sea cuadrada.
4. **Dado** que confirmó el recorte, **cuando** se prepara y sube la foto, **entonces** el avatar muestra la foto elegida con un indicador de progreso y los botones del perfil siguen disponibles.
5. **Dado** una subida exitosa, **cuando** el servidor responde, **entonces** el avatar muestra la foto guardada (la que devuelve el servidor) **de inmediato** y la anterior deja de existir (RF-03.4).
6. **Dado** una subida fallida, **cuando** ocurre el error, **entonces** el avatar vuelve a la foto anterior (o a las iniciales), se muestra un mensaje en español sin detalles técnicos y «Reintentar» conserva la foto ya preparada mientras la pantalla siga abierta.
7. **Dado** que se cancela la cámara, el recorte o la galería, **entonces** no cambia nada ni se muestra error.
8. Mientras sube, no se puede iniciar otro cambio (botón deshabilitado); el doble toque no envía dos fotos.

### RF-03 Almacenamiento privado — E1 — ⬜
**EARS:** La foto de perfil SHALL guardarse en un bucket PRIVADO, con ruta opaca, y SHALL entregarse solo por URL firmada de vida corta.
1. La ruta es `<user_id>/<uuid>.jpg`: sin nombre, cédula ni placa. Ninguna política de `storage.objects` abre el bucket a `anon` ni `authenticated`.
2. La base guarda solo la **ruta**, nunca una URL; la URL firmada se genera por petición (vida 120 s para terceros, 300 s para el dueño).
3. **No** se escribe ni se lee `foto_perfil_url` (puede tener enlaces temporales de Didit o estar vacía; ver diagnóstico) y no se toca el reconocimiento facial de HU31 (`reconocimiento_facial_url`, `foto_cedula_url`, `verificaciones_rostro`).
4. Al reemplazar la foto, el archivo anterior se borra del almacenamiento (no quedan versiones antiguas).

### RF-04 Validación y limpieza — E1 — ⬜
**EARS:** La app SHALL redimensionar y quitar metadatos antes de subir, y el servidor SHALL validar y limpiar de nuevo sin confiar en la app.
1. **App:** recorte cuadrado, lado máximo 800 px, re-codificado a JPEG calidad 0,8 (no conserva EXIF/GPS). Si el manipulador falla **no** se manda el original.
2. **Servidor:** acepta solo `image/jpeg` verificado por la firma del archivo (no por el nombre ni el tipo declarado), ≤ 2 MB, lado entre 200 y 4096 px, orientación EXIF «normal»; **quita** EXIF/XMP/IPTC/comentarios y todo lo posterior al fin de imagen; guarda exactamente los bytes limpios.
3. Errores con código estable: `FOTO_NO_ES_JPEG`, `FOTO_MUY_GRANDE`, `FOTO_GIRADA`, `FOTO_FUERA_DE_LIMITES`, `FOTO_ILEGIBLE` → mensaje en español; `ALMACENAMIENTO_NO_DISPONIBLE` → 503 sin rutas ni detalles del proveedor.
4. Límite de cambios: 10 operaciones por hora por usuario (subir **y** quitar comparten el mismo contador; no por IP); los intentos rechazados no cuentan.
5. Solo `cliente` y `conductor` con cuenta activa y fila de perfil pueden subir o quitar; administrador, usuarios sin rol y cuentas desactivadas o en eliminación reciben 403.

### RF-05 El cliente ve a su conductor asignado — E2 — ⬜ (revisado el 2026-11-03: la foto va en la mini-tarjeta del mapa y en el marcador)
**EARS:** WHILE el servicio del cliente tenga conductor asignado y esté en un estado activo con conductor, el detalle del servicio SHALL mostrar la foto y el nombre completo del conductor **en la tarjeta del conductor del bloque «Seguimiento» (la mini-tarjeta del mapa) y dentro del marcador del conductor en el mapa**.
1. **Dado** un servicio con conductor asignado, **cuando** el cliente abre el detalle, **entonces** la tarjeta del conductor (debajo del mapa) muestra su foto circular y «Nombre Apellido», en lugar del ícono de persona; no hay una segunda tarjeta «Tu conductor» (decisión de Sofía del 2026-11-03, reemplaza D-10).
1b. **Dado** que el conductor tiene foto, **cuando** su marcador está en el mapa, **entonces** el marcador muestra su foto circular en lugar del ícono del vehículo; sin foto, el marcador sigue igual que hoy (sin iniciales ni datos nuevos).
2. **Dado** que el conductor no tiene foto, **entonces** la tarjeta muestra sus iniciales (nunca la foto de otra persona ni un marcador falso).
3. **Dado** un servicio sin conductor (`solicitado`, buscando), **entonces** la tarjeta no aparece.
4. **Dado** un servicio terminado o cancelado, **entonces** la tarjeta no muestra foto ni resumen (la privacidad del conductor se protege como en el seguimiento de HU12); el nombre sigue disponible en el historial como hoy.
5. Si la carga de la tarjeta falla, el resto del detalle sigue funcionando y la tarjeta muestra «No pudimos cargar a tu conductor» con «Reintentar».
6. **Dado** que el conductor del servicio cambia, **cuando** el cliente vuelve a la pantalla o la recarga, **entonces** ve al nuevo conductor y nunca la foto del anterior (la URL firmada vence en 120 s y el servidor siempre lee el conductor actual).

### RF-06 Ventana emergente del conductor — E2 — ⬜
**EARS:** WHEN el cliente toca la foto o el nombre del conductor, la app SHALL abrir una ventana emergente con la foto grande, el nombre completo y, si corresponde, el resumen regulatorio.
1. Se cierra tocando fuera, con un botón «Cerrar» visible (≥ 44 dp) y con Atrás de Android.
2. Lector de pantalla: el contenido se anuncia y el foco vuelve a la tarjeta al cerrar.
3. Nombres largos se ajustan en varias líneas sin cortar el botón de cierre.

### RF-07 Quién puede ver la foto de un conductor — E2 — ⬜
**EARS:** La foto de un conductor SHALL ser visible únicamente para (a) el propio conductor, (b) el cliente dueño de un servicio activo asignado a ese conductor y (c) el administrador, **con sus propias herramientas de administración** (esta HU no entrega endpoint ni pantalla para eso).
1. El cliente **no envía** el id del conductor: pide `GET /servicios/:id/conductor` y el servidor deriva el conductor del servicio, comprobando que el servicio pertenece al cliente autenticado.
2. Servicio inexistente, ajeno, sin conductor o fuera de los estados permitidos → el mismo 404 genérico (no revela si existe).
3. Ningún otro endpoint devuelve la ruta ni la URL de la foto de un tercero; el bucket no tiene políticas para usuarios de la app.

### RF-08 Resumen regulatorio simulado — E3 — ⬜
**EARS:** IF el interruptor `RESUMEN_REGULATORIO_ACTIVO` está encendido (RF-14) AND el conductor tiene `estado_verificacion = 'verificado'` THEN el detalle y la ventana emergente SHALL mostrar el resumen: «Antecedentes judiciales: 0», «RUNT: Licencia vigente», «SIMIT: 0 multas» y el pie «Verificado al aprobar su cuenta» (con la fecha de aprobación si existe).
1. **Dado** un conductor `verificado`, **entonces** se muestran las tres líneas y el pie.
2. **Dado** un conductor `pendiente`, `rechazado`, `suspendido`, `aprobado` u otro valor, o sin estado, **entonces** no se muestra el resumen ni mensaje que lo insinúe.
3. **Dado** una fecha de aprobación disponible, **entonces** el pie añade « · 12 de oct. de 2026 » en formato local; **sin** fecha, solo el texto base. Hoy no existe esa fecha (ver diagnóstico): se muestra sin fecha.
4. **Dado** un conductor anonimizado (HU33), **entonces** no se muestra el resumen aunque conserve `verificado`. La señal de «cuenta eliminada» es **cualquiera** de: nombre completo «Cuenta eliminada» (la anonimización pone `nombre='Cuenta'`, `apellido='eliminada'`) o `rostro_verificado = false`.
5. El texto es **simulado**: no consulta ningún servicio externo; está rotulado como simulado en el código (RF-09).
6. **Dado** que la respuesta del servidor trae `simulado: true`, **entonces** la ventana (y la tarjeta si muestra el resumen) lleva el rótulo visible «Información de demostración». La app lo pinta **solo cuando el servidor lo indica**; con `simulado: false` no aparece.

### RF-09 Un solo lugar para el resumen — E3 — ⬜
**EARS:** El contenido del resumen SHALL definirse en un único puerto del backend, con una implementación simulada, de modo que HU27, HU34 y HU35 lo reemplacen por datos reales sin cambiar la interfaz.
1. El backend entrega `resumenRegulatorio` como lista de ítems `{ fuente, etiqueta, valor }` más `pie` y `verificadoAl`; la app solo los pinta y **no contiene** ninguno de esos textos.
2. Una prueba de contrato falla si los textos del resumen aparecen fuera de la implementación simulada (ni en la app ni en otros archivos del backend).
3. La respuesta lleva `simulado: true` mientras la fuente sea la implementación simulada (la app lo traduce en el rótulo de RF-08.6); la implementación simulada lleva el rótulo `SIMULADO` en su nombre de archivo, clase y comentario.

### RF-10 Eliminación de cuenta (HU33) — E3 — ⬜
**EARS:** WHEN una cuenta se elimina, el sistema SHALL borrar su foto de perfil del almacenamiento y la base antes de anonimizar, con el mismo `BorrarFotoPerfil` que usa «Quitar foto» (RF-13).
1. **Dado** una persona con foto que elimina su cuenta, **entonces** no queda ningún objeto bajo `<user_id>/` ni fila en `fotos_perfil`.
2. **Dado** que el borrado falla, **entonces** la solicitud queda marcada como fallida en el paso `foto_perfil` y el reintento existente de HU33 la completa; la operación es idempotente.
3. Un cliente que consulta un servicio cuyo conductor eliminó su cuenta ve «Cuenta eliminada» sin foto ni resumen.

### RF-11 Política de datos y aviso (HU32) — E3 — ⬜
**EARS:** La política de tratamiento de datos SHALL describir la foto de perfil (finalidad, quién la ve, conservación) y el resumen de verificación mostrado al cliente.
1. La redacción dice que el **administrador puede acceder** a la foto, sin prometer una pantalla ni una función concreta. Se ajusta `legal/politica-tratamiento-datos.md` (y, si aplica, el aviso de privacidad y la autorización de antecedentes del conductor) y se sincroniza con `legal:sync` bajo una versión nueva; el aviso al equipo legal lo envía Sofía (ver `tasks.md`).
2. Hasta que la versión nueva esté vigente, la función se puede publicar solo si Sofía lo decide (ver riesgo R-03 en `design.md`).

### RF-12 (eliminado) — Administrador
Eliminado por decisión de Sofía (Q-05): no hay endpoint ni pantalla de administrador para la foto en esta HU. El número no se reutiliza.

### RF-13 Quitar mi foto — E1 — ⬜
**EARS:** WHEN la persona elige «Quitar foto», el sistema SHALL borrar su foto del almacenamiento y de la base y la app SHALL volver a mostrar las iniciales.
1. `DELETE /perfil/foto`: borra todos los objetos bajo `<user_id>/` en `perfiles-fotos` y la fila de `fotos_perfil`, usando el mismo `BorrarFotoPerfil` de la eliminación de cuenta (RF-10).
2. **Idempotente:** sin foto responde `200 { tieneFoto: false, url: null, expiraEnSegundos: 0 }`, sin error. Repetir la llamada no falla.
3. Comparte el límite de ritmo de RF-04.4 (mismo contador que subir).
4. Mismas restricciones de rol y cuenta que subir (RF-04.5).
5. **Dado** que la persona confirma «Quitar foto», **cuando** el servidor responde, **entonces** el avatar muestra iniciales de inmediato. Hay una confirmación breve («¿Quitar tu foto de perfil?») con «Quitar» y «Cancelar».
6. **Dado** un fallo (red, almacenamiento), **entonces** la foto actual se conserva en pantalla, hay mensaje en español y se puede reintentar. Si el archivo se borró pero la fila no (o al revés), el reintento termina el trabajo.
7. Tras quitarla, el cliente con un servicio asignado ve las iniciales del conductor en la siguiente carga (la URL ya entregada vive ≤ 120 s).
8. **Excepción (RF-15, 2026-11-04): el conductor no puede quitar su foto** (`403 CONDUCTOR_NO_PUEDE_QUITAR`); solo el cliente.

### RF-14 Interruptor del resumen regulatorio — E3 — ⬜
**EARS:** El servidor SHALL leer la variable de entorno `RESUMEN_REGULATORIO_ACTIVO`; IF no está definida o su valor no es exactamente `true` THEN `resumenRegulatorio` SHALL ser `null` siempre.
1. Apagado por defecto (sin variable = apagado; `TRUE`, `1`, `yes`, espacios u otros valores = apagado).
2. Con el interruptor apagado, foto y nombre funcionan igual y no queda hueco ni texto sobre el resumen.
3. Se enciende solo en el `backend/.env` de quien pruebe (M-14) o cuando se cumpla el checklist de salida a producción del `README.md`.

### RF-15 Foto obligatoria del conductor — E4 (cambio del 2026-11-04, por la auditoría de Melody) — ⬜
**EARS:** La foto de perfil SHALL seguir siendo opcional para el cliente. Para el conductor, un conductor SHALL poder cambiar su foto pero no quitarla; y WHILE el interruptor `FOTO_CONDUCTOR_OBLIGATORIA` esté encendido, un conductor sin foto SHALL NOT poder ponerse «disponible» ni recibir ofertas de servicios nuevos.
1. **A — no quitar (vale desde ya, sin interruptor):** `DELETE /perfil/foto` con rol conductor responde `403 CONDUCTOR_NO_PUEDE_QUITAR` («Como conductor no puedes quitar tu foto de perfil. Puedes cambiarla por otra»), con o sin foto, sin gastar cupo y sin tocar nada. La app del conductor no muestra «Quitar foto». La eliminación de cuenta (HU33) sigue borrando la foto (usa `BorrarFotoPerfil`, no este endpoint).
2. **B — interruptor `FOTO_CONDUCTOR_OBLIGATORIA`** (apagado por defecto; solo el valor exacto `true` lo enciende; cambiarlo exige recrear el contenedor). Apagado, nada cambia para nadie y no se consulta nada.
3. **B1 — ponerse en línea:** encendido, `PATCH /didit/licencia/disponibilidad` con `en_linea: true` responde `403 FOTO_CONDUCTOR_REQUERIDA` si el conductor no tiene foto («No puedes ponerte en línea: debes subir tu foto de perfil…»). La comprobación va después de las de verificación y datos bancarios. **Pausar nunca la exige.**
4. **B2 — ofertas nuevas:** encendido, el cron de asignación (HU08) solo ofrece servicios sin conductor (`solicitado`) a conductores con foto. Si ninguno de los más cercanos la tiene, busca entre todos los disponibles. **No toca servicios ya asignados o en curso** (el conductor los termina con normalidad) **ni cambia la disponibilidad de nadie**: el cron no escribe nada.
5. **Falla cerrado:** si no se puede comprobar la foto (base caída), «ponerse en línea» responde 503 y el cron no ofrece nada esa ronda (reintenta al minuto).
6. **No quedar sin foto al cambiarla:** el cambio sube el archivo nuevo, cambia la fila y solo después borra el anterior; si algo falla en cualquier paso, la foto anterior queda completa (fila y archivo). Una foto inválida no toca la vigente. La app conserva la foto anterior en pantalla si el cambio falla.
7. **Antes de encender:** correr `sql/conductores-sin-foto.sql` (cuántos quedarían excluidos), avisarles y esperar el texto legal de HU45 (parte C, ver `legal-borrador.md`). Conductores ya verificados sin foto quedarían sin poder ponerse en línea ni recibir ofertas nuevas hasta subirla.

### RF-16 Retirar una foto indebida (soporte) — E4 — ⬜
**EARS:** WHEN soporte necesite retirar una foto de perfil indebida, el equipo SHALL poder hacerlo con un comando que exija el id de la cuenta y un motivo, y que por defecto solo simule.
1. `npm run soporte:foto-hu44 -- --usuario <uuid> --motivo "<texto ≥ 10 caracteres>"` simula; con `--confirmo` borra los archivos de `perfiles-fotos/<uuid>/` y la fila (mismo borrado de «Quitar foto»). Idempotente.
2. No imprime rutas, URLs ni la imagen; avisa si el conductor tiene un servicio en curso (lo termina con normalidad). Imprime una línea `REGISTRO …` con fecha, id, rol y motivo, para el registro de soporte del equipo.
3. Un conductor sin foto, con la regla RF-15 encendida, queda sin poder ponerse en línea ni recibir ofertas nuevas hasta subir otra. Con la regla apagada puede seguir trabajando sin foto (solo se ven iniciales).
4. **No es una pantalla de administrador** (RF-12 sigue eliminado): lo ejecuta quien tenga la llave de servicio, desde `backend/`. Limitación declarada: el registro queda en la consola/registro del equipo, no en una tabla de auditoría.

---

## 2. Casos borde

| # | Caso | Comportamiento esperado |
|---|---|---|
| B1 | Sin foto | Iniciales (o ícono sin nombre); «Agregar foto» |
| B2 | Foto fallida (subida) | Se conserva la anterior; mensaje claro; «Reintentar» |
| B3 | Foto fallida (carga) | Iniciales + toque para reintentar; sin imagen rota |
| B4 | Permiso de cámara denegado | Mensaje «Necesitamos la cámara para tomar tu foto» con «Abrir ajustes»; la galería sigue disponible |
| B5 | Permiso de galería denegado (solo donde el sistema lo pida) | Mensaje equivalente con «Abrir ajustes»; la cámara sigue disponible |
| B6 | Permiso denegado «para siempre» | Solo se ofrece «Abrir ajustes» (no se vuelve a pedir en bucle) |
| B7 | Sin conexión al subir | «Sin conexión. Revisa tu internet e inténtalo de nuevo»; nada queda a medias; no se encola |
| B8 | Sin conexión al ver | Se conserva lo ya cargado; si no hay nada, iniciales; la pantalla no se bloquea |
| B9 | Cambio de conductor | Ver RF-05.6 |
| B10 | Conductor no verificado | Foto y nombre sí; resumen no (RF-08.2) |
| B11 | Conductor o cliente anonimizado | «Cuenta eliminada», sin foto ni resumen |
| B12 | URL firmada vencida mientras la pantalla está abierta | Al fallar la carga se pide una nueva una vez; si falla, B3 |
| B13 | Android destruye la actividad mientras la cámara está abierta | Se recupera el resultado pendiente al volver (`getPendingResultAsync`) |
| B14 | Archivo enorme, HEIC, PNG, GIF o no imagen | Rechazo con código estable; la app no los envía (re-codifica a JPEG) |
| B15 | Dos dispositivos cambian la foto a la vez | Gana la última escritura; el archivo perdedor se borra; sin huérfanos |
| B16 | Falla la base tras subir el archivo | Se borra el archivo nuevo (compensación) y se responde error; la foto anterior queda intacta |
| B17 | Cliente intenta ver al conductor de otro servicio | 404 genérico |
| B18 | Rol administrador o sin rol abre `PUT` o `DELETE /perfil/foto` | 403 |
| B19 | Quitar foto sin tener foto, o dos veces seguidas | 200 sin error (idempotente) |
| B20 | Quitar foto con falla de red o de Storage | Se conserva la foto en pantalla; mensaje; el reintento termina el borrado |
| B21 | Android 13+ con selector de fotos del sistema: no aparece el recorte cuadrado | La app recorta ella misma a cuadrado antes de subir (R-13) |
| B22 | Interruptor `RESUMEN_REGULATORIO_ACTIVO` apagado | `resumenRegulatorio: null`, aunque el conductor sea `verificado` |
| B23 | Resumen simulado encendido | Rótulo «Información de demostración» visible |

## 3. Requisitos no funcionales

- **RNF-01 Privacidad:** bucket privado, ruta opaca, URL firmada ≤ 300 s, sin registro de rutas ni URLs en logs, sin EXIF. La foto no se usa para reconocimiento ni se mezcla con HU31.
- **RNF-02 Seguridad:** la tabla `fotos_perfil` no es legible ni escribible por `anon`/`authenticated` (solo `service_role`); la ruta se valida contra el `user_id` en la base y en el código; subida y lectura con el usuario del token, nunca con ids del cuerpo.
- **RNF-03 Rendimiento:** subida ≤ 2 MB (típico 60–150 KB tras redimensionar); la tarjeta del conductor no bloquea el detalle (carga aparte con esqueleto).
- **RNF-04 Accesibilidad:** etiquetas, áreas ≥ 44 dp, foco al abrir/cerrar la ventana, contraste con tokens de `tema`.
- **RNF-05 Datos reales:** nada de personas, fotos ni textos de ejemplo en la app; el único dato simulado es el resumen regulatorio y está rotulado.
- **RNF-06 Mantenibilidad:** arquitectura limpia (dominio / aplicación / infraestructura / presentación) como el resto del backend; reutilizar `prepararFoto`, el analizador JPEG y el limitador de HU13 sin modificarlos.
- **RNF-07 Compatibilidad SDK 58:** sin `manipulateAsync` (deprecado); API contextual de `expo-image-manipulator`.

## 4. Fuera de alcance

- Que el conductor vea la foto del cliente.
- Verificar que la foto sea una cara, comparar con Didit o moderar contenido (ver R-06).
- Datos reales de antecedentes/RUNT/SIMIT (HU27, HU34, HU35) y la fecha real de aprobación.
- Endpoint y pantalla de administrador para ver la foto de un conductor (Q-05; el administrador accede con sus herramientas de administración). El retiro de una foto indebida sí tiene vía de soporte por comando (RF-16).
- Texto legal de la foto obligatoria del conductor (Política de datos y Términos del Conductor): pasa a HU45; ver `legal-borrador.md` §6.
- Frenar a un conductor que ya recibió una oferta antes de encender la regla (la oferta dura 120 s) y moverse entre conductores ya asignados.
- Foto del lavadero (`lavaderos.foto_url`, HU20/HU37) y el catálogo.
- Cola de subidas sin conexión; notificaciones push por cambio de conductor.
- Cambiar la política de aprobación de conductores (el diagnóstico solo lo documenta).
