# HU15 — Reporte de estado inicial con detección de daños (FlashWash)

Cuando el conductor cierra la inspección inicial (HU13), se genera un reporte del estado del vehículo. El conductor lo revisa y lo envía al cliente, que lo acepta o no. Hasta que el cliente lo acepte, el servicio no puede pasar a `en_camino_lavadero`.

## Qué hace y qué no hace la IA

- **Hace:** propone daños (tipo, foto y zona aproximada en una cuadrícula de 3×3) a partir de las fotos confirmadas de la inspección. Prompt actual: `danos-v4`.
- **No hace:** no decide nada. Cada hallazgo de la IA nace `propuesto`, y el conductor tiene que confirmarlo o descartarlo antes de enviar. El cliente nunca ve la confianza, la banda ni los hallazgos descartados.
- **La zona es aproximada.** La app lo avisa al inicio del reporte. Con 11 daños de referencia no se pudo comparar con confianza entre modelos ni entre prompts (ver `resultado-comparativa.md`), así que las bandas de confianza siguen provisionales.
- **Está apagada por defecto.** Solo se enciende con `DANOS_IA_ACTIVA=true` y las tres `VISION_*` completas (https) en `backend/.env`. Si está apagada, falla o pasa el tope, el reporte nace en modo manual y el conductor lo arma a mano. El servicio nunca se bloquea por la IA.

## Flujo

1. **Cierre de la inspección.** Se crea el reporte v1 en `generando` (IA encendida) o en `borrador_manual`. El cierre no espera a la IA: el análisis corre aparte, por lotes, con reintentos, tope de llamadas y de tokens por servicio, y un barrido al arrancar el backend.
2. **Auditoría del conductor.** Ve los hallazgos debajo de cada foto, puede ampliar la foto, confirmar, descartar o agregar a mano. Los revisados quedan en gris con los botones deshabilitados («Cambiar respuesta» para volver a abrirlos). No puede enviar mientras quede un hallazgo `propuesto`.
3. **Envío.** El reporte pasa a `enviado_cliente` y al cliente le llega una notificación. Con la app abierta, recibe además un recordatorio cada 10 minutos. Si pasan 24 h, el reporte se marca «sin respuesta»; se calcula al leer, sin cambiar de estado.
4. **Respuesta del cliente.**
   - Si acepta, con o sin correcciones, el reporte queda `aceptado`, que es terminal e inmutable, también para la llave de servicio. Al conductor le llega una notificación y se habilita «Llevar al lavadero».
   - Si no acepta, el reporte queda `con_discrepancia` y al conductor le llega una notificación. Cuando el conductor ajusta, nace una versión nueva en `borrador_manual`, sin IA, y la anterior queda `reemplazado`.
   - Al tercer rechazo el reporte queda escalado y la salida es el administrador (ver abajo).

**Notificaciones.** Se guardan en la tabla `notificaciones` y llegan en tiempo real por Supabase Realtime con la app abierta. Quedan en «Notificaciones» y se marcan como leídas, no se borran. La campana cuenta las no leídas. Sin push con la app cerrada.

**Candado y botón.** El rol conductor no puede pasar a `en_camino_lavadero` sin un reporte aceptado. Lo impiden el backend (`PrecondicionReporteAceptado`, que falla cerrado) y la base (`ES424`, migración C). El botón «Llevar al lavadero» se ve deshabilitado, con el motivo, hasta que el reporte esté aceptado.

## Instructivo del administrador, sin pantalla

Cuando el cliente no responde, o el reporte escaló al tercer rechazo, el administrador mueve el servicio con la transición de HU09:

1. Entra con una cuenta de administrador (existe en `administradores`) y obtiene su `access_token`. Por ejemplo: `POST <SUPABASE_URL>/auth/v1/token?grant_type=password` con la clave pública y su correo y contraseña.
2. Llama a `POST <URL_DEL_BACKEND>/servicios/<id-del-servicio>/transicion` con `Authorization: Bearer <access_token>` y este cuerpo:
   `{ "estadoEsperado": "inspeccion_inicial", "estadoDestino": "en_camino_lavadero", "motivo": "<al menos 10 caracteres; por ejemplo: Cliente sin respuesta tras 24 h, autorizado por teléfono>" }`
