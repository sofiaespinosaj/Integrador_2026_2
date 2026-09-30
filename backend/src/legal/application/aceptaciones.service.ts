import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Rol } from '../../auth/domain/rol.js';
import {
  ACEPTABLES_POR_ROL,
  DOCUMENTOS_REGISTRO,
  type Aceptacion,
  type Documento,
  type TipoAceptable,
  type TipoDocumento,
} from '../domain/documento.js';
import { AceptacionesRepository } from './aceptaciones.repository.js';
import { DocumentosRepository } from './documentos.repository.js';

export interface EstadoAceptacion {
  aceptada: boolean;
  versionVigente: string;
  // null si nunca aceptó ninguna versión de ese documento.
  versionAceptada: string | null;
}

export interface DocumentoPendiente {
  tipo: TipoAceptable;
  slug: string;
  titulo: string;
  versionVigente: string;
  versionAceptada: string | null;
}

@Injectable()
export class AceptacionesService {
  constructor(
    private readonly documentos: DocumentosRepository,
    private readonly aceptaciones: AceptacionesRepository,
  ) {}

  // GET /aceptaciones/estado?tipo= (RF-30).
  async estado(userId: string, rol: Rol, tipo: TipoDocumento): Promise<EstadoAceptacion> {
    const aceptable = this.validarTipo(rol, tipo);
    const vigente = await this.vigente(aceptable);
    const versionAceptada = versionAceptadaDe(await this.aceptaciones.deUsuario(userId), aceptable, vigente);
    return { aceptada: versionAceptada === vigente.version, versionVigente: vigente.version, versionAceptada };
  }

  // POST /aceptaciones: la versión la pone el servidor (RF-31) y aceptar dos veces no duplica (RF-33).
  async aceptar(accessToken: string, userId: string, rol: Rol, tipo: TipoDocumento): Promise<Aceptacion> {
    const aceptable = this.validarTipo(rol, tipo);
    const vigente = await this.vigente(aceptable);
    return this.aceptaciones.registrar(accessToken, userId, aceptable, vigente.version);
  }

  // Documentos del registro del rol cuya versión vigente no está aceptada (RF-12).
  async pendientes(userId: string, rol: Rol): Promise<DocumentoPendiente[]> {
    const aceptadas = await this.aceptaciones.deUsuario(userId);
    const pendientes: DocumentoPendiente[] = [];
    for (const tipo of DOCUMENTOS_REGISTRO[rol]) {
      const vigente = await this.documentos.vigentePorTipo(tipo);
      if (!vigente) continue;
      const versionAceptada = versionAceptadaDe(aceptadas, tipo, vigente);
      if (versionAceptada === vigente.version) continue;
      pendientes.push({ tipo, slug: vigente.slug, titulo: vigente.titulo, versionVigente: vigente.version, versionAceptada });
    }
    return pendientes;
  }

  // Tipo que no corresponde al rol (o el aviso, que no se acepta) → 400 (RF-32).
  private validarTipo(rol: Rol, tipo: TipoDocumento): TipoAceptable {
    const aceptables: readonly TipoDocumento[] = ACEPTABLES_POR_ROL[rol];
    if (!aceptables.includes(tipo)) throw new BadRequestException('Ese documento no aplica para tu cuenta');
    return tipo as TipoAceptable;
  }

  private async vigente(tipo: TipoAceptable): Promise<Documento> {
    const documento = await this.documentos.vigentePorTipo(tipo);
    if (!documento) throw new NotFoundException('No hay una versión vigente de ese documento');
    return documento;
  }
}

// La vigente si la aceptó; si no, la última que aceptó; null si nunca aceptó.
function versionAceptadaDe(aceptadas: Aceptacion[], tipo: TipoAceptable, vigente: Documento): string | null {
  const delTipo = aceptadas.filter((a) => a.tipo === tipo);
  if (delTipo.some((a) => a.version === vigente.version)) return vigente.version;
  const ultima = delTipo.toSorted((a, b) => b.aceptadoAt.localeCompare(a.aceptadoAt))[0];
  return ultima?.version ?? null;
}
