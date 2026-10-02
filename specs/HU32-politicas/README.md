# HU32 · Políticas legales, aceptación y verificación de identidad

Guía para el equipo. El detalle por requisito, diseño y tarea está en [requirements.md](requirements.md), [design.md](design.md) y [tasks.md](tasks.md).

> **Los 7 documentos son borradores para revisión legal** (llevan marcadores `[...]` y la leyenda de borrador). Se integraron así por decisión del equipo; la revisión de la empresa aliada o de un abogado está pendiente (T27).

## Qué hace

- **Documentos legales versionados** en `legal/*.md` (fuente única), con rutas públicas `GET /legal` y `GET /legal/:documento` y un sitio público: <https://lavado-legal.vercel.app>.
- **Aceptaciones** en `aceptaciones_politica` con tipo, versión, fecha y hora, y RLS. El registro y «Completa tu registro» envían `aceptaciones: [...]` según el rol (cliente 2, conductor 3); **la versión la pone el servidor**.
- **Re-aceptación:** si cambia la versión de un documento del registro, la sesión trae `politicasPendientes`, la app muestra «Actualizamos nuestras políticas» y la API responde `403` a todo lo demás hasta que se acepte.
- **Autorización biométrica antes de Didit y del OCR** (`@RequiereAceptacion('biometria')`). El OCR ya no es público.
- **Verificación de identidad obligatoria** («Verifica tu identidad») antes del Home. El administrador no pasa por ella.
- **Seguridad:** el perfil y la verificación salen de `clientes`/`conductores`, no de `user_metadata`; sin respaldo desde el token ni imágenes de ejemplo en Didit; logs sin datos personales; menores de 18 años rechazados.
- **Retención:** las fotos de cédula y rostro se borran a los 30 días (en nuestras tablas, en el bucket `identidad` y en Didit).

## Para quien desarrolla otras HU

| Cambio | Qué debes hacer |
|---|---|
| `POST /auth/register` y `/auth/complete-registration` | Ya no reciben `aceptaTerminos`/`aceptaPrivacidad`, sino `aceptaciones: ["terminos", ...]` |
| Sesión y `GET /me` | Traen `identidadVerificada` y `politicasPendientes`; `profileCompleted` sale de la tabla |
| `/didit/*` y `POST /ocr/process-id` | Exigen sesión y la autorización biométrica vigente (`403` si falta) |
| **HU06 (solicitar servicio)** | **Debe exigir `identidadVerificada = true` en su endpoint** (RF-38), leída de `clientes`/`conductores` en el backend, y responder `403` si no se cumple |
| Dependencias | Backend: `@nestjs/schedule`. App: `react-native-markdown-display`. Sitio: `marked` |

### Contrato para HU28 (política de servicio)

`servicio` **no** se acepta al registrarse: lo pide HU28 antes de la primera solicitud. Con el token del cliente:

```http
GET  /legal/politica-servicio-cancelacion
→ 200 { "tipo":"servicio", "slug":"politica-servicio-cancelacion", "titulo":"…", "version":"1.0", "vigenteDesde":"…", "contenido":"# …" }

GET  /aceptaciones/estado?tipo=servicio
→ 200 { "aceptada": false, "versionVigente": "1.0", "versionAceptada": null }

POST /aceptaciones   { "tipo": "servicio" }
→ 201 { "tipo":"servicio", "version":"1.0", "aceptadoAt":"2026-10-01T15:04:05.000Z" }
```

Un tipo que no corresponde al rol, o que no existe, responde `400`. Aceptar dos veces no duplica. `servicio` nunca aparece en `politicasPendientes` ni bloquea el login.

## Configuración de cada integrante

1. **`frontend/.env.local`:** agregar `EXPO_PUBLIC_LEGAL_URL=https://lavado-legal.vercel.app` (ya está en `frontend/.env.example`). Sin ella el visor funciona, pero no muestra «Ver en la web».
2. **`EXPO_PUBLIC_API_URL`** debe ser una dirección que el celular alcance (misma Wi-Fi que el computador que corre el backend). Si quedó la IP de otra red, la app muestra «No se pudo conectar con el servidor». Cámbiala y reinicia Expo con `npx expo start --clear`.
3. **Llave de Didit rotada:** la anterior fue revocada. Cada quien pone la nueva (compartida solo por privado) en `backend/.env` y en su Docker. Nunca en el chat ni en el repositorio.
4. **Usar npm 11** al instalar dependencias (`npx npm@11 install <paquete>`). Con npm 10.9 el `package-lock.json` cambia solo (agrega o quita entradas opcionales) y aparecen diferencias que nadie hizo.
5. **Opcional:** `RETENCION_BIOMETRICOS_DIAS` en `backend/.env` (por defecto `30`).
6. El backend debe correr **esta versión** (o `develop` actual). Con una versión anterior, la app no encuentra `/legal`.

## Cómo sincronizar y publicar documentos

Los documentos viven en `legal/`. La base se actualiza con el script (desde `backend/`, con el `.env`):

```bash
npm run legal:sync -- --simular      # muestra el plan, no escribe nada
npm run legal:sync                   # inserta y activa las versiones nuevas
npm run legal:sync -- --excluir terminos,privacidad   # deja fuera esos tipos
```

Reglas del script:
- Lee el título y la versión del encabezado de cada archivo (`# Título`, `- **Versión:** x.y`).
- **Si cambias el contenido de un documento, debes subir su versión.** Si el contenido cambió con la misma versión, el script falla (la versión es la que se registra al aceptar).
- Una versión menor que la activa también falla.
- Al activar una versión nueva, la anterior queda inactiva (se conserva como historial).

