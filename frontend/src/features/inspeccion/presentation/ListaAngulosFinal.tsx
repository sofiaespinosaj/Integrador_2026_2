import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { etiquetaAvance, textoAdvertencias, textoIntento, tituloAngulo } from '../domain/inspeccion';
import { conteoExigidos, resumenFinal, textoContadorExcepciones, textoMotivo } from '../domain/inspeccionFinal';
import type { EstadoAvance } from '../domain/tipos';
import type { AnguloVistaFinal, VistaInspeccionFinal } from '../domain/tiposFinal';

// HU18 · T31 — Lista de ángulos de la inspección FINAL: foto pendiente, foto confirmada, ángulo justificado con una excepción o ángulo que
// no se exige. Es la lista de la inicial (ListaAngulos) con lo propio de la final; aquella no se toca.
//  · soloLectura: la inspección está cerrada o el servicio ya no está en camino de regreso: nada abre la cámara.
//  · bloqueado: sin conexión; no se retiran excepciones hasta que vuelva internet (no hay cola local).
interface Props {
  vista: VistaInspeccionFinal;
  soloLectura: boolean;
  bloqueado: boolean;
  onElegir: (angulo: AnguloVistaFinal) => void;
  onRepetir: (angulo: AnguloVistaFinal) => void;
  onRetirarExcepcion: (angulo: AnguloVistaFinal) => void;
}

type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];
const ICONOS: Record<EstadoAvance, Icono> = {
  pendiente: 'camera-outline',
  tomada: 'image-search-outline',
  confirmada: 'check-circle',
  con_advertencia: 'alert-circle',
};

const estaHecha = (a: AnguloVistaFinal) => a.estado === 'confirmada' || a.estado === 'con_advertencia';

