import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AlmacenFotos } from '../application/almacen-fotos.js';
import { ErrorInspeccion } from '../application/errores-inspeccion.js';

// HU13 · T28 — Almacén de fotos sobre Supabase Storage con la LLAVE DE SERVICIO (solo existe en el backend), en el bucket PRIVADO
// `inspecciones-fotos` (sin políticas de usuario: nadie de la app sube ni lee ahí). Las lecturas son por URL firmada de vida corta.
//  · las rutas son OPACAS: `<uuid>/<uuid>.jpg`. El adaptador lo exige, así una ruta con una placa, un nombre o «../» no llega a Storage;
//  · se sube sin sobrescribir (upsert: false): la evidencia no se reemplaza;
//  · cualquier fallo de Storage sale como ALMACENAMIENTO_NO_DISPONIBLE (503); el registro lleva solo la operación y el estado HTTP,
//    nunca el mensaje de Storage ni la ruta.

const BUCKET = 'inspecciones-fotos';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const RUTA_OPACA = new RegExp(`^${UUID}/${UUID}\\.jpg$`, 'i');

const noDisponible = () => new ErrorInspeccion('ALMACENAMIENTO_NO_DISPONIBLE');

@Injectable()
export class SupabaseAlmacenFotos extends AlmacenFotos {
  private readonly logger = new Logger(SupabaseAlmacenFotos.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = createClient(config.getOrThrow<string>('SUPABASE_URL'), config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async subir(ruta: string, contenido: Buffer): Promise<void> {
    this.exigirRutaOpaca(ruta);
    await this.ejecutar('subir', async () => {
      const { error } = await this.admin.storage.from(BUCKET).upload(ruta, contenido, { contentType: 'image/jpeg', upsert: false });
      return { error };
    });
  }

  async borrar(ruta: string): Promise<void> {
    this.exigirRutaOpaca(ruta);
    await this.ejecutar('borrar', async () => {
      const { error } = await this.admin.storage.from(BUCKET).remove([ruta]);
      return { error };
    });
  }

  async firmar(ruta: string, segundos: number): Promise<string> {
    this.exigirRutaOpaca(ruta);
    if (!Number.isInteger(segundos) || segundos <= 0) throw new ErrorInspeccion('NO_DISPONIBLE');
    const url = await this.ejecutar('firmar', async () => {
      const { data, error } = await this.admin.storage.from(BUCKET).createSignedUrl(ruta, segundos);
      return { error, valor: data?.signedUrl };
    });
    if (typeof url !== 'string' || url.length === 0) throw noDisponible();
    return url;
  }

  private exigirRutaOpaca(ruta: string): void {
    if (!RUTA_OPACA.test(ruta)) throw new ErrorInspeccion('NO_DISPONIBLE'); // error de programación: no se toca Storage
  }

  // Ejecuta una operación de Storage; un error devuelto o una excepción (red caída) son el mismo 503, sin detalles.
  private async ejecutar<T>(operacion: string, accion: () => Promise<{ error: unknown; valor?: T }>): Promise<T | undefined> {
    try {
      const { error, valor } = await accion();
      if (error) {
        this.registrar(operacion, error);
        throw noDisponible();
      }
      return valor;
    } catch (excepcion) {
      if (excepcion instanceof ErrorInspeccion) throw excepcion;
      this.registrar(operacion, excepcion);
      throw noDisponible();
    }
  }

  private registrar(operacion: string, error: unknown): void {
    const estado = typeof error === 'object' && error !== null ? (error as { statusCode?: unknown }).statusCode : undefined;
    this.logger.error(`Almacén: ${operacion} falló (estado ${typeof estado === 'string' || typeof estado === 'number' ? estado : 'sin estado'})`);
  }
}
