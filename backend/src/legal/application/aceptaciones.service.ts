import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type { Rol, RolRegistrable } from '../../auth/domain/rol.js';
import { CODIGO_VERSION_NO_VIGENTE } from '../domain/codigos.js';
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

// Caché del guard de re-aceptación: 60 s por usuario, se invalida al aceptar (DD-3).
const CACHE_PENDIENTES_MS = 60_000;

// Mensaje cuando falta la casilla de un documento del registro (RF-09).
const MSG_FALTA: Record<TipoAceptable, string> = {
  terminos: 'Debes aceptar los términos y condiciones',
  terminos_conductor: 'Debes aceptar los términos y condiciones para conductores',
  privacidad: 'Debes aceptar la política de tratamiento de datos personales',
  antecedentes: 'Debes aceptar la autorización de consulta de antecedentes',
  biometria: 'Debes aceptar la autorización de datos biométricos',
  servicio: 'Debes aceptar la política de servicio y cancelación',
  chat: 'Debes aceptar el aviso de privacidad y términos de uso del chat',
};

export interface EstadoAceptacion {
  aceptada: boolean;
  versionVigente: string;
  // null si nunca aceptó ninguna versión de ese documento.
  versionAceptada: string | null;
  // Fecha y hora en que aceptó la versión VIGENTE (HU28); null si no la aceptó (aunque haya aceptado una anterior).
  aceptadoAt: string | null;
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
  private readonly cachePendientes = new Map<string, { hasta: number; tipos: TipoAceptable[] }>();

  constructor(
    private readonly documentos: DocumentosRepository,
    private readonly aceptaciones: AceptacionesRepository,
  ) {}

  // GET /aceptaciones/estado?tipo= (RF-30).
  async estado(userId: string, rol: Rol, tipo: TipoDocumento): Promise<EstadoAceptacion> {
    const aceptable = this.validarTipo(rol, tipo);
    const vigente = await this.vigente(aceptable);
    const aceptadas = await this.aceptaciones.deUsuario(userId);
    const versionAceptada = versionAceptadaDe(aceptadas, aceptable, vigente);
    const delVigente = aceptadas.find((a) => a.tipo === aceptable && a.version === vigente.version);
    return {
      aceptada: versionAceptada === vigente.version,
      versionVigente: vigente.version,
      versionAceptada,
      aceptadoAt: delVigente?.aceptadoAt ?? null,
    };
  }

  // POST /aceptaciones: la versión la pone el servidor (RF-31) y aceptar dos veces no duplica (RF-33).
  // `version` (opcional, HU28) es la que la persona vio: si viene y ya no es la vigente, 409 y no se registra nada;
  // sin ella se registra la vigente, como siempre.
  async aceptar(
    accessToken: string,
    userId: string,
    rol: Rol,
    tipo: TipoDocumento,
    version?: string,
  ): Promise<Aceptacion> {
    const aceptable = this.validarTipo(rol, tipo);
    const vigente = await this.vigente(aceptable);
    if (version !== undefined && version !== vigente.version) {
      throw new ConflictException({
        message: 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala',
        code: CODIGO_VERSION_NO_VIGENTE,
      });
    }
    const aceptacion = await this.aceptaciones.registrar(accessToken, userId, aceptable, vigente.version);
    this.cachePendientes.delete(userId);
    return aceptacion;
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

  // ¿Aceptó la versión vigente de ese documento? Sin versión vigente, nadie la aceptó (RequiereAceptacionGuard, RF-16).
  async aceptoVigente(userId: string, tipo: TipoAceptable): Promise<boolean> {
    const vigente = await this.documentos.vigentePorTipo(tipo);
    if (!vigente) return false;
    const aceptadas = await this.aceptaciones.deUsuario(userId);
    return aceptadas.some((a) => a.tipo === tipo && a.version === vigente.version);
  }

  // Solo los tipos pendientes, con caché, para PoliticasGuard (RF-13).
  async tiposPendientes(userId: string, rol: Rol): Promise<TipoAceptable[]> {
    const ahora = Date.now();
    const guardado = this.cachePendientes.get(userId);
    if (guardado && guardado.hasta > ahora) return guardado.tipos;
    const tipos = (await this.pendientes(userId, rol)).map((p) => p.tipo);
    this.cachePendientes.set(userId, { hasta: ahora + CACHE_PENDIENTES_MS, tipos });
    return tipos;
  }

  // Alta (registro o «Completa tu registro»), antes de crear la cuenta o asignar el rol:
  // las aceptaciones deben ser exactamente los documentos del registro del rol (RF-09),
  // y se devuelven sus versiones vigentes, que pone el servidor (RF-11).
  async prepararAlta(rol: RolRegistrable, aceptaciones: TipoDocumento[]): Promise<Documento[]> {
    const requeridos = DOCUMENTOS_REGISTRO[rol];
    const falta = requeridos.find((tipo) => !aceptaciones.includes(tipo));
    if (falta) throw new BadRequestException(MSG_FALTA[falta]);
    const requeridosComoDocumento: readonly TipoDocumento[] = requeridos;
    if (aceptaciones.some((tipo) => !requeridosComoDocumento.includes(tipo))) {
      throw new BadRequestException('Ese documento no aplica para tu cuenta');
    }
    const vigentes = await Promise.all(requeridos.map((tipo) => this.documentos.vigentePorTipo(tipo)));
    if (vigentes.some((d) => !d)) {
      throw new InternalServerErrorException('No se pudo completar el registro. Intenta de nuevo');
    }
    return vigentes as Documento[];
  }

  // Registra las aceptaciones del alta con el token de la persona (RF-10). Idempotente (reintentos de Google).
  async registrarEnAlta(accessToken: string, userId: string, documentos: Documento[]): Promise<void> {
    for (const documento of documentos) {
      await this.aceptaciones.registrar(accessToken, userId, documento.tipo as TipoAceptable, documento.version);
    }
    this.cachePendientes.delete(userId);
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
