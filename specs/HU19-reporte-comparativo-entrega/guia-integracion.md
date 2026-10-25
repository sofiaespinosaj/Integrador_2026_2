# HU19 · Guía de la prueba de integración (19-A y 19-B)

Para Sofía. La prueba `test:hu19` recorre el reporte comparativo de punta a punta, por HTTP contra el backend y contra la base compartida, **con la IA apagada**. La ejecutas tú (T42); Claude no la corre.

## 1. Antes de empezar

| Requisito | Cómo comprobarlo |
|---|---|
| Migraciones **A, B, B2, C y D** de HU19 ejecutadas | ya lo están (`resultado-migraciones-19A.md` y `resultado-migraciones-19B.md`); la prueba en seco lo comprueba. La **E** (candado `ES426`) NO es requisito: se ejecuta al final (T62) |
| Backend con la HU19 desplegado | `npm run build` y `docker restart lavacarti-backend` (el `dist` se monta) |
| IA del comparativo apagada | `docker exec lavacarti-backend printenv COMPARATIVO_IA_ACTIVA` → vacío o `false` |
| **Sin `*`** en `COMPARATIVO_IA_CLIENTES_PERMITIDOS` | el script **se niega a correr** si lo ve en `backend/.env`. Una lista con ids concretos o vacía está bien (las cuentas desechables no figuran en ella) |
| `backend/.env` con `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` | la prueba en seco lo dice |
| `npm ci` hecho en `backend/` | hace falta `jpeg-js` (fotos sintéticas) |

> **Importante:** el script lee `backend/.env`, pero el backend usa **su** entorno. Si el contenedor tiene la IA activa para estas cuentas, el primer reporte nacerá «generando» y la corrida **se aborta** con un mensaje claro (no se manda ninguna foto a ningún proveedor).

## 2. Orden

Desde `backend/`:

```powershell
npm run test:hu19 -- --prueba-en-seco
npm run test:hu19 -- --confirmo
npm run test:hu19 -- --confirmo --con-eliminacion
```

1. **`--prueba-en-seco`** no crea, actualiza ni borra nada. Comprueba variables, las tablas y columnas que usa, `hu19_porcentaje`, `hu18_comparativo_final`, `hu13_registrar_toma`, el bucket privado, el backend y que no haya cuentas desechables de corridas anteriores. Lista el paso de eliminación sin ejecutarlo.
2. **`--confirmo`** corre el flujo completo y limpia al final.
3. **`--confirmo --con-eliminacion`** añade el paso que elimina cuentas desechables con `DELETE /cuenta` (límite del backend: 5 intentos por IP cada 15 min; el paso usa 2).
4. **`--limpiar --confirmo`** solo si una corrida murió a medias: barre lo que dejó, y **solo** lo que figura en el registro local con el prefijo `hu19-` y la marca `hu19_prueba`.

Puerto distinto: `$env:HU19_API_URL="http://localhost:3100"`.

## 3. Qué comprueba

