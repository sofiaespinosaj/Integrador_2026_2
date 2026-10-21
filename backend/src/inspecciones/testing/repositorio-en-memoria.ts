import { AlmacenFotos } from '../application/almacen-fotos.js';
import { ErrorInspeccion } from '../application/errores-inspeccion.js';
import {
  InspeccionesRepositorio,
  type EntradaRegistrarToma,
  type InspeccionRegistro,
  type ResultadoCierre,
  type ServicioParaInspeccion,
  type TomaRegistro,
} from '../application/inspecciones.repositorio.js';
import { ValidadorCalidadImagen, type ResultadoValidacion } from '../application/validador-calidad-imagen.js';
import type { Orientacion } from '../domain/plantilla-angulos.js';
import { esTransicionValida } from '../domain/reglas-captura.js';
import type { TipoInspeccion } from '../domain/tipo-inspeccion.js';

// HU13 · Dobles de prueba EN MEMORIA para los casos de uso. El repositorio imita las reglas de las funciones y los triggers de la
// migración B (hu13_registrar_toma, hu13_cerrar_inspeccion, transiciones de estado): repositorio-en-memoria.spec.ts lo comprueba.
// Solo para pruebas; no se importa desde código de producción.

const copia = <T>(valor: T): T => structuredClone(valor);

export class InspeccionesRepositorioMemoria extends InspeccionesRepositorio {
  private readonly servicios = new Map<string, ServicioParaInspeccion>();
  private readonly inspecciones = new Map<string, InspeccionRegistro>();
  // Tipo de cada inspección (la inicial es el valor por defecto en todo).
  private readonly tipos = new Map<string, TipoInspeccion>();
  private tomas: TomaRegistro[] = [];
  private secuencia = 0;
  private readonly fallos = new Map<string, unknown>();
  // Nombres de los métodos llamados, en orden (para comprobar qué NO se llamó).
  readonly llamadas: string[] = [];

  agregarServicio(servicio: ServicioParaInspeccion): void {
    this.servicios.set(servicio.id, copia(servicio));
  }

  cambiarEstadoServicio(servicioId: string, estado: string): void {
    const s = this.servicios.get(servicioId);
    if (s) s.estado = estado;
  }

  // Fuerza que un método lance `error` (null lo quita).
  fallarEn(metodo: keyof InspeccionesRepositorio, error: unknown): void {
    if (error === null) this.fallos.delete(metodo);
    else this.fallos.set(metodo, error);
  }

  private entrar(metodo: string): void {
    this.llamadas.push(metodo);
    if (this.fallos.has(metodo)) throw this.fallos.get(metodo);
  }

  async obtenerServicio(servicioId: string): Promise<ServicioParaInspeccion | null> {
    this.entrar('obtenerServicio');
    const s = this.servicios.get(servicioId);
    return s ? copia(s) : null;
  }

  async obtenerInspeccion(servicioId: string, tipo: TipoInspeccion = 'inicial'): Promise<InspeccionRegistro | null> {
    this.entrar('obtenerInspeccion');
    const i = [...this.inspecciones.values()].find((x) => x.servicioId === servicioId && this.tipos.get(x.id) === tipo);
    return i ? copia(i) : null;
  }

  async abrirInspeccion(servicioId: string, tipo: TipoInspeccion = 'inicial'): Promise<InspeccionRegistro> {
    this.entrar('abrirInspeccion');
    const existente = [...this.inspecciones.values()].find((x) => x.servicioId === servicioId && this.tipos.get(x.id) === tipo);
    if (existente) return copia(existente);
    const nueva: InspeccionRegistro = { id: `insp-${++this.secuencia}`, servicioId, estado: 'en_curso', versionPlantilla: null };
    this.inspecciones.set(nueva.id, nueva);
    this.tipos.set(nueva.id, tipo);
    return copia(nueva);
  }

  async listarTomas(inspeccionId: string): Promise<TomaRegistro[]> {
    this.entrar('listarTomas');
    return copia(this.tomas.filter((t) => t.inspeccionId === inspeccionId));
  }

  async obtenerToma(tomaId: string): Promise<TomaRegistro | null> {
    this.entrar('obtenerToma');
    const t = this.tomas.find((x) => x.id === tomaId);
    return t ? copia(t) : null;
  }

  async buscarTomaPorClave(claveToma: string): Promise<TomaRegistro | null> {
    this.entrar('buscarTomaPorClave');
    const t = this.tomas.find((x) => x.claveToma === claveToma);
    return t ? copia(t) : null;
  }

  // Imita hu13_registrar_toma, en el mismo orden de comprobaciones.
  async registrarToma(entrada: EntradaRegistrarToma): Promise<{ repetida: boolean; toma: TomaRegistro }> {
    this.entrar('registrarToma');
    const inspeccion = this.inspecciones.get(entrada.inspeccionId);
    if (!inspeccion) throw new ErrorInspeccion('NO_ENCONTRADO');

    const existente = this.tomas.find((t) => t.claveToma === entrada.claveToma);
    if (existente) {
      if (existente.inspeccionId !== entrada.inspeccionId || existente.angulo !== entrada.angulo) throw new ErrorInspeccion('CLAVE_TOMA_NO_VALIDA');
      return { repetida: true, toma: copia(existente) };
    }
    if (inspeccion.estado !== 'en_curso') throw new ErrorInspeccion('INSPECCION_CERRADA');

    const delAngulo = this.tomas.filter((t) => t.inspeccionId === entrada.inspeccionId && t.angulo === entrada.angulo);
    const intento = Math.max(0, ...delAngulo.map((t) => t.intento)) + 1;
    if (intento > entrada.maxIntentos) throw new ErrorInspeccion('DEMASIADOS_INTENTOS');

    for (const t of delAngulo) if (t.estado === 'subida' || t.estado === 'confirmada') t.estado = 'reemplazada';
    const toma: TomaRegistro = {
      id: `00000000-0000-4000-8000-${String(++this.secuencia).padStart(12, "0")}`,
      inspeccionId: entrada.inspeccionId,
      angulo: entrada.angulo,
      intento,
      estado: 'subida',
      ruta: entrada.ruta,
      aceptable: entrada.aceptable,
      problemas: copia(entrada.problemas),
      conAdvertencias: false,
      claveToma: entrada.claveToma,
    };
    this.tomas.push(toma);
    return { repetida: false, toma: copia(toma) };
  }

