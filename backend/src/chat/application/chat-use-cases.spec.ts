import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChatRepositorio } from '../domain/chat.repositorio.js';
import { ConsultaAvisoChat } from '../domain/consulta-aviso-chat.js';
import type {
  HistorialChatAdmin,
  Mensaje,
  NuevoMensajeDatos,
  ServicioChatInfo,
} from '../domain/mensaje.js';
import { ObtenerHistorialAdminUseCase } from './admin-chat.use-case.js';
import { EnviarMensajeUseCase } from './enviar-mensaje.use-case.js';
import { ListarMensajesUseCase } from './listar-mensajes.use-case.js';
import { MarcarLeidoUseCase } from './marcar-leido.use-case.js';
import { ObtenerEstadoChatUseCase } from './obtener-estado-chat.use-case.js';
import { ListarNotificacionesNoLeidasUseCase } from './listar-notificaciones-no-leidas.use-case.js';

class MockChatRepositorio extends ChatRepositorio {
  servicio: ServicioChatInfo | null = null;
  mensajes: Mensaje[] = [];
  mensajesGuardados: NuevoMensajeDatos[] = [];
  leidosContador = 0;
  listadosContador = 0;

  async obtenerServicioParaChat(servicioId: string): Promise<ServicioChatInfo | null> {
    if (this.servicio && this.servicio.id === servicioId) {
      return this.servicio;
    }
    return null;
  }

  async listarMensajes(_servicioId: string): Promise<Mensaje[]> {
    this.listadosContador += 1;
    return this.mensajes;
  }

  async guardarMensaje(datos: NuevoMensajeDatos): Promise<Mensaje> {
    this.mensajesGuardados.push(datos);
    const nuevo: Mensaje = {
      id: datos.id ?? 'msg-uuid-123',
      servicioId: datos.servicioId,
      remitenteId: datos.remitenteId,
      remitenteNombre: 'Remitente Test',
      remitenteRol: 'cliente',
      contenido: datos.contenido,
      leidoAt: null,
      createdAt: new Date().toISOString(),
    };
    this.mensajes.push(nuevo);
    return nuevo;
  }

  async marcarLeidos(_servicioId: string, _lectorUserId: string): Promise<number> {
    this.leidosContador += 1;
    return this.leidosContador;
  }

  async obtenerHistorialAdmin(servicioId: string): Promise<HistorialChatAdmin | null> {
    if (!this.servicio || this.servicio.id !== servicioId) return null;
    return {
      servicioId,
      estadoServicio: this.servicio.estado,
      cliente: { id: this.servicio.clienteUserId, nombre: this.servicio.clienteNombre },
      conductor: this.servicio.conductorUserId
        ? { id: this.servicio.conductorUserId, nombre: this.servicio.conductorNombre ?? '' }
        : null,
      mensajes: this.mensajes,
    };
  }

  async listarMensajesNoLeidos(_userId: string, _rolUsuario: string) {
    return [
      {
        id: 'notif-1',
        servicioId: 'serv-1',
        remitenteId: 'user-conductor-1',
        remitenteNombre: 'Carlos Conductor',
        remitenteRol: 'Conductor',
        contenido: 'Ya voy en camino',
        creadoAt: new Date().toISOString(),
      },
    ];
  }
}

// HU45: doble del puerto que dice si el cliente aceptó la versión vigente del aviso del chat.
class AvisoFalso extends ConsultaAvisoChat {
  acepto = true;
  consultas = 0;

  async clienteAceptoVigente(_userId: string): Promise<boolean> {
    this.consultas += 1;
    return this.acepto;
  }
}

