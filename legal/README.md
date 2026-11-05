# Documentos legales

Fuente única de verdad de los documentos legales de la Plataforma (HU32). Cada archivo tiene su **versión** y su **fecha de vigencia** al comienzo. Cualquier cambio de contenido debe subir la versión, porque la versión es la que se registra en `aceptaciones_politica` y la que obliga a aceptar de nuevo.

> **Todos son borradores para revisión legal.** No se publican sin la revisión de la empresa aliada o de un abogado.

## Qué cubre cada documento

| Documento | Versión | Tipo en `aceptaciones_politica` | Quién lo acepta y cuándo | Qué cubre |
|---|---|---|---|---|
| [terminos-clientes.md](terminos-clientes.md) | 2.0 | `terminos` | Cliente, al registrarse | Servicio, requisitos (mayor de 18, verificación), obligaciones, reporte de estado inicial obligatorio, custodia, daños y reclamaciones, precios y pagos con Mercado Pago, PQRS, cambios, ley colombiana |
| [terminos-conductores.md](terminos-conductores.md) | 1.0 | `terminos_conductor` | Conductor, al registrarse | Requisitos (licencia, verificación, antecedentes, aprobación), obligaciones durante la custodia, GPS y cámara, confidencialidad de datos de clientes, causales de suspensión. **La naturaleza de la relación queda para revisión legal obligatoria** |
| [politica-tratamiento-datos.md](politica-tratamiento-datos.md) | 2.1 | `privacidad` | Cliente y conductor, al registrarse | Contenido mínimo del Decreto 1377: responsable, datos por rol (incluida la foto de perfil opcional), datos sensibles, finalidades, menores, prueba de la autorización, encargados y transmisiones internacionales, conservación (fotos biométricas 30 días), seguridad, derechos, consultas (10 + 5 días hábiles) y reclamos (15 + 8), eliminación de cuenta, RNBD, cambios y vigencia |
| [aviso-privacidad.md](aviso-privacidad.md) | 1.3 | No se acepta | Se muestra donde se recogen datos | Versión corta: responsable, finalidades, datos sensibles y carácter facultativo, foto de perfil opcional, encargados, derechos y enlace a la política |
| [autorizacion-biometricos.md](autorizacion-biometricos.md) | 1.0 | `biometria` | Cliente y conductor, justo antes de la foto de la cédula o del rostro | Autorización separada: qué datos (cédula, rostro, prueba de vida), que son sensibles, que es facultativo y la consecuencia de no autorizar, finalidad, Didit en la UE, borrado a los 30 días |
| [autorizacion-antecedentes-conductores.md](autorizacion-antecedentes-conductores.md) | 1.0 | `antecedentes` | Conductor, al registrarse | Qué se consulta en RUNT, Policía Nacional y SIMIT, para qué, revisión humana, periodicidad, conservación y derechos |
| [politica-servicio-cancelacion.md](politica-servicio-cancelacion.md) | 1.0 | `servicio` | Cliente, antes de su **primera solicitud** (control de HU28) | Aceptación previa del reporte inicial, cancelación (≥ 2 h sin cobro; < 2 h con conductor asignado, cobro de desplazamiento; no se cancela después de la recogida), cancelación por la Plataforma, reembolsos, retracto y reversión del pago |

## Pendientes antes de publicar

### Datos de la empresa (los completa el equipo)
`[NOMBRE COMERCIAL]` (la instrucción dice «FlashWash», pero la app muestra «LavaCarTi» y «FlashWash» es una marca existente), `[RAZÓN SOCIAL]`, `[NIT]`, `[DOMICILIO]`, `[DIRECCIÓN FÍSICA]`, `[TELÉFONO DE CONTACTO]`, `[CORREO DE ATENCIÓN AL CLIENTE]`, `[CORREO DE PROTECCIÓN DE DATOS]`, `[REPRESENTANTE LEGAL]`, `[ÁREA O PERSONA RESPONSABLE DE DATOS]`, `[FECHA DE ENTRADA EN VIGENCIA]`.

Ya definida: la URL pública de los documentos es **https://lavado-legal.vercel.app** (HU32, T19); el aviso de privacidad la cita desde su versión 1.1.

