import {
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DatosTarjetaPropiedad, VehiculoRegistrado } from '../domain/tarjeta-propiedad.entity.js';
import { VehiculosRepositorio } from '../domain/vehiculos.gateway.js';

@Injectable()
export class SupabaseVehiculosRepositorio extends VehiculosRepositorio {
  private readonly logger = new Logger(SupabaseVehiculosRepositorio.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    // Usamos la service role key para que las operaciones salten el RLS
    // y se ejecuten como el sistema. La política de RLS se valida igualmente
    // porque el user_id siempre lo extraemos del JWT, nunca del body.
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  async existePlaca(placa: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('vehiculos')
      .select('id')
      .ilike('placa', placa.trim())
      .maybeSingle();

    if (error) {
      this.logger.error(`Error verificando placa: ${error.message}`);
      throw new InternalServerErrorException('Error al verificar la placa.');
    }
    return data !== null;
  }

  async guardar(userId: string, datos: DatosTarjetaPropiedad): Promise<{ id: string }> {
    // 1. Obtener o asociar el cliente_id a partir del userId autenticado
    let clienteId: string | null = null;
    const { data: cliente, error: errCliente } = await this.admin
      .from('clientes')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (cliente?.id) {
      clienteId = cliente.id;
    } else {
      // Si el cliente no tiene fila aún (ej: usuario registrado con OAuth),
      // se inicializa en clientes usando la metadata del usuario y datos de la tarjeta.
      const { data: authUser } = await this.admin.auth.admin.getUserById(userId);
      const meta = authUser?.user?.user_metadata || {};
      const nombre = (meta.names || meta.name || meta.full_name || 'CLIENTE').toUpperCase();
      const apellido = (meta.lastNames || 'PENDIENTE').toUpperCase();
      const cedula = datos.cedulaPropietario || meta.documentNumber || '00000000';
      const correo = authUser?.user?.email || null;

      const { data: nuevoCliente, error: errCrear } = await this.admin
        .from('clientes')
        .insert({
          user_id: userId,
          nombre,
          apellido,
          cedula,
          correo,
        })
        .select('id')
        .single();

      if (errCrear) {
        this.logger.error(`Error al obtener o crear cliente para userId ${userId}: ${errCrear.message}`);
        throw new InternalServerErrorException('No se encontró el perfil de cliente asociado.');
      }
      clienteId = nuevoCliente.id;
    }

    // 2. Construir payload con las columnas exactas de la tabla vehiculos
    const payload = {
      cliente_id:              clienteId,
      placa:                   datos.placa,
      numero_motor:            datos.numeroMotor,
      chasis:                  datos.chasis,
      vin:                     datos.vin,
      licencia_transito:       datos.licenciaTransito,
      cedula_propietario:      datos.cedulaPropietario,
      propietario_nombres:     datos.propietarioNombres,
      marca:                   datos.marca,
      linea:                   datos.linea,
      modelo:                  datos.modelo,
      color:                   datos.color,
      clase_vehiculo:          datos.claseVehiculo,
      tipo_carroceria:         datos.tipoCarroceria,
      combustible:             datos.combustible,
      servicio:                datos.servicio,
      cilindraje:              datos.cilindraje,
      autoridad_transito:      datos.autoridadTransito,
      fecha_matricula:         datos.fechaMatricula,
      fecha_expedicion:        datos.fechaExpedicion,
      declaracion_importacion: datos.declaracionImportacion,
      puertas:                 datos.puertas,
      soat_info:               datos.soatInfo ?? null,
      rtm_info:                datos.rtmInfo ?? null,
      confianza_ocr:           datos.confianzaGeneral ?? null,
    };

    const { data, error } = await this.admin
      .from('vehiculos')
      .insert(payload)
      .select('id')
      .single();

    if (error) {
      // Código 23505 = unique constraint violation (placa duplicada a nivel BD)
      if (error.code === '23505') {
        throw new ConflictException(
          `La placa ${datos.placa ?? '(sin placa)'} ya está registrada en el sistema.`,
        );
      }
      this.logger.error(`Error al insertar vehículo: ${error.message}`);
      throw new InternalServerErrorException('No se pudo registrar el vehículo.');
    }

    return { id: (data as { id: string }).id };
  }

  async listarPorUsuario(userId: string): Promise<VehiculoRegistrado[]> {
    // 1. Obtener cliente_id asociado al userId
    const { data: cliente, error: errCliente } = await this.admin
      .from('clientes')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (errCliente) {
      this.logger.error(`Error buscando cliente para userId ${userId}: ${errCliente.message}`);
      throw new InternalServerErrorException('Error al consultar el perfil de cliente.');
    }

    if (!cliente?.id) {
      return [];
    }

    // 2. Consultar vehículos de ese cliente
    const { data, error } = await this.admin
      .from('vehiculos')
      .select('*')
      .eq('cliente_id', cliente.id)
      .order('created_at', { ascending: false });

    if (error) {
      this.logger.error(`Error listando vehículos de cliente ${cliente.id}: ${error.message}`);
      throw new InternalServerErrorException('Error al consultar los vehículos registrados.');
    }

    return (data || []).map((row) => ({
      id: row.id,
      clienteId: row.cliente_id,
      placa: row.placa,
      marca: row.marca,
      linea: row.linea,
      modelo: row.modelo,
      color: row.color,
      claseVehiculo: row.clase_vehiculo,
      tipoCarroceria: row.tipo_carroceria,
      combustible: row.combustible,
      servicio: row.servicio,
      cilindraje: row.cilindraje,
      numeroMotor: row.numero_motor,
      vin: row.vin,
      chasis: row.chasis,
      licenciaTransito: row.licencia_transito,
      propietarioNombres: row.propietario_nombres,
      cedulaPropietario: row.cedula_propietario,
      autoridadTransito: row.autoridad_transito,
      fechaMatricula: row.fecha_matricula,
      fechaExpedicion: row.fecha_expedicion,
      declaracionImportacion: row.declaracion_importacion,
      puertas: row.puertas,
      soatInfo: row.soat_info ?? null,
      rtmInfo: row.rtm_info ?? null,
      confianzaOcr: row.confianza_ocr ? Number(row.confianza_ocr) : null,
      tarjetaPropiedadUrl: row.tarjeta_propiedad_url,
      tieneSeguro: row.tiene_seguro ?? false,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async actualizar(
    vehiculoId: string,
    userId: string,
    datos: DatosTarjetaPropiedad,
  ): Promise<{ id: string }> {
    // 1. Obtener cliente_id asociado al userId autenticado
    const { data: cliente, error: errCliente } = await this.admin
      .from('clientes')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (errCliente || !cliente?.id) {
      throw new NotFoundException('Perfil de cliente no encontrado.');
    }

    // 2. Consultar el vehículo actual registrado
    const { data: vehiculoActual, error: errVehiculo } = await this.admin
      .from('vehiculos')
      .select('*')
      .eq('id', vehiculoId)
      .maybeSingle();

    if (errVehiculo || !vehiculoActual) {
      throw new NotFoundException('El vehículo a actualizar no fue encontrado.');
    }

    if (vehiculoActual.cliente_id !== cliente.id) {
      throw new ForbiddenException('No tienes autorización para actualizar este vehículo.');
    }

    // 3. Confirmar que la placa leída por OCR coincida con el vehículo registrado
    const normalizar = (p?: string | null) => (p || '').replace(/[\s-]+/g, '').toUpperCase();
    const placaActual = normalizar(vehiculoActual.placa);
    const placaNueva = normalizar(datos.placa);

    if (placaNueva && placaActual && placaNueva !== placaActual) {
      throw new ConflictException(
        `La tarjeta escaneada tiene placa ${datos.placa} y no coincide con la placa registrada de este vehículo (${vehiculoActual.placa}).`,
      );
    }

    // 4. Actualizar las columnas con los nuevos valores leídos por el OCR
    const payload = {
      numero_motor:            datos.numeroMotor ?? vehiculoActual.numero_motor,
      chasis:                  datos.chasis ?? vehiculoActual.chasis,
      vin:                     datos.vin ?? vehiculoActual.vin,
      licencia_transito:       datos.licenciaTransito ?? vehiculoActual.licencia_transito,
      cedula_propietario:      datos.cedulaPropietario ?? vehiculoActual.cedula_propietario,
      propietario_nombres:     datos.propietarioNombres ?? vehiculoActual.propietario_nombres,
      marca:                   datos.marca ?? vehiculoActual.marca,
      linea:                   datos.linea ?? vehiculoActual.linea,
      modelo:                  datos.modelo ?? vehiculoActual.modelo,
      color:                   datos.color ?? vehiculoActual.color,
      clase_vehiculo:          datos.claseVehiculo ?? vehiculoActual.clase_vehiculo,
      tipo_carroceria:         datos.tipoCarroceria ?? vehiculoActual.tipo_carroceria,
      combustible:             datos.combustible ?? vehiculoActual.combustible,
      servicio:                datos.servicio ?? vehiculoActual.servicio,
      cilindraje:              datos.cilindraje ?? vehiculoActual.cilindraje,
      autoridad_transito:      datos.autoridadTransito ?? vehiculoActual.autoridad_transito,
      fecha_matricula:         datos.fechaMatricula ?? vehiculoActual.fecha_matricula,
      fecha_expedicion:        datos.fechaExpedicion ?? vehiculoActual.fecha_expedicion,
      declaracion_importacion: datos.declaracionImportacion ?? vehiculoActual.declaracion_importacion,
      puertas:                 datos.puertas ?? vehiculoActual.puertas,
      soat_info:               datos.soatInfo ?? vehiculoActual.soat_info ?? null,
      rtm_info:                datos.rtmInfo ?? vehiculoActual.rtm_info ?? null,
      confianza_ocr:           datos.confianzaGeneral ?? vehiculoActual.confianza_ocr,
    };

    const { error: errUpdate } = await this.admin
      .from('vehiculos')
      .update(payload)
      .eq('id', vehiculoId);

    if (errUpdate) {
      this.logger.error(`Error actualizando vehículo ${vehiculoId}: ${errUpdate.message}`);
      throw new InternalServerErrorException('No se pudo actualizar la información del vehículo.');
    }

    return { id: vehiculoId };
  }

  async eliminar(vehiculoId: string, userId: string): Promise<boolean> {
    // 1. Obtener cliente_id asociado al userId autenticado
    const { data: cliente, error: errCliente } = await this.admin
      .from('clientes')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (errCliente || !cliente?.id) {
      throw new NotFoundException('Perfil de cliente no encontrado.');
    }

    // 2. Verificar que el vehículo pertenezca al usuario
    const { data: vehiculo, error: errVehiculo } = await this.admin
      .from('vehiculos')
      .select('id, cliente_id')
      .eq('id', vehiculoId)
      .maybeSingle();

    if (errVehiculo) {
      this.logger.error(`Error consultando vehículo ${vehiculoId}: ${errVehiculo.message}`);
      throw new InternalServerErrorException('Error al consultar el vehículo a eliminar.');
    }

    if (!vehiculo) {
      throw new NotFoundException('El vehículo a eliminar no fue encontrado.');
    }

    if (vehiculo.cliente_id !== cliente.id) {
      throw new ForbiddenException('No tienes autorización para eliminar este vehículo.');
    }

    // 3. Eliminar físicamente el vehículo de la base de datos
    const { error: errDelete } = await this.admin
      .from('vehiculos')
      .delete()
      .eq('id', vehiculoId);

    if (errDelete) {
      // 23503 = violación de llave foránea: el vehículo tiene servicios asociados (servicios_vehiculo_id_fkey, HU06).
      // Se detecta por el código de Postgres, no por el texto del error.
      if (errDelete.code === '23503') {
        throw new ConflictException('Este vehículo tiene servicios asociados y no se puede eliminar');
      }
      this.logger.error(`Error eliminando vehículo ${vehiculoId}: ${errDelete.message}`);
      throw new InternalServerErrorException('No se pudo eliminar el vehículo de la base de datos.');
    }

    this.logger.log(`Vehículo ${vehiculoId} eliminado exitosamente por cliente ${cliente.id}`);
    return true;
  }
}