export function ListaAngulosFinal({ vista, soloLectura, bloqueado, onElegir, onRepetir, onRetirarExcepcion }: Props) {
  const { total, cubiertos } = conteoExigidos(vista);
  const avance = total > 0 ? cubiertos / total : 0;

  return (
    <View style={styles.contenedor}>
      <View style={styles.resumen} accessibilityRole="summary">
        <Text style={styles.resumenTexto}>{resumenFinal(vista)}</Text>
        <Text style={styles.contador}>{textoContadorExcepciones(vista)}</Text>
        <View style={styles.barra}>
          <View style={[styles.barraRelleno, { width: `${Math.round(avance * 100)}%` }]} />
        </View>
      </View>

      {vista.angulos.map((angulo) => {
        const titulo = tituloAngulo(angulo);

        // Ángulo que no se exige (opcional y sin foto inicial): solo informa.
        if (angulo.exigido !== true && !estaHecha(angulo)) {
          return (
            <View key={angulo.id} style={[styles.fila, styles.filaNoExigida]} accessible accessibilityLabel={`${titulo}. No se exige`}>
              <MaterialCommunityIcons name="minus-circle-outline" size={28} color={colores.textoSuave} />
              <View style={styles.textos}>
                <Text style={styles.titulo}>{titulo}</Text>
                <Text style={styles.estado}>No se exige en esta inspección</Text>
              </View>
            </View>
          );
        }

        const avisos = textoAdvertencias(angulo.problemas);
        const intento = textoIntento(angulo.intento);

        if (estaHecha(angulo)) {
          const etiqueta = etiquetaAvance(angulo.estado);
          return (
            <View key={angulo.id} style={[styles.fila, styles.filaHecha]} accessible accessibilityLabel={`${titulo}. ${etiqueta}`}>
              <MaterialCommunityIcons name={ICONOS[angulo.estado] ?? ICONOS.pendiente} size={28} color={colores.blanco} />
              <View style={styles.textos}>
                <Text style={[styles.titulo, styles.tituloHecha]}>{titulo}</Text>
                <Text style={[styles.estado, styles.estadoHecha]}>
                  {etiqueta}
                  {intento ? ` · ${intento}` : ''}
                </Text>
                {avisos.map((aviso) => (
                  <Text key={aviso} style={[styles.aviso, styles.estadoHecha]}>
                    {aviso}
                  </Text>
                ))}
              </View>
              {!soloLectura && (
                <Pressable
                  onPress={() => onRepetir(angulo)}
                  accessibilityRole="button"
                  accessibilityLabel={`Repetir la foto de ${titulo}`}
                  style={({ pressed }) => [styles.accion, pressed && styles.presionada]}
                >
                  <MaterialCommunityIcons name="camera-retake-outline" size={20} color={colores.azul} />
                  <Text style={styles.accionTexto}>Repetir</Text>
                </Pressable>
              )}
            </View>
          );
        }

        // Ángulo justificado con una excepción: se ve el motivo del servidor; retirarla es deliberado y exige conexión.
        if (angulo.excepcion) {
          const motivo = textoMotivo(vista.motivos, angulo.excepcion.motivo);
          const puedeRetirar = !soloLectura && !bloqueado;
          return (
            <View key={angulo.id} style={[styles.fila, styles.filaExcepcion]} accessible accessibilityLabel={`${titulo}. Con excepción: ${motivo}`}>
              <MaterialCommunityIcons name="file-alert-outline" size={28} color={colores.info} />
              <View style={styles.textos}>
                <Text style={styles.titulo}>{titulo}</Text>
                <Text style={styles.estadoExcepcion}>Con excepción</Text>
                <Text style={styles.estado}>{motivo}</Text>
              </View>
              {!soloLectura && (
                <Pressable
                  onPress={() => onRetirarExcepcion(angulo)}
                  disabled={!puedeRetirar}
                  accessibilityRole="button"
                  accessibilityLabel={`Retirar excepción de ${titulo}`}
                  accessibilityState={{ disabled: !puedeRetirar }}
                  style={({ pressed }) => [styles.accion, pressed && styles.presionada, !puedeRetirar && styles.inactiva]}
                >
                  <Text style={styles.accionTexto}>Retirar excepción</Text>
                </Pressable>
              )}
            </View>
          );
        }

        const etiqueta = etiquetaAvance(angulo.estado);
        return (
          <Pressable
            key={angulo.id}
            onPress={() => onElegir(angulo)}
            disabled={soloLectura}
            accessibilityRole="button"
            accessibilityLabel={`${titulo}. ${etiqueta}. Obligatoria`}
            accessibilityState={{ disabled: soloLectura }}
            style={({ pressed }) => [styles.fila, pressed && styles.presionada, soloLectura && styles.inactiva]}
          >
            <MaterialCommunityIcons name={ICONOS[angulo.estado] ?? ICONOS.pendiente} size={28} color={colores.textoSuave} />
            <View style={styles.textos}>
              <Text style={styles.titulo}>{titulo}</Text>
              <Text style={[styles.estado, { color: colores.textoSuave }]}>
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
  resumen: { backgroundColor: colores.espuma, borderRadius: radio.campo, padding: 14, gap: 8 },
  resumenTexto: { ...tipografia.cuerpoFuerte, color: colores.info },
  contador: { ...tipografia.detalle, color: colores.textoSuave },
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
  filaExcepcion: { backgroundColor: colores.infoFondo, borderColor: colores.info },
  filaNoExigida: { backgroundColor: colores.espuma },
  presionada: { opacity: 0.85 },
  inactiva: { opacity: 0.5 },
  textos: { flex: 1, gap: 2 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  tituloHecha: { color: colores.blanco },
  estado: { ...tipografia.detalle, color: colores.textoSuave },
  estadoHecha: { color: colores.espuma },
  estadoExcepcion: { ...tipografia.etiqueta, color: colores.info },
  aviso: { ...tipografia.ayuda, color: colores.error },
  accion: {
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
  accionTexto: { ...tipografia.etiqueta, color: colores.azul },
});
