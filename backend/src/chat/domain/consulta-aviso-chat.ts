// HU45: ¿el cliente aceptó la versión vigente del aviso del chat? El dominio del chat no conoce el mecanismo de
// aceptaciones (HU32): lo consulta por este puerto.
export abstract class ConsultaAvisoChat {
  abstract clienteAceptoVigente(userId: string): Promise<boolean>;
}
