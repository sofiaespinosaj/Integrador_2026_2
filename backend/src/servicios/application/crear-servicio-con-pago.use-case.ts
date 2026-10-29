import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CrearServicioUseCase, ResultadoCrearServicio } from './crear-servicio.use-case.js';
import type { ServicioCreado, SolicitudNuevoServicio } from '../domain/servicio.js';
import { PagosRepositorio } from '../../pagos/domain/pago.js';
import { MegapagosClient } from '../../pagos/infrastructure/megapagos.client.js';

export interface SolicitudNuevoServicioConPago extends SolicitudNuevoServicio {
  metodoPago: 'pse' | 'breb';
  bancoCodigo?: string;
  tipoCliente?: '0' | '1';
  personType?: 'person' | 'company';
  tipoDocumento?: string;
  documentType?: 'CedulaDeCiudadania' | 'TarjetaDeIdentidad' | 'Pasaporte' | 'NIT';
  numeroDocumento?: string;
  fullname?: string;
  nombres?: string;
  apellidos?: string;
  email?: string;
  telefono?: string;
  address?: string;
  urlRetorno?: string;
}

export interface DetallePagoIniciado {
  estado: 'pendiente' | 'pagado';
  metodo: 'pse' | 'breb';
  pseURL?: string;
  key?: string;
  base64Qr?: string;
  expirationDate?: string;
  transactionId: string;
}

export interface ResultadoCrearServicioConPago {
  servicio: ServicioCreado;
  creado: boolean;
  pago: DetallePagoIniciado;
}

@Injectable()
export class CrearServicioConPagoUseCase {
  private readonly logger = new Logger(CrearServicioConPagoUseCase.name);
  private readonly admin: SupabaseClient;

  constructor(
    private readonly config: ConfigService,
    private readonly crearServicioUseCase: CrearServicioUseCase,
    private readonly pagosRepositorio: PagosRepositorio,
    private readonly megapagosClient: MegapagosClient,
  ) {
    const url = this.config.getOrThrow<string>('SUPABASE_URL');
    const key = this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, key, { auth: { persistSession: false } });
  }

  async execute(
    userId: string,
    solicitud: SolicitudNuevoServicioConPago,
  ): Promise<ResultadoCrearServicioConPago> {
    const metodo = solicitud.metodoPago;
    if (metodo !== 'pse' && metodo !== 'breb') {
      throw new BadRequestException('Método de pago no admitido. Debe ser "pse" o "breb"');
    }

    if (metodo === 'pse' && !solicitud.bancoCodigo) {
      throw new BadRequestException('Debes seleccionar un banco para pagar con PSE');
    }

    // 1. Crear o recuperar el servicio mediante el caso de uso base (HU06/HU14/HU28)
    const resultadoServicio: ResultadoCrearServicio = await this.crearServicioUseCase.execute(
      userId,
      solicitud,
    );
    const servicio = resultadoServicio.servicio;

    // 2. Comprobar si ya existe un pago para este servicio (idempotencia)
    const pagoExistente = await this.pagosRepositorio.buscarPorServicioId(servicio.id);
    if (pagoExistente && pagoExistente.estado === 'pagado') {
      return {
        servicio,
        creado: resultadoServicio.creado,
        pago: {
          estado: 'pagado',
          metodo: (pagoExistente.metodoPago as 'pse' | 'breb') || metodo,
          transactionId: pagoExistente.transaccionId || '',
        },
      };
    }

    // 3. Obtener datos del cliente para la pasarela
    const { data: clienteFila } = await this.admin
      .from('clientes')
      .select('nombre, apellido, cedula, telefono')
      .eq('user_id', userId)
      .maybeSingle();

    const nombres = solicitud.nombres || clienteFila?.nombre || 'Cliente';
    const apellidos = solicitud.apellidos || clienteFila?.apellido || 'Lavacarti';
    const numeroDocumento = solicitud.numeroDocumento || clienteFila?.cedula || '1053800000';
    const telefono = solicitud.telefono || clienteFila?.telefono || '3001234567';

    // Obtener email de auth.users si no viene en la solicitud
    let email = solicitud.email;
    if (!email) {
      const { data: userData } = await this.admin.auth.admin.getUserById(userId);
      email = userData.user?.email || 'cliente@lavacarti.com';
    }

    const referencia = `LAVA-${servicio.id.replace(/-/g, '').substring(0, 10).toUpperCase()}`;
    const descripcion = `Pago lavado: ${servicio.tipoLavado.nombre} - ${referencia}`;

    try {
      let detallePago: DetallePagoIniciado;

      if (metodo === 'pse') {
        const resPSE = await this.megapagosClient.crearTransaccionPSE({
          monto: servicio.precio,
          descripcion,
          referencia,
          bancoCodigo: solicitud.bancoCodigo!,
          tipoCliente: solicitud.tipoCliente ?? '0',
          personType: solicitud.personType,
          tipoDocumento: solicitud.tipoDocumento,
          documentType: solicitud.documentType,
          numeroDocumento,
          fullname: solicitud.fullname,
          nombres,
          apellidos,
          email,
          telefono,
          address: solicitud.address || servicio.direccion,
          urlRetorno: solicitud.urlRetorno,
        });

        detallePago = {
          estado: 'pendiente',
          metodo: 'pse',
          pseURL: resPSE.pseURL,
          transactionId: resPSE.transactionId,
        };
      } else {
        const resBreb = await this.megapagosClient.crearTransaccionBreb({
          monto: servicio.precio,
          descripcion,
          referencia,
          idempotencyKey: servicio.id,
          numeroDocumento,
          nombres,
          apellidos,
          email,
          telefono,
        });

        detallePago = {
          estado: 'pendiente',
          metodo: 'breb',
          key: resBreb.key,
          base64Qr: resBreb.base64Qr,
          expirationDate: resBreb.expirationDate,
          transactionId: resBreb.transactionId,
        };
      }

      // 4. Guardar o actualizar registro en tabla public.pagos
      if (pagoExistente) {
        await this.pagosRepositorio.actualizarEstado(
          pagoExistente.id,
          'pendiente',
          detallePago.transactionId,
          detallePago,
        );
      } else {
        await this.pagosRepositorio.crear({
          servicioId: servicio.id,
          monto: servicio.precio,
          metodoPago: metodo,
          pasarela: 'megapagos',
          referenciaPasarela: referencia,
          transaccionId: detallePago.transactionId,
          payloadRespuesta: detallePago,
        });
      }

      this.logger.log(
        `Transacción ${detallePago.transactionId} (${metodo}) registrada para servicio ${servicio.id}`,
      );

      return {
        servicio,
        creado: resultadoServicio.creado,
        pago: detallePago,
      };
    } catch (error) {
      this.logger.error(
        `Error al iniciar pago en Megapagos para el servicio ${servicio.id}: ${(error as Error).message}`,
      );
      throw new InternalServerErrorException(
        `No pudimos iniciar el pago con Megapagos: ${(error as Error).message}`,
      );
    }
  }
}
