import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import crypto from 'node:crypto';
import { CryptoMegapagosService } from './crypto-megapagos.service.js';

export interface BancoPSE {
  bankCode: string;
  bankName: string;
}

export type TipoDocumentoPSE = 'CedulaDeCiudadania' | 'TarjetaDeIdentidad' | 'Pasaporte' | 'NIT';
export type TipoPersonaPSE = 'person' | 'company';

export interface SolicitudPagoPSE {
  monto: number;
  descripcion: string;
  referencia: string;
  bancoCodigo: string;
  tipoCliente?: '0' | '1'; // '0': Natural, '1': Jurídica
  personType?: TipoPersonaPSE;
  tipoDocumento?: string;
  documentType?: TipoDocumentoPSE;
  numeroDocumento: string;
  fullname?: string;
  nombres?: string;
  apellidos?: string;
  email: string;
  telefono: string;
  address?: string;
  urlRetorno?: string;
}

export interface SolicitudPagoBreb {
  monto: number;
  descripcion: string;
  referencia: string;
  idempotencyKey: string;
  tipoDocumento?: string;
  numeroDocumento: string;
  nombres: string;
  apellidos: string;
  email: string;
  telefono: string;
}

export interface ResultadoCreacionPSE {
  pseURL: string;
  transactionId: string;
  trazabilityCode?: string;
}

export interface ResultadoCreacionBreb {
  key: string;
  base64Qr: string;
  expirationDate: string;
  transactionId: string;
}

export type EstadoPagoNormalizado = 'pendiente' | 'pagado' | 'fallido' | 'reembolsado';

@Injectable()
export class MegapagosClient {
  private readonly logger = new Logger(MegapagosClient.name);
  private token: string | null = null;
  private tokenExpiresAt: number = 0;
  private idUsuarioComercio: number | string = 3464;
  private bancosCache: BancoPSE[] | null = null;
  private bancosCachedAt: number = 0;
  private readonly TTL_BANCOS_MS = 6 * 60 * 60 * 1000; // 6 horas

  constructor(
    private readonly config: ConfigService,
    private readonly cryptoService: CryptoMegapagosService,
  ) {}

  private get baseUrl(): string {
    const raw = this.config.get<string>('MEGAPAGOS_API_URL') || 'https://qaapi.megapagos.co:50443/api';
    return raw.replace(/\/$/, '');
  }