3. La respuesta es `200` con `resultado: "cambiado"`, o `"idempotente"` si ya estaba. Da `409` si el servicio ya cambió de estado y `400` si el motivo es muy corto.
4. Para comprobar, `GET <URL_DEL_BACKEND>/admin/servicios/<id>/trazabilidad` muestra el cambio con actor `admin` y el motivo.

El administrador no acepta el reporte por el cliente: el reporte queda sin aceptar y eso se ve en la trazabilidad. Debe tener autorización (por ejemplo, una llamada al cliente) y escribirla en el motivo.

## Cómo cambiar de modelo

1. En `backend/.env`, cambiar `VISION_BASE_URL`, `VISION_MODEL` y `VISION_API_KEY`. El modelo tiene que ser compatible con OpenAI y admitir imágenes.
2. Reiniciar el backend.
3. Antes de usarlo con clientes, medirlo con la comparativa (ver Scripts), reutilizando las fotos ya marcadas. Comprobar también la privacidad del proveedor: las fotos llevan placa.

Las opciones `DANOS_*` (tiempo máximo, topes de llamadas y tokens, rondas, alerta mensual de gasto) están explicadas en `backend/.env.example`. La alerta solo deja una advertencia en el log y pasa los reportes nuevos a modo manual.

## Código

- **Backend:** `backend/src/reportes-inicial/` (Clean Architecture; el módulo se registra en `AppModule`). Rutas: `servicios/:id/reporte-inicial` (crear, ver, hallazgos, enviar, ajustar, responder, visto, URL firmada de foto) y `reportes-inicial` (pendientes, avisos, notificaciones y marcar leída). Los logs solo llevan códigos: nunca fotos, llaves ni la respuesta del modelo.
- **App:** `frontend/src/features/reporte-inicial/`, la pantalla del conductor `app/reporte-inicial/[servicioId].tsx` y la del cliente `app/(app)/servicios/[id]/reporte.tsx`.
- **Migraciones:** `supabase/migrations/20261016000000…000300` (A tablas, B candados y funciones, C candado de estado, D anonimización) y `20261018000000…000100` (E notificaciones, F tipo `reporte_aceptado`). Cada una tiene su `sql/X-verificar.sql` y `sql/X-reversa.sql`. El resultado está en `resultado-migraciones.md`.

## Scripts (`backend/scripts/`, se corren desde `backend/`)

| Script | Para qué | ¿Escribe? |
|---|---|---|
| `npm run test:hu15` (`probar-flujo-hu15.mjs`) | Prueba de integración del flujo completo con cuentas desechables y la IA apagada. `--prueba-en-seco` primero, luego `--confirmo`. `--con-eliminacion` exige `HU15_MD5_ANONIMIZAR`, copiado de la salida de `sql/D-verificar.sql`. | Sí, en la base de pruebas, y limpia lo suyo |
| `crear-servicio-prueba-hu15.mjs <carpeta>` | Crea un servicio de prueba con fotos de una carpeta fuera del repo, para probar el reporte desde la app sin volver a tomar fotos. En seco por defecto; `--confirmo` lo crea. | Sí, con `--confirmo` |
| `descargar-fotos-inspeccion-hu15.mjs <id> <carpeta>` | Baja las fotos confirmadas de una inspección a una carpeta fuera del repo, con un `verdad.json` borrador que hay que corregir a mano. Sirve para reutilizar las mismas fotos al cambiar de modelo. | Solo en disco |
| `comparar-detectores-hu15.mjs <carpeta> --modelos=…` | Comparativa de modelos contra la verdad marcada por una persona: detección, ubicación, falsos positivos, costo y tiempo. En seco por defecto; `--llamadas-reales --confirmo` llama al proveedor (cuesta dinero y manda fotos). | No |

Ningún script imprime llaves, tokens ni fotos, ni acepta carpetas de fotos dentro del repositorio.

## Pendiente

- Pruebas manuales en Expo Go (T37, T42).
- Informe de privacidad para Credilondon (T45).
- Calibrar las bandas de confianza con más daños de referencia (T43).
- Notificaciones push con la app cerrada.
