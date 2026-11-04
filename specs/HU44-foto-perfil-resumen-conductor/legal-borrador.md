# HU44 — Borrador de cambios legales (T-27) · «texto actual → texto nuevo»

**Estado (2026-11-04): borrador APROBADO por Sofía y APLICADO en parte.** Lo aplicado está en `legal/` (política **2.1**, aviso **1.3**, README); **`legal:sync` NO se ha ejecutado** (lo corre Sofía y avisa a Santiago).

| Cambio | Estado |
|---|---|
| §1.1, §1.3, §1.4, §1.6, §1.7, §1.8 (foto de perfil) → política v2.1 | ✅ aplicado (en §1.6 sin la mención al resumen) |
| §2.1 y §2.2 (foto de perfil) → aviso v1.3 | ✅ aplicado (sin la mención al resumen) |
| §1.2 y §1.5 (resumen de verificación en la política), §3 (referencia en antecedentes), §4 (**documento nuevo** de autorización del resumen), §5 (términos de conductores) | ⏳ **NO aplicado, a propósito.** Un documento legal nuevo necesita un tipo nuevo (`resumen_verificacion`): `TIPO_POR_ARCHIVO` de `legal:sync` falla con «No sé a qué tipo de documento corresponde…», el `CHECK` de `documentos_legales` y de `aceptaciones_politica` no lo admite (migración) y el backend y el registro del conductor no lo conocen. Además el resumen sigue apagado, así que la política no debe prometer una autorización que aún no existe |

**Decisiones de Sofía:** Q-L1 voluntaria (recomendación) y Q-L2 una sola publicación. Por ahora la política sube a **2.1**; si en la misma publicación entran los textos de HU39, HU21 y HU40, se cambia a **3.0** antes de `legal:sync` (una línea) para pedir una sola aceptación.

**Lo que sigue (antes de encender el resumen):** aprobar el tipo `resumen_verificacion` (migración + backend + casilla en el registro del conductor + exigir la aceptación en el servidor), y entonces aplicar §1.2, §1.5, §3 y §4.

**Texto original del borrador (sin modificar abajo):** no se ha modificado ningún otro archivo de `legal/`. Todo sigue el estilo de cada documento (segunda persona, frases cortas, `**[VERIFICAR]**` / `**[REVISIÓN LEGAL]**` donde un abogado debe decidir). Los textos entre `«…»` son los que se publicarían.

**Qué cambia en el producto (lo que los textos deben reflejar):**
1. Cliente y conductor pueden tener una **foto de perfil opcional**, la suben ellos, la pueden **cambiar o quitar** cuando quieran, se guarda en un almacenamiento **privado** y **no se usa para reconocer** a nadie.
2. La foto del conductor la ve **el cliente con un servicio activo asignado a ese conductor** (junto con su nombre completo), **el propio conductor** y **el administrador** (que puede acceder a ella con sus herramientas de administración; no se promete ninguna pantalla).
3. La foto se borra al **reemplazarla, quitarla o eliminar la cuenta**.
4. El cliente con servicio activo verá además un **resumen de verificación del conductor** (hoy simulado, con interruptor apagado; ver «Preguntas abiertas»).

---

## 1. Política de tratamiento de datos personales (hoy v2.0)

### 1.1 §4 «Qué datos tratamos» — fila de contacto
**Texto actual:**
> | Contacto: teléfono y foto de perfil | ✔ | ✔ |

**Texto nuevo:**
> | Contacto: teléfono | ✔ | ✔ |
> | **Foto de perfil (opcional):** una foto que tú subes, con la cámara o desde tu galería, para que te reconozcan. No es tu foto de verificación de identidad | ✔ | ✔ |

### 1.2 §4 — fila de antecedentes
**Texto actual:**
> | Antecedentes: resultado de consultas en RUNT, Policía Nacional y SIMIT | | ✔ |

**Texto nuevo:**
> | Antecedentes: resultado de consultas en RUNT, Policía Nacional y SIMIT, y el **resumen de verificación** que ve el cliente cuando lo autorizas (ver la autorización del resumen) | | ✔ |

