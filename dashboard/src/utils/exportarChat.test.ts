import { describe, expect, it, vi } from 'vitest';
import {
  construirHistorialChatTxt,
  descargarHistorialChatPdf,
  descargarHistorialChatTxt,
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

  it('construirHistorialChatTxt ordena los mensajes cronológicamente e incluye cabecera obligatoria', () => {
    const fechaGen = new Date('2026-11-05T16:00:00');
    const texto = construirHistorialChatTxt(mockChat, mockServicio, fechaGen);

    // Cabecera obligatoria
    expect(texto).toContain('ID del Servicio / Viaje     : srv-uuid-1234-5678');
    expect(texto).toContain('Cliente                     : Juan Pérez');
    expect(texto).toContain('Conductor                   : Pedro Martínez');
    expect(texto).toContain('Fecha y hora del servicio');
    expect(texto).toContain('Fecha y hora de generación');

    // Orden cronológico: el msg-1 (14:30) debe aparecer antes que msg-2 (14:31)
    const posMsg1 = texto.indexOf('Hola, ya estoy en el punto.');
    const posMsg2 = texto.indexOf('Hola, ya voy en camino.');

    expect(posMsg1).toBeGreaterThan(-1);
    expect(posMsg2).toBeGreaterThan(-1);
    expect(posMsg1).toBeLessThan(posMsg2);
  });

  it('construirHistorialChatTxt maneja servicios sin mensajes', () => {
    const chatVacio: HistorialChatAdminRespuesta = {
      ...mockChat,
      mensajes: [],
    };

    const texto = construirHistorialChatTxt(chatVacio, mockServicio);
    expect(texto).toContain('No se intercambiaron mensajes de chat en este servicio.');
    expect(texto).toContain('FIN DEL HISTORIAL (0 mensaje(s) exportado(s))');
  });

  it('descargarHistorialChatTxt dispara la descarga mediante Blob y enlace simulado', () => {
    const createObjectURLMock = vi.fn().mockReturnValue('blob:http://localhost/mock-url');
    const revokeObjectURLMock = vi.fn();
    globalThis.URL.createObjectURL = createObjectURLMock;
    globalThis.URL.revokeObjectURL = revokeObjectURLMock;

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const appendSpy = vi.spyOn(document.body, 'appendChild');
    const removeSpy = vi.spyOn(document.body, 'removeChild');

    descargarHistorialChatTxt(mockChat, mockServicio);

    expect(createObjectURLMock).toHaveBeenCalledTimes(1);
    expect(appendSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:http://localhost/mock-url');

    clickSpy.mockRestore();
    appendSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it('descargarHistorialChatPdf genera bytes de PDF nativo con la tabla formateada sin dependencias externas', () => {
    const bytes = descargarHistorialChatPdf(mockChat, mockServicio);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);

    const cabecera = String.fromCharCode(...bytes.slice(0, 5));
    expect(cabecera).toBe('%PDF-');
  });
});
