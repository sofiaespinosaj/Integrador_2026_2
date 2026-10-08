import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text, View } from 'react-native';
import { colores, tipografia } from '@/core/ui/tema';
import type { Cierre, Hito, LineaDeTiempo as Linea } from '../domain/tipos';

interface Props {
  linea: Linea;
}

const ALTO_FILA = 44;
const DURACION_MS = 200;

const MARCA = { completado: '✓', actual: '●', pendiente: '' } as const;
const SITUACION_TEXTO = { completado: 'completado', actual: 'en curso', pendiente: 'pendiente' } as const;

function etiquetaAccesible(nombre: string, situacion: string, hora: string | null) {
  return [nombre, situacion, hora ?? (situacion === 'pendiente' ? null : 'sin hora registrada')].filter(Boolean).join(', ');
}

// Marcador del hito: ✓ (completado), punto (actual) o círculo vacío (pendiente). El estado no se comunica solo con
// color: lleva marca y texto. Al cambiar de situación se anima brevemente, salvo que el sistema pida menos movimiento.
function Marcador({ situacion, reducirMovimiento }: { situacion: keyof typeof MARCA; reducirMovimiento: boolean }) {
  const [valor] = useState(() => new Animated.Value(1));
  const primera = useRef(true);

  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    if (reducirMovimiento) return;
    valor.setValue(0);
    Animated.timing(valor, { toValue: 1, duration: DURACION_MS, useNativeDriver: true }).start();
  }, [situacion, reducirMovimiento, valor]);

  const animado = { opacity: valor, transform: [{ scale: valor.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] };
  return (
    <Animated.View style={[styles.marcador, estiloMarcador[situacion], animado]}>
      <Text style={[styles.marca, situacion === 'completado' ? styles.marcaCompletada : styles.marcaActual]}>
        {MARCA[situacion]}
      </Text>
    </Animated.View>
  );
}

function Fila({ nombre, situacion, hora, ultima, reducirMovimiento }: {
  nombre: string;
  situacion: keyof typeof MARCA;
  hora: string | null;
  ultima: boolean;
  reducirMovimiento: boolean;
}) {
  const pendiente = situacion === 'pendiente';
  return (
    <View style={styles.fila} accessible accessibilityLabel={etiquetaAccesible(nombre, SITUACION_TEXTO[situacion], hora)}>
      <View style={styles.columnaMarca}>
        <Marcador situacion={situacion} reducirMovimiento={reducirMovimiento} />
        {!ultima ? <View style={[styles.conector, situacion === 'completado' && styles.conectorCompleto]} /> : null}
      </View>
      <View style={styles.textos}>
        <Text style={[styles.nombre, pendiente && styles.nombrePendiente, situacion === 'actual' && styles.nombreActual]}>
          {nombre}
        </Text>
        {pendiente ? null : <Text style={styles.hora}>{hora ?? 'Sin hora registrada'}</Text>}
      </View>
    </View>
  );
}

// Los 10 hitos del servicio y, si terminó, el cierre (cancelado o finalizado). Solo pinta lo que le da
// `construirLineaDeTiempo`: no calcula nada ni usa el reloj del teléfono.
export function LineaDeTiempo({ linea }: Props) {
  const [reducirMovimiento, setReducirMovimiento] = useState(false);

  useEffect(() => {
    let vivo = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => vivo && setReducirMovimiento(v));
    return () => {
      vivo = false;
    };
  }, []);

  const cierre: Cierre | null = linea.cierre;
  return (
    <View style={styles.contenedor} accessibilityRole="list">
      {linea.hitos.map((h: Hito, i) => (
        <Fila
          key={h.estado}
          nombre={h.nombre}
          situacion={h.situacion}
          hora={h.hora}
          ultima={i === linea.hitos.length - 1 && !cierre}
          reducirMovimiento={reducirMovimiento}
        />
      ))}
      {cierre ? (
        <Fila
          nombre={cierre.nombre}
          situacion={cierre.estado === 'servicio_finalizado' ? 'completado' : 'actual'}
          hora={cierre.hora}
          ultima
          reducirMovimiento={reducirMovimiento}
        />
      ) : null}
    </View>
  );
}

const TAMANO_MARCADOR = 24;

const estiloMarcador = StyleSheet.create({
  completado: { backgroundColor: colores.azul, borderColor: colores.azul },
  actual: { backgroundColor: colores.celeste, borderColor: colores.azulProfundo },
  pendiente: { backgroundColor: colores.blanco, borderColor: colores.borde },
});

const styles = StyleSheet.create({
  contenedor: { marginTop: 4 },
  // minHeight fijo: la fila no cambia de alto al pasar de pendiente a completado (sin saltos de diseño).
  fila: { flexDirection: 'row', minHeight: ALTO_FILA, gap: 12 },
  columnaMarca: { width: TAMANO_MARCADOR, alignItems: 'center' },
  marcador: {
    width: TAMANO_MARCADOR,
    height: TAMANO_MARCADOR,
    borderRadius: TAMANO_MARCADOR / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marca: { ...tipografia.ayuda, fontWeight: '800' },
  marcaCompletada: { color: colores.blanco },
  marcaActual: { color: colores.azulProfundo },
  conector: { flex: 1, width: 2, backgroundColor: colores.borde, marginVertical: 2 },
  conectorCompleto: { backgroundColor: colores.azul },
  textos: { flex: 1, paddingBottom: 10, justifyContent: 'center' },
  nombre: { ...tipografia.cuerpoFuerte, color: colores.texto },
  nombreActual: { color: colores.azulProfundo },
  nombrePendiente: { color: colores.textoSuave, fontWeight: '400' },
  hora: { ...tipografia.detalle, color: colores.textoSuave },
});
