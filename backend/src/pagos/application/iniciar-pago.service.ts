import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import crypto from 'node:crypto';
import {
  PagoYaCerradoError,
  PagosRepositorio,
  type DatosPagadorRegistrados,
  type MetodoPagoPasarela,
} from '../domain/pago.js';
import {
  MegapagosClient,
  type TipoDocumentoPSE,
  type TipoPersonaPSE,
} from '../infrastructure/megapagos.client.js';
import { SincronizarPagoService } from './sincronizar-pago.service.js';

export const MSG_PASARELA_NO_DISPONIBLE = 'No pudimos conectar con la pasarela de pagos. Intenta de nuevo en unos minutos';
export const MSG_YA_PAGADO = 'Este servicio ya se encuentra pagado';
const MSG_NO_REGISTRADO = 'No pudimos registrar el inicio del pago. Intenta de nuevo';
const LARGO_MAXIMO_DIRECCION = 60;

// Lo que llega de la app (al agendar o al reintentar). Lo que falte se toma del perfil del cliente.
export interface DatosPago {
  metodoPago: MetodoPagoPasarela;
  bancoCodigo?: string;
  personType?: TipoPersonaPSE;
  documentType?: TipoDocumentoPSE;
  numeroDocumento?: string;
  fullname?: string;
  email?: string;
  telefono?: string;
  address?: string;
}

export interface PagadorPSE {
  metodo: 'pse';
  bancoCodigo: string;
  personType: TipoPersonaPSE;
  documentType: TipoDocumentoPSE;
  numeroDocumento: string;
  fullname: string;
  email: string;
  telefono: string;
  address: string;
}

export interface PagadorBreb {
  metodo: 'breb';
  nombre: string;
  email: string;
}

export type Pagador = PagadorPSE | PagadorBreb;

export interface ServicioACobrar {
  id: string;
  precio: number;
  tipoLavadoNombre: string;
}

export interface DetallePagoIniciado {
  estado: 'pendiente' | 'pagado';
  metodo: MetodoPagoPasarela;
  pseURL?: string;
  key?: string;
  base64Qr?: string;
  expirationDate?: string;
  transactionId: string;
}

function faltantes(campos: Record<string, string>): string[] {
  return Object.entries(campos)
    .filter(([, valor]) => !valor)
    .map(([nombre]) => nombre);
}

// Arma el pagador sin inventar nada: lo que no llega ni está en el perfil detiene el pago con un 400 que dice qué falta.
export function resolverPagador(
  datos: DatosPago,
  registrados: DatosPagadorRegistrados,
  direccionServicio: string,
): Pagador {
  const nombreRegistrado = [registrados.nombre, registrados.apellido].filter(Boolean).join(' ').trim();
  const fullname = (datos.fullname || nombreRegistrado).trim();
  const email = (datos.email || registrados.email || '').trim();

  if (datos.metodoPago === 'breb') {
    const faltan = faltantes({ 'nombre del titular': fullname, 'correo electrónico': email });
    if (faltan.length > 0) {
      throw new BadRequestException(`Para pagar con Bre-B completa: ${faltan.join(', ')}`);
    }
    return { metodo: 'breb', nombre: fullname, email };
  }

  const bancoCodigo = datos.bancoCodigo ?? '';
  if (!bancoCodigo) {
    throw new BadRequestException('Debes seleccionar un banco para pagar con PSE');
  }
  const numeroDocumento = (datos.numeroDocumento || registrados.cedula || '').replace(/\D/g, '');
  const telefonoCrudo = (datos.telefono || registrados.telefono || '').replace(/\D/g, '');
  // El perfil puede traer el indicativo (+57): Megapagos pide los 10 dígitos del celular.
  const telefono = telefonoCrudo.length >= 10 ? telefonoCrudo.slice(-10) : '';
  const address = (datos.address || direccionServicio || '').trim().slice(0, LARGO_MAXIMO_DIRECCION);

  const faltan = faltantes({
    'nombre del titular': fullname,
    'número de documento': numeroDocumento,
    'correo electrónico': email,
    'celular de 10 dígitos': telefono,
    'dirección de facturación': address,
  });
  if (faltan.length > 0) {
    throw new BadRequestException(`Para pagar con PSE completa: ${faltan.join(', ')}`);
  }

  const documentType = datos.documentType ?? 'CedulaDeCiudadania';
  return {
    metodo: 'pse',
    bancoCodigo,
    documentType,
    personType: datos.personType ?? (documentType === 'NIT' ? 'company' : 'person'),
    numeroDocumento,
    fullname,
    email,
    telefono,
    address,
  };
}

export function referenciaDeServicio(servicioId: string): string {
  return `LAVA-${servicioId.replace(/-/g, '').substring(0, 10).toUpperCase()}`;
}

// Crea la transacción en Megapagos y la registra como un intento nuevo (HU21). Lo usan agendar y reintentar.
@Injectable()
export class IniciarPagoService {
  private readonly logger = new Logger(IniciarPagoService.name);
  private readonly locks = new Map<string, Promise<void>>();

  private async conLockPorServicio<T>(servicioId: string, operacion: () => Promise<T>): Promise<T> {
    while (this.locks.has(servicioId)) {
      await this.locks.get(servicioId);
    }
    let resolver!: () => void;
    const promesa = new Promise<void>((resolve) => {
      resolver = resolve;
    });
    this.locks.set(servicioId, promesa);
    try {
      return await operacion();
    } finally {
      this.locks.delete(servicioId);
      resolver();
    }
  }

  constructor(
    private readonly pagosRepositorio: PagosRepositorio,
    private readonly megapagosClient: MegapagosClient,
    private readonly sincronizarPago: SincronizarPagoService,
  ) {}