### 1.3 §5 «Datos sensibles» — aclaración (se agrega al final de la sección)
**Texto nuevo:**
> «Tu **foto de perfil** no la usamos para reconocerte ni la comparamos con las fotos de tu verificación de identidad. Si en el futuro quisiéramos usarla con ese fin, te pediríamos una autorización separada.»

**[REVISIÓN LEGAL]** Una foto del rostro puede ser dato biométrico si se usa para identificar. La spec prohíbe ese uso (RF-03.3); Santiago debe confirmar que, sin ese uso, basta tratarla como dato de contacto.

### 1.4 §6 «Para qué usamos tus datos» — fila nueva (tras «Contacto»)
**Texto nuevo:**
> | Foto de perfil | Que tú y quienes participan en un servicio se reconozcan: el cliente ve la foto del conductor asignado y, en su perfil, cada persona ve la suya |

### 1.5 §6 — fila de licencia y antecedentes
**Texto actual:**
> | Licencia y antecedentes del conductor | Verificar que el conductor puede prestar el servicio de forma segura |

**Texto nuevo:**
> | Licencia y antecedentes del conductor | Verificar que el conductor puede prestar el servicio de forma segura y, si el conductor lo autoriza, mostrar al cliente con un servicio asignado un **resumen** de esa verificación |

### 1.6 §9 «Con quién compartimos» — último párrafo
**Texto actual:**
> «Además, compartimos datos entre los participantes de un servicio solo en lo necesario: el conductor ve tu nombre, dirección y vehículo; tú ves el nombre, la foto y la ubicación del conductor durante el servicio; el lavadero aliado ve el vehículo. No vendemos tus datos.»

**Texto nuevo:**
> «Además, compartimos datos entre los participantes de un servicio solo en lo necesario: el conductor ve tu nombre, dirección y vehículo; tú ves el **nombre completo, la foto y la ubicación del conductor mientras tu servicio está en curso** y, si él lo autorizó, un **resumen de su verificación**; el lavadero aliado ve el vehículo. **Tu foto de perfil la ve el cliente con un servicio activo asignado a ti, tú y el administrador de la Plataforma, que puede acceder a ella para atender reclamaciones y proteger la seguridad del servicio.** No vendemos tus datos.»

### 1.7 §10 «Cuánto tiempo guardamos» — fila nueva
**Texto nuevo:**
> | **Foto de perfil** | Mientras tengas la cuenta; se borra de inmediato cuando la cambias, la quitas o eliminas tu cuenta | Solo sirve para que te reconozcan. Puedes quitarla cuando quieras desde tu perfil |

### 1.8 §14 «Eliminar tu cuenta» — frase nueva al final
**Texto nuevo:**
> «Tu foto de perfil se borra al eliminar tu cuenta, antes de anonimizar el resto de tus datos.»

---

## 2. Aviso de privacidad (hoy v1.2)

### 2.1 «Para qué»
**Texto actual:**
> «**Para qué:** crear tu cuenta, verificar tu identidad y tu mayoría de edad, prestar y dar seguimiento al servicio de lavado (recogida, traslado, custodia y devolución de tu vehículo), cobrar y atender tus PQRS y reclamaciones. Si eres conductor, además: verificar tu licencia y tus antecedentes y seguir tu ubicación durante el servicio.»

**Texto nuevo:**
> «**Para qué:** crear tu cuenta, verificar tu identidad y tu mayoría de edad, prestar y dar seguimiento al servicio de lavado (recogida, traslado, custodia y devolución de tu vehículo), cobrar y atender tus PQRS y reclamaciones, y, si quieres, mostrar tu **foto de perfil** (opcional) a quienes participan en tu servicio. Si eres conductor, además: verificar tu licencia y tus antecedentes, seguir tu ubicación durante el servicio y, si lo autorizas, mostrar a tus clientes un resumen de esa verificación.»

### 2.2 Párrafo nuevo (después de «Datos sensibles»)
**Texto nuevo:**
> «**Tu foto de perfil:** es **opcional**. La subes tú, la puedes cambiar o quitar cuando quieras y no la usamos para reconocerte. La ve el cliente con un servicio activo asignado al conductor, el propio conductor y el administrador de la Plataforma.»

---

