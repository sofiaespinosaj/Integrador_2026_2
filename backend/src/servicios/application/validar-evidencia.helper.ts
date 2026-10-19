import { BadRequestException, ConflictException } from '@nestjs/common';
import type { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';

export const MAX_FOTOS_LAVADO = 8;
export const MAX_BYTES_EVIDENCIA = 52_428_800; // 50 MB

export function validarRutaSintacticaEvidencia(
  servicioId: string,
  archivoPath: string,
  tipo?: 'foto' | 'video',
  etiqueta = 'la evidencia',
): void {
  if (!archivoPath || typeof archivoPath !== 'string') {
    throw new BadRequestException(`${etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1)} es obligatoria`);
  }

  if (archivoPath.startsWith('http://') || archivoPath.startsWith('https://')) {
    throw new BadRequestException(
      etiqueta === 'la fotografía final'
        ? 'No se permiten URLs externas como fotografía final'
        : 'No se permiten URLs externas como evidencia',
    );
  }

  if (archivoPath.includes('..') || archivoPath.includes('//')) {
    throw new BadRequestException(
      etiqueta === 'la fotografía final'
        ? 'La ruta de la fotografía contiene secuencias de navegación no permitidas'
        : 'La ruta de la evidencia contiene secuencias de navegación no permitidas',
    );
  }

  const prefijoEsperado = `servicios/${servicioId}/`;
  if (!archivoPath.startsWith(prefijoEsperado)) {
    throw new BadRequestException(
      etiqueta === 'la fotografía final'
        ? 'La ruta de la fotografía final no pertenece al servicio indicado'
        : 'La ruta de la evidencia no pertenece al servicio indicado',
    );
  }

  const nombreArchivo = archivoPath.slice(prefijoEsperado.length);
  if (!nombreArchivo || nombreArchivo.includes('/')) {
    throw new BadRequestException('Formato de nombre de archivo no permitido');
  }

  const extension = nombreArchivo.split('?')[0].split('.').pop()?.toLowerCase();
  if (tipo === 'foto') {
    if (!extension || !['jpg', 'jpeg', 'png', 'webp'].includes(extension)) {
      throw new BadRequestException(
        etiqueta === 'la fotografía final'
          ? 'La evidencia final debe ser una fotografía válida (JPG, PNG, WEBP)'
          : 'El archivo proporcionado no corresponde a una fotografía válida (JPG, PNG, WEBP)',
      );
    }
  } else if (tipo === 'video') {
    if (!extension || !['mp4', 'mov'].includes(extension)) {
      throw new BadRequestException('El archivo proporcionado no corresponde a un video válido (MP4, MOV)');
    }
  } else {
    if (!extension || !['jpg', 'jpeg', 'png', 'webp', 'mp4', 'mov'].includes(extension)) {
      throw new BadRequestException('Extensión de archivo no permitida');
    }
  }
}

export async function validarFisicoYUnicidadStorage(
  repo: EvidenciasLavadoRepositorio,
  archivoPath: string,
  tipo: 'foto' | 'video',
): Promise<void> {
  // 1. Chequeo de duplicidad de ruta registrada
  if (repo.existeRutaRegistrada) {
    const yaRegistrada = await repo.existeRutaRegistrada(archivoPath);
    if (yaRegistrada) {
      throw new ConflictException('La evidencia ya fue registrada previamente');
    }
  }

  // 2. Chequeo del objeto físico en Storage (Ghost Object)
  if (repo.verificarObjetoEnStorage) {
    const info = await repo.verificarObjetoEnStorage(archivoPath);
    if (!info.existe) {
      throw new BadRequestException('El archivo físico no existe en el almacenamiento');
    }

    if (info.tamano === undefined || info.tamano <= 0) {
      throw new BadRequestException('El archivo de evidencia está vacío');
    }

    if (info.tamano > MAX_BYTES_EVIDENCIA) {
      throw new BadRequestException('El archivo de evidencia excede el tamaño máximo permitido (50MB)');
    }

    if (info.mime) {
      const mimeLower = info.mime.toLowerCase();
      if (tipo === 'foto') {
        const mimesFoto = ['image/jpeg', 'image/png', 'image/webp'];
        if (!mimeLower.startsWith('image/') || !mimesFoto.includes(mimeLower)) {
          throw new BadRequestException('El tipo de contenido MIME no coincide con el tipo de evidencia foto');
        }
      } else if (tipo === 'video') {
        const mimesVideo = ['video/mp4', 'video/quicktime'];
        if (!mimeLower.startsWith('video/') || !mimesVideo.includes(mimeLower)) {
          throw new BadRequestException('El tipo de contenido MIME no coincide con el tipo de evidencia video');
        }
      }
    }
  }
}
