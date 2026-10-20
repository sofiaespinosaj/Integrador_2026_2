import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FinalizarLavadoUseCase } from './finalizar-lavado.use-case.js';
import { IniciarLavadoUseCase } from './iniciar-lavado.use-case.js';
import { RegistrarEvidenciaAdicionalUseCase } from './registrar-evidencia-adicional.use-case.js';
import type { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';
import type { DatosNuevaEvidenciaLavado, EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';

// HU16 · FASE 1 (TDD en rojo): estas pruebas describen el comportamiento exigido por la auditoría.
// Cubren los tres casos de uso con repositorio y motor de estados simulados.

const SERVICIO_ID = '11111111-1111-4111-8111-111111111111';
const CONDUCTOR_USER_ID = '22222222-2222-4222-8222-222222222222';
const RUTA_OK = `servicios/${SERVICIO_ID}/1700000000_abc123.jpg`;
const RUTA_VIDEO_OK = `servicios/${SERVICIO_ID}/1700000000_abc123.mp4`;

const VECTORES_HOSTILES = [
  'servicios/OTRO-ID/x.jpg',
  'https://evil.com/x.jpg',
  'verificaciones/abc/foto.jpg',
  '../x.jpg',
  'servicios/OTRO/../x.jpg',
];

type Mock = ReturnType<typeof vi.fn>;
interface RepoSimulado {
  verificarConductorAsignado: Mock;
  verificarObjetoEnStorage: Mock;
  existeRutaRegistrada: Mock;
  guardarVarias: Mock;
  guardarUna: Mock;
  contarPorTipo: Mock;
  eliminarPorId: Mock;
  eliminarObjetoStorage: Mock;
}

const comoGuardada = (d: DatosNuevaEvidenciaLavado, i: number) => ({
  id: `ev-${i}`,
  servicioId: d.servicioId,
  tipo: d.tipo,
  archivoPath: d.archivoPath,
  urlFirmada: 'https://firmada.test/x',
  nota: d.nota ?? null,
  subidoPor: d.subidoPor ?? null,
  publicado: true,
});

const crearRepo = (estado = 'en_lavadero'): RepoSimulado => ({
  verificarConductorAsignado: vi.fn().mockResolvedValue({ asignado: true, conductorId: 'c-1', estado }),
  verificarObjetoEnStorage: vi.fn().mockResolvedValue({ existe: true, tamano: 2048, mime: 'image/jpeg' }),
  existeRutaRegistrada: vi.fn().mockResolvedValue(false),
  guardarVarias: vi.fn(async (datos: DatosNuevaEvidenciaLavado[]) => datos.map(comoGuardada)),
  guardarUna: vi.fn(async (dato: DatosNuevaEvidenciaLavado) => comoGuardada(dato, 0)),
  contarPorTipo: vi.fn().mockResolvedValue({ fotos: 0, videos: 0 }),
  eliminarPorId: vi.fn().mockResolvedValue(undefined),
  eliminarObjetoStorage: vi.fn().mockResolvedValue(undefined),
});

describe('HU16 · seguridad de evidencias de lavado', () => {
  let repo: RepoSimulado;
  let cambiarEstado: { execute: Mock };
  let iniciar: IniciarLavadoUseCase;
  let adicional: RegistrarEvidenciaAdicionalUseCase;
  let finalizar: FinalizarLavadoUseCase;

  const armar = (estado: string) => {
    repo = crearRepo(estado);
    cambiarEstado = { execute: vi.fn().mockResolvedValue({ resultado: 'cambiado', estado: 'lavado_en_proceso' }) };
    const repoTipado = repo as unknown as EvidenciasLavadoRepositorio;
    const motor = cambiarEstado as unknown as CambiarEstadoServicioUseCase;
    iniciar = new IniciarLavadoUseCase(motor, repoTipado);
    adicional = new RegistrarEvidenciaAdicionalUseCase(repoTipado);
    finalizar = new FinalizarLavadoUseCase(motor, repoTipado);
  };

  const solicitudIniciar = (ruta = RUTA_OK, tipo: 'foto' | 'video' = 'foto') => ({
    servicioId: SERVICIO_ID,
    conductorUserId: CONDUCTOR_USER_ID,
    evidencias: [{ archivoPath: ruta, tipo }],
  });
  const solicitudAdicional = (ruta = RUTA_OK, tipo: 'foto' | 'video' = 'foto') => ({
    servicioId: SERVICIO_ID,
    conductorUserId: CONDUCTOR_USER_ID,
    tipo,
    archivoPath: ruta,
  });
  const solicitudFinalizar = (ruta = RUTA_OK) => ({
    servicioId: SERVICIO_ID,
    conductorUserId: CONDUCTOR_USER_ID,
    archivoPath: ruta,
  });

  const sinEfectos = () => {
    expect(repo.guardarVarias).not.toHaveBeenCalled();
    expect(repo.guardarUna).not.toHaveBeenCalled();
    expect(cambiarEstado.execute).not.toHaveBeenCalled();
    expect(repo.eliminarObjetoStorage).not.toHaveBeenCalled();
  };

  describe('vectores hostiles contra los 3 endpoints (IDOR / path traversal)', () => {
    beforeEach(() => armar('en_lavadero'));

    it.each(VECTORES_HOSTILES)('iniciar-lavado rechaza %s sin tocar DB ni Storage', async (ruta) => {
      await expect(iniciar.execute(solicitudIniciar(ruta))).rejects.toBeInstanceOf(BadRequestException);
      sinEfectos();
    });

    it.each(VECTORES_HOSTILES)('evidencia-adicional rechaza %s sin tocar DB ni Storage', async (ruta) => {
      armar('lavado_en_proceso');
      await expect(adicional.execute(solicitudAdicional(ruta))).rejects.toBeInstanceOf(BadRequestException);
      sinEfectos();
    });

    it.each(VECTORES_HOSTILES)('finalizar-lavado rechaza %s sin tocar DB ni Storage', async (ruta) => {
      armar('lavado_en_proceso');
      await expect(finalizar.execute(solicitudFinalizar(ruta))).rejects.toBeInstanceOf(BadRequestException);
      sinEfectos();
    });
  });

  describe('regresión de autorización en iniciar-lavado', () => {
    beforeEach(() => armar('en_lavadero'));

    it('un conductor ajeno recibe 403 ANTES de que se llame a guardarVarias', async () => {
      repo.verificarConductorAsignado.mockResolvedValue({ asignado: false, conductorId: 'otro', estado: 'en_lavadero' });
      await expect(iniciar.execute(solicitudIniciar())).rejects.toBeInstanceOf(ForbiddenException);
      expect(repo.verificarConductorAsignado).toHaveBeenCalledWith(SERVICIO_ID, CONDUCTOR_USER_ID);
      sinEfectos();
      expect(repo.verificarObjetoEnStorage).not.toHaveBeenCalled();
    });

    it('servicio inexistente devuelve 404 sin insertar', async () => {
      repo.verificarConductorAsignado.mockResolvedValue({ asignado: false, conductorId: null, estado: null });
      await expect(iniciar.execute(solicitudIniciar())).rejects.toBeInstanceOf(NotFoundException);
      sinEfectos();
    });

    it('un estado distinto de en_lavadero devuelve 409 sin insertar', async () => {
      repo.verificarConductorAsignado.mockResolvedValue({ asignado: true, conductorId: 'c-1', estado: 'en_camino_lavadero' });
      await expect(iniciar.execute(solicitudIniciar())).rejects.toBeInstanceOf(ConflictException);
      sinEfectos();
    });

    it('si ya está en lavado_en_proceso responde idempotente sin duplicar evidencias', async () => {
      repo.verificarConductorAsignado.mockResolvedValue({ asignado: true, conductorId: 'c-1', estado: 'lavado_en_proceso' });
      const res = await iniciar.execute(solicitudIniciar());
      expect(res).toEqual({ resultado: 'idempotente', estado: 'lavado_en_proceso', evidenciasRegistradas: 0 });
      sinEfectos();
    });
  });

  describe('objeto fantasma: ruta válida pero sin archivo físico en el bucket', () => {
    it('iniciar-lavado falla y no registra nada', async () => {
      armar('en_lavadero');
      repo.verificarObjetoEnStorage.mockResolvedValue({ existe: false });
      await expect(iniciar.execute(solicitudIniciar())).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.verificarObjetoEnStorage).toHaveBeenCalledWith(RUTA_OK);
      sinEfectos();
    });

    it('evidencia-adicional falla y no registra nada', async () => {
      armar('lavado_en_proceso');
      repo.verificarObjetoEnStorage.mockResolvedValue({ existe: false });
      await expect(adicional.execute(solicitudAdicional())).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.verificarObjetoEnStorage).toHaveBeenCalledWith(RUTA_OK);
      sinEfectos();
    });

    it('finalizar-lavado falla y no registra ni transiciona', async () => {
      armar('lavado_en_proceso');
      repo.verificarObjetoEnStorage.mockResolvedValue({ existe: false });
      await expect(finalizar.execute(solicitudFinalizar())).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.verificarObjetoEnStorage).toHaveBeenCalledWith(RUTA_OK);
      sinEfectos();
    });

    it('rechaza si el MIME almacenado no coincide con la extensión', async () => {
      armar('en_lavadero');
      repo.verificarObjetoEnStorage.mockResolvedValue({ existe: true, tamano: 2048, mime: 'application/pdf' });
      await expect(iniciar.execute(solicitudIniciar())).rejects.toBeInstanceOf(BadRequestException);
      sinEfectos();
    });

    it('rechaza un archivo vacío', async () => {
      armar('en_lavadero');
      repo.verificarObjetoEnStorage.mockResolvedValue({ existe: true, tamano: 0, mime: 'image/jpeg' });
      await expect(iniciar.execute(solicitudIniciar())).rejects.toBeInstanceOf(BadRequestException);
      sinEfectos();
    });

    it('rechaza un archivo que excede 50 MB', async () => {
      armar('lavado_en_proceso');
      repo.verificarObjetoEnStorage.mockResolvedValue({ existe: true, tamano: 52_428_801, mime: 'video/mp4' });
      await expect(adicional.execute(solicitudAdicional(RUTA_VIDEO_OK, 'video'))).rejects.toBeInstanceOf(BadRequestException);
      sinEfectos();
    });

    it('rechaza tipo "foto" declarado sobre un archivo de video', async () => {
      armar('en_lavadero');
      repo.verificarObjetoEnStorage.mockResolvedValue({ existe: true, tamano: 2048, mime: 'video/mp4' });
      await expect(iniciar.execute(solicitudIniciar(RUTA_VIDEO_OK, 'foto'))).rejects.toBeInstanceOf(BadRequestException);
      sinEfectos();
    });

    it('rechaza una ruta que ya está registrada y NO borra el archivo original', async () => {
      armar('lavado_en_proceso');
      repo.existeRutaRegistrada.mockResolvedValue(true);
      await expect(finalizar.execute(solicitudFinalizar())).rejects.toBeInstanceOf(ConflictException);
      sinEfectos();
    });
  });

  describe('compensación sin huérfanos (DB + Storage)', () => {
    it('iniciar-lavado: si el motor rechaza, borra filas y archivos físicos y relanza el error original', async () => {
      armar('en_lavadero');
      const error = new ConflictException('estado cambió');
      cambiarEstado.execute.mockRejectedValue(error);
      await expect(iniciar.execute(solicitudIniciar())).rejects.toBe(error);
      expect(repo.eliminarPorId).toHaveBeenCalledWith('ev-0');
      expect(repo.eliminarObjetoStorage).toHaveBeenCalledWith(RUTA_OK);
    });

    it('iniciar-lavado: si falla el INSERT, borra el archivo físico y no llama al motor', async () => {
      armar('en_lavadero');
      const error = new Error('db caída');
      repo.guardarVarias.mockRejectedValue(error);
      await expect(iniciar.execute(solicitudIniciar())).rejects.toBe(error);
      expect(repo.eliminarObjetoStorage).toHaveBeenCalledWith(RUTA_OK);
      expect(cambiarEstado.execute).not.toHaveBeenCalled();
    });

    it('finalizar-lavado: si el motor rechaza, borra la fila y el archivo físico', async () => {
      armar('lavado_en_proceso');
      const error = new ConflictException('concurrencia');
      cambiarEstado.execute.mockRejectedValue(error);
      await expect(finalizar.execute(solicitudFinalizar())).rejects.toBe(error);
      expect(repo.eliminarPorId).toHaveBeenCalledWith('ev-0');
      expect(repo.eliminarObjetoStorage).toHaveBeenCalledWith(RUTA_OK);
    });

    it('evidencia-adicional: si falla el INSERT, borra el archivo físico', async () => {
      armar('lavado_en_proceso');
      const error = new Error('db caída');
      repo.guardarUna.mockRejectedValue(error);
      await expect(adicional.execute(solicitudAdicional())).rejects.toBe(error);
      expect(repo.eliminarObjetoStorage).toHaveBeenCalledWith(RUTA_OK);
    });

    it('si la limpieza de Storage falla, igualmente borra la fila y relanza el error original', async () => {
      armar('en_lavadero');
      const error = new ConflictException('estado cambió');
      cambiarEstado.execute.mockRejectedValue(error);
      repo.eliminarObjetoStorage.mockRejectedValue(new Error('storage caído'));
      await expect(iniciar.execute(solicitudIniciar())).rejects.toBe(error);
      expect(repo.eliminarPorId).toHaveBeenCalledWith('ev-0');
    });

    it('finalizar-lavado: si eliminarPorId falla en la compensación, intenta limpiar Storage y relanza el error original de la transición', async () => {
      armar('lavado_en_proceso');
      const errorTransicion = new ConflictException('concurrencia en transición');
      cambiarEstado.execute.mockRejectedValue(errorTransicion);
      repo.eliminarPorId.mockRejectedValue(new Error('db caída al eliminar fila'));
      await expect(finalizar.execute(solicitudFinalizar())).rejects.toBe(errorTransicion);
      expect(repo.eliminarPorId).toHaveBeenCalledWith('ev-0');
      expect(repo.eliminarObjetoStorage).toHaveBeenCalledWith(RUTA_OK);
    });

    it('finalizar-lavado: si dos solicitudes simultáneas pasan el pre-chequeo, la segunda falla al guardar en BD antes de la compensación y no borra Storage', async () => {
      armar('lavado_en_proceso');
      repo.existeRutaRegistrada.mockResolvedValue(false);
      const errorUnicidad = new ConflictException('La evidencia ya fue registrada previamente');
      repo.guardarUna.mockRejectedValue(errorUnicidad);
      await expect(finalizar.execute(solicitudFinalizar())).rejects.toBe(errorUnicidad);
      expect(cambiarEstado.execute).not.toHaveBeenCalled();
      expect(repo.eliminarPorId).not.toHaveBeenCalled();
      expect(repo.eliminarObjetoStorage).not.toHaveBeenCalled();
    });
  });
});
