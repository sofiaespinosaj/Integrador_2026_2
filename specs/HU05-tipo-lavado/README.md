# HU05 — Selección del tipo de lavado

Como cliente, quiero seleccionar el tipo de lavado (de básico a premium «10/10») y el vehículo, para adaptar el servicio a mi vehículo. **Must Have.**

- **Rama:** `feature/HU05-tipo-lavado` (incluye el commit `987c174` de Santiago García, integrado por merge).
- **Documentos:** [diagnostico.md](diagnostico.md) · [investigacion-rls-vehiculos.md](investigacion-rls-vehiculos.md) · [requirements.md](requirements.md) · [design.md](design.md) · [tasks.md](tasks.md).

## Qué hace (y qué no)

El cliente abre **Reservar lavado**, ve el catálogo (nombre, descripción y precio en pesos colombianos, de menor a mayor), elige uno de **sus** vehículos y un tipo de lavado, y pulsa **Continuar**. La app guarda la selección en memoria y muestra «Siguiente paso: dirección y hora (próximamente)».

**No crea ningún servicio ni escribe en la base de datos.** Eso es la HU06. El precio lo lee siempre el backend de `tipos_lavado`; el cliente no puede enviar precios (ninguna ruta de esta HU recibe cuerpo).

## API

Ambas rutas: JWT, **solo rol `cliente`**, sin cuerpo. Errores: 401 sin sesión, 403 para conductor/administrador, sin rol o con políticas pendientes.

| Ruta | Respuesta 200 |
|---|---|
| `GET /servicios/catalogo` | `[{ id, nombre, descripcion \| null, precioBase }]`, solo activos, de menor a mayor precio. `precioBase` es un número (COP). |
| `GET /servicios/vehiculos` | `[{ id, placa, marca, linea, modelo, color }]` del cliente autenticado (los últimos cuatro pueden ser `null`). No sale ningún otro dato del vehículo ni del propietario. |

`POST /servicios/solicitar` (stub de la rama original) se eliminó.

## Base de datos

Migraciones de esta HU (ya aplicadas por Sofía el 2026-10-04):

- `supabase/migrations/20261005000000_hu05_vehiculos_select.sql` — política `cliente_ve_sus_vehiculos` (solo SELECT, `cliente_id = (select mi_cliente_id())`). La escritura de `vehiculos` por token sigue sin políticas a propósito.
- `supabase/migrations/20261005000100_hu05_tipos_lavado_pruebas.sql` — tipos de prueba (ver abajo).

## Qué necesita saber la HU06

La HU06 (dirección, hora e instrucciones de acceso) recibe la selección desde la app:

```ts
// frontend/src/features/servicios/application/SeleccionLavadoContext.tsx
const { seleccion } = useSeleccionLavado();
// seleccion: null | {
//   tipoLavadoId: string,   // uuid de tipos_lavado
//   vehiculoId: string,     // uuid de un vehículo del cliente
//   resumen: { tipoNombre, precioMostrado, vehiculoEtiqueta }  // SOLO para pintar
// }
```

Reglas:

1. **Si `seleccion` es `null`, redirigir a `/reservar-lavado`.** La selección vive solo en memoria y se descarta al cerrar sesión o cambiar de usuario.
2. **Solo los IDs son la selección.** `resumen` **no se envía** al backend ni se usa para decidir nada.
3. **El precio nunca viaja del cliente.** El backend de la HU06 debe leerlo de `tipos_lavado`; en la base ya existe el trigger de `servicios` que toma el precio del catálogo.
4. **El backend debe verificar** que el tipo existe y está activo, y que el vehículo pertenece al cliente (no confiar en el `vehiculoId` recibido).
5. **Exigir `identidadVerificada = true`** (la HU05 no lo exige: solo lee el catálogo). Hoy el Home solo se muestra con identidad verificada.
6. **Pendiente para la HU06 en la base:** el INSERT en `servicios` (política `cliente_solicita_servicio` o un repositorio con llave de servicio) y la lectura del conductor sobre vehículos (`conductor_ve_vehiculos_asignados`). Ninguna existe hoy en la base. Habrá que reconciliarlas con una migración nueva.
7. El 400 por campo extra (`forbidNonWhitelisted` del `ValidationPipe` global) se probará en la HU06, que sí tendrá DTO.
8. La HU28 (política de servicio antes de solicitar) y la HU33 (eliminación de cuenta) quedan fuera.

## Valores provisionales pendientes de Credilondon

Los tipos de lavado de prueba **no son valores finales**. La tabla no tiene columna para marcarlos; este README y el comentario de la migración son el registro.

