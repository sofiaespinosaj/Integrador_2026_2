import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CryptoMegapagosService } from './crypto-megapagos.service.js';
import type { EstadoPago } from '../domain/pago.js';

export interface BancoPSE {
  bankCode: string;
  bankName: string;
}

export type TipoDocumentoPSE = 'CedulaDeCiudadania' | 'TarjetaDeIdentidad' | 'Pasaporte' | 'NIT';
export type TipoPersonaPSE = 'person' | 'company';

// Todos los datos del pagador son obligatorios: si faltan, el caso de uso responde 400 antes de llegar aquí.
export interface SolicitudPagoPSE {
  monto: number;
  descripcion: string;
  idRequest: string;
  bancoCodigo: string;
  personType: TipoPersonaPSE;
  documentType: TipoDocumentoPSE;
  numeroDocumento: string;
  fullname: string;
  email: string;
  telefono: string;
  address: string;
}

export interface SolicitudPagoBreb {
  monto: number;
  descripcion: string;
  idempotencyKey: string;
  nombre: string;
  email: string;
}

export interface ResultadoCreacionPSE {
  pseURL: string;
  transactionId: string;
}

export interface ResultadoCreacionBreb {
  key: string;
  base64Qr: string;
  expirationDate: string;
  transactionId: string;
}

export interface ConsultaEstadoTransaccion {
  estado: EstadoPago;
  codigoMegapagos?: number;
  mensaje?: string;
}

// Códigos de estado de /transaction/get-info (manual de Megapagos).
const CODIGOS_ESTADO: Record<number, EstadoPago> = {
  1: 'pagado',
  9: 'fallido', // rechazada / fondos insuficientes / sin actividad
  11: 'pendiente',
  12: 'reembolsado',
  109: 'fallido', // error técnico
};

const TTL_BANCOS_MS = 6 * 60 * 60 * 1000;
const VIGENCIA_BREB_MS = 15 * 60_000;
export const TIMEOUT_MEGAPAGOS_MS = 15_000;

// Megapagos a veces devuelve el id de la transacción en base64 (p. ej. 'MTcyODg=' → '17288'). Se guarda ya normalizado.
export function normalizarIdTransaccion(id: string): string {
  if (/^\d+$/.test(id)) return id;
  const decodificado = Buffer.from(id, 'base64').toString('utf8').trim();
  return /^\d+$/.test(decodificado) ? decodificado : id;
}

// El texto que Megapagos acepta en nombres: sin tildes ni signos.
function soloAlfanumerico(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9 ]/g, '').trim();
}

@Injectable()
export class MegapagosClient {
  private readonly logger = new Logger(MegapagosClient.name);
  private token: string | null = null;
  private tokenExpiresAt = 0;
  // Id del comercio: MEGAPAGOS_USER_ID o, si no está, el que devuelve el login.
  private idUsuarioComercio: string | null = null;
  private bancosCache: BancoPSE[] | null = null;
  private bancosCachedAt = 0;

  constructor(
    private readonly config: ConfigService,
    private readonly cryptoService: CryptoMegapagosService,
  ) {}

  private get baseUrl(): string {
    return this.config.getOrThrow<string>('MEGAPAGOS_API_URL').replace(/\/$/, '');
  }

  async obtenerToken(): Promise<string> {
    const ahora = Date.now();
    // Se reutiliza si le queda al menos 1 minuto de vigencia.
    if (this.token && ahora < this.tokenExpiresAt - 60_000) {
      return this.token;
    }

    const user = this.config.getOrThrow<string>('MEGAPAGOS_USER').trim().replace(/^["']|["']$/g, '');
    // En el .env el «$» de la contraseña se escribe «$$» para que no se interprete como variable.
    const pass = this.config.getOrThrow<string>('MEGAPAGOS_PASS').trim().replace(/^["']|["']$/g, '').replace(/\$\$/g, '$');

    const resp = await fetch(`${this.baseUrl}/user/login-comercio`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ user, pass, tokens: null, loginDirecto: true, client: 'api' }),
      signal: AbortSignal.timeout(TIMEOUT_MEGAPAGOS_MS),
    });

    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || json?.error) {
      this.logger.error(`Login en Megapagos falló: ${json?.error || json?.message || `HTTP ${resp.status}`}`);
      throw new Error('Fallo de autenticación en Megapagos');
    }

    const token = json?.data?.token?.accessToken || json?.token?.accessToken || json?.accessToken || json?.token;
    if (!token) {
      throw new Error('La respuesta de Megapagos no contiene accessToken');
    }

    const idUsuario =
      json?.data?.comercio?.idusuario ??
      json?.comercio?.idusuario ??
      json?.data?.comercio?.idcomercio ??
      json?.comercio?.idcomercio;
    if (idUsuario !== undefined && idUsuario !== null) {
      this.idUsuarioComercio = String(idUsuario);
    }

    this.token = token;
    // Si no viene expiresAt se asumen 2 horas.
    this.tokenExpiresAt = json?.data?.token?.expiresAt
      ? new Date(json.data.token.expiresAt).getTime()
      : ahora + 2 * 60 * 60 * 1000;

    this.logger.log('Autenticación con Megapagos exitosa');
    return token;
  }

