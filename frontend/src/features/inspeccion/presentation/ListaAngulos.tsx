import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { conteoObligatorios, etiquetaAvance, resumenDeAvance, textoAdvertencias, textoIntento, tituloAngulo } from '../domain/inspeccion';
import type { AnguloVista, EstadoAvance, VistaInspeccion } from '../domain/tipos';

// HU13 · T45 — Lista de ángulos con su avance (RF-43): pendiente / por confirmar / confirmada / confirmada con avisos.
//  · pendiente y por confirmar: fila activa (abre la cámara o la revisión);
//  · confirmada o con avisos: fila «HECHA» (azul, con su marca) para que el conductor vea de un vistazo que esa foto ya se aprobó;
//    no se abre por error: repetirla es una acción deliberada con su propio botón «Repetir» (RF-24).
// Los obligatorios van marcados y los opcionales se rotulan «(opcional)». Objetivos táctiles de al menos 44 dp.
interface Props {
  vista: VistaInspeccion;
  // true = solo consulta (inspección cerrada o servicio fuera de inspección inicial): nada abre la cámara.
  soloLectura: boolean;
  onElegir: (angulo: AnguloVista) => void;
  // Repetir una foto ya confirmada (se reemplaza; la anterior queda en el historial).
  onRepetir: (angulo: AnguloVista) => void;
}

type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];
const ICONOS: Record<EstadoAvance, Icono> = {
  pendiente: 'camera-outline',
  tomada: 'image-search-outline',
  confirmada: 'check-circle',
  con_advertencia: 'alert-circle',
};

const estaHecha = (a: AnguloVista) => a.estado === 'confirmada' || a.estado === 'con_advertencia';

export function ListaAngulos({ vista, soloLectura, onElegir, onRepetir }: Props) {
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
        const hecha = estaHecha(angulo);
        const color = hecha ? colores.blanco : colores.textoSuave;
        const titulo = tituloAngulo(angulo);
        const etiqueta = etiquetaAvance(angulo.estado);

        const contenido = (
          <>
            <MaterialCommunityIcons name={ICONOS[angulo.estado] ?? ICONOS.pendiente} size={28} color={color} />
            <View style={styles.textos}>
              <Text style={[styles.titulo, hecha && styles.tituloHecha]}>{titulo}</Text>
              <Text style={[styles.estado, hecha ? styles.estadoHecha : { color }]}>
                {etiqueta}
                {intento ? ` · ${intento}` : ''}
              </Text>
              {avisos.map((aviso) => (
                <Text key={aviso} style={[styles.aviso, hecha && styles.avisoHecha]}>
                  {aviso}
                </Text>
              ))}
            </View>
          </>
        );

        // Foto ya confirmada: fila azul (aprobada) y NO tocable; «Repetir» es un botón aparte.
        if (hecha) {
          return (
            <View key={angulo.id} style={[styles.fila, styles.filaHecha]} accessible accessibilityLabel={`${titulo}. ${etiqueta}`}>
              {contenido}
              {!soloLectura && (
                <Pressable
                  onPress={() => onRepetir(angulo)}
                  accessibilityRole="button"
                  accessibilityLabel={`Repetir la foto de ${titulo}`}
                  style={({ pressed }) => [styles.repetir, pressed && styles.presionada]}
                >
                  <MaterialCommunityIcons name="camera-retake-outline" size={20} color={colores.azul} />
                  <Text style={styles.repetirTexto}>Repetir</Text>
                </Pressable>
              )}
            </View>
          );
        }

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
            {contenido}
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
  filaHecha: { backgroundColor: colores.azul, borderColor: colores.azul },
  presionada: { opacity: 0.85 },
  soloLectura: { opacity: 0.9 },
  textos: { flex: 1, gap: 2 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  tituloHecha: { color: colores.blanco },
  estadoHecha: { color: colores.espuma },
  avisoHecha: { color: colores.espuma },
  estado: { ...tipografia.detalle },
  aviso: { ...tipografia.ayuda, color: colores.error },
  repetir: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  repetirTexto: { ...tipografia.etiqueta, color: colores.azul },
});
