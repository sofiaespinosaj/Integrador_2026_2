import type { HistorialChatAdminRespuesta, MensajeChat, ServicioDetalleAdmin } from '../api/tipos';
import { exportarTablaAPdf, type ColumnaPdf } from './exportarPdf';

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

const COLUMNAS_PDF_CHAT: ColumnaPdf<MensajeChat>[] = [
  {
    header: 'Fecha y Hora',
    accessor: (m) => `[${formatearFechaHora(m.createdAt)}]`,
    cellWidth: 125,
    align: 'left',
  },
  {
    header: 'Rol',
    accessor: (m) => normalizarRol(m.remitenteRol),
    cellWidth: 80,
    align: 'center',
  },
  {
    header: 'Participante',
    accessor: (m) => m.remitenteNombre || 'Participante',
    cellWidth: 115,
    align: 'left',
  },
  {
    header: 'Mensaje',
    accessor: (m) => m.contenido,
    align: 'left',
  },
];

/**
 * Exporta el historial de chat a formato PDF utilizando el motor nativo del proyecto (0 dependencias externas).
 * No requiere `npm install jspdf` ni librerías adicionales.
 */
export function descargarHistorialChatPdf(
  chat: HistorialChatAdminRespuesta,
  servicio?: ServicioDetalleAdmin | null,
): Uint8Array {
  const nombreCliente = chat.cliente?.nombre || servicio?.cliente?.nombre || 'Cliente';
  const nombreConductor =
    chat.conductor?.nombre || servicio?.conductor?.nombre || 'Pendiente de asignación';
  const fechaServicio = servicio?.creadoAt
    ? formatearFechaHora(servicio.creadoAt)
    : 'No registrada';

  const mensajesOrdenados = [...(chat.mensajes || [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  return exportarTablaAPdf({
    titulo: 'Reporte de Auditoría de Chat - Servicio',
    subtituloFiltros: `ID: ${chat.servicioId} | Cliente: ${nombreCliente} | Conductor: ${nombreConductor} | Fecha servicio: ${fechaServicio}`,
    nombreArchivo: `chat-servicio-${chat.servicioId.slice(0, 8)}`,
    columnas: COLUMNAS_PDF_CHAT,
    datos: mensajesOrdenados,
    orientacion: 'portrait',
    formato: 'letter',
  });
}


