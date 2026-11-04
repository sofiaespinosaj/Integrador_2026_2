import type { ConductorLeido, ResultadoLecturaServicio } from '../domain/conductor-asignado.js';
import type { ResumenRegulatorio } from '../domain/resumen-regulatorio.js';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import type { RolConFoto } from '../domain/reglas-foto-perfil.js';
import {
  AlmacenFotosPerfil,
  ConfiguracionResumen,
  LecturaServicioConductor,
  LimitadorCambios,
  PerfilDeUsuario,
  RepositorioFotosPerfil,
  ResumenRegulatorioConductor,
  type FilaFotoPerfil,
  type ResultadoLimiteCambios,
} from '../application/puertos.js';

// HU44 · T-04 — Dobles en memoria para las pruebas (sin red ni base). Solo para pruebas; no se importa desde producción.

export class AlmacenEnMemoria extends AlmacenFotosPerfil {
  readonly objetos = new Map<string, Buffer>();
  fallos = { subir: false, borrarTodasMenos: false, borrarRuta: false, firmar: false };
  llamadas: string[] = [];

  async subir(ruta: string, contenido: Buffer): Promise<void> {
    this.llamadas.push(`subir:${ruta}`);
    if (this.fallos.subir) throw new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');
    this.objetos.set(ruta, contenido);
  }

  async borrarTodasMenos(userId: string, rutaVigente: string | null): Promise<void> {
    this.llamadas.push(`borrarTodasMenos:${userId}:${rutaVigente ?? 'null'}`);
    if (this.fallos.borrarTodasMenos) throw new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');
    for (const ruta of this.objetos.keys()) {
      if (ruta.startsWith(`${userId}/`) && ruta !== rutaVigente) this.objetos.delete(ruta);
    }
  }

  async borrarRuta(ruta: string): Promise<void> {
    this.llamadas.push(`borrarRuta:${ruta}`);
    if (this.fallos.borrarRuta) throw new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');
    this.objetos.delete(ruta);
  }

  async firmar(ruta: string, segundos: number): Promise<string> {
    if (this.fallos.firmar) throw new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');
    return `https://storage.test/firmada/${ruta}?exp=${segundos}`;
  }

  rutasDe(userId: string): string[] {
    return [...this.objetos.keys()].filter((r) => r.startsWith(`${userId}/`));
  }
}

export class RepositorioEnMemoria extends RepositorioFotosPerfil {
  readonly filas = new Map<string, FilaFotoPerfil>();
  fallos = { obtener: false, guardar: false, quitar: false };

  async obtener(userId: string): Promise<FilaFotoPerfil | null> {
    if (this.fallos.obtener) throw new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');
    return this.filas.get(userId) ?? null;
  }

  async guardar(userId: string, rol: RolConFoto, ruta: string): Promise<void> {
    if (this.fallos.guardar) throw new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');
    this.filas.set(userId, { ruta, rol });
  }

  async quitar(userId: string): Promise<void> {
    if (this.fallos.quitar) throw new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');
    this.filas.delete(userId);
  }
}

export class PerfilesEnMemoria extends PerfilDeUsuario {
  constructor(private readonly existentes: Array<[string, RolConFoto]> = []) {
    super();
  }
  async existe(userId: string, rol: RolConFoto): Promise<boolean> {
    return this.existentes.some(([u, r]) => u === userId && r === rol);
  }
}

export class LimitadorFijo extends LimitadorCambios {
  respuesta: ResultadoLimiteCambios = { permitido: true };
  consultas: string[] = [];
  intentar(userId: string): ResultadoLimiteCambios {
    this.consultas.push(userId);
    return this.respuesta;
  }
}

export const USUARIO_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const USUARIO_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

export class LecturaEnMemoria extends LecturaServicioConductor {
  resultado: ResultadoLecturaServicio = { tipo: 'no_encontrado' };
  consultas: Array<[string, string]> = [];
  async buscar(servicioId: string, userId: string): Promise<ResultadoLecturaServicio> {
    this.consultas.push([servicioId, userId]);
    return this.resultado;
  }
}

// Interruptor y resumen de PRUEBA: el texto es el de la prueba, no el de la implementación simulada.
export class InterruptorFijo extends ConfiguracionResumen {
  constructor(public encendido = false) {
    super();
  }
  activo(): boolean {
    return this.encendido;
  }
}

export class ResumenDePrueba extends ResumenRegulatorioConductor {
  llamadas: ConductorLeido[] = [];
  falla = false;
  devuelveNull = false;
  async obtener(conductor: ConductorLeido): Promise<ResumenRegulatorio | null> {
    this.llamadas.push(conductor);
    if (this.falla) throw new Error('fuente caída');
    if (this.devuelveNull) return null;
    return { items: [{ fuente: 'runt', etiqueta: 'prueba', valor: 'x' }], pie: 'pie de prueba', verificadoAl: null, simulado: true };
  }
}