| Tipo | Precio | Estado |
|---|---|---|
| Estándar | $ 45.000 | **Provisional** (nombre, descripción y precio) |
| 10/10 | $ 90.000 | **Provisional** (nombre, descripción y precio) |
| Lavado Básico | $ 30.000 | Ya estaba en la base; **confirmar** valores finales |
| Lavado Premium | $ 60.000 | Ya estaba en la base; **confirmar** valores finales |

> **Las descripciones provisionales deben quitarse cuando Credilondon confirme los valores.** Las de Estándar y 10/10 terminan en «[Descripción provisional de prueba]». Al confirmar: actualizar nombre, descripción y precio de esas dos filas (y de las otras dos si cambian) y quitar esa marca. Además, los nombres no son uniformes («Lavado Básico», «Lavado Premium» frente a «Estándar», «10/10»): decidir el criterio.

## Posible requisito futuro: SOAT vencido

La HU05 deja elegir **cualquier** vehículo registrado y no mira el SOAT. Como el conductor mueve el vehículo, podría hacer falta bloquear o avisar cuando el SOAT esté vencido (el dato ya existe en `vehiculos.soat_info`, HU04). No está en el backlog; queda anotado para que el equipo decida.

## Cómo probarla

Backend (desde `backend/`):

```powershell
npm test            # unitarias
npm run test:e2e    # e2e (hay 1 fallo previo, ver Notas: el 429 del registro número 11)
npm run test:rls    # contra Supabase real: crea y borra cuentas y filas temporales
```

> **Docker monta `./backend/dist`.** Tras cambiar el backend: `npm run build` en `backend/` y `docker restart lavacarti-backend`. Si no, el celular habla con la compilación anterior.

App (desde `frontend/`): `npx tsc --noEmit`, `npm test`, `npx expo lint`. Prueba manual en Expo Go (celular físico, `EXPO_PUBLIC_API_URL` apuntando a la IP de la red):

1. El catálogo muestra los tipos de menor a mayor con precio `$ 30.000 … $ 90.000`.
2. Elegir tipo y vehículo muestra el resumen; «Continuar» muestra «Siguiente paso: dirección y hora (próximamente)» y no navega. Cambiar una elección oculta el texto.
3. Cliente sin vehículos: aviso, «Registrar vehículo», registrar y volver: el vehículo aparece sin reiniciar la app.
4. Modo avión: mensaje en español con «Reintentar»; lo ya elegido se conserva.
5. Conductor y administrador no ven el botón; por API reciben 403.
6. Cerrar sesión (desde Perfil) y entrar con otra cuenta no conserva la selección.
7. Un cliente solo ve sus vehículos.
8. **Encabezado fijo:** al desplazar la lista, el título y la flecha no quedan bajo la hora.
9. **Pantalla angosta (~320 dp):** ningún texto se sale de las tarjetas de vehículo, de lavado ni del resumen.

## Interfaz (cambios compartidos)

- **Home:** se quitó «Tu rol: …». El cliente ve una tarjeta de acción («¿Listo para tu lavado?», con «Reservar lavado») y ya no ve «Cerrar sesión» en el Home (la tiene en Perfil). Conductor y administrador no cambian y conservan «Cerrar sesión» (el administrador no tiene Perfil).
- **`core/ui/tema.ts`:** nueva escala `tipografia` (título 30, sección 20, cuerpo 15, etiqueta/detalle 14, ayuda 12). Fuente única: la del sistema (ninguna pantalla define `fontFamily`). Aplicada solo a lo de la HU05; las demás pantallas siguen con tamaños propios (13, 15, 17, etc.).
- **`core/ui/FondoLavado.tsx`:** props opcionales `encabezadoFijo` y `onVolver` (barra superior fija con flecha). Sin ellas, login, registro, Perfil y las demás pantallas no cambian.

## Notas conocidas (fuera del alcance de la HU05)

- **La migración de HU03 no coincide con la base** (`user_id` frente a `cliente_id`, políticas ausentes). `tipos_lavado`, `clientes` y varias políticas existen en la base sin migración en el repo.
- `GET /vehiculos` (HU03) no tiene `@Roles('cliente')`; HU03 también lee `user_metadata` al crear la fila de `clientes` y registra el `userId` en un log.
- **El OCR de cédula (`POST /ocr/process-id`, HU02) no puede funcionar:** el backend llama a `/api/v1/extract-id` y el servicio OCR ya solo expone `/api/v1/extract-tarjeta` (documentado en `docs/09`). No se tocó aquí.
- El Home solo se muestra con identidad verificada, así que un cliente sin verificar no ve el botón de reservar.
- El e2e `429 en el registro número 11…` ya fallaba en `develop`; el lint de la app tiene errores y advertencias previos en archivos de HU03.
- Estado de las pruebas al cierre: ver T16 en [tasks.md](tasks.md).
