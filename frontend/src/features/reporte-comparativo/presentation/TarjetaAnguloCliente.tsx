import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { MarcaDiferencia } from '../domain/respuestaCliente';
import type { AnguloCliente } from '../domain/tipos';
import { FilaDiferenciaCliente } from './FilaDiferenciaCliente';
import { FotoDelPar } from './FotoDelPar';

// HU19 · T57 · RH19-41, RH19-42, RH19-43 — Un ángulo del reporte comparativo visto por el CLIENTE: las dos fotos lado a lado («Antes» cuando recibimos el vehículo y «Después» cuando
// se entrega, ampliables), las diferencias que el conductor confirmó y, si el ángulo no se pudo comparar, el motivo en español (sin fotos). «Sin diferencias» se dice con texto, no solo
// con color.
interface Props {
  servicioId: string;
  angulo: AnguloCliente;
  // Mientras el cliente puede responder: lo que lleva armado por diferencia, y cómo cambiarlo.
  marcas?: Record<string, MarcaDiferencia>;
  deshabilitado?: boolean;
  onCambiarMarca?: (diferenciaId: string, marca: MarcaDiferencia) => void;
}

const MARCA_VACIA: MarcaDiferencia = { marcada: false, comentario: '' };

function motivoDelAngulo(a: AnguloCliente): string | null {
  if (a.resultado === 'comparable') return null;
  if (a.resultado === 'sin_base_inicial') return 'Este ángulo no tiene foto inicial para comparar.';
  return a.textoExcepcion ?? 'Este ángulo no se pudo comparar.';
}

export function TarjetaAnguloCliente({ servicioId, angulo, marcas, deshabilitado = false, onCambiarMarca }: Props) {
  const motivo = motivoDelAngulo(angulo);
  const hayPar = angulo.fotoInicialId !== undefined && angulo.fotoFinalId !== undefined;

  return (
    <View style={styles.tarjeta}>
      <Text style={styles.titulo} accessibilityRole="header">
        {angulo.etiqueta}
      </Text>

      {motivo !== null ? (
        <View style={styles.motivo}>
          <MaterialCommunityIcons name="camera-off-outline" size={20} color={colores.textoSuave} />
          <Text style={styles.detalle}>{motivo}</Text>
        </View>
      ) : null}

      {hayPar ? (
        <View style={styles.par}>
          <FotoDelPar servicioId={servicioId} fotoId={angulo.fotoInicialId as string} titulo="Antes" anguloEtiqueta={angulo.etiqueta} />
          <FotoDelPar servicioId={servicioId} fotoId={angulo.fotoFinalId as string} titulo="Después" anguloEtiqueta={angulo.etiqueta} />
        </View>
      ) : null}

      {angulo.diferencias.map((d, i) => (
        <FilaDiferenciaCliente
          key={d.id}
          diferencia={d}
          numero={i + 1}
          anguloEtiqueta={angulo.etiqueta}
          marca={marcas ? (marcas[d.id] ?? MARCA_VACIA) : undefined}
          deshabilitado={deshabilitado}
          onCambiarMarca={onCambiarMarca ? (m) => onCambiarMarca(d.id, m) : undefined}
        />
      ))}

      {motivo === null && angulo.diferencias.length === 0 ? <Text style={styles.sinDiferencias}>Sin diferencias en este ángulo</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: { gap: 12, backgroundColor: colores.blanco, borderRadius: radio.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 14 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  motivo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  par: { flexDirection: 'row', gap: 10 },
  detalle: { ...tipografia.detalle, color: colores.textoSuave, flexShrink: 1 },
  sinDiferencias: { ...tipografia.etiqueta, color: colores.info },
});
