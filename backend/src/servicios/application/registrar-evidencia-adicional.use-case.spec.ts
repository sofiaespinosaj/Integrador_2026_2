import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrarEvidenciaAdicionalUseCase } from './registrar-evidencia-adicional.use-case.js';
import type { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';

describe('RegistrarEvidenciaAdicionalUseCase', () => {
  let useCase: RegistrarEvidenciaAdicionalUseCase;
  let evidenciasRepo: Partial<Record<keyof EvidenciasLavadoRepositorio, ReturnType<typeof vi.fn>>>;

  const SOLICITUD_FOTO = {
    servicioId: '11111111-1111-4111-8111-111111111111',
    conductorUserId: '22222222-2222-4222-8222-222222222222',
    tipo: 'foto' as const,
    archivoUrl: 'https://storage.supabase.co/bucket/foto1.jpg',
    nota: 'Aplicando cera protectora',
  };

  beforeEach(() => {
    evidenciasRepo = {
      verificarConductorAsignado: vi.fn(),
      contarPorTipo: vi.fn(),
      guardarUna: vi.fn(),
    };
    useCase = new RegistrarEvidenciaAdicionalUseCase(evidenciasRepo as unknown as EvidenciasLavadoRepositorio);
  });

  it('lanza 404 si el servicio no existe', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: false,
      conductorId: null,
      estado: null,
    });

    await expect(useCase.execute(SOLICITUD_FOTO)).rejects.toThrow(NotFoundException);
  });

  it('lanza 403 (Anti-IDOR) si el conductor no está asignado al servicio', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: false,
      conductorId: 'otro-conductor-id',
      estado: 'lavado_en_proceso',
    });

    await expect(useCase.execute(SOLICITUD_FOTO)).rejects.toThrow(ForbiddenException);
    await expect(useCase.execute(SOLICITUD_FOTO)).rejects.toThrow('No tienes autorización para gestionar este servicio');
  });

  it('lanza 409 si el servicio no está en estado lavado_en_proceso', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'en_lavadero',
    });

    await expect(useCase.execute(SOLICITUD_FOTO)).rejects.toThrow(ConflictException);
    await expect(useCase.execute(SOLICITUD_FOTO)).rejects.toThrow('Solo se pueden registrar evidencias continuas cuando el servicio está en proceso de lavado');
  });

  it('lanza 400 si se intenta registrar una 9na foto (límite máximo 8 fotos)', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });
    evidenciasRepo.contarPorTipo!.mockResolvedValue({ fotos: 8, videos: 0 });

    await expect(useCase.execute(SOLICITUD_FOTO)).rejects.toThrow(BadRequestException);
    await expect(useCase.execute(SOLICITUD_FOTO)).rejects.toThrow('Límite alcanzado: se permite un máximo de 8 fotos por servicio');
  });

  it('lanza 400 si la URL de la foto tiene una extensión inválida para imágenes', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    await expect(
      useCase.execute({
        ...SOLICITUD_FOTO,
        archivoUrl: 'https://storage.supabase.co/bucket/archivo.pdf',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('registra exitosamente una foto cuando se cumplen todas las políticas', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });
    evidenciasRepo.contarPorTipo!.mockResolvedValue({ fotos: 2, videos: 0 });

    const evidenciaGuardada = {
      id: 'evi-1',
      servicioId: SOLICITUD_FOTO.servicioId,
      tipo: 'foto',
      archivoUrl: SOLICITUD_FOTO.archivoUrl,
      nota: SOLICITUD_FOTO.nota,
      subidoPor: SOLICITUD_FOTO.conductorUserId,
      publicado: true,
    };
    evidenciasRepo.guardarUna!.mockResolvedValue(evidenciaGuardada);

    const resultado = await useCase.execute(SOLICITUD_FOTO);

    expect(resultado).toEqual({
      resultado: 'registrado',
      evidencia: evidenciaGuardada,
    });
    expect(evidenciasRepo.guardarUna).toHaveBeenCalledWith({
      servicioId: SOLICITUD_FOTO.servicioId,
      tipo: 'foto',
      archivoUrl: SOLICITUD_FOTO.archivoUrl,
      nota: SOLICITUD_FOTO.nota,
      subidoPor: SOLICITUD_FOTO.conductorUserId,
      publicado: true,
    });
  });

  it('registra exitosamente un video continuo sin verse bloqueado por el límite de fotos', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    const solicitudVideo = {
      servicioId: SOLICITUD_FOTO.servicioId,
      conductorUserId: SOLICITUD_FOTO.conductorUserId,
      tipo: 'video' as const,
      archivoUrl: 'https://storage.supabase.co/bucket/video-lavado.mp4',
      nota: 'Enjuague con hidrolavadora',
    };

    const evidenciaGuardada = {
      id: 'evi-2',
      servicioId: solicitudVideo.servicioId,
      tipo: 'video',
      archivoUrl: solicitudVideo.archivoUrl,
      nota: solicitudVideo.nota,
      subidoPor: solicitudVideo.conductorUserId,
      publicado: true,
    };
    evidenciasRepo.guardarUna!.mockResolvedValue(evidenciaGuardada);

    const resultado = await useCase.execute(solicitudVideo);

    expect(resultado).toEqual({
      resultado: 'registrado',
      evidencia: evidenciaGuardada,
    });
    expect(evidenciasRepo.contarPorTipo).not.toHaveBeenCalled();
  });

  it('rechaza si archivoPath contiene path traversal o pertenece a otro servicio', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });
    evidenciasRepo.contarPorTipo!.mockResolvedValue({ fotos: 1, videos: 0 });

    await expect(
      useCase.execute({
        ...SOLICITUD_FOTO,
        archivoUrl: 'servicios/otro-id/foto.jpg',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