  async confirmarToma(tomaId: string, _userId: string, conAdvertencias: boolean): Promise<TomaRegistro> {
    this.entrar('confirmarToma');
    const toma = this.tomas.find((t) => t.id === tomaId);
    if (!toma) throw new ErrorInspeccion('NO_ENCONTRADO');
    if (this.inspecciones.get(toma.inspeccionId)?.estado === 'cerrada') throw new ErrorInspeccion('INSPECCION_CERRADA');
    if (!esTransicionValida(toma.estado, 'confirmada')) throw new ErrorInspeccion('FOTO_NO_VIGENTE');
    toma.estado = 'confirmada';
    toma.conAdvertencias = conAdvertencias;
    return copia(toma);
  }

  async descartarToma(tomaId: string): Promise<TomaRegistro> {
    this.entrar('descartarToma');
    const toma = this.tomas.find((t) => t.id === tomaId);
    if (!toma) throw new ErrorInspeccion('NO_ENCONTRADO');
    if (this.inspecciones.get(toma.inspeccionId)?.estado === 'cerrada') throw new ErrorInspeccion('INSPECCION_CERRADA');
    if (toma.estado === 'confirmada') throw new ErrorInspeccion('FOTO_YA_CONFIRMADA');
    if (!esTransicionValida(toma.estado, 'descartada')) throw new ErrorInspeccion('FOTO_NO_VIGENTE');
    toma.estado = 'descartada';
    return copia(toma);
  }

  // Imita hu13_cerrar_inspeccion.
  async cerrarInspeccion(inspeccionId: string, _userId: string, obligatorios: readonly string[], version: number): Promise<ResultadoCierre> {
    this.entrar('cerrarInspeccion');
    const inspeccion = this.inspecciones.get(inspeccionId);
    if (!inspeccion) throw new ErrorInspeccion('NO_ENCONTRADO');
    if (inspeccion.estado === 'cerrada') return { cerrada: true, faltan: [], repetida: true };

    const confirmados = new Set(this.tomas.filter((t) => t.inspeccionId === inspeccionId && t.estado === 'confirmada').map((t) => t.angulo));
    const faltan = obligatorios.filter((o) => !confirmados.has(o));
    if (faltan.length > 0) return { cerrada: false, faltan, repetida: false };

    for (const t of this.tomas) if (t.inspeccionId === inspeccionId && t.estado === 'subida') t.estado = 'descartada';
    inspeccion.estado = 'cerrada';
    inspeccion.versionPlantilla = version;
    return { cerrada: true, faltan: [], repetida: false };
  }
}

export class AlmacenFotosMemoria extends AlmacenFotos {
  readonly objetos = new Map<string, Buffer>();
  readonly borrados: string[] = [];
  readonly firmadas: Array<{ ruta: string; segundos: number }> = [];
  fallos: { subir?: boolean; borrar?: boolean; firmar?: boolean } = {};

  async subir(ruta: string, contenido: Buffer): Promise<void> {
    if (this.fallos.subir) throw new ErrorInspeccion('ALMACENAMIENTO_NO_DISPONIBLE');
    this.objetos.set(ruta, Buffer.from(contenido));
  }

  async borrar(ruta: string): Promise<void> {
    if (this.fallos.borrar) throw new ErrorInspeccion('ALMACENAMIENTO_NO_DISPONIBLE');
    this.objetos.delete(ruta);
    this.borrados.push(ruta);
  }

  async firmar(ruta: string, segundos: number): Promise<string> {
    if (this.fallos.firmar) throw new ErrorInspeccion('ALMACENAMIENTO_NO_DISPONIBLE');
    this.firmadas.push({ ruta, segundos });
    return `https://almacen.prueba/firmada/${ruta}?vigencia=${segundos}`;
  }
}

// Validador con resultado programable: no decodifica nada.
export class ValidadorCalidadFalso extends ValidadorCalidadImagen {
  llamadas: Array<{ jpeg: Buffer; orientacion: Orientacion }> = [];
  constructor(public resultado: ResultadoValidacion | (() => ResultadoValidacion | Promise<ResultadoValidacion>) = resultadoAceptable()) {
    super();
  }
  async validar(jpeg: Buffer, orientacion: Orientacion): Promise<ResultadoValidacion> {
    this.llamadas.push({ jpeg, orientacion });
    return typeof this.resultado === 'function' ? this.resultado() : this.resultado;
  }
}

// --- Constructores de datos de prueba --------------------------------------------------------------------------------------
export const resultadoAceptable = (limpio: Buffer = Buffer.from([0xff, 0xd8, 0xff, 0xd9])): ResultadoValidacion => ({
  guardable: true,
  limpio,
  aceptable: true,
  problemas: [],
  fallaDura: null,
  metricas: null,
});

export function entradaToma(inspeccionId: string, angulo: string, claveToma: string, maxIntentos = 8): EntradaRegistrarToma {
  return { inspeccionId, angulo, claveToma, ruta: `${inspeccionId}/${claveToma}.jpg`, metricas: null, aceptable: true, problemas: [], maxIntentos };
}