  // Se llama ANTES de crear el servicio: si faltan datos, no queda un servicio sin pagar creado de más.
  async prepararPagador(clienteUserId: string, datos: DatosPago, direccionServicio: string): Promise<Pagador> {
    if (datos.metodoPago === 'pse' && !datos.bancoCodigo) {
      throw new BadRequestException('Debes seleccionar un banco para pagar con PSE');
    }
    const registrados = await this.pagosRepositorio.buscarDatosPagador(clienteUserId);
    return resolverPagador(datos, registrados, direccionServicio);
  }

  async iniciar(servicio: ServicioACobrar, pagador: Pagador): Promise<DetallePagoIniciado> {
    return this.conLockPorServicio(servicio.id, async () => {
      // Si un intento anterior ya se aprobó, no se cobra otra vez.
      const pagoActual = await this.sincronizarPago.sincronizarServicio(servicio.id);
      if (pagoActual?.estado === 'pagado') {
        return {
          estado: 'pagado',
          metodo: pagoActual.metodoPago ?? pagador.metodo,
          transactionId: pagoActual.transaccionId ?? '',
        };
      }
      if (pagoActual?.estado === 'reembolsado') {
        throw new ConflictException('El pago de este servicio fue reembolsado');
      }

      // Prevención de duplicados: si hay un intento pendiente activo (sin importar si fue PSE o Bre-B), lo devuelve directamente
      if (pagoActual?.estado === 'pendiente') {
        const pendientes = await this.pagosRepositorio.listarIntentosPendientes(pagoActual.id);
        const reusable = pendientes.find((i) => {
          if (i.metodoPago !== pagador.metodo) return false;
          if (i.metodoPago === 'breb' && i.expiraEn && new Date(i.expiraEn).getTime() > Date.now()) {
            return true;
          }
          const edadMs = Date.now() - new Date(i.creadoAt).getTime();
          return (
            i.metodoPago === 'pse' &&
            edadMs < 2 * 60 * 1000 &&
            Boolean((i.payloadRespuesta as Record<string, unknown> | null)?.pseURL)
          );
        });

        if (reusable) {
          this.logger.log(
            `Reutilizando intento de pago activo ${reusable.id} (tx: ${reusable.transaccionId}, metodo: ${reusable.metodoPago}) para el servicio ${servicio.id}`,
          );
          const payload = (reusable.payloadRespuesta as Record<string, unknown>) || {};
          return {
            estado: 'pendiente',
            metodo: reusable.metodoPago,
            transactionId: reusable.transaccionId,
            pseURL: (payload.pseURL as string) || undefined,
            key: (payload.key as string) || undefined,
            base64Qr: (payload.base64Qr as string) || undefined,
            expirationDate: reusable.expiraEn || (payload.expirationDate as string) || undefined,
          };
        }
      }

      const referencia = referenciaDeServicio(servicio.id);
      const descripcion = `Pago lavado: ${servicio.tipoLavadoNombre || 'Lavado'} - ${referencia}`;
      const idempotencyKey = crypto.randomUUID();

      let detalle: DetallePagoIniciado;
      let idRequest: string | null = null;
      let expiraEn: string | null = null;
      let payload: Record<string, unknown>;

      try {
        if (pagador.metodo === 'pse') {
          idRequest = crypto.randomBytes(9).toString('hex').toUpperCase();
          const res = await this.megapagosClient.crearTransaccionPSE({
            monto: servicio.precio,
            descripcion,
            idRequest,
            bancoCodigo: pagador.bancoCodigo,
            personType: pagador.personType,
            documentType: pagador.documentType,
            numeroDocumento: pagador.numeroDocumento,
            fullname: pagador.fullname,
            email: pagador.email,
            telefono: pagador.telefono,
            address: pagador.address,
          });
          detalle = { estado: 'pendiente', metodo: 'pse', pseURL: res.pseURL, transactionId: res.transactionId };
          payload = { pseURL: res.pseURL };
        } else {
          const res = await this.megapagosClient.crearTransaccionBreb({
            monto: servicio.precio,
            descripcion,
            idempotencyKey,
            nombre: pagador.nombre,
            email: pagador.email,
          });
          detalle = {
            estado: 'pendiente',
            metodo: 'breb',
            key: res.key,
            base64Qr: res.base64Qr,
            expirationDate: res.expirationDate,
            transactionId: res.transactionId,
          };
          expiraEn = res.expirationDate;
          payload = { key: res.key, base64Qr: res.base64Qr, expirationDate: res.expirationDate };
        }
      } catch (error) {
        this.logger.error(`Megapagos no creó la transacción del servicio ${servicio.id}: ${(error as Error).message}`);
        throw new ServiceUnavailableException(MSG_PASARELA_NO_DISPONIBLE);
      }

      try {
        await this.pagosRepositorio.registrarIntento({
          servicioId: servicio.id,
          monto: servicio.precio,
          metodoPago: pagador.metodo,
          referencia,
          idRequest,
          idempotencyKey,
          transaccionId: detalle.transactionId,
          payload,
          expiraEn,
        });
      } catch (error) {
        if (error instanceof PagoYaCerradoError) {
          throw new ConflictException(MSG_YA_PAGADO);
        }
        // La transacción existe en Megapagos pero no quedó registrada: el id queda en el log para conciliarla a mano.
        this.logger.error(
          `Transacción ${detalle.transactionId} creada sin registrar para el servicio ${servicio.id}: ${(error as Error).message}`,
        );
        throw new InternalServerErrorException(MSG_NO_REGISTRADO);
      }

      this.logger.log(`Transacción ${detalle.transactionId} (${pagador.metodo}) registrada para el servicio ${servicio.id}`);
      return detalle;
    });
  }
}
