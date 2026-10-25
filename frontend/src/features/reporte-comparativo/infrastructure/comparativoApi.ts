import { isAxiosError } from 'axios';
import { api } from '@/core/api/client';
import { ErrorComparativoApp, MENSAJE_GENERICO, mensajeParaCodigo, type Faltantes } from '../domain/errores';
import { RespuestaNoValida, normalizarVista, normalizarVistaCliente } from '../domain/normalizar';
import { ESTADOS_COMPARATIVO } from '../domain/tipos';
import type {
  Categoria,
  EntradaAuditoria,
  EntradaDiferencia,
  EntradaRespuestaCliente,
  EstadoDiferencia,
  EstadoParaPantalla,
  MarcaAngulo,
  ResultadoAuditoriaApp,
  ResultadoConfirmacionApp,
  ResultadoRespuestaApp,
  UrlFirmada,
  VistaComparativo,
  VistaComparativoCliente,
} from '../domain/tipos';

export { ErrorComparativoApp };

// HU19 · T37 — Cliente HTTP del reporte comparativo. Todo error sale como ErrorComparativoApp: mensaje en español, status, code, espera (429) y faltantes (409),
// sin dejar pasar el error crudo de la librería ni el texto del servidor para un code conocido. Toda respuesta se comprueba (normalizarVista y compañía) antes
// de llegar a una pantalla.

function esperaDeCabecera(cabeceras: unknown): number | undefined {
  const valor = (cabeceras as Record<string, unknown> | undefined)?.['retry-after'];
  const n = typeof valor === 'string' || typeof valor === 'number' ? Number(valor) : Number.NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

const entero = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);

// El 409 de «quedan sin auditar» trae las propuestas (número) y los ángulos sin marca (lista).
function faltantesDe(code: string, cuerpo: { propuestas?: unknown; angulosSinMarca?: unknown }): Faltantes | undefined {
  if (code !== 'QUEDAN_SIN_AUDITAR') return undefined;
  return { propuestas: entero(cuerpo.propuestas), angulosSinMarca: Array.isArray(cuerpo.angulosSinMarca) ? cuerpo.angulosSinMarca.length : 0 };
}

function traducir(error: unknown): ErrorComparativoApp {
  if (error instanceof ErrorComparativoApp) return error;
  if (error instanceof RespuestaNoValida) return new ErrorComparativoApp(mensajeParaCodigo('RESPUESTA_INVALIDA'), 'RESPUESTA_INVALIDA', undefined, true);
  if (!isAxiosError(error)) return new ErrorComparativoApp(MENSAJE_GENERICO, 'NO_DISPONIBLE', undefined, false);

  const respuesta = error.response;
  if (!respuesta) {
    const agotado = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
    const code = agotado ? 'TIEMPO_AGOTADO' : 'SIN_CONEXION';
    return new ErrorComparativoApp(mensajeParaCodigo(code), code, undefined, false);
  }

  const cuerpo = (typeof respuesta.data === 'object' && respuesta.data !== null ? respuesta.data : {}) as {
    code?: unknown;
    message?: unknown;
    esperaSegundos?: unknown;
    propuestas?: unknown;
    angulosSinMarca?: unknown;
  };
  const conocido = typeof cuerpo.code === 'string' && mensajeParaCodigo(cuerpo.code) !== MENSAJE_GENERICO;
  const code = typeof cuerpo.code === 'string' && cuerpo.code.length > 0 ? cuerpo.code : 'SIN_CODIGO';
  const faltantes = faltantesDe(code, cuerpo);
  // Un code conocido siempre usa el texto del catálogo (en español). Sin code, el mensaje del backend si es texto corto.
  const mensaje = conocido
    ? mensajeParaCodigo(code, { faltantes })
    : typeof cuerpo.message === 'string' && cuerpo.message.trim().length > 0 && cuerpo.message.length <= 160
      ? cuerpo.message
      : MENSAJE_GENERICO;
  return new ErrorComparativoApp(
    mensaje,
    code,
    respuesta.status,
    true,
    typeof cuerpo.esperaSegundos === 'number' ? cuerpo.esperaSegundos : esperaDeCabecera(respuesta.headers),
    faltantes,
  );
}