## 3. Autorización de consulta de antecedentes (hoy v1.0) — solo una referencia cruzada

La casilla del resumen **no** va en este documento: es una autorización **específica y separada** (sección 4). Aquí solo se agrega una frase para que el conductor sepa que existe.

### 3.1 §3 «Para qué» — viñeta nueva
**Texto nuevo:**
> «- Si lo autorizas **por separado** en la *Autorización para mostrar el resumen de verificación a los clientes*, mostrar a un cliente con un servicio asignado un **resumen** del resultado de estas consultas. Esta autorización de consulta no te obliga a dar esa otra autorización.»

*(Si Santiago decide que el resumen es obligatorio para operar —pregunta abierta Q-L1—, esta frase cambia a «es un requisito para prestar el servicio».)*

---

## 4. Documento nuevo: `legal/autorizacion-resumen-verificacion.md` (v1.0, tipo propuesto `resumen_verificacion`)

Estilo de `autorizacion-antecedentes-conductores.md`. Casilla **específica, separada, no premarcada**.

```
# Autorización para mostrar el resumen de verificación a los clientes

- **Versión:** 1.0
- **Vigente desde:** [FECHA DE ENTRADA EN VIGENCIA]

> **Borrador para revisión legal. No publicar sin revisión de la empresa aliada o de un abogado.**

---

Esta autorización aplica solo a quienes se registran como **conductores**. Es **distinta** de la autorización para consultar tus antecedentes: puedes dar una y no la otra.

## 1. Quién muestra el resumen

[RAZÓN SOCIAL], NIT [NIT], operadora de [NOMBRE COMERCIAL]. Contacto: [CORREO DE PROTECCIÓN DE DATOS].

## 2. Qué mostraremos

Cuando tu perfil de conductor esté verificado, un cliente con un servicio **activo** asignado a ti verá, junto a tu nombre y tu foto, un **resumen** con estas líneas:

| Línea | Qué dice |
|---|---|
| Antecedentes judiciales | Cuántos registros se encontraron (por ejemplo, «0») |
| RUNT | Si tu licencia está vigente |
| SIMIT | Cuántas multas pendientes tienes |

El resumen **no incluye** tu número de cédula, el detalle de ningún registro ni la evidencia de las consultas. Cada línea es solo un dato resumido del resultado.
**[REVISIÓN LEGAL]** Que revelar incluso el resultado «0» de una consulta de antecedentes judiciales a un tercero sea proporcional y necesario para esta finalidad (Ley 1581, art. 4; RL-4).

## 3. Para qué

Para que el cliente que te entrega su vehículo tenga **confianza y seguridad** sobre quién lo recibe.

## 4. Cuándo lo ven y por cuánto tiempo

- Solo el cliente de un servicio **activo** asignado a ti, y **solo mientras ese servicio esté en curso**. Después de la entrega o si se cancela, deja de verse.
- El resumen se genera con tu verificación vigente; si tu verificación cambia, el resumen cambia o deja de mostrarse.

## 5. Autorizar es voluntario

Autorizar es **voluntario [REVISIÓN LEGAL: confirmar si debe ser obligatorio para operar]**. Si no autorizas, el cliente verá tu nombre y tu foto, pero **no** el resumen, y tu perfil de conductor sigue igual.

## 6. Tus derechos

Puedes **revocar** esta autorización cuando quieras en la sección **PQRS de la app** o en **[CORREO DE PROTECCIÓN DE DATOS]**, según la **Política de tratamiento de datos personales**. Al revocarla, el resumen deja de mostrarse en los servicios nuevos y en los que estén en curso.

## 7. Tu autorización

> ☐ **Autorizo** a [RAZÓN SOCIAL] a mostrar a los clientes con un servicio activo asignado a mí un resumen del resultado de mi verificación (antecedentes judiciales, RUNT y SIMIT), en los términos de este documento.

La casilla **no viene marcada**. Guardamos la versión aceptada y la fecha y hora de tu aceptación.
```