describe('Casos de Uso de Chat (HU23)', () => {
  let repo: MockChatRepositorio;
  let aviso: AvisoFalso;
  let obtenerEstadoUseCase: ObtenerEstadoChatUseCase;
  let listarUseCase: ListarMensajesUseCase;
  let enviarUseCase: EnviarMensajeUseCase;
  let marcarLeidoUseCase: MarcarLeidoUseCase;
  let adminUseCase: ObtenerHistorialAdminUseCase;

  const servicioMock: ServicioChatInfo = {
    id: 'serv-1',
    estado: 'conductor_asignado',
    clienteId: 'cli-rec-1',
    clienteUserId: 'user-cliente-1',
    clienteNombre: 'Ana María',
    conductorId: 'cond-rec-1',
    conductorUserId: 'user-conductor-1',
    conductorNombre: 'Carlos Conductor',
  };

  beforeEach(() => {
    repo = new MockChatRepositorio();
    repo.servicio = { ...servicioMock };
    aviso = new AvisoFalso();
    obtenerEstadoUseCase = new ObtenerEstadoChatUseCase(repo);
    listarUseCase = new ListarMensajesUseCase(repo, obtenerEstadoUseCase, aviso);
    enviarUseCase = new EnviarMensajeUseCase(repo, aviso);
    marcarLeidoUseCase = new MarcarLeidoUseCase(repo, aviso);
    adminUseCase = new ObtenerHistorialAdminUseCase(repo);
  });

  describe('ObtenerEstadoChatUseCase', () => {
    it('lanza NotFoundException si el servicio no existe', async () => {
      await expect(
        obtenerEstadoUseCase.execute('inexistente', 'user-cliente-1', 'cliente'),
      ).rejects.toThrow(NotFoundException);
    });

    it('lanza ForbiddenException si el usuario no es participante ni admin', async () => {
      await expect(
        obtenerEstadoUseCase.execute('serv-1', 'user-ajeno', 'cliente'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('devuelve estado activo y el participante contrario sin exponer teléfono para el cliente', async () => {
      const res = await obtenerEstadoUseCase.execute('serv-1', 'user-cliente-1', 'cliente');
      expect(res.modo).toBe('activo');
      expect(res.otroParticipante).toEqual({
        id: 'user-conductor-1',
        nombre: 'Carlos Conductor',
        rol: 'conductor',
      });
      expect(res.otroParticipante).not.toHaveProperty('telefono');
    });

    it('devuelve estado deshabilitado en servicio "solicitado"', async () => {
      repo.servicio!.estado = 'solicitado';
      repo.servicio!.conductorUserId = null;
      repo.servicio!.conductorNombre = null;

      const res = await obtenerEstadoUseCase.execute('serv-1', 'user-cliente-1', 'cliente');
      expect(res.modo).toBe('deshabilitado');
      expect(res.motivo).toContain('conductor sea asignado');
    });

    it('devuelve estado solo lectura en servicio "servicio_finalizado"', async () => {
      repo.servicio!.estado = 'servicio_finalizado';

      const res = await obtenerEstadoUseCase.execute('serv-1', 'user-cliente-1', 'cliente');
      expect(res.modo).toBe('solo_lectura');
      expect(res.motivo).toContain('ha finalizado');
    });
  });

  describe('EnviarMensajeUseCase', () => {
    it('rechaza mensaje vacío', async () => {
      await expect(
        enviarUseCase.execute('serv-1', 'user-cliente-1', 'cliente', '   '),
      ).rejects.toThrow(BadRequestException);
    });

    it('rechaza mensaje que excede 1000 caracteres', async () => {
      const largo = 'a'.repeat(1001);
      await expect(
        enviarUseCase.execute('serv-1', 'user-cliente-1', 'cliente', largo),
      ).rejects.toThrow(BadRequestException);
    });

    it('bloquea envío si el usuario no es participante del servicio', async () => {
      await expect(
        enviarUseCase.execute('serv-1', 'user-intruso', 'cliente', 'Hola'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('bloquea envío si el chat está deshabilitado ("solicitado")', async () => {
      repo.servicio!.estado = 'solicitado';
      await expect(
        enviarUseCase.execute('serv-1', 'user-cliente-1', 'cliente', 'Hola'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('bloquea envío si el chat está en solo lectura ("servicio_finalizado" o "cancelado")', async () => {
      repo.servicio!.estado = 'servicio_finalizado';
      await expect(
        enviarUseCase.execute('serv-1', 'user-cliente-1', 'cliente', 'Hola'),
      ).rejects.toThrow(ForbiddenException);

      repo.servicio!.estado = 'cancelado';
      await expect(
        enviarUseCase.execute('serv-1', 'user-conductor-1', 'conductor', 'Hola'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('permite envío y enmascara número telefónico por privacidad', async () => {
      const res = await enviarUseCase.execute(
        'serv-1',
        'user-cliente-1',
        'cliente',
        'Llámame al 3112223344 si necesitas algo',
      );
      expect(res).toBeDefined();
      expect(repo.mensajesGuardados[0].contenido).toBe(
        'Llámame al [teléfono oculto por seguridad] si necesitas algo',
      );
    });
  });

  describe('ListarMensajesUseCase y MarcarLeidoUseCase', () => {
    it('marca mensajes como leídos al listar y retorna la lista', async () => {
      repo.mensajes = [
        {
          id: 'm1',
          servicioId: 'serv-1',
          remitenteId: 'user-conductor-1',
          remitenteNombre: 'Carlos',
          remitenteRol: 'conductor',
          contenido: 'Voy saliendo',
          leidoAt: null,
          createdAt: new Date().toISOString(),
        },
      ];

      const res = await listarUseCase.execute('serv-1', 'user-cliente-1', 'cliente');
      expect(res.mensajes).toHaveLength(1);
      expect(repo.leidosContador).toBe(1);
    });

    it('permite a un participante marcar leídos explícitamente', async () => {
      const res = await marcarLeidoUseCase.execute('serv-1', 'user-conductor-1');
      expect(res.actualizados).toBeGreaterThan(0);
    });
  });

  describe('ObtenerHistorialAdminUseCase', () => {
    it('permite al administrador consultar el historial completo en caso de disputa', async () => {
      const res = await adminUseCase.execute('serv-1');
      expect(res.servicioId).toBe('serv-1');
      expect(res.cliente.nombre).toBe('Ana María');
      expect(res.conductor?.nombre).toBe('Carlos Conductor');
      expect(res.mensajes).toBeDefined();
    });
  });

  describe('ListarNotificacionesNoLeidasUseCase', () => {
    it('devuelve las notificaciones pendientes de lectura del usuario', async () => {
      const useCase = new ListarNotificacionesNoLeidasUseCase(repo);
      const res = await useCase.execute('user-cliente-1', 'cliente');
      expect(res).toHaveLength(1);
      expect(res[0].remitenteNombre).toBe('Carlos Conductor');
      expect(res[0].contenido).toBe('Ya voy en camino');
    });
  });

  // ---------------------------------------------------------------- HU45
  describe('Aviso del chat (HU45)', () => {
    const CLIENTE = 'user-cliente-1';
    const CONDUCTOR = 'user-conductor-1';
    const cuerpoAviso = (verbo: 'enviar mensajes' | 'ver el chat') => ({
      message: `Debes aceptar el aviso de privacidad y términos de uso del chat para ${verbo}`,
      code: 'AVISO_CHAT_PENDIENTE',
    });
    const msgDelConductor: Mensaje = {
      id: 'm1',
      servicioId: 'serv-1',
      remitenteId: CONDUCTOR,
      remitenteNombre: 'Carlos',
      remitenteRol: 'conductor',
      contenido: 'Voy saliendo',
      leidoAt: null,
      createdAt: new Date().toISOString(),
    };

    describe('enviar', () => {
      it('cliente sin aceptación en chat activo: 403 con code AVISO_CHAT_PENDIENTE y NO se guarda nada', async () => {
        aviso.acepto = false;
        const intento = enviarUseCase.execute('serv-1', CLIENTE, 'cliente', 'Hola');
        await expect(intento).rejects.toBeInstanceOf(ForbiddenException);
        await expect(intento).rejects.toMatchObject({ response: cuerpoAviso('enviar mensajes') });
        expect(repo.mensajesGuardados).toHaveLength(0);
      });

      it('cliente con la versión vigente aceptada: guarda como siempre', async () => {
        await enviarUseCase.execute('serv-1', CLIENTE, 'cliente', 'Hola');
        expect(repo.mensajesGuardados).toHaveLength(1);
        expect(aviso.consultas).toBe(1);
      });

      it('conductor: nunca se le exige el aviso (ni siquiera se consulta)', async () => {
        aviso.acepto = false;
        await enviarUseCase.execute('serv-1', CONDUCTOR, 'conductor', 'Ya voy');
        expect(repo.mensajesGuardados).toHaveLength(1);
        expect(aviso.consultas).toBe(0);
      });

      it('no participante: conserva su 403 de participante (no el del aviso)', async () => {
        aviso.acepto = false;
        const intento = enviarUseCase.execute('serv-1', 'user-intruso', 'cliente', 'Hola');
        await expect(intento).rejects.toThrow('Solo los participantes del servicio pueden enviar mensajes');
        await expect(intento).rejects.not.toMatchObject({ response: { code: 'AVISO_CHAT_PENDIENTE' } });
        expect(aviso.consultas).toBe(0);
      });

      it.each([
        ['solicitado', 'El chat se habilitará cuando se asigne un conductor al servicio'],
        ['servicio_finalizado', 'El servicio ha finalizado. El chat se encuentra en modo solo lectura'],
        ['cancelado', 'El servicio ha finalizado. El chat se encuentra en modo solo lectura'],
      ])('estado %s: conserva su 403 de modo, sin code y sin consultar el aviso', async (estado, mensaje) => {
        aviso.acepto = false;
        repo.servicio = { ...servicioMock, estado };
        const intento = enviarUseCase.execute('serv-1', CLIENTE, 'cliente', 'Hola');
        await expect(intento).rejects.toThrow(mensaje);
        await expect(intento).rejects.not.toMatchObject({ response: { code: 'AVISO_CHAT_PENDIENTE' } });
        expect(aviso.consultas).toBe(0);
      });

      it('un mensaje vacío sigue dando 400 antes de consultar el aviso', async () => {
        aviso.acepto = false;
        await expect(enviarUseCase.execute('serv-1', CLIENTE, 'cliente', '   ')).rejects.toBeInstanceOf(BadRequestException);
        expect(aviso.consultas).toBe(0);
      });
    });

    describe('leer el historial (Q-02)', () => {
      it('cliente sin aceptación en chat activo: 403 con code, SIN marcar leídos y SIN listar mensajes', async () => {
        aviso.acepto = false;
        repo.mensajes = [msgDelConductor];
        const intento = listarUseCase.execute('serv-1', CLIENTE, 'cliente');
        await expect(intento).rejects.toBeInstanceOf(ForbiddenException);
        await expect(intento).rejects.toMatchObject({ response: cuerpoAviso('ver el chat') });
        expect(repo.leidosContador).toBe(0);
        expect(repo.listadosContador).toBe(0);
      });

      it('cliente con aceptación: lista y marca leídos como hoy', async () => {
        repo.mensajes = [msgDelConductor];
        const res = await listarUseCase.execute('serv-1', CLIENTE, 'cliente');
        expect(res.mensajes).toHaveLength(1);
        expect(repo.leidosContador).toBe(1);
      });

      it('conductor y administrador no cambian', async () => {
        aviso.acepto = false;
        repo.mensajes = [msgDelConductor];
        await expect(listarUseCase.execute('serv-1', CONDUCTOR, 'conductor')).resolves.toMatchObject({ mensajes: [msgDelConductor] });
        expect(repo.leidosContador).toBe(1);
        await expect(listarUseCase.execute('serv-1', 'admin-1', 'admin')).resolves.toMatchObject({ mensajes: [msgDelConductor] });
        expect(repo.leidosContador).toBe(1);
        expect(aviso.consultas).toBe(0);
      });

      it.each(['servicio_finalizado', 'cancelado', 'solicitado'])(
        'estado %s: no se exige el aviso para leer (Q-05) y todo sigue como hoy',
        async (estado) => {
          aviso.acepto = false;
          repo.servicio = { ...servicioMock, estado };
          await expect(listarUseCase.execute('serv-1', CLIENTE, 'cliente')).resolves.toBeDefined();
          expect(aviso.consultas).toBe(0);
        },
      );

      it('el estado del chat sigue respondiendo sin aceptación (la app necesita el modo)', async () => {
        aviso.acepto = false;
        await expect(obtenerEstadoUseCase.execute('serv-1', CLIENTE, 'cliente')).resolves.toMatchObject({ modo: 'activo' });
        expect(aviso.consultas).toBe(0);
      });
    });

    describe('marcar leído (Q-02)', () => {
      it('cliente sin aceptación en chat activo: 403 con code y NO se marca nada', async () => {
        aviso.acepto = false;
        const intento = marcarLeidoUseCase.execute('serv-1', CLIENTE);
        await expect(intento).rejects.toBeInstanceOf(ForbiddenException);
        await expect(intento).rejects.toMatchObject({ response: cuerpoAviso('ver el chat') });
        expect(repo.leidosContador).toBe(0);
      });

      it('cliente con aceptación: marca como hoy', async () => {
        await expect(marcarLeidoUseCase.execute('serv-1', CLIENTE)).resolves.toMatchObject({ actualizados: 1 });
      });

      it('conductor: marca sin consultar el aviso', async () => {
        aviso.acepto = false;
        await expect(marcarLeidoUseCase.execute('serv-1', CONDUCTOR)).resolves.toMatchObject({ actualizados: 1 });
        expect(aviso.consultas).toBe(0);
      });

      it('cliente en solo lectura sin aceptación: marca como hoy (Q-05)', async () => {
        aviso.acepto = false;
        repo.servicio = { ...servicioMock, estado: 'servicio_finalizado' };
        await expect(marcarLeidoUseCase.execute('serv-1', CLIENTE)).resolves.toMatchObject({ actualizados: 1 });
        expect(aviso.consultas).toBe(0);
      });

      it('no participante: conserva su 403 de participante', async () => {
        aviso.acepto = false;
        await expect(marcarLeidoUseCase.execute('serv-1', 'user-intruso')).rejects.toThrow('No autorizado para actualizar lectura');
        expect(aviso.consultas).toBe(0);
      });
    });
  });
});
