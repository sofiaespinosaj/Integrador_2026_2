import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AlmacenFotosPerfil } from '../application/puertos.js';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import { usuarioDeRuta } from '../domain/reglas-foto-perfil.js';
import { crearClienteAdmin } from './cliente-admin.js';

// HU44 · T-06 — Almacén de fotos de perfil sobre Supabase Storage con la LLAVE DE SERVICIO, en el bucket PRIVADO `perfiles-fotos`
// (sin políticas de usuario: nadie de la app sube ni lee ahí). Las lecturas son por URL firmada de vida corta.
//  · las rutas son OPACAS: `<user_id>/<uuid>.jpg`; el adaptador lo exige (una ruta con «../» o un nombre no llega a Storage);
//  · se sube sin sobrescribir (upsert: false);
//  · cualquier fallo de Storage sale como ALMACENAMIENTO_NO_DISPONIBLE (503); el registro lleva solo la operación y el estado HTTP,
//    nunca el mensaje de Storage, la ruta ni el id del usuario.

export const BUCKET_PERFILES = 'perfiles-fotos';
const PAGINA = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOMBRE_OBJETO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$/i;

const noDisponible = () => new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');

@Injectable()
export class SupabaseAlmacenFotosPerfil extends AlmacenFotosPerfil {
  private readonly logger = new Logger(SupabaseAlmacenFotosPerfil.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = crearClienteAdmin(config);
  }

  async subir(ruta: string, contenido: Buffer): Promise<void> {
    this.exigirRuta(ruta);
    await this.ejecutar('subir', async () => {
      const { error } = await this.admin.storage.from(BUCKET_PERFILES).upload(ruta, contenido, { contentType: 'image/jpeg', upsert: false });
      return { error };
    });
  }

  async borrarRuta(ruta: string): Promise<void> {
    this.exigirRuta(ruta);
    await this.ejecutar('borrar', async () => {
      const { error } = await this.admin.storage.from(BUCKET_PERFILES).remove([ruta]);
      return { error };
    });
  }

  // Lista el prefijo `<userId>/` (no depende de la fila de la base) y borra todo menos la ruta vigente. Idempotente.
  async borrarTodasMenos(userId: string, rutaVigente: string | null): Promise<void> {
    if (!UUID.test(userId)) throw noDisponible(); // error de programación: no se toca Storage
    if (rutaVigente !== null) this.exigirRuta(rutaVigente);
    const carpeta = userId.toLowerCase();
    if (rutaVigente !== null && usuarioDeRuta(rutaVigente) !== carpeta) throw noDisponible(); // la ruta vigente es de OTRO usuario
    const vigente = rutaVigente === null ? null : rutaVigente.slice(carpeta.length + 1);

    const nombres = await this.ejecutar('listar', async () => {
      const todos: string[] = [];
      for (let desplazamiento = 0; ; desplazamiento += PAGINA) {
        const { data, error } = await this.admin.storage.from(BUCKET_PERFILES).list(carpeta, { limit: PAGINA, offset: desplazamiento });
        if (error) return { error };
        const pagina = (data ?? []).map((o) => o.name);
        todos.push(...pagina);
        if (pagina.length < PAGINA) return { error: null, valor: todos };
      }
    });

    const borrar = (nombres ?? []).filter((n) => n !== vigente).map((n) => `${carpeta}/${n}`);
    if (borrar.length === 0) return;
    await this.ejecutar('borrar', async () => {
      const { error } = await this.admin.storage.from(BUCKET_PERFILES).remove(borrar);
      return { error };
    });
  }

  async firmar(ruta: string, segundos: number): Promise<string> {
    this.exigirRuta(ruta);
    if (!Number.isInteger(segundos) || segundos <= 0) throw noDisponible();
    const url = await this.ejecutar('firmar', async () => {
      const { data, error } = await this.admin.storage.from(BUCKET_PERFILES).createSignedUrl(ruta, segundos);
      return { error, valor: data?.signedUrl };
    });
    if (typeof url !== 'string' || url.length === 0) throw noDisponible();
    return url;
  }

  private exigirRuta(ruta: string): void {
    const [carpeta, nombre, resto] = ruta.split('/');
    if (usuarioDeRuta(ruta) === null || resto !== undefined || !UUID.test(carpeta) || !NOMBRE_OBJETO.test(nombre ?? '')) {
      throw noDisponible(); // error de programación: no se toca Storage
    }
  }

  // Un error devuelto o una excepción (red caída) son el mismo 503, sin detalles.
  private async ejecutar<T>(operacion: string, accion: () => Promise<{ error: unknown; valor?: T }>): Promise<T | undefined> {
    try {
      const { error, valor } = await accion();
      if (error) {
        this.registrar(operacion, error);
        throw noDisponible();
      }
      return valor;
    } catch (excepcion) {
      if (excepcion instanceof ErrorFotoPerfil) throw excepcion;
      this.registrar(operacion, excepcion);
      throw noDisponible();
    }
  }

  private registrar(operacion: string, error: unknown): void {
    const estado = typeof error === 'object' && error !== null ? (error as { statusCode?: unknown }).statusCode : undefined;
    this.logger.error(`Almacén de perfiles: ${operacion} falló (estado ${typeof estado === 'string' || typeof estado === 'number' ? estado : 'sin estado'})`);
  }
}
