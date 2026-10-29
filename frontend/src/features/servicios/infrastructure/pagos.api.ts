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
    ...(req.personType !== undefined ? { personType: req.personType } : {}),
    ...(req.documentType !== undefined ? { documentType: req.documentType } : {}),
    ...(req.numeroDocumento !== undefined ? { numeroDocumento: req.numeroDocumento } : {}),
    ...(req.fullname !== undefined ? { fullname: req.fullname } : {}),
    ...(req.nombres !== undefined ? { nombres: req.nombres } : {}),
    ...(req.apellidos !== undefined ? { apellidos: req.apellidos } : {}),
    ...(req.email !== undefined ? { email: req.email } : {}),
    ...(req.telefono !== undefined ? { telefono: req.telefono } : {}),
    ...(req.address !== undefined ? { address: req.address } : {}),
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

/**
 * Reintenta el pago de un servicio pendiente o fallido sin duplicar la solicitud.
 */
export const reintentarPago = async (
  servicioId: string,
  req: import('../domain/pagos').ReintentarPagoReq,
): Promise<import('../domain/pagos').ResultadoReintentoPago> => {
  const response = await api.post<import('../domain/pagos').ResultadoReintentoPago>(
    `/pagos/servicio/${encodeURIComponent(servicioId)}/reintentar`,
    req,
  );
  return response.data;
};

