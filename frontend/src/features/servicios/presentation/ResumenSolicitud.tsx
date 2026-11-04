import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, tipografia } from '@/core/ui/tema';

export interface FilaResumen {
  etiqueta: string;
  valor: string;
  // Si se pasa, muestra «Cambiar» para volver al paso donde se escribió ese dato.
  onEditar?: () => void;
}

interface Props {
  filas: FilaResumen[];
  // Texto destacado al final (por ejemplo, la nota de que la entrega es en la misma dirección).
  nota?: string;
}

function obtenerConfigFila(etiqueta: string): {
  icono: keyof typeof MaterialCommunityIcons.glyphMap;
  color: string;
  fondo: string;
  esEstado: boolean;
  esPrecio: boolean;
} {
  const norm = etiqueta.toLowerCase();
  if (norm.includes('estado')) {
    return { icono: 'check-decagram', color: '#059669', fondo: '#ECFDF5', esEstado: true, esPrecio: false };
  }
  if (norm.includes('tipo')) {
    return { icono: 'car-wash', color: colores.azul, fondo: '#EFF6FF', esEstado: false, esPrecio: false };
  }
  if (norm.includes('precio')) {
    return { icono: 'tag-text-outline', color: colores.azulProfundo, fondo: '#E0F2FE', esEstado: false, esPrecio: true };
  }
  if (norm.includes('vehículo') || norm.includes('vehiculo')) {
    return { icono: 'car-side', color: '#4F46E5', fondo: '#EEF2FF', esEstado: false, esPrecio: false };
  }
  if (norm.includes('dirección del lavadero') || norm.includes('direccion del lavadero')) {
    return { icono: 'map-marker-radius-outline', color: '#0284C7', fondo: '#E0F2FE', esEstado: false, esPrecio: false };
  }
  if (norm.includes('lavadero')) {
    return { icono: 'storefront-outline', color: '#0284C7', fondo: '#E0F2FE', esEstado: false, esPrecio: false };
  }
  if (norm.includes('recogida') || norm.includes('dirección') || norm.includes('direccion')) {
    return { icono: 'map-marker-outline', color: '#EA580C', fondo: '#FFF7ED', esEstado: false, esPrecio: false };
  }
  if (norm.includes('nota') || norm.includes('recomendaci')) {
    return { icono: 'clipboard-text-outline', color: '#7C3AED', fondo: '#F5F3FF', esEstado: false, esPrecio: false };
  }
  if (norm.includes('fecha') || norm.includes('hora')) {
    return { icono: 'calendar-clock', color: '#D97706', fondo: '#FEF3C7', esEstado: false, esPrecio: false };
  }
  return { icono: 'text-box-outline', color: '#64748B', fondo: '#F1F5F9', esEstado: false, esPrecio: false };
}

// Resumen de la solicitud con estética de ticket ejecutivo moderno.
export function ResumenSolicitud({ filas, nota }: Props) {
  return (
    <View style={styles.tarjeta}>
      {filas.map((fila, index) => {
        const config = obtenerConfigFila(fila.etiqueta);
        const esUltimo = index === filas.length - 1;

        return (
          <View key={fila.etiqueta}>
            <View style={styles.fila}>
              <View style={[styles.iconoContenedor, { backgroundColor: config.fondo }]}>
                <MaterialCommunityIcons name={config.icono} size={18} color={config.color} />
              </View>

              <View style={styles.contenidoCentral}>
                <Text style={styles.etiqueta}>{fila.etiqueta}</Text>
                {config.esEstado ? (
                  <View style={styles.badgeEstado}>
                    <MaterialCommunityIcons name="check-circle" size={13} color="#059669" />
                    <Text style={styles.textoBadgeEstado}>{fila.valor}</Text>
                  </View>
                ) : (
                  <Text style={[styles.valor, config.esPrecio && styles.valorPrecio]}>
                    {fila.valor}
                  </Text>
                )}
              </View>

              {fila.onEditar ? (
                <Pressable
                  onPress={fila.onEditar}
                  hitSlop={8}
                  style={({ pressed }) => [styles.botonEditar, pressed && styles.botonEditarPresionado]}
                  accessibilityRole="button"
                  accessibilityLabel={`Cambiar ${fila.etiqueta}`}
                >
                  <MaterialCommunityIcons name="pencil-outline" size={13} color={colores.azul} />
                  <Text style={styles.editarTexto}>Cambiar</Text>
                </Pressable>
              ) : null}
            </View>

            {!esUltimo ? <View style={styles.separador} /> : null}
          </View>
        );
      })}

      {nota ? (
        <View style={styles.cajaNota}>
          <MaterialCommunityIcons name="information-outline" size={16} color={colores.azul} />
          <Text style={styles.notaTexto}>{nota}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 2,
  },
  iconoContenedor: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contenidoCentral: {
    flex: 1,
    gap: 2,
  },
  etiqueta: {
    ...tipografia.etiqueta,
    fontSize: 11,
    color: colores.textoSuave,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  valor: {
    ...tipografia.cuerpo,
    fontSize: 14,
    fontWeight: '600',
    color: colores.texto,
    lineHeight: 19,
  },
  valorPrecio: {
    ...tipografia.seccion,
    fontSize: 18,
    fontWeight: '800',
    color: colores.azulProfundo,
  },
  badgeEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 2,
  },
  textoBadgeEstado: {
    color: '#059669',
    fontSize: 12,
    fontWeight: '700',
  },
  botonEditar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  botonEditarPresionado: {
    opacity: 0.7,
  },
  editarTexto: {
    ...tipografia.detalle,
    color: colores.azul,
    fontWeight: '700',
    fontSize: 12,
  },
  separador: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 10,
  },
  cajaNota: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  notaTexto: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 12,
    flex: 1,
    lineHeight: 16,
  },
});
