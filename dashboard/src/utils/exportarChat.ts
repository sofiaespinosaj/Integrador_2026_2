import type { HistorialChatAdminRespuesta, MensajeChat, ServicioDetalleAdmin } from '../api/tipos';
import {
  construirDocumentoPdfNativo,
  escapePdfText,
  rgbStr,
  wrapText,
  type FontKey,
  type RGB,
} from './exportarPdf';

/**
 * Formatea una fecha y hora en el formato estricto: AAAA-MM-DD HH:MM:SS
 */
export function formatearFechaHora(fechaStr: string | Date): string {
  const d = new Date(fechaStr);
  if (isNaN(d.getTime())) return 'Fecha inválida';
  const pad = (n: number) => String(n).padStart(2, '0');
  const anio = d.getFullYear();
  const mes = pad(d.getMonth() + 1);
  const dia = pad(d.getDate());
  const horas = pad(d.getHours());
  const minutos = pad(d.getMinutes());
  const segundos = pad(d.getSeconds());
  return `${anio}-${mes}-${dia} ${horas}:${minutos}:${segundos}`;
}

/**
 * Normaliza la visualización del rol del participante.
 */
export function normalizarRol(rol: string): string {
  switch (rol?.toLowerCase()) {
    case 'cliente':
      return 'Cliente';
    case 'conductor':
      return 'Conductor';
    case 'admin':
    case 'administrador':
      return 'Administrador';
    default:
      return rol ? rol.charAt(0).toUpperCase() + rol.slice(1) : 'Usuario';
  }
}

/**
 * Formatea una línea individual de mensaje según el estándar HU-M6:
 * `[AAAA-MM-DD HH:MM:SS] [Rol - Nombre]: Contenido del mensaje`
 */
export function formatearLineaMensaje(
  mensaje: MensajeChat,
  chat: HistorialChatAdminRespuesta,
): string {
  const timestamp = formatearFechaHora(mensaje.createdAt);
  const rol = normalizarRol(mensaje.remitenteRol);
  const nombre =
    mensaje.remitenteNombre ||
    (mensaje.remitenteRol === 'cliente'
      ? chat.cliente?.nombre || 'Cliente'
      : chat.conductor?.nombre || 'Conductor');

  return `[${timestamp}] [${rol} - ${nombre}]: ${mensaje.contenido}`;
}

/**
 * Construye el contenido textual del historial de chat ordenado cronológicamente
 * con cabecera de auditoría completa.
 */
