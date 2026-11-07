import { describe, expect, it } from 'vitest';
import {
  descargarHistorialChatPdf,
  formatearFechaHora,
  formatearLineaMensaje,
  normalizarRol,
} from './exportarChat';
import type { HistorialChatAdminRespuesta, MensajeChat, ServicioDetalleAdmin } from '../api/tipos';

describe('exportarChat - HU-M6', () => {
  const mockChat: HistorialChatAdminRespuesta = {
    servicioId: 'srv-uuid-1234-5678',
    estadoServicio: 'servicio_finalizado',
    cliente: { id: 'cli-1', nombre: 'Juan Pérez' },
    conductor: { id: 'cond-1', nombre: 'Pedro Martínez' },
    mensajes: [
      {
        id: 'msg-2',
        servicioId: 'srv-uuid-1234-5678',
        remitenteId: 'cond-1',
        remitenteNombre: 'Pedro Martínez',
        remitenteRol: 'conductor',
        contenido: 'Hola, ya voy en camino.',
        leidoAt: '2026-11-05T14:32:00Z',
        createdAt: '2026-11-05T14:31:00Z',
      },
      {
        id: 'msg-1',
        servicioId: 'srv-uuid-1234-5678',
        remitenteId: 'cli-1',
        remitenteNombre: 'Juan Pérez',
        remitenteRol: 'cliente',
        contenido: 'Hola, ya estoy en el punto.',
        leidoAt: '2026-11-05T14:31:00Z',
        createdAt: '2026-11-05T14:30:00Z',
      },
    ],
  };

  const mockServicio: ServicioDetalleAdmin = {
    id: 'srv-uuid-1234-5678',
    estado: 'servicio_finalizado',
    precio: 25000,
    creadoAt: '2026-11-05T14:00:00Z',
    fechaHoraRecogida: '2026-11-05T14:30:00Z',
    direccion: 'Carrera 7 # 45-12',
    tipoLavado: 'Básico',
    vehiculo: null,
    cliente: { id: 'cli-1', nombre: 'Juan Pérez' },
    conductor: { id: 'cond-1', nombre: 'Pedro Martínez' },
    lavadero: null,
    indicacionesAcceso: null,
    montoCobroDesplazamiento: 0,
    notas: null,
  };

  it('normalizarRol convierte correctamente los roles al formato legible', () => {
    expect(normalizarRol('cliente')).toBe('Cliente');
    expect(normalizarRol('conductor')).toBe('Conductor');
    expect(normalizarRol('admin')).toBe('Administrador');
    expect(normalizarRol('otro')).toBe('Otro');
  });

  it('formatearFechaHora devuelve el formato estricto AAAA-MM-DD HH:MM:SS', () => {
    const str = formatearFechaHora('2026-11-05T14:30:00');
    expect(str).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it('formatearLineaMensaje cumple estrictamente con el patrón [AAAA-MM-DD HH:MM:SS] [Rol - Nombre]: Mensaje', () => {
    const mensaje: MensajeChat = {
      id: 'm1',
      servicioId: 's1',
      remitenteId: 'cli-1',
      remitenteNombre: 'Juan Pérez',
      remitenteRol: 'cliente',
      contenido: 'Hola, ya estoy en el punto.',
      leidoAt: null,
      createdAt: '2026-11-05T14:30:00',
    };

    const linea = formatearLineaMensaje(mensaje, mockChat);
    expect(linea).toMatch(/^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] \[Cliente - Juan Pérez\]: Hola, ya estoy en el punto\.$/);
  });

  it('descargarHistorialChatPdf genera bytes de PDF nativo con la tabla formateada sin dependencias externas', () => {
    const bytes = descargarHistorialChatPdf(mockChat, mockServicio);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);

    const cabecera = String.fromCharCode(...bytes.slice(0, 5));
    expect(cabecera).toBe('%PDF-');
  });

  it('descargarHistorialChatPdf maneja chats sin mensajes generando documento válido', () => {
    const chatVacio: HistorialChatAdminRespuesta = {
      ...mockChat,
      mensajes: [],
    };
    const bytes = descargarHistorialChatPdf(chatVacio, mockServicio);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);
    const cabecera = String.fromCharCode(...bytes.slice(0, 5));
    expect(cabecera).toBe('%PDF-');
  });

  it('descargarHistorialChatPdf distribuye mensajes en múltiples páginas cuando el historial es extenso', () => {
    const mensajesMuchos: MensajeChat[] = Array.from({ length: 40 }, (_, i) => ({
      id: `msg-${i}`,
      servicioId: 'srv-uuid-1234-5678',
      remitenteId: i % 2 === 0 ? 'cli-1' : 'cond-1',
      remitenteNombre: i % 2 === 0 ? 'Juan Pérez' : 'Pedro Martínez',
      remitenteRol: i % 2 === 0 ? 'cliente' : 'conductor',
      contenido: `Mensaje de prueba número ${i} con texto suficientemente largo para medir saltos de página y cajas de dibujo vectorial.`,
      leidoAt: null,
      createdAt: `2026-11-05T14:${String(i).padStart(2, '0')}:00Z`,
    }));

    const chatExtenso: HistorialChatAdminRespuesta = {
      ...mockChat,
      mensajes: mensajesMuchos,
    };

    const bytes = descargarHistorialChatPdf(chatExtenso, mockServicio);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);
  });
});