**Publicar una versión nueva:**
1. Edita el `.md` y sube la versión en su encabezado.
2. `npm run legal:sync -- --simular` y revisa el plan.
3. `npm run legal:sync`.
4. Efecto: quien tenga cuenta de un rol que acepta ese documento verá «Actualizamos nuestras políticas» en su próximo ingreso. `servicio` y `biometria` no entran en esa pantalla: se piden en su momento. El `aviso` no se acepta.

> `legal:sync` escribe en la base **compartida**. Antes de usarlo, asegúrate de que el código que lee esas versiones ya esté en `develop`.

El **sitio público** se construye desde `legal/` (`legal/site/build.mjs`, configurado en `vercel.json`) y se actualiza solo en cada despliegue de Vercel. Prueba local: `npm ci --prefix legal/site && npm run build --prefix legal/site` y abre `legal/site/dist/index.html`.

### Despliegue del sitio en Vercel (plan Hobby)

- Proyecto `lavado-legal`; la rama de producción es `develop` (Settings → Environments → Production → Branch Tracking).
- El plan Hobby **no permite desplegar commits de otras personas en un repositorio privado**: si el último commit de `develop` lo hizo alguien distinto del dueño del proyecto, Vercel marca el despliegue como «Blocked». **La URL pública no se cae**: sigue sirviendo el último despliegue que sí se publicó.
- Para que no construya con cada cambio ajeno, en Settings → Git → **Ignored Build Step**:

  ```bash
  [ "$VERCEL_GIT_COMMIT_AUTHOR_LOGIN" != "sofiaespinosaj" ] || git diff --quiet HEAD^ HEAD -- legal vercel.json
  ```

  Sale con código 0 (omite el despliegue) si el autor no es el dueño o si no cambió `legal/` ni `vercel.json`; sale con 1 (construye) solo cuando el dueño cambia los documentos.
- Para publicar un cambio de `legal/` hecho por otra persona, el dueño del proyecto debe hacer el último commit sobre `develop` (aunque sea vacío: `git commit --allow-empty -m "chore: publicar sitio legal"`), o usar un Deploy Hook desde Settings → Git.

## Retención de biométricos

- `RetencionBiometricosService` corre todos los días a las 3 a. m. (hora de Colombia) y al arrancar la API. Procesa **todo lo vencido**, no solo lo del día.
- Por cada verificación con más de `RETENCION_BIOMETRICOS_DIAS` días: vacía la foto, borra las URLs de cédula y rostro de `clientes`/`conductores`, borra `identidad/<user_id>/*` y pide a Didit borrar la sesión (`DELETE /v3/session/{id}/delete/`). **No** cambia el resultado ni `rostro_verificado`.
- Si Didit falla, deja `borrado_error` y reintenta en la siguiente ejecución. Las verificaciones anteriores a HU32 no tienen `didit_session_id`: Didit las borra con su retención de 1 mes.
- **Cómo probarla:**
  - Con fecha simulada (sin tocar datos): `cd backend && npx vitest run src/retencion`.
  - Manual, **solo con una cuenta de prueba**: crea una verificación de prueba en `verificaciones_rostro`, ponle `created_at` de hace 31 días, reinicia el backend y busca en el log «Retención: 1 verificaciones procesadas». Después, la fila debe tener `fotos_eliminadas_at` y la foto vacía. El log nunca trae datos personales.

## Pruebas

| Qué | Comando |
|---|---|
| Backend, unitarias | `cd backend && npm test` |
| Backend, e2e | `cd backend && npm run test:e2e` |
| RLS contra Supabase (15 casos, con cuentas temporales) | `cd backend && npm run test:rls` |
| App | `cd frontend && npm test` |

## Paso de integración (ejecutado el 2026-10-02)

1. PR #8 mergeado a `develop` (por Natalia).
2. `npm run legal:sync` sin exclusiones: `terminos 2.0` y `privacidad 2.0` quedaron activos; las `1.0` quedaron inactivas.
3. Verificado con cuentas de prueba (borradas): registro de cliente → `terminos 2.0` + `privacidad 2.0`; registro de conductor → `terminos_conductor 1.0` + `privacidad 2.0` + `antecedentes 1.0`; una cuenta con solo `1.0` ve `politicasPendientes: ["terminos","privacidad"]`, recibe `403` en `/me` y entra al aceptar.
4. Efecto en las cuentas existentes: 8 clientes verán «Actualizamos nuestras políticas» (términos y política de datos); 4 conductores también (1 solo la política de datos, 3 los tres documentos).

## Cuidado con `main`

El PR #6 llevó HU32 a `main` y el PR #7 lo **revirtió**. Git considera esos commits ya integrados: si más adelante se une `develop` a `main` sin más, HU32 **no vuelve**. Antes de ese PR hay que **revertir el revert** (en GitHub, el botón «Revert» del PR #7, que crea un PR nuevo) y recién después unir `develop`.

## Estado

- [x] Aceptaciones con tipo, versión, fecha y hora; RLS activo (`npm run test:rls`).
- [x] Un cambio de versión obliga a re-aceptar.
- [x] La autorización biométrica se exige antes de cualquier llamada a Didit u OCR.
- [x] La retención está probada con fecha simulada.
- [x] Ya no existen los textos provisionales de HU01.
- [x] Los documentos se ven en la app y en la URL pública sin sesión.
- [x] Las pruebas del backend pasan.
- [ ] **Revisión legal (T27):** completar los marcadores `[...]` (lista en `legal/README.md`), decidir plazos y tarifas, firmar los contratos de transmisión o DPA y enviar los 7 documentos a revisión. Al publicar cada versión definitiva, subir su versión y correr `legal:sync`.
- [ ] **Quitar el tipo de sangre** de `clientes`/`conductores` y de `user_metadata`: HU aparte. Los documentos dicen que no se guarda.
