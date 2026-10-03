import { ConflictException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DatosTarjetaPropiedad } from '../domain/tarjeta-propiedad.entity.js';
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
    const { data, error } = await this.admin
      .from('vehiculos')
      .insert({
        user_id:                  userId,
        placa:                    datos.placa,
        numero_motor:             datos.numeroMotor,
        chasis:                   datos.chasis,
        vin:                      datos.vin,
        licencia_transito:        datos.licenciaTransito,
        cedula_propietario:       datos.cedulaPropietario,
        marca:                    datos.marca,
        linea:                    datos.linea,
        modelo:                   datos.modelo,
        cilindraje:               datos.cilindraje,
        color:                    datos.color,
        clase_vehiculo:           datos.claseVehiculo,
        tipo_carroceria:          datos.tipoCarroceria,
        combustible:              datos.combustible,
        servicio:                 datos.servicio,
        capacidad_pasajeros:      datos.capacidadPasajeros,
        capacidad_carga:          datos.capacidadCarga,
        numero_ejes:              datos.numeroEjes,
        propietario_nombres:      datos.propietarioNombres,
        fecha_expedicion:         datos.fechaExpedicion,
        fecha_matricula:          datos.fechaMatricula,
        autoridad_transito:       datos.autoridadTransito,
        declaracion_importacion:  datos.declaracionImportacion,
        restricciones:            datos.restricciones,
      })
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
}