**Lo que esto implica en el producto (no se hace en HU44 sin tu decisión):** un tipo nuevo `resumen_verificacion` en `aceptaciones_politica` y en `TipoAceptable`, la fila en `documentos_legales` vía `legal:sync`, una casilla en el registro del conductor (HU32) y, en el servidor, que el resumen **solo salga si hay aceptación vigente** (`T-22` hoy solo exige interruptor + `verificado`; ver Q-L3).

---

## 5. Términos de conductores (hoy v1.0) — una frase informativa (opcional)

### 5.1 Donde se hable de los datos del conductor (junto al párrafo de GPS)
**Texto nuevo:**
> «Si subes una **foto de perfil**, el cliente con un servicio activo asignado a ti la verá junto a tu nombre completo. Puedes cambiarla o quitarla cuando quieras desde tu perfil.»

---

## 6. Cómo juntarlo todo en UNA sola versión (para no pedir dos aceptaciones)

**Otros textos pendientes detectados** (revisados solo por lectura del repo; confírmalos con sus dueños):
| Origen | Qué pide cambiar | Estado |
|---|---|---|
| **HU19** (`specs/HU19…/texto-legal-y-aviso.md`) | Párrafos propuestos para el aviso y la política sobre el comparativo de fotos con IA | Redactado, sin publicar |
| **HU21** | La política y los términos nombran **Mercado Pago**; el cobro real es con **Megapagos** (PSE y Bre-B) | Por corregir |
| **HU39** | La política dice «**no enviamos comunicaciones comerciales** (…recordatorios de lavado)»; HU39 envía recordatorios predictivos | **Contradicción** a resolver |
| **HU40** | Datos bancarios del conductor (nómina): categoría de datos que la sección 4 no lista | Por agregar |
| **HU44** (este documento) | Foto de perfil y resumen del conductor | Este borrador |

**Propuesta:** una sola publicación con **Política de tratamiento de datos v3.0** (sube la mayor, porque cambian datos y finalidades: la sección 16 exige nueva aceptación), **Aviso de privacidad v1.3**, la **Autorización del resumen v1.0** (nueva) y, si aplica, términos de conductores v1.1. Así la persona acepta **una vez** la política nueva (el mecanismo de re-aceptación de HU32 ya lo hace) y, solo los conductores, la casilla del resumen. Todo con un único `legal:sync` y un único mensaje a Santiago (T-28).

---

## 7. Preguntas abiertas

| # | Pregunta | Mi recomendación |
|---|---|---|
| **Q-L1** | ¿La autorización del resumen es **obligatoria para operar** como conductor o **voluntaria**? | **Voluntaria**: es un dato sensible de un tercero que no es indispensable para prestar el servicio (principio de necesidad). Si no autoriza, el cliente ve foto y nombre pero no el resumen. Obligatoria solo si Santiago lo ve proporcional y lo justifica en los términos. |
| **Q-L2** | ¿Qué **versión** se publica y cuándo? | Una sola publicación (sección 6): política 3.0 + aviso 1.3 + autorización nueva 1.0, **después** de resolver HU39 (recordatorios) y HU21 (Megapagos) para no publicar textos que contradicen la app. |
| **Q-L3** | Mientras el resumen sea **simulado**, ¿se muestra a clientes sin que el conductor haya autorizado? | **No.** Con el interruptor apagado no se muestra. Para encenderlo hace falta el texto vigente **y** exigir en el servidor la aceptación del conductor (cambio que no hago hasta que decidas Q-L1). |
| **Q-L4** | ¿La foto de perfil de un rostro cuenta como **dato biométrico**? | Mientras no se use para reconocer, tratarla como dato de contacto, con la aclaración de §1.3. Santiago confirma. |
| **Q-L5** | ¿El **administrador** puede ver la foto? ¿Con qué finalidad y registro de acceso? | Sí, para reclamaciones y seguridad; el texto dice «puede acceder» sin prometer pantalla. Santiago decide si exige registro de accesos. |
| **Q-L6** | ¿El **conductor** debería ver la foto del cliente? | No está en el producto ni en estos textos. Si se añade, hay que reflejarlo. |
| **Q-L7** | Mientras el servicio está en curso, ¿cuánto dura visible la foto después de que el conductor la cambia o la quita? | Hasta ~2 minutos (vida de la URL ya entregada). Se puede decir «de inmediato» en los textos; es una simplificación aceptable. |

