import { AlmacenFotos } from '../application/almacen-fotos.js';
import { ErrorInspeccion } from '../application/errores-inspeccion.js';
import {
  InspeccionesRepositorio,
  type EntradaCerrarInspeccionFinal,
  type EntradaRegistrarExcepcion,
  type EntradaRegistrarToma,
  type ExcepcionRegistro,
  type HitosFinal,
  type InspeccionRegistro,
  type ResultadoCierre,
  type ResultadoCierreFinal,
  type ServicioParaInspeccion,
  type TomaRegistro,
} from '../application/inspecciones.repositorio.js';
import { ValidadorCalidadImagen, type ResultadoValidacion } from '../application/validador-calidad-imagen.js';
import type { Orientacion } from '../domain/plantilla-angulos.js';
import { esMotivoExcepcion } from '../domain/excepciones.js';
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
  private excepciones: ExcepcionRegistro[] = [];
  private readonly hitos = new Map<string, HitosFinal>();
  private secuencia = 0;
  private readonly fallos = new Map<string, unknown>();
  // Nombres de los métodos llamados, en orden (para comprobar qué NO se llamó).
  readonly llamadas: string[] = [];

  agregarServicio(servicio: ServicioParaInspeccion): void {
    this.servicios.set(servicio.id, copia(servicio));
  }

  // Programa las horas que devolverá obtenerHitos (en la base salen de historial_estados e inspecciones.cerrada_at).
  definirHitos(servicioId: string, hitos: HitosFinal): void {
    this.hitos.set(servicioId, { ...hitos });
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

  // ---- HU18: inspección FINAL (imita las funciones hu18_* y los candados de la tabla de excepciones) ----
  private inicialCerrada(servicioId: string): InspeccionRegistro | undefined {
    return [...this.inspecciones.values()].find((x) => x.servicioId === servicioId && this.tipos.get(x.id) === 'inicial' && x.estado === 'cerrada');
  }

  private anguloConBaseInicial(servicioId: string, angulo: string): boolean {
    const ini = this.inicialCerrada(servicioId);
    return ini !== undefined && this.tomas.some((t) => t.inspeccionId === ini.id && t.angulo === angulo && t.estado === 'confirmada');
  }

  private finalDe(inspeccionId: string): InspeccionRegistro {
    const i = this.inspecciones.get(inspeccionId);
    if (!i || this.tipos.get(i.id) !== 'final') throw new ErrorInspeccion('NO_ENCONTRADO');
    return i;
  }

  private tieneToma(inspeccionId: string, angulo: string): boolean {
    return this.tomas.some((t) => t.inspeccionId === inspeccionId && t.angulo === angulo && t.estado === 'confirmada');
  }

  // Activas «efectivas»: las de ángulos SIN toma confirmada (criterio único de las funciones de la base).
  private activasEfectivas(inspeccionId: string): number {
    return this.excepciones.filter((e) => e.inspeccionId === inspeccionId && e.estado === 'activa' && !this.tieneToma(inspeccionId, e.angulo)).length;
  }

  private topeValido(max: number, obligatorios: readonly string[]): boolean {
    return Number.isInteger(max) && max >= 1 && max < obligatorios.length;
  }

  async listarExcepciones(inspeccionId: string): Promise<ExcepcionRegistro[]> {
    this.entrar('listarExcepciones');
    return copia(this.excepciones.filter((e) => e.inspeccionId === inspeccionId));
  }

  async listarAngulosConBaseInicial(servicioId: string): Promise<string[]> {
    this.entrar('listarAngulosConBaseInicial');
    const ini = this.inicialCerrada(servicioId);
    if (!ini) return [];
    return [...new Set(this.tomas.filter((t) => t.inspeccionId === ini.id && t.estado === 'confirmada').map((t) => t.angulo))];
  }

  async obtenerTomaInicialVigente(servicioId: string, angulo: string): Promise<TomaRegistro | null> {
    this.entrar('obtenerTomaInicialVigente');
    const ini = this.inicialCerrada(servicioId);
    const t = ini ? this.tomas.find((x) => x.inspeccionId === ini.id && x.angulo === angulo && x.estado === 'confirmada') : undefined;
    return t ? copia(t) : null;
  }

  async registrarExcepcion(entrada: EntradaRegistrarExcepcion): Promise<{ repetida: boolean; excepcion: ExcepcionRegistro }> {
    this.entrar('registrarExcepcion');
    if (!this.topeValido(entrada.maxActivas, entrada.obligatorios)) throw new ErrorInspeccion('NO_DISPONIBLE');
    const insp = this.finalDe(entrada.inspeccionId);
    if (insp.estado !== 'en_curso') throw new ErrorInspeccion('INSPECCION_CERRADA');
    if (!esMotivoExcepcion(entrada.motivo)) throw new ErrorInspeccion('MOTIVO_NO_VALIDO');
    const exigido =
      entrada.obligatorios.includes(entrada.angulo) || (entrada.opcionales.includes(entrada.angulo) && this.anguloConBaseInicial(insp.servicioId, entrada.angulo));
    if (!exigido || this.tieneToma(insp.id, entrada.angulo)) throw new ErrorInspeccion('EXCEPCION_NO_PERMITIDA');

    const activa = this.excepciones.find((e) => e.inspeccionId === insp.id && e.angulo === entrada.angulo && e.estado === 'activa');
    if (activa) {
      if (activa.motivo === entrada.motivo) return { repetida: true, excepcion: copia(activa) };
      throw new ErrorInspeccion('EXCEPCION_YA_REGISTRADA');
    }
    if (this.activasEfectivas(insp.id) >= entrada.maxActivas) throw new ErrorInspeccion('TOPE_EXCEPCIONES', { max: entrada.maxActivas });

    const nueva: ExcepcionRegistro = { id: `00000000-0000-4000-9000-${String(++this.secuencia).padStart(12, '0')}`, inspeccionId: insp.id, angulo: entrada.angulo, motivo: entrada.motivo, estado: 'activa' };
    this.excepciones.push(nueva);
    return { repetida: false, excepcion: copia(nueva) };
  }

  async retirarExcepcion(inspeccionId: string, excepcionId: string, _userId: string): Promise<{ repetida: boolean }> {
    this.entrar('retirarExcepcion');
    const insp = this.finalDe(inspeccionId);
    const exc = this.excepciones.find((e) => e.id === excepcionId && e.inspeccionId === inspeccionId);
    if (!exc) throw new ErrorInspeccion('NO_ENCONTRADO');
    if (exc.estado === 'retirada') return { repetida: true };
    if (insp.estado !== 'en_curso') throw new ErrorInspeccion('INSPECCION_CERRADA');
    exc.estado = 'retirada';
    return { repetida: false };
  }

  async cerrarInspeccionFinal(entrada: EntradaCerrarInspeccionFinal): Promise<ResultadoCierreFinal> {
    this.entrar('cerrarInspeccionFinal');
    if (!this.topeValido(entrada.maxActivas, entrada.obligatorios)) throw new ErrorInspeccion('NO_DISPONIBLE');
    const insp = this.finalDe(entrada.inspeccionId);
    if (insp.estado === 'cerrada') return { cerrada: true, faltan: [], repetida: true, excepciones: 0 };

    const exigidos = [...entrada.obligatorios, ...entrada.opcionales.filter((o) => this.anguloConBaseInicial(insp.servicioId, o))];
    if (this.activasEfectivas(insp.id) > entrada.maxActivas) throw new ErrorInspeccion('TOPE_EXCEPCIONES', { max: entrada.maxActivas });

    const activa = (a: string) => this.excepciones.some((e) => e.inspeccionId === insp.id && e.angulo === a && e.estado === 'activa');
    const faltan = exigidos.filter((a) => !this.tieneToma(insp.id, a) && !activa(a));
    if (faltan.length > 0) return { cerrada: false, faltan, repetida: false, excepciones: 0 };

    // Sustitución: la excepción activa de un ángulo con toma confirmada pasa a retirada (antes de cerrar).
    for (const e of this.excepciones) if (e.inspeccionId === insp.id && e.estado === 'activa' && this.tieneToma(insp.id, e.angulo)) e.estado = 'retirada';

    const conFoto = exigidos.filter((a) => !activa(a));
    const r = await this.cerrarInspeccion(insp.id, entrada.actorUserId, conFoto, entrada.version);
    if (!r.cerrada) return { ...r, excepciones: 0 };
    return { ...r, excepciones: this.excepciones.filter((e) => e.inspeccionId === insp.id && e.estado === 'activa').length };
  }

  async obtenerHitos(servicioId: string): Promise<HitosFinal> {
    this.entrar('obtenerHitos');
    return copia(this.hitos.get(servicioId) ?? { enCaminoRegresoAt: null, cerradaAt: null });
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