export function construirHistorialChatTxt(
  chat: HistorialChatAdminRespuesta,
  servicio?: ServicioDetalleAdmin | null,
  fechaGeneracion = new Date(),
): string {
  const fechaServicio = servicio?.creadoAt
    ? formatearFechaHora(servicio.creadoAt)
    : 'No registrada';

  const fechaGen = formatearFechaHora(fechaGeneracion);
  const nombreCliente = chat.cliente?.nombre || servicio?.cliente?.nombre || 'Cliente';
  const nombreConductor =
    chat.conductor?.nombre || servicio?.conductor?.nombre || 'Pendiente de asignación';

  // Ordenar cronológicamente (del más antiguo al más reciente)
  const mensajesOrdenados = [...(chat.mensajes || [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  const separador = '='.repeat(70);

  const lineas: string[] = [
    separador,
    'AUDITORÍA DE CONVERSACIÓN - HISTORIAL DE CHAT',
    separador,
    `ID del Servicio / Viaje     : ${chat.servicioId}`,
    `Fecha y hora del servicio   : ${fechaServicio}`,
    `Cliente                     : ${nombreCliente}`,
    `Conductor                   : ${nombreConductor}`,
    `Fecha y hora de generación  : ${fechaGen}`,
    separador,
    'HISTORIAL DE MENSAJES (ORDEN CRONOLÓGICO)',
    separador,
    '',
  ];

  if (mensajesOrdenados.length === 0) {
    lineas.push('No se intercambiaron mensajes de chat en este servicio.');
  } else {
    for (const mensaje of mensajesOrdenados) {
      lineas.push(formatearLineaMensaje(mensaje, chat));
    }
  }

  lineas.push('');
  lineas.push(separador);
  lineas.push(`FIN DEL HISTORIAL (${mensajesOrdenados.length} mensaje(s) exportado(s))`);
  lineas.push(separador);

  return lineas.join('\r\n');
}

/**
 * Descarga en el cliente un archivo .txt con el historial del chat formateado.
 */
export function descargarHistorialChatTxt(
  chat: HistorialChatAdminRespuesta,
  servicio?: ServicioDetalleAdmin | null,
): void {
  const contenido = construirHistorialChatTxt(chat, servicio);
  const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `chat-servicio-${chat.servicioId.slice(0, 8)}.txt`;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  URL.revokeObjectURL(url);
}

/**
 * Exporta el historial de chat a formato PDF utilizando el motor nativo del proyecto (0 dependencias externas).
 * Cumple con los requerimientos de HU-M6:
 * - Cabecera formal con ID del servicio, fecha del servicio, participantes y fecha/hora de generación.
 * - Mensajes ordenados cronológicamente.
 * - Estructura estricta: `[AAAA-MM-DD HH:MM:SS] [Rol - Nombre]: Contenido del mensaje`.
 * - Manejo de márgenes, saltos de línea automáticos y numeración "Página X de Y".
 */
export function descargarHistorialChatPdf(
  chat: HistorialChatAdminRespuesta,
  servicio?: ServicioDetalleAdmin | null,
  fechaGeneracion = new Date(),
): Uint8Array {
  const pageWidth = 612; // Formato Carta (ancho en pt)
  const pageHeight = 792; // Formato Carta (alto en pt)
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2; // 540 pt útiles
  const footerReserve = 45; // Espacio inferior reservado para pie de página

  const nombreCliente = chat.cliente?.nombre || servicio?.cliente?.nombre || 'Cliente';
  const nombreConductor =
    chat.conductor?.nombre || servicio?.conductor?.nombre || 'Pendiente de asignación';
  const fechaServicio = servicio?.creadoAt
    ? formatearFechaHora(servicio.creadoAt)
    : 'No registrada';
  const fechaDescarga = formatearFechaHora(fechaGeneracion);

  // 1. Orden cronológico estricto (del más antiguo al más reciente)
  const mensajesOrdenados = [...(chat.mensajes || [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  // 2. Pre-calcular bloques de mensajes y saltos de línea de texto para que nunca se corten
  type BloqueMensaje = {
    mensaje: MensajeChat;
    lineasEnvueltas: string[];
    alturaBloque: number;
  };

  const bloques: BloqueMensaje[] = mensajesOrdenados.map((m) => {
    // Formato estricto por línea: [AAAA-MM-DD HH:MM:SS] [Rol - Nombre]: Contenido del mensaje
    const texto = formatearLineaMensaje(m, chat);
    const lineasEnvueltas = wrapText(texto, contentWidth - 18, 8.5, false);
    const alturaBloque = Math.max(lineasEnvueltas.length * 12 + 12, 28);
    return { mensaje: m, lineasEnvueltas, alturaBloque };
  });

  // 3. Distribuir mensajes en páginas respetando márgenes y cabecera
  const cabeceraPagina1Altura = 180;
  const cabeceraPaginaSubAltura = 55;

  const paginasBloques: BloqueMensaje[][] = [];
  let paginaActual: BloqueMensaje[] = [];
  let alturaDisponible = pageHeight - cabeceraPagina1Altura - footerReserve;

  if (bloques.length === 0) {
    paginasBloques.push([]);
  } else {
    for (const b of bloques) {
      if (b.alturaBloque > alturaDisponible && paginaActual.length > 0) {
        paginasBloques.push(paginaActual);
        paginaActual = [b];
        alturaDisponible = pageHeight - cabeceraPaginaSubAltura - footerReserve - b.alturaBloque - 6;
      } else {
        paginaActual.push(b);
        alturaDisponible -= b.alturaBloque + 6;
      }
    }
    if (paginaActual.length > 0) {
      paginasBloques.push(paginaActual);
    }
  }

  const totalPages = Math.max(paginasBloques.length, 1);

  // 4. Generador de streams de dibujo PDF vectorial
  const makePageStream = (bloquesDePagina: BloqueMensaje[], pageNum: number): string => {
    const cmds: string[] = [];

    const fillRect = (x: number, yTop: number, w: number, h: number, color: RGB) => {
      const yPdf = pageHeight - yTop - h;
      cmds.push(`${rgbStr(color)} rg`);
      cmds.push(`${x.toFixed(2)} ${yPdf.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    };

    const strokeRect = (x: number, yTop: number, w: number, h: number, color: RGB, lineWidth = 0.5) => {
      const yPdf = pageHeight - yTop - h;
      cmds.push(`${lineWidth.toFixed(2)} w`);
      cmds.push(`${rgbStr(color)} RG`);
      cmds.push(`${x.toFixed(2)} ${yPdf.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
    };

    const drawLine = (x1: number, yTop1: number, x2: number, yTop2: number, color: RGB, lineWidth = 0.6) => {
      const y1 = pageHeight - yTop1;
      const y2 = pageHeight - yTop2;
      cmds.push(`${lineWidth.toFixed(2)} w`);
      cmds.push(`${rgbStr(color)} RG`);
      cmds.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    };

    const drawText = (
      text: string,
      x: number,
      yTopBaseline: number,
      font: FontKey,
      size: number,
      color: RGB,
      align: 'left' | 'center' | 'right' = 'left',
    ) => {
      const isBold = font === 'F2';
      let w = 0;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if ('ilI.,:;!| '.includes(ch)) w += 0.28;
        else if ('mwMW@%'.includes(ch)) w += 0.78;
        else if (ch >= 'A' && ch <= 'Z') w += 0.64;
        else w += isBold ? 0.55 : 0.52;
      }
      w *= size;

      let finalX = x;
      if (align === 'center') finalX = x - w / 2;
      else if (align === 'right') finalX = x - w;

      const yPdf = pageHeight - yTopBaseline;
      cmds.push('BT');
      cmds.push(`/${font} ${size.toFixed(2)} Tf`);
      cmds.push(`${rgbStr(color)} rg`);
      cmds.push(`${finalX.toFixed(2)} ${yPdf.toFixed(2)} Td`);
      cmds.push(`(${escapePdfText(text)}) Tj`);
      cmds.push('ET');
    };

    // ================= 1. CABECERA FORMAL OBLIGATORIA =================
    if (pageNum === 1) {
      // Membrete institucional
      drawText('Tu Conductor y Lavadero', marginX, 42, 'F2', 13, [11, 61, 145], 'left');
      drawText('Plataforma de Gestión Integral — Reporte Oficial de Auditoría', marginX, 54, 'F1', 8, [91, 107, 127], 'left');
      drawText(`Fecha emisión: ${fechaDescarga}`, pageWidth - marginX, 42, 'F2', 8, [21, 101, 192], 'right');
      drawText(`Total mensajes: ${mensajesOrdenados.length}`, pageWidth - marginX, 54, 'F1', 8, [91, 107, 127], 'right');

      drawLine(marginX, 62, pageWidth - marginX, 62, [214, 228, 245], 0.8);

      // Título principal del documento
      drawText('REPORTE DE AUDITORÍA DE CONVERSACIÓN (CHAT)', marginX, 80, 'F2', 12, [11, 61, 145], 'left');

      // Cuadro de metadatos formal
      const metaBoxY = 92;
      const metaBoxH = 68;
      fillRect(marginX, metaBoxY, contentWidth, metaBoxH, [248, 250, 252]);
      strokeRect(marginX, metaBoxY, contentWidth, metaBoxH, [226, 232, 240], 0.8);

      drawText(`ID del Servicio / Viaje : ${chat.servicioId}`, marginX + 12, metaBoxY + 16, 'F2', 8.5, [15, 23, 42]);
      drawText(`Fecha y hora servicio   : ${fechaServicio}`, marginX + 12, metaBoxY + 30, 'F1', 8.5, [51, 65, 85]);
      drawText(`Cliente                 : ${nombreCliente}`, marginX + 12, metaBoxY + 44, 'F1', 8.5, [51, 65, 85]);
      drawText(`Conductor               : ${nombreConductor}`, marginX + 12, metaBoxY + 58, 'F1', 8.5, [51, 65, 85]);
      drawText(`Fecha de descarga       : ${fechaDescarga}`, marginX + 290, metaBoxY + 30, 'F1', 8.5, [51, 65, 85]);
      drawText(`Estado del servicio     : ${chat.estadoServicio || servicio?.estado || 'N/A'}`, marginX + 290, metaBoxY + 44, 'F1', 8.5, [51, 65, 85]);

      // Título de sección de mensajes
      drawText('HISTORIAL DE MENSAJES (ORDEN CRONOLÓGICO)', marginX, 175, 'F2', 9.5, [11, 61, 145], 'left');
    } else {
      // Cabecera compacta para páginas subsecuentes
      drawText('Tu Conductor y Lavadero — Auditoría de Chat (Continuación)', marginX, 34, 'F2', 9, [11, 61, 145], 'left');
      drawText(`Servicio: ${chat.servicioId.slice(0, 8)}...`, pageWidth - marginX, 34, 'F1', 8, [91, 107, 127], 'right');
      drawLine(marginX, 42, pageWidth - marginX, 42, [214, 228, 245], 0.6);
    }

    // ================= 2. CUERPO: MENSAJES SECUENCIALES =================
    let cursorY = pageNum === 1 ? 186 : 52;

    if (bloquesDePagina.length === 0 && pageNum === 1) {
      fillRect(marginX, cursorY, contentWidth, 32, [248, 250, 252]);
      strokeRect(marginX, cursorY, contentWidth, 32, [226, 232, 240], 0.6);
      drawText('No se intercambiaron mensajes en este servicio.', marginX + 12, cursorY + 19, 'F3', 8.5, [100, 116, 139]);
    } else {
      for (const b of bloquesDePagina) {
        const esCliente = b.mensaje.remitenteRol === 'cliente';
        const fondoColor: RGB = esCliente ? [240, 249, 255] : [248, 250, 252];
        const bordeColor: RGB = esCliente ? [186, 230, 253] : [226, 232, 240];

        fillRect(marginX, cursorY, contentWidth, b.alturaBloque, fondoColor);
        strokeRect(marginX, cursorY, contentWidth, b.alturaBloque, bordeColor, 0.5);

        // Barra lateral indicadora de rol
        const barraColor: RGB = esCliente ? [2, 132, 199] : [71, 85, 105];
        fillRect(marginX, cursorY, 3, b.alturaBloque, barraColor);

        // Renderizado seguro de líneas envueltas sin desbordamiento horizontal
        let textY = cursorY + 12;
        b.lineasEnvueltas.forEach((linea) => {
          drawText(linea, marginX + 10, textY, 'F1', 8.5, [15, 23, 42]);
          textY += 12;
        });

        cursorY += b.alturaBloque + 6;
      }
    }

    // ================= 3. PIE DE PÁGINA ("Página X de Y") =================
    const footerLineY = pageHeight - 30;
    drawLine(marginX, footerLineY, pageWidth - marginX, footerLineY, [226, 232, 240], 0.6);
    drawText('LavaCarTI — Documento generado automáticamente desde el Panel de Administración', marginX, pageHeight - 17, 'F1', 8, [138, 153, 173], 'left');
    drawText(`Página ${pageNum} de ${totalPages}`, pageWidth - marginX, pageHeight - 17, 'F2', 8.5, [91, 107, 127], 'right');

    return cmds.join('\n');
  };

  const pageStreams = paginasBloques.map((bloquesPag, idx) => makePageStream(bloquesPag, idx + 1));
  const pdfBytes = construirDocumentoPdfNativo(pageStreams, pageWidth, pageHeight);

  // Descarga automática en navegador
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const año = fechaGeneracion.getFullYear();
    const mes = String(fechaGeneracion.getMonth() + 1).padStart(2, '0');
    const dia = String(fechaGeneracion.getDate()).padStart(2, '0');
    const fechaArchivo = `${año}-${mes}-${dia}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = `chat_servicio_${chat.servicioId.slice(0, 8)}_${fechaArchivo}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return pdfBytes;
}



