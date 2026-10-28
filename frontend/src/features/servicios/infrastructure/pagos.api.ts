import { api } from '@/core/api/client';
import type {
  BancoPSE,
  CrearServicioConPagoReq,
  ResultadoConsultaPago,
  ResultadoCrearServicioConPago,
} from '../domain/pagos';

/**
 * Consulta la lista de entidades financieras disponibles en Colombia para PSE vía Megapagos.
 */
export const getBancosPSE = async (): Promise<BancoPSE[]> => {
  const response = await api.get<BancoPSE[]>('/pagos/megapagos/bancos');
  return response.data;
};

/**
 * Crea el servicio e inicia la transacción en Megapagos (PSE o Bre-B).
 */
export const crearServicioConPago = async (
  req: CrearServicioConPagoReq,
): Promise<ResultadoCrearServicioConPago> => {
  const cuerpo: CrearServicioConPagoReq = {
    id: req.id,
    tipoLavadoId: req.tipoLavadoId,
    vehiculoId: req.vehiculoId,
    direccion: req.direccion,
    latitud: req.latitud,
    longitud: req.longitud,
    fechaHoraRecogida: req.fechaHoraRecogida,
    metodoPago: req.metodoPago,
    ...(req.bancoCodigo !== undefined ? { bancoCodigo: req.bancoCodigo } : {}),
    ...(req.tipoCliente !== undefined ? { tipoCliente: req.tipoCliente } : {}),
    ...(req.numeroDocumento !== undefined ? { numeroDocumento: req.numeroDocumento } : {}),
    ...(req.nombres !== undefined ? { nombres: req.nombres } : {}),
    ...(req.apellidos !== undefined ? { apellidos: req.apellidos } : {}),
    ...(req.email !== undefined ? { email: req.email } : {}),
    ...(req.telefono !== undefined ? { telefono: req.telefono } : {}),
    ...(req.urlRetorno !== undefined ? { urlRetorno: req.urlRetorno } : {}),
    ...(req.indicacionesAcceso !== undefined ? { indicacionesAcceso: req.indicacionesAcceso } : {}),
    ...(req.lavaderoId !== undefined ? { lavaderoId: req.lavaderoId } : {}),
  };

  const response = await api.post<ResultadoCrearServicioConPago>('/servicios/con-pago', cuerpo);
  return response.data;
};

/**
 * Consulta y sincroniza en tiempo real el estado de pago del servicio.
 */
export const consultarEstadoPago = async (
  servicioId: string,
): Promise<ResultadoConsultaPago> => {
  const response = await api.get<ResultadoConsultaPago>(
    `/pagos/servicio/${encodeURIComponent(servicioId)}/estado`,
  );
  return response.data;
};