### Decisiones de negocio
`[TARIFA DE DESPLAZAMIENTO]`, `[PLAZO DE REEMBOLSO]`, `[PLAZO PARA RECLAMAR DAÑOS]`, los `[PLAZO]` de conservación de la política de datos (cuenta, inspecciones, chat, GPS, antecedentes, PQRS, aceptaciones), `[VIGENCIA DE LA BASE DE DATOS]`, `[PROVEEDOR DE CONSULTA DE ANTECEDENTES]`, `[PERIODICIDAD DE LA CONSULTA]`, `[CRITERIOS DE APROBACIÓN]` de conductores, qué pasa si el cliente no está en la recogida (`[DEFINIR]` en la política de servicio) y si la consulta de antecedentes la hace un proveedor o el equipo (`[DEFINIR]`).

### [VERIFICAR] (22 en total)
| Documento | Qué verificar |
|---|---|
| Todos | Número exacto de los artículos del Decreto 1377 de 2013 dentro del DUR 1074 de 2015 |
| Términos de clientes | Ley 527 arts. 5 y 14; documentos exigidos para circular (SOAT); plazo de 15 días hábiles para PQRS (Ley 1755 de 2015, art. 32) |
| Términos de conductores | Ley 527; categoría de licencia requerida; que la ubicación no se registre fuera del servicio (contrastar con la implementación) |
| Política de datos | Decreto 1377 arts. 6, 8, 24 y 25; países de Google y Mercado Pago; plazo contable (Código de Comercio, art. 60); obligación de inscribir en el RNBD (Decreto 090 de 2018) |
| Aviso de privacidad | Decreto 1377 arts. 14 y 15 |
| Autorización biométricos | Decreto 1377 art. 25 (contrato de transmisión) |
| Autorización antecedentes | País del proveedor de consultas |
| Política de servicio | Excepción del retracto para servicios ya iniciados (Ley 1480, art. 47); reversión del pago (art. 51) |

### [REVISIÓN LEGAL] (12 en total)
Naturaleza de la relación con los conductores (**obligatoria**), remuneración y seguridad social; límites de responsabilidad por daños y objetos (riesgo de cláusula abusiva, Ley 1480 arts. 42 y 43); responsabilidad y seguros en accidentes; procedimiento de suspensión; criterios y proporcionalidad de la consulta de antecedentes y si son dato sensible; nivel adecuado de protección de cada país; procedimiento y tiempo de respuesta cuando el cliente no está de acuerdo con el reporte inicial; cliente ausente en la recogida; retracto frente a la regla de cancelación de 2 horas.

### Afirmaciones que dependen del producto (confirmar antes de publicar)
Los documentos describen el producto completo. Estas frases solo son ciertas cuando otra pieza del sistema las cumple:
- **«El tipo de sangre no lo guardamos»** (política de datos §5, aviso, autorización biométrica): hoy se guarda en `clientes`/`conductores` y en `user_metadata`. Depende de la **HU aparte** que lo quita (hallazgos H-4 y H-5 de HU32).
- **PQRS en la app** con el tipo «Datos personales» y número de radicado (política de datos §13, términos §13, aviso y autorizaciones): depende de la HU de PQRS.
- **Eliminar la cuenta desde la app** (política de datos §14).
- **Ubicación solo durante un servicio activo** (términos de conductores §5), **chat, calificaciones, inspecciones, pagos y vehículos** (política de datos §4): dependen de sus HU.
- **«Almacenamiento privado con enlaces firmados y temporales»** (política de datos §11): hoy las URL de las fotos las entrega Didit; confirmar cómo se guardan y sirven cuando exista almacenamiento propio.
- Los plazos `[PLAZO]` de la política de datos (§10) y de la autorización de antecedentes (§6) deben decidirse **con el mismo valor** donde hablan de lo mismo.

### Mejoras futuras
- **Comunicaciones comerciales** (recordatorios de lavado, promociones): hoy no se envían y la política lo dice expresamente. Cuando exista la función, se agrega como finalidad nueva con **su propia autorización opcional** (casilla no premarcada, tipo nuevo en `aceptaciones_politica`), revisando la Ley 2300 de 2023 (horarios y canales de contacto) **[VERIFICAR]** alcance.

### Tareas del equipo (👤)
- Firmar un **contrato de transmisión** (o el DPA) con Supabase, Didit, Google, Mercado Pago y el proveedor de antecedentes. Didit ofrece su DPA a solicitud (hello@didit.me).
- Configurar en la consola de Didit: restricción de edad para Colombia (mínimo 18, *Decline*), retención de datos en su mínimo (1 mes) y retención de plantillas biométricas desactivada.
- Revisar la inscripción en el RNBD.
- Enviar los 7 documentos a revisión de Credilondon o de un abogado.