  private idComercio(): string {
    const desdeEnv = this.config.get<string>('MEGAPAGOS_USER_ID')?.trim();
    const id = desdeEnv || this.idUsuarioComercio;
    if (!id) {
      throw new Error('No se conoce el id de comercio de Megapagos (MEGAPAGOS_USER_ID ni respuesta del login)');
    }
    return id;
  }

  async obtenerBancosPSE(): Promise<BancoPSE[]> {
    const ahora = Date.now();
    if (this.bancosCache && ahora - this.bancosCachedAt < TTL_BANCOS_MS) {
      return this.bancosCache;
    }

    const token = await this.obtenerToken();
    const resp = await fetch(`${this.baseUrl}/transaction/get-banks`, {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MEGAPAGOS_MS),
    });

    if (!resp.ok) {
      this.logger.warn(`Error al obtener bancos PSE: HTTP ${resp.status}`);
      if (this.bancosCache) return this.bancosCache;
      throw new Error(`Error HTTP ${resp.status} al obtener bancos PSE`);
    }

    const json = await resp.json().catch(() => ({}));
    if (json?.error) {
      this.logger.warn(`Error en respuesta de bancos PSE: ${json.error}`);
      if (this.bancosCache) return this.bancosCache;
      throw new Error('Error al obtener bancos PSE');
    }
    const listaRaw = Array.isArray(json?.data) ? json.data : [];

    // Se ignora la opción 0 («Seleccione su banco»).
    const bancos: BancoPSE[] = listaRaw
      .filter((b: { financialInstitutionCode?: string }) => b.financialInstitutionCode && b.financialInstitutionCode !== '0')
      .map((b: { financialInstitutionCode: string; financialInstitutionName: string }) => ({
        bankCode: String(b.financialInstitutionCode),
        bankName: String(b.financialInstitutionName).trim(),
      }));

