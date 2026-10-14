import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { conteoObligatorios, etiquetaAvance, resumenDeAvance, textoAdvertencias, textoIntento, tituloAngulo } from '../domain/inspeccion';
import type { AnguloVista, EstadoAvance, VistaInspeccion } from '../domain/tipos';

// HU13 · T45 — Lista de ángulos con su avance (RF-43): pendiente / por confirmar / confirmada / confirmada con avisos. Los
// obligatorios van marcados y los opcionales se rotulan «(opcional)». Cada fila es un botón accesible de al menos 56 dp.
interface Props {
  vista: VistaInspeccion;
  // true = solo consulta (inspección cerrada o servicio fuera de inspección inicial): las filas no abren la cámara.
  soloLectura: boolean;
  onElegir: (angulo: AnguloVista) => void;
}

type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];
const ICONOS: Record<EstadoAvance, Icono> = {
  pendiente: 'camera-outline',
  tomada: 'image-search-outline',
  confirmada: 'check-circle',
  con_advertencia: 'alert-circle',
};

export function ListaAngulos({ vista, soloLectura, onElegir }: Props) {
  const { confirmados, total } = conteoObligatorios(vista);
  const avance = total > 0 ? confirmados / total : 0;

  return (
    <View style={styles.contenedor}>
      <View style={styles.resumen} accessibilityRole="summary">
        <Text style={styles.resumenTexto}>{resumenDeAvance(vista)}</Text>
        <View style={styles.barra}>
          <View style={[styles.barraRelleno, { width: `${Math.round(avance * 100)}%` }]} />
        </View>
      </View>

      {vista.angulos.map((angulo) => {
        const avisos = textoAdvertencias(angulo.problemas);
        const intento = textoIntento(angulo.intento);
        const color = angulo.estado === 'confirmada' ? colores.azul : angulo.estado === 'con_advertencia' ? colores.error : colores.textoSuave;
        const titulo = tituloAngulo(angulo);
        const etiqueta = etiquetaAvance(angulo.estado);
        return (
          <Pressable
            key={angulo.id}
            onPress={() => onElegir(angulo)}
            disabled={soloLectura}
            accessibilityRole="button"
            accessibilityLabel={`${titulo}. ${etiqueta}${angulo.obligatorio ? '. Obligatoria' : ''}`}
            accessibilityState={{ disabled: soloLectura }}
            style={({ pressed }) => [styles.fila, pressed && styles.presionada, soloLectura && styles.soloLectura]}
          >
            <MaterialCommunityIcons name={ICONOS[angulo.estado] ?? ICONOS.pendiente} size={28} color={color} />
            <View style={styles.textos}>
              <Text style={styles.titulo}>{titulo}</Text>
              <Text style={[styles.estado, { color }]}>
                {etiqueta}
                {intento ? ` · ${intento}` : ''}
              </Text>
              {avisos.map((aviso) => (
                <Text key={aviso} style={styles.aviso}>
                  {aviso}
                </Text>
              ))}
            </View>
            {!soloLectura && <MaterialCommunityIcons name="chevron-right" size={24} color={colores.textoSuave} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { gap: 10 },
  resumen: { backgroundColor: colores.espuma, borderRadius: radio.campo, padding: 14, gap: 10 },
  resumenTexto: { ...tipografia.cuerpoFuerte, color: colores.info },
  barra: { height: 8, borderRadius: 4, backgroundColor: colores.blanco, overflow: 'hidden' },
  barraRelleno: { height: 8, borderRadius: 4, backgroundColor: colores.azul },
  fila: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colores.blanco,
    borderRadius: radio.campo,
    borderWidth: 1,
    borderColor: colores.borde,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  presionada: { opacity: 0.85 },
  soloLectura: { opacity: 0.9 },
  textos: { flex: 1, gap: 2 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  estado: { ...tipografia.detalle },
  aviso: { ...tipografia.ayuda, color: colores.error },
});
