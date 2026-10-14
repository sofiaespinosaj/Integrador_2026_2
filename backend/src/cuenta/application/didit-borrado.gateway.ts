// Puerto hacia Didit para borrar una sesión de verificación. 404 = ya borrada = éxito; otro error se lanza con un
// código corto (sin datos personales).
export abstract class DiditBorradoGateway {
  abstract borrarSesion(sesionId: string): Promise<void>;
}