*Fuente de lo que hace el producto: `requirements.md` RF-03, RF-05 a RF-09, RF-13, RF-14 y `design.md` §6.*

---

## 8. Foto obligatoria del conductor — parte C para HU45 (2026-11-04, auditoría de Melody)

**Qué cambió en el producto (HU44, RF-15):** la foto sigue siendo **opcional para el cliente**; para el **conductor** ya no se puede quitar (solo cambiar) y, cuando se encienda `FOTO_CONDUCTOR_OBLIGATORIA`, **sin foto no podrá ponerse disponible ni recibir ofertas nuevas**.

**⚠ Los textos ya aplicados en `legal/` (Política 2.1, Aviso 1.3) dicen «opcional … puedes cambiarla o quitarla cuando quieras» para TODOS.** Eso ya no es exacto para el conductor. Los archivos **no se han sincronizado** (`legal:sync` sin correr), así que nadie lo ha visto. **No correr `legal:sync` con esos textos tal cual (T-28):** o se corrigen con lo de abajo, o se publican junto con el paquete de HU45. No los toqué en esta HU por indicación de Sofía (la parte C va en HU45).

**Texto propuesto (borrador, lo valida quien tenga la responsabilidad legal; Santiago):**

*Política de tratamiento de datos (§2.1, fila de la foto):* «**Foto de perfil:** una foto tuya que subes con la cámara o desde tu galería. Es **opcional si eres cliente** y **obligatoria si eres conductor**: es un requisito de seguridad para prestar el servicio, porque el cliente debe poder identificarte al entregarte su vehículo. No es tu foto de verificación de identidad ni la usamos para reconocerte.»

*Política (§6, finalidad):* «Que el cliente identifique al conductor asignado antes y durante la entrega de su vehículo.»

*Política (§10, conservación):* «Mientras tengas la cuenta. La borramos cuando la cambias por otra o eliminas tu cuenta. Si eres cliente, puedes quitarla cuando quieras. Si eres conductor, puedes cambiarla por otra pero no dejar tu cuenta sin foto: sin foto no podrás ponerte disponible ni recibir servicios nuevos.»

*Aviso de privacidad (§1.3):* «**Tu foto de perfil:** es **opcional si eres cliente** y **obligatoria si eres conductor** (requisito de seguridad del servicio). La subes tú y la puedes cambiar; el cliente puede además quitarla. No la usamos para reconocerte. La ve el cliente con un servicio activo asignado al conductor, el propio conductor y el administrador de la Plataforma.»

*Términos del Conductor (nueva cláusula; hoy v1.0 → v1.1):* «**Foto de perfil.** Para prestar el servicio debes tener una foto de perfil tuya, reciente y donde se vea tu rostro, y mantenerla mientras seas conductor activo. Puedes cambiarla, no quitarla. Sin foto no podrás ponerte disponible ni recibir servicios nuevos. LavaCarTi puede retirar una foto inadecuada (de otra persona o con contenido ofensivo) y te pedirá subir otra.»

**Consecuencias de publicarlo:** cambiar los Términos del Conductor sube su versión y **obliga a todos los conductores a aceptarlos de nuevo** (mecanismo HU32); `legal:sync` y un solo mensaje a Santiago (T-28) para el paquete completo.

**Límites que el texto no debe prometer:** el servidor **no verifica** que la foto sea un rostro ni que sea del conductor (R-06, moderación fuera de alcance); solo se retira por soporte (`npm run soporte:foto-hu44`, RF-16) cuando alguien lo reporta.

| # | Pregunta nueva | Mi recomendación |
|---|---|---|
| **Q-L8** | ¿Exigir la foto del conductor es **proporcional**? Es un dato personal (¿biométrico si se usara para reconocer?) que se vuelve obligatorio. | Defendible por seguridad del cliente y porque no se usa para reconocer; que Santiago lo confirme y lo justifique en los Términos. |
| **Q-L9** | ¿Cuánto tiempo se da a los conductores existentes sin foto antes de encender la regla? | Avisar con antelación (checklist del README) y encender cuando el conteo de `sql/conductores-sin-foto.sql` sea aceptable. |