    this.bancosCache = bancos;
    this.bancosCachedAt = ahora;
    return bancos;
  }

  /**
   * Crea una transacción PSE con redirección. Megapagos vuelve a MEGAPAGOS_RETURN_URL/<idRequest>
   * (GET /pagos/megapagos/retorno/:idRequest); la URL nunca la elige el cliente.
   */
  async crearTransaccionPSE(solicitud: SolicitudPagoPSE): Promise<ResultadoCreacionPSE> {
    const token = await this.obtenerToken();
    const retorno = this.config.getOrThrow<string>('MEGAPAGOS_RETURN_URL').replace(/\/$/, '');
    const fullname = soloAlfanumerico(solicitud.fullname);

    const payloadNegocio = {
      data: {
        extraData: {
          idtiposolicitud: 5,
          idtipooperacion: 5,
          linkcode: '-1',
          idusuario: this.idComercio(),
          solicitudenvio: 'N',
          externalurl: `${retorno}/${encodeURIComponent(solicitud.idRequest)}`,
        },
        step1: {
          name: `Solicitud ${solicitud.idRequest}`,
          description: solicitud.descripcion,
          value: Math.round(solicitud.monto),
          in_stock: true,
          idimpuesto: 21,
          shipping_cost: 0,
          requested_units: 1,
          total_amount: Math.round(solicitud.monto),
          payment_amount: 0,
        },
        step3: {
          terms_and_conditions: true,
          payment_method: 'pse',
          biller_name: fullname,
          // Megapagos envía su comprobante a este correo (y PSE el suyo al del banco): debe ser el real del cliente.
          biller_email: solicitud.email,
          biller_address: solicitud.address.trim(),
          payment_info: {
            pse_bank: solicitud.bancoCodigo,
            pse_person_type: solicitud.personType,
            pse_document: solicitud.numeroDocumento,
            pse_name: fullname,
            pse_phone: solicitud.telefono,
            pse_document_type: solicitud.documentType,
          },
        },
      },
    };

    const envelopeBase64 = await this.cryptoService.cifrarPayload(payloadNegocio);
    const resp = await fetch(`${this.baseUrl}/transaction/create`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ data: envelopeBase64 }),
      signal: AbortSignal.timeout(TIMEOUT_MEGAPAGOS_MS),
    });

    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errorMsg = json?.message || json?.error || 'Error desconocido';
      this.logger.error(`Megapagos rechazó la creación PSE (HTTP ${resp.status}): ${errorMsg}`);
      throw new Error('Megapagos rechazó la creación PSE');
    }

    const data = json?.data || json;
    const pseURL = data?.pseURL || data?.url;
    const transactionId = data?.transactionId ? normalizarIdTransaccion(String(data.transactionId)) : '';
    if (!pseURL || !transactionId) {
      throw new Error('Respuesta de creación PSE incompleta: faltan pseURL o transactionId');
    }

    this.logger.log(`Megapagos creación PSE exitosa (HTTP ${resp.status}, tx: ${transactionId})`);

    return { pseURL, transactionId };
  }

  /**
   * Cobro inmediato Bre-B (llave dinámica / QR). Sección 9.1 del manual: merchant (userId, operationTypeId 5,
   * requestTypeId 12, linkCode '-1'), item, payer (nombre alfanumérico, correo) y termsAccepted.
   */
  async crearTransaccionBreb(solicitud: SolicitudPagoBreb): Promise<ResultadoCreacionBreb> {
    const token = await this.obtenerToken();
    const totalAmount = Math.round(solicitud.monto);
    const descripcion = solicitud.descripcion.slice(0, 250);

    const payloadNegocio = {
      merchant: {
        userId: this.idComercio(),
        operationTypeId: 5,
        requestTypeId: 12,
        linkCode: '-1',
      },
      item: {
        name: descripcion,
        description: descripcion,
        unitPrice: totalAmount,
        quantity: 1,
        amount: totalAmount,
      },
      payer: {
        name: soloAlfanumerico(solicitud.nombre),
        email: solicitud.email.trim().toLowerCase(),
      },
      termsAccepted: true,
    };

    const envelopeBase64 = await this.cryptoService.cifrarPayload(payloadNegocio);
    const resp = await fetch(`${this.baseUrl}/transaction/breb/create`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': solicitud.idempotencyKey,
      },
      body: JSON.stringify({ data: envelopeBase64 }),
      signal: AbortSignal.timeout(TIMEOUT_MEGAPAGOS_MS),
    });

    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errorMsg = json?.message || json?.error || 'Error desconocido';
      this.logger.error(`Megapagos rechazó la creación Bre-B (HTTP ${resp.status}): ${errorMsg}`);
      throw new Error('Megapagos rechazó la creación Bre-B');
    }

    const data = json?.data || json;
    const transactionId = data?.transactionId ? normalizarIdTransaccion(String(data.transactionId)) : '';
    if (!transactionId) {
      throw new Error('Respuesta de creación Bre-B incompleta: falta transactionId');
    }

    this.logger.log(`Megapagos creación Bre-B exitosa (HTTP ${resp.status}, tx: ${transactionId})`);

    return {
      key: data?.key || data?.llave || '',
      base64Qr: data?.base64Qr || data?.qr || '',
      expirationDate: data?.expirationDate || new Date(Date.now() + VIGENCIA_BREB_MS).toISOString(),
      transactionId,
    };
  }

  /**
   * Consulta cifrada (/transaction/get-info, sección 7 del manual) y normaliza a los 4 estados.
   * Un error HTTP o un código desconocido se tratan como «pendiente»: nunca se da por pagado lo que no se confirmó.
   */
  async consultarEstadoTransaccion(transactionId: string): Promise<ConsultaEstadoTransaccion> {
    const token = await this.obtenerToken();
    const envelopeCifrado = await this.cryptoService.cifrarPayload(normalizarIdTransaccion(transactionId));

    const resp = await fetch(`${this.baseUrl}/transaction/get-info`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ transactionId: envelopeCifrado }),
      signal: AbortSignal.timeout(TIMEOUT_MEGAPAGOS_MS),
    });

    if (!resp.ok) {
      this.logger.warn(`Error al consultar la transacción ${transactionId}: HTTP ${resp.status}`);
      return { estado: 'pendiente', mensaje: `HTTP ${resp.status}` };
    }

    const json = await resp.json().catch(() => ({}));
    const data = json?.data || json;
    const codigo = Number(data?.status ?? data?.estado ?? data?.code);
    const estado = CODIGOS_ESTADO[codigo];
    if (!estado) {
      this.logger.warn(`Código de estado desconocido de Megapagos (${String(codigo)}) para la transacción ${transactionId}`);
    }

    return {
      estado: estado ?? 'pendiente',
      codigoMegapagos: Number.isFinite(codigo) ? codigo : undefined,
      mensaje: data?.message || data?.error?.mensaje || data?.mensaje || undefined,
    };
  }
}