  /**
   * Obtiene o renueva el token JWT Bearer autenticando el comercio contra Megapagos.
   */
  async obtenerToken(): Promise<string> {
    const ahora = Date.now();
    // Reutilizar si aún le queda al menos 1 minuto de vigencia
    if (this.token && ahora < this.tokenExpiresAt - 60_000) {
      return this.token;
    }

    const rawUser = this.config.get<string>('MEGAPAGOS_USER');
    const rawPass = this.config.get<string>('MEGAPAGOS_PASS') || this.config.get<string>('MEGAPAGOS_AUTH_KEY');

    if (!rawUser || !rawPass) {
      throw new Error('Variables MEGAPAGOS_USER y MEGAPAGOS_PASS no configuradas');
    }

    const user = rawUser.trim().replace(/^["']|["']$/g, '');
    const pass = rawPass.trim().replace(/^["']|["']$/g, '').replace(/\$\$/g, '$');

    const url = `${this.baseUrl}/user/login-comercio`;
    const body = {
      user,
      pass,
      tokens: null,
      loginDirecto: true,
      client: 'api',
    };

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || json?.error) {
      const msg = json?.error || json?.message || `HTTP ${resp.status}`;
      this.logger.error(`Error en login de Megapagos: ${msg}`);
      throw new Error(`Fallo de autenticación en Megapagos: ${msg}`);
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
    if (idUsuario) {
      this.idUsuarioComercio = idUsuario;
    }

    this.token = token;
    // Si viene expiresAt (string fecha) se calcula, sino 2 horas por omisión
    this.tokenExpiresAt = json?.data?.token?.expiresAt
      ? new Date(json.data.token.expiresAt).getTime()
      : ahora + 2 * 60 * 60 * 1000;

    this.logger.log('Autenticación con Megapagos exitosa');
    return token;
  }

  /**
   * Consulta el catálogo de entidades financieras disponibles para PSE.
   */
  async obtenerBancosPSE(): Promise<BancoPSE[]> {
    const ahora = Date.now();
    if (this.bancosCache && ahora - this.bancosCachedAt < this.TTL_BANCOS_MS) {
      return this.bancosCache;
    }

    const token = await this.obtenerToken();
    const url = `${this.baseUrl}/transaction/get-banks`;

    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!resp.ok) {
      this.logger.warn(`Error al obtener bancos PSE: HTTP ${resp.status}`);
      if (this.bancosCache) return this.bancosCache;
      throw new Error(`Error HTTP ${resp.status} al obtener bancos PSE`);
    }

    const json = await resp.json().catch(() => ({}));
    if (json?.error) {
      this.logger.warn(`Error en respuesta de bancos PSE: ${json.error}`);
      throw new Error(`Error al obtener bancos PSE: ${json.error}`);
    }
    const listaRaw = Array.isArray(json?.data) ? json.data : [];

    // Mapear ignorando la opción 0 ("Seleccione su banco")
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
   * Crea una transacción de pago vía PSE con redirección.
   */
  async crearTransaccionPSE(solicitud: SolicitudPagoPSE): Promise<ResultadoCreacionPSE> {
    const token = await this.obtenerToken();

    // SEC-02: Lista blanca estricta con validación de origen (previene bypass por prefijo)
    const ORIGENES_PERMITIDOS = [
      'https://lavacarti.com',
      'https://qa.lavacarti.com',
    ];

    let returnUrl = this.config.get<string>('MEGAPAGOS_RETURN_URL') || 'https://lavacarti.com/pagos/respuesta/';
    if (solicitud.urlRetorno) {
      try {
        const parsed = new URL(solicitud.urlRetorno.trim());
        const esPermitida =
          ORIGENES_PERMITIDOS.includes(parsed.origin) ||
          parsed.hostname === 'localhost' ||
          parsed.hostname === '127.0.0.1';

        if (esPermitida) {
          returnUrl = solicitud.urlRetorno.trim();
        } else {
          this.logger.warn(`urlRetorno no autorizada rechazada: ${solicitud.urlRetorno}`);
        }
      } catch {
        this.logger.warn(`urlRetorno con formato inválido rechazada: ${solicitud.urlRetorno}`);
      }
    }

    if (!returnUrl.startsWith('http://') && !returnUrl.startsWith('https://')) {
      returnUrl = 'https://lavacarti.com/pagos/respuesta/';
    }

    const idRequest = crypto.randomBytes(9).toString('hex').toUpperCase();

    const fullname = (
      solicitud.fullname ||
      `${solicitud.nombres || ''} ${solicitud.apellidos || ''}`
    ).trim() || 'Cliente Lavacarti';

    const documentType = solicitud.documentType || 'CedulaDeCiudadania';
    const personType = solicitud.personType || (solicitud.tipoCliente === '1' ? 'company' : 'person');
    const cleanPhone = (solicitud.telefono || '3001234567').replace(/\D/g, '').slice(-10);
    const cleanDoc = (solicitud.numeroDocumento || '1020304050').replace(/\D/g, '');
    const address = (solicitud.address || 'Calle 10 # 20-30').trim();

    const baseUrlRedirect = returnUrl.endsWith('/') ? returnUrl : `${returnUrl}/`;
    const externalurl = returnUrl.includes('/retorno')
      ? `${returnUrl.replace(/\/$/, '')}/${idRequest}?servicioId=${encodeURIComponent(solicitud.referencia)}`
      : `${baseUrlRedirect}${idRequest}?servicioId=${encodeURIComponent(solicitud.referencia)}`;

    const payloadNegocio = {
      data: {
        extraData: {
          idtiposolicitud: 5,
          idtipooperacion: 5,
          linkcode: '-1',
          idusuario: String(this.idUsuarioComercio),
          solicitudenvio: 'N',
          externalurl,
        },
        step1: {
          name: `Solicitud ${idRequest}`,
          description: solicitud.descripcion || `Pago en solicitud con identificacion ${idRequest}`,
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
          biller_email: solicitud.email,
          biller_address: address,
          payment_info: {
            pse_bank: solicitud.bancoCodigo,
            pse_person_type: personType,
            pse_document: cleanDoc,
            pse_name: fullname,
            pse_phone: cleanPhone,
            pse_document_type: documentType,
          },
        },
      },
    };

    const envelopeBase64 = await this.cryptoService.cifrarPayload(payloadNegocio);
    const url = `${this.baseUrl}/transaction/create`;

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ data: envelopeBase64 }),
    });

    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = json?.message || json?.error || `HTTP ${resp.status}`;
      this.logger.error(`Error al crear transacción PSE: ${msg}`);
      throw new Error(`Megapagos rechazó la creación PSE: ${msg}`);
    }

    const data = json?.data || json;
    const pseURL = data?.pseURL || data?.url;
    const transactionId = data?.transactionId ? String(data.transactionId) : '';

    if (!pseURL || !transactionId) {
      throw new Error(`Respuesta de creación PSE incompleta: faltan pseURL o transactionId`);
    }