- **Acceso:** sin sesión 401; otro conductor 404 con el mismo código y mensaje que un servicio inexistente; el cliente no crea (403).
- **La lectura no crea el reporte:** el `GET` de un servicio sin reporte da 404 y no deja filas. (Si el barrido de 30 s se adelanta y lo crea, esa comprobación se salta con una nota, no falla.)
- **Creación en modo manual:** `borrador_manual`, motivo `ia_apagada`, un solo reporte, idempotente.
- **Fotos por URL firmada:** el conductor obtiene las dos fotos del par; otro conductor y una foto ajena, 404; el cliente no las ve mientras es borrador.
- **Auditoría:** el cliente no agrega (403); tipo fuera del enum, ángulo ajeno y enlace inexistente (400, sin guardar nada); agregar, descartar, reabrir; marcar «igual»; «Confirmar los sin diferencias».
- **Confirmación:** con ángulos sin marcar, 409 `QUEDAN_SIN_AUDITAR` con cuántos faltan; confirmar da el **porcentaje definitivo** `(C − N) / C × 100` a un decimal; repetir es idempotente; ya confirmado, nadie audita (409).
- **Lo que ve el cliente:** el reporte confirmado, sin IA, confianza, banda, borradores, proveedor, tokens ni sugerencias; sin rutas de Storage; solo las diferencias confirmadas.
- **Administrador desechable:** lee (con el porcentaje crudo de la IA) y no escribe (403); se borra apenas termina.
- **Estados que no admiten reporte:** final sin cerrar → 409 `SIN_COMPARACION`; servicio fuera de «en camino de regreso» → 409 `ESTADO_SERVICIO_INVALIDO`; en ambos no se crea nada.
- **Validación del cliente (19-B):** el cliente no ve el borrador (`sin_reporte`); tras confirmar ve el reporte sin IA y recibe el aviso `comparativo_confirmado`; valida (con y sin observaciones) y el conductor recibe `comparativo_validado`; solo una respuesta (409 `DECISION_YA_REGISTRADA`); el conductor no responde (403).
- **Desacuerdo y resolución:** el desacuerdo exige comentario (`DESACUERDO_SIN_COMENTARIO`); el conductor recibe `comparativo_desacuerdo`; el administrador desechable resuelve con motivo de al menos 10 caracteres (`MOTIVO_CORTO` si no) y ambos reciben `comparativo_resuelto`; las métricas solo las ve el administrador.
- **Señal de cobro (HU21):** `GET …/estado` y `hu19_senal_cobro`: `cobroHabilitado` solo con reporte validado o resuelto **y** vehículo entregado.
- **Candado de entrega:** capa 1 (409 con el reporte sin validar, en desacuerdo o sin reporte) y entrega con éxito tras validar; el bypass del administrador entrega con `entregadoPorBypass: true` y `cobroHabilitado: false`. La capa 2 (`ES426` en `cambiar_estado_servicio`) sale **«omitida»** hasta ejecutar la migración E y se restaura el estado del servicio de prueba.
- **Con `--con-eliminacion`:** el cliente valida con un comentario antes de eliminar; al eliminar al conductor, el reporte permanece validado, su comentario queda en NULL y el del cliente se conserva; al eliminar al cliente, el reporte permanece y los comentarios del cliente (reporte y diferencia) quedan en NULL.
- **Limpieza:** cuenta directamente en Auth y en las tablas; debe quedar **todo en 0**, incluidos `reportesComparativos`.

## 4. Resultado esperado

`PASS: n/n comprobaciones correctas` y, al final, `cuentas desechables restantes: 0` y `admins desechables restantes: 0`. Pásame la salida completa (te pido los números en T42).

## 5. Errores comunes

| Mensaje | Qué hacer |
|---|---|
| `COMPARATIVO_IA_CLIENTES_PERMITIDOS contiene «*»` | quita el `*` de `backend/.env`, reinicia el backend y repite |
| `El reporte nació «generando»` | el backend tiene la IA activa para estas cuentas: apaga `COMPARATIVO_IA_ACTIVA` o vacía la lista, reinicia y repite |
| `El backend no responde en …` | arráncalo (o `HU19_API_URL` con el puerto correcto) |
| `…sin sesión respondió 404 en vez de 401` | el backend no tiene la HU19 desplegada: `npm run build` + `docker restart lavacarti-backend` |
| `reportes_comparativos no responde` / `hu19_porcentaje no responde` | faltan las migraciones A o B2 |
| `se espera N s para no pasar el límite…` | normal: el backend permite 20 escrituras por minuto y usuario; el script se las reparte |
| `DELETE /cuenta respondió 429` | espera 15 min o arranca el backend de prueba con `CUENTA_ELIMINAR_LIMITE=100` |
| `Hay N cuenta(s) … que NO se pudieron barrer` | no figuran en el registro de este equipo: **no se tocan**; revísalas a mano |
| `ATENCIÓN: revisa y borra a mano → …` | quedó una cuenta o un administrador desechable: bórralos de `administradores` y de Auth |

## 6. Lo que esta prueba NO cubre

La IA real (se prueba aparte con `comparar-pares-hu19` y fotos de prueba, en la calibración T18–T22), el GPS de regreso y las pantallas de la app (pruebas manuales M-xx).

## 7. Orden con la migración E (T61 → T62)

1. **T61:** `npm run build`, `docker restart lavacarti-backend` y las tres corridas de la sección 2 **sin `*`**. La capa 2 (`ES426`) sale «omitida».
2. **T62:** ejecutar `20261026000100_hu19_e_candado_es426.sql`, luego `sql/E-verificar.sql` (`todo_ok = true`) y `sql/prueba-ejecutable.sql`.
3. Repetir `npm run test:hu19 -- --confirmo` (ahora `ES426` debe pasar, no omitirse) y `npm run test:hu18`.
