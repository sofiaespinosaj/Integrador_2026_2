import { StyleSheet, Text } from 'react-native';
import { colores, tipografia } from '@/core/ui/tema';
import { textoActualizado } from '../domain/lineaDeTiempo';
import type { Conexion } from '../domain/tipos';

interface Props {
  // Hora del servidor de la última lectura aplicada.
  generadoAt: string | null;
  // Estado real del canal en vivo. Sin él, solo se muestra la hora.
  conexion?: Conexion;
}

// «Actualizado a las 3:45 p. m.» con la hora del servidor (nunca la del teléfono). El aviso de falta de conexión en vivo
// solo aparece cuando la conexión es `respaldo`, que es un estado sabido, no supuesto.
export function IndicadorConexion({ generadoAt, conexion }: Props) {
  const actualizado = textoActualizado(generadoAt);
  const respaldo = conexion === 'respaldo';
  // Solo en desarrollo: deja ver el estado real del canal para diagnosticar (no sale en la app publicada).
  const diagnostico = __DEV__ && conexion ? `[dev] canal: ${conexion}` : null;
  if (!actualizado && !respaldo && !diagnostico) return null;
  return (
    <Text style={styles.texto} accessibilityLiveRegion="polite">
      {[actualizado, respaldo ? 'Sin conexión en vivo; actualizando cada 15 s' : null, diagnostico]
        .filter(Boolean)
        .join(' · ')}
    </Text>
  );
}

const styles = StyleSheet.create({
  texto: { ...tipografia.ayuda, color: colores.textoSuave, marginTop: 8 },
});
