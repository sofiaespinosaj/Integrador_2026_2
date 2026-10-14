// Estado de una sección de Inicio (servicios activos, vehículos o catálogo). Cada una tiene el suyo: el fallo de una
// no afecta a las demás.
//  - `cargando`: primera carga, sin datos todavía (se pinta un esqueleto de altura fija).
//  - `error`: falló y no hay datos que mostrar (mensaje + «Reintentar»).
//  - `listo`: hay datos. Una recarga posterior no vuelve a `cargando` (sin parpadeo) y, si falla, conserva los datos
//    y deja el mensaje en `error` como aviso que no tapa nada.
export type FaseSeccion = 'cargando' | 'error' | 'listo';

export interface EstadoSeccion<T> {
  fase: FaseSeccion;
  datos: T | null;
  error: string | null;
}

export type AccionSeccion<T> =
  | { tipo: 'cargar' }
  | { tipo: 'exito'; datos: T }
  | { tipo: 'fallo'; mensaje: string };

export const seccionInicial = <T>(): EstadoSeccion<T> => ({ fase: 'cargando', datos: null, error: null });

export function reducirSeccion<T>(estado: EstadoSeccion<T>, accion: AccionSeccion<T>): EstadoSeccion<T> {
  switch (accion.tipo) {
    case 'cargar':
      // Con datos previos se sigue mostrando lo que había; sin ellos, esqueleto.
      return estado.datos === null ? { fase: 'cargando', datos: null, error: null } : { ...estado, error: null };
    case 'exito':
      return { fase: 'listo', datos: accion.datos, error: null };
    case 'fallo':
      return { fase: estado.datos === null ? 'error' : 'listo', datos: estado.datos, error: accion.mensaje };
  }
}