async function conTraduccion<T>(accion: () => Promise<T>): Promise<T> {
  try {
    return await accion();
  } catch (error) {
    throw traducir(error);
  }
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const esTexto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const invalida = (): never => {
  throw new RespuestaNoValida();
};
const ESTADOS_DIFERENCIA: readonly string[] = ['propuesta', 'confirmada', 'corregida', 'descartada', 'agregada_a_mano'];
const MARCAS: readonly string[] = ['pendiente', 'igual', 'con_diferencias'];
const CATEGORIAS: readonly string[] = ['preexistente', 'alteracion_pintura', 'dano_nuevo'];

// Texto opcional: en blanco = no se manda.
const texto = (v: string | undefined): { comentario?: string } => (typeof v === 'string' && v.trim() !== '' ? { comentario: v.trim() } : {});

const base = (servicioId: string) => `/servicios/${servicioId}/reporte-comparativo`;

export const comparativoApi = {
  // Conductor (o administrador): la vista recortada según el rol. No crea el reporte: sin reporte, 404.
  obtener: (servicioId: string): Promise<VistaComparativo> => conTraduccion(async () => normalizarVista((await api.get<unknown>(base(servicioId))).data)),

  // Conductor: crea o retoma el reporte (idempotente). `creado` = nació ahora (201) o ya existía (200).
  crear: (servicioId: string): Promise<{ vista: VistaComparativo; creado: boolean }> =>
    conTraduccion(async () => {
      const res = await api.post<unknown>(base(servicioId), {});
      return { vista: normalizarVista(res.data), creado: res.status === 201 };
    }),

  // Conductor: confirmar, corregir, descartar o reabrir UNA diferencia.
  auditar: (servicioId: string, diferenciaId: string, entrada: EntradaAuditoria): Promise<ResultadoAuditoriaApp> =>
    conTraduccion(async () => {
      const { data } = await api.patch<unknown>(`${base(servicioId)}/diferencias/${encodeURIComponent(diferenciaId)}`, {
        accion: entrada.accion,
        ...(entrada.tipoFinal ? { tipoFinal: entrada.tipoFinal } : {}),
        ...(entrada.hallazgoInicialId ? { hallazgoInicialId: entrada.hallazgoInicialId } : {}),
        // Un comentario vacío SÍ se manda: así se borra el que había.
        ...(typeof entrada.comentario === 'string' ? { comentario: entrada.comentario.trim() } : {}),
      });
      if (!esObjeto(data) || !ESTADOS_DIFERENCIA.includes(data.estado as string) || !MARCAS.includes(data.marca as string)) return invalida();
      const categoria = CATEGORIAS.includes(data.categoria as string) ? (data.categoria as Categoria) : null;
      return { estado: data.estado as EstadoDiferencia, categoria, marca: data.marca as MarcaAngulo };
    }),

  // Conductor: agrega una diferencia a mano en un ángulo comparable.
  agregar: (servicioId: string, entrada: EntradaDiferencia): Promise<{ id: string; categoria: Categoria }> =>
    conTraduccion(async () => {
      const { data } = await api.post<unknown>(`${base(servicioId)}/diferencias`, {
        angulo: entrada.angulo,
        tipo: entrada.tipo,
        ...(entrada.hallazgoInicialId ? { hallazgoInicialId: entrada.hallazgoInicialId } : {}),
        ...texto(entrada.comentario),
      });
      if (!esObjeto(data) || !esTexto(data.id) || !CATEGORIAS.includes(data.categoria as string)) return invalida();
      return { id: data.id, categoria: data.categoria as Categoria };
    }),

  // Conductor: marca un ángulo «igual» (sin diferencias) o lo devuelve a «pendiente».
  marcarAngulo: (servicioId: string, angulo: string, marca: 'igual' | 'pendiente'): Promise<{ marca: MarcaAngulo; repetida: boolean }> =>
    conTraduccion(async () => {
      const { data } = await api.patch<unknown>(`${base(servicioId)}/angulos/${encodeURIComponent(angulo)}`, { marca });
      if (!esObjeto(data) || !MARCAS.includes(data.marca as string) || typeof data.repetida !== 'boolean') return invalida();
      return { marca: data.marca as MarcaAngulo, repetida: data.repetida };
    }),

  // Conductor: marca «igual» todos los ángulos comparables sin diferencias. Devuelve cuántos marcó.
  confirmarSinDiferencias: (servicioId: string): Promise<{ marcados: number }> =>
    conTraduccion(async () => {
      const { data } = await api.post<unknown>(`${base(servicioId)}/angulos/confirmar-sin-diferencias`, {});
      if (!esObjeto(data) || typeof data.marcados !== 'number' || !Number.isInteger(data.marcados) || data.marcados < 0) return invalida();
      return { marcados: data.marcados };
    }),

  // Conductor: confirma el reporte (desde ahí lo ve el cliente). Idempotente.
  confirmar: (servicioId: string): Promise<ResultadoConfirmacionApp> =>
    conTraduccion(async () => {
      const { data } = await api.post<unknown>(`${base(servicioId)}/confirmar`, {});
      if (!esObjeto(data) || typeof data.repetida !== 'boolean') return invalida();
      const p = data.porcentaje;
      return { repetida: data.repetida, ...(typeof p === 'number' && Number.isFinite(p) && p >= 0 && p <= 100 ? { porcentaje: p } : {}) };
    }),

  // CLIENTE: la vista recortada (solo lo que el conductor confirmó). Antes de la confirmación el servidor responde 404 (para él no existe todavía).
  obtenerComoCliente: (servicioId: string): Promise<VistaComparativoCliente> => conTraduccion(async () => normalizarVistaCliente((await api.get<unknown>(base(servicioId))).data)),

  // CLIENTE: valida (con o sin observaciones) o registra su desacuerdo. Una sola respuesta: repetir la misma es idempotente; otra distinta, 409.
  responder: (servicioId: string, entrada: EntradaRespuestaCliente): Promise<ResultadoRespuestaApp> =>
    conTraduccion(async () => {
      const { data } = await api.post<unknown>(`${base(servicioId)}/responder`, {
        decision: entrada.decision,
        ...(entrada.comentario ? { comentario: entrada.comentario } : {}),
        ...(entrada.marcas && entrada.marcas.length > 0 ? { marcas: entrada.marcas.map((m) => ({ diferenciaId: m.diferenciaId, ...(m.comentario ? { comentario: m.comentario } : {}) })) } : {}),
      });
      if (!esObjeto(data) || typeof data.repetida !== 'boolean' || typeof data.conObservaciones !== 'boolean' || !(ESTADOS_COMPARATIVO as readonly unknown[]).includes(data.estado)) return invalida();
      return { estado: data.estado as ResultadoRespuestaApp['estado'], repetida: data.repetida, conObservaciones: data.conObservaciones };
    }),

  // Conductor, cliente o administrador: lo justo para pintar el botón de entrega y el aviso del cliente (sin datos del reporte).
  estado: (servicioId: string): Promise<EstadoParaPantalla> =>
    conTraduccion(async () => {
      const { data } = await api.get<unknown>(`${base(servicioId)}/estado`);
      const conocido = (v: unknown) => v === 'sin_reporte' || (ESTADOS_COMPARATIVO as readonly unknown[]).includes(v);
      if (!esObjeto(data) || !conocido(data.estado) || typeof data.cobroHabilitado !== 'boolean') return invalida();
      return {
        estado: data.estado as EstadoParaPantalla['estado'],
        cobroHabilitado: data.cobroHabilitado,
        entregadoPorBypass: typeof data.entregadoPorBypass === 'boolean' ? data.entregadoPorBypass : null,
        validadoAt: esTexto(data.validadoAt) ? data.validadoAt : null,
      };
    }),

  // URL firmada de vida corta (180 s) de una foto del reporte. No se guarda ni se muestra.
  url: (servicioId: string, fotoId: string): Promise<UrlFirmada> =>
    conTraduccion(async () => {
      const { data } = await api.get<unknown>(`${base(servicioId)}/fotos/${encodeURIComponent(fotoId)}/url`);
      if (!esObjeto(data) || !esTexto(data.url) || typeof data.expiraEnSegundos !== 'number' || !Number.isFinite(data.expiraEnSegundos)) return invalida();
      return { url: data.url, expiraEnSegundos: data.expiraEnSegundos };
    }),
};
