import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { TEXTO_SIN_DANOS_FOTO_CLIENTE, TEXTO_SIN_HALLAZGOS, TEXTO_SIN_HALLAZGOS_FOTO, etiquetaDeFoto, hallazgosDeFoto, numerarHallazgos } from '../domain/hallazgos';
import type { FotoVista, HallazgoVista } from '../domain/tipos';
import { FilaHallazgo } from './FilaHallazgo';

// HU15 · T34 · RH15-63, RH15-65, RH15-68 — La lista de hallazgos: la ALTERNATIVA en texto de las zonas dibujadas sobre las fotos (el número de cada fila es el
// de su zona). Con `fotoId` muestra solo los de esa foto, conservando el número global (va DEBAJO de la foto). Sin hallazgos dice «No hay daños registrados en este
// reporte» o, debajo de una foto, «Sin hallazgos en esta foto».
interface Props {
  hallazgos: readonly HallazgoVista[];
  // Las fotos del reporte: cada fila dice en cuál está su hallazgo (Frente, Trasera…).
  fotos?: readonly FotoVista[];
  // Solo los de esta foto (opcional).
  fotoId?: string;
  // La pantalla del cliente: textos en su idioma («Daños en esta foto»).
  paraCliente?: boolean;
  // true = el conductor puede confirmar o descartar cada uno.
  auditable: boolean;
  // Id del hallazgo que tiene una operación en curso (deshabilita sus botones).
  ocupadoId?: string | null;
  onConfirmar?: (hallazgoId: string) => void;
  onDescartar?: (hallazgoId: string) => void;
  // Lo que la pantalla quiera agregar al pie de cada fila (la del cliente: «No coincide», comentario).
  pie?: (hallazgo: HallazgoVista) => ReactNode;
}

export function ListaHallazgos({ hallazgos, fotos, fotoId, paraCliente = false, auditable, ocupadoId = null, onConfirmar, onDescartar, pie }: Props) {
  const numerados = numerarHallazgos(hallazgos);
  const visibles = fotoId === undefined ? numerados : hallazgosDeFoto(numerados, fotoId);

  return (
    <View style={styles.contenedor}>
      <Text style={styles.encabezado} accessibilityRole="header">
        {fotoId === undefined ? `Hallazgos (${visibles.length})` : paraCliente ? `Daños en esta foto (${visibles.length})` : `Hallazgos de esta foto (${visibles.length})`}
      </Text>
      {visibles.length === 0 ? (
        <View style={styles.vacio}>
          <Text style={styles.vacioTexto}>{fotoId === undefined ? TEXTO_SIN_HALLAZGOS : paraCliente ? TEXTO_SIN_DANOS_FOTO_CLIENTE : TEXTO_SIN_HALLAZGOS_FOTO}</Text>
        </View>
      ) : (
        visibles.map(({ hallazgo, numero }) => (
          <FilaHallazgo
            key={hallazgo.id}
            hallazgo={hallazgo}
            numero={numero}
            fotoEtiqueta={etiquetaDeFoto(fotos, hallazgo.fotoId)}
            auditable={auditable}
            ocupado={ocupadoId === hallazgo.id}
            onConfirmar={() => onConfirmar?.(hallazgo.id)}
            onDescartar={() => onDescartar?.(hallazgo.id)}
            pie={pie?.(hallazgo)}
          />
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { gap: 10 },
  encabezado: { ...tipografia.seccion, color: colores.texto },
  vacio: { backgroundColor: colores.espuma, borderRadius: radio.campo, padding: 14 },
  vacioTexto: { ...tipografia.cuerpo, color: colores.info },
});