    return {
      pseURL,
      transactionId,
      trazabilityCode: data?.trazabilityCode,
    };
  }

  /**
   * Crea una transacción de cobro inmediato vía Bre-B (llave dinámica / QR).
   * Según la Sección 9.1 del manual oficial de Megapagos, el payload cifrado
   * requiere merchant (userId, operationTypeId: 5, requestTypeId: 12, linkCode: '-1'),
   * item (unitPrice, amount, etc.), payer (name alfanumérico, email) y termsAccepted: true.
   */
  async crearTransaccionBreb(solicitud: SolicitudPagoBreb): Promise<ResultadoCreacionBreb> {
    const token = await this.obtenerToken();

    const rawName = `${solicitud.nombres || ''} ${solicitud.apellidos || ''}`.trim() || 'Cliente Lavacarti';
    const cleanName =
      rawName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .trim() || 'Cliente Lavacarti';

    const cleanEmail = (solicitud.email || 'cliente@lavacarti.com').trim().toLowerCase();
    const itemName = (solicitud.descripcion || 'Servicio de Lavado Lavacarti').slice(0, 250);
    const itemDescription = (solicitud.descripcion || `Pago de servicio ${solicitud.referencia}`).slice(0, 250);
    const totalAmount = Math.round(solicitud.monto);

    const envUserId = this.config.get<string>('MEGAPAGOS_USER_ID');
    const merchantUserId = envUserId ? envUserId.trim() : String(this.idUsuarioComercio);

    const payloadNegocio = {
      merchant: {
        userId: merchantUserId,
        operationTypeId: 5,
        requestTypeId: 12,
        linkCode: '-1',
      },
      item: {
        name: itemName,
        description: itemDescription,
        unitPrice: totalAmount,
        quantity: 1,
        amount: totalAmount,
      },
      payer: {
        name: cleanName,
        email: cleanEmail,
      },
      termsAccepted: true,
    };

    const envelopeBase64 = await this.cryptoService.cifrarPayload(payloadNegocio);
    const url = `${this.baseUrl}/transaction/breb/create`;

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const idempotencyKey = uuidRegex.test(solicitud.idempotencyKey)
      ? solicitud.idempotencyKey
      : crypto.randomUUID();

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ data: envelopeBase64 }),
    });

    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = json?.message || json?.error || `HTTP ${resp.status}`;
      this.logger.error(`Error al crear transacción Bre-B: ${msg}`);
      throw new Error(`Megapagos rechazó la creación Bre-B: ${msg}`);
    }

    const data = json?.data || json;
    const key = data?.key || data?.llave;
    const base64Qr = data?.base64Qr || data?.qr;
    const transactionId = data?.transactionId ? String(data.transactionId) : '';
    const expirationDate = data?.expirationDate || new Date(Date.now() + 15 * 60_000).toISOString();

    if (!transactionId) {
      throw new Error(`Respuesta de creación Bre-B incompleta: falta transactionId`);
    }

    return {
      key: key || '',
      base64Qr: base64Qr || '',
      expirationDate,
      transactionId,
    };
  }

  /**
   * Consulta el estado en tiempo real de una transacción en Megapagos
   * y normaliza a uno de los 4 estados exactos: 'pendiente' | 'pagado' | 'fallido' | 'reembolsado'.
   */
  async consultarEstadoTransaccion(transactionId: string): Promise<{
    estado: EstadoPagoNormalizado;
    codigoMegapagos?: number;
    mensaje?: string;
  }> {
    const token = await this.obtenerToken();
    const url = `${this.baseUrl}/transaction/get-info`;

    // 1. Limpiar/decodificar el transactionId si viene en Base64 (ej: 'MTcyODg=' -> '17288')
    let idLimpio = transactionId;
    try {
      const dec = Buffer.from(transactionId, 'base64').toString('utf8');
      if (/^\d+$/.test(dec.trim())) {
        idLimpio = dec.trim();
      }
    } catch {
      // Usar tal cual si no es base64
    }

    // 2. Cifrar la cadena directa del transactionId con RSA + AES (Sección 7 del Manual Oficial)
    const envelopeCifrado = await this.cryptoService.cifrarPayload(idLimpio);

    // 3. El cuerpo debe ser { "transactionId": "<ENVELOPE>" }
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ transactionId: envelopeCifrado }),
    });

    if (!resp.ok) {
      this.logger.warn(`Error al consultar estado de transacción ${transactionId}: HTTP ${resp.status}`);
      return { estado: 'pendiente', mensaje: `HTTP ${resp.status}` };
    }

    const json = await resp.json().catch(() => ({}));
    const data = json?.data || json;
    const codEstado = Number(data?.status ?? data?.estado ?? data?.code);

    // Mapeo exacto de códigos Megapagos:
    // 1: Aprobada
    // 9: Rechazada / Fondos insuficientes / Sin actividad
    // 11: Pendiente
    // 109: Fallida / Error técnico
    // 12: Reembolsada / Devuelta
    let estado: EstadoPagoNormalizado = 'pendiente';
    if (codEstado === 1) {
      estado = 'pagado';
    } else if (codEstado === 9 || codEstado === 109) {
      estado = 'fallido';
    } else if (codEstado === 12) {
      estado = 'reembolsado';
    } else if (codEstado === 11) {
      estado = 'pendiente';
    }

    return {
      estado,
      codigoMegapagos: codEstado,
      mensaje: data?.message || data?.error?.mensaje || data?.mensaje || undefined,
    };
  }
}
