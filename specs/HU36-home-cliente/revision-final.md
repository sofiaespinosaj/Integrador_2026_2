# HU36 — Revisión final (T21)

## 1. Verificación

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | 0 errores (igual que `develop`) |
| `npx vitest run` | 648 pasan (412 de `develop` + 236 nuevas) |
| `npx expo lint` | 3 errores y 7 advertencias (igual que `develop`; los nuevos no suman ninguno) |
| `npx expo export --platform android` | sin errores |
| Llaves o secretos en lo nuevo | ninguno |
| `console.` en lo nuevo | ninguno |
| Cambios en backend, esquema, `legal/` o `package.json` | ninguno (`git diff origin/develop...HEAD`: solo `frontend/` y `specs/`) |
| Backend lint y e2e | no se re-midieron: la HU no toca el backend |

Los contratos de fuente se comprobaron con mutaciones (un texto prohibido o un archivo ausente los hace fallar).

## 2. Avisos al equipo (archivos compartidos tocados)

1. **`frontend/src/app/(app)/_layout.tsx`** (HU01/HU05): nueva pestaña «Mis servicios»; las pestañas ahora salen del arreglo `PESTANAS` (para agregar un módulo basta una fila); `tabBarHideOnKeyboard: true`. Inicio, Perfil y `reservar-lavado` (oculta) siguen igual.
2. **`frontend/src/app/_layout.tsx`**: se quita `<Stack.Screen name="servicios" />` del bloque `conSesion` (ahora vive en `(app)`) y se agrega `notificaciones`.
3. **`app/servicios/*` → `app/(app)/servicios/*`**: movimiento de los 4 archivos de «Mis servicios» (HU06). **Las URLs no cambian** (`/servicios`, `/servicios/[id]`, `/servicios/[id]/editar`). Ahora esas pantallas se ven con la barra inferior.
4. **`features/servicios/presentation/sin-reloj-del-telefono.test.ts`** (HU06): apunta a las rutas nuevas y ahora **falla** si falta un archivo (antes se saltaba en silencio). Quien mueva archivos de «Mis servicios» debe actualizar esta prueba.
5. **`frontend/src/app/(app)/index.tsx`**: el rol cliente usa `HomeCliente`; conductor y administrador conservan su contenido. Se retiraron las ramas de cliente que quedaron sin uso (`POR_ROL.cliente` y sus botones).
6. **`core/ui/tema.ts`, `FondoLavado`, `Boton`, `Aviso`**: sin cambios.

## 3. Cosas a tener en cuenta

- **Inicio y «Reservar lavado» deben seguir alineados.** Ninguna de las dos pantallas hace pre-comprobaciones; `solicitar.fuente.test.ts` lo vigila.
- **Datos de prueba:** los tipos de lavado actuales son provisionales (pendientes de Credilondon); el «Recomendado» es la regla provisional `servicioDestacado`.
- **Ubicaciones guardadas:** no existe la fuente. La futura HU «Mis direcciones» debe entrar al inventario de la HU33.
- **Pruebas manuales pendientes de Sofía:** T15 y T19 (ver `tasks.md`). Android no se probó en dispositivo.
- **Limitación conocida de Windows:** al mover `servicios`, Windows negó el renombrado de la carpeta (probablemente Metro); se movieron los archivos uno a uno con `git mv` y la carpeta vieja se eliminó. Si Metro muestra rutas viejas, reiniciar con `npx expo start -c`.

## 4. Descripción sugerida del PR

**Título:** `feat(home): pantalla de inicio del cliente (HU36)`

**Descripción:**

> ### Qué hace
> Rediseña la pantalla de inicio del **cliente** con encabezado (saludo, campana, avatar con iniciales), banner de dos estados (bienvenida o servicio activo con progreso «Paso N de 10»), selector de vehículo con lista para cambiar, carrusel horizontal de servicios con «Recomendado», pantalla mínima de notificaciones y barra inferior con 3 pestañas (Inicio, Mis servicios, Perfil). Conductor y administrador conservan su Home.
>
> «Solicitar servicio» inicia la solicitud con el vehículo y el tipo elegidos, con las mismas reglas que «Reservar lavado» (sin pre-comprobaciones; el servidor valida el máximo de activos).
>
> ### Datos
> Todo dato es real (perfil, `GET /servicios`, `/servicios/vehiculos`, `/servicios/catalogo`). Lo que no tiene fuente (conductor, ETA, rastreo, contador de notificaciones, ubicaciones guardadas) quedó como espacio opcional que no se pinta sin datos; ver «Puntos de extensión» en `specs/HU36-home-cliente/README.md`.
>
> ### Avisos para el equipo
> - `(app)/_layout.tsx`: pestaña «Mis servicios» + arreglo `PESTANAS` + `tabBarHideOnKeyboard`.
> - `app/_layout.tsx`: se quita `servicios`, se agrega `notificaciones`.
> - `app/servicios/*` movido a `app/(app)/servicios/*` (URLs sin cambio).
> - `sin-reloj-del-telefono.test.ts` (HU06) apunta a las rutas nuevas y falla si faltan archivos.
>
> ### Verificación
> tsc 0 errores · 648 pruebas · `expo lint` 3 errores / 7 advertencias (igual que `develop`) · `expo export --platform android` sin errores. Sin cambios de backend, esquema, `legal/` ni dependencias. Probado en iPhone con Expo Go; Android sin dispositivo.
>
> ### Pendiente antes de fusionar
> Pruebas manuales T15 y T19 con cuenta desechable.

(El PR lo abre Sofía al final, después de E3 y de sus pruebas manuales; no se abre desde aquí.)
