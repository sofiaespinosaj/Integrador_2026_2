import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { formatearCop } from '@/features/servicios/domain/precio';
import type { ServicioOperativoLavadero } from '../domain/lavadero';

interface Props {
  servicio: ServicioOperativoLavadero;
}

export function TarjetaServicioLavadero({ servicio }: Props) {
  const esFinalizado =
    servicio.estado === 'FINALIZADO' || servicio.estado === 'servicio_finalizado';
  const placa = servicio.placaVehiculo || servicio.vehiculo?.placa || 'SIN-PLACA';

  const textoFecha = servicio.fechaHora
    ? new Date(servicio.fechaHora).toLocaleString('es-CO', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Fecha no especificada';

  const textoEstado =
    servicio.estado === 'servicio_finalizado'
      ? 'Finalizado'
      : servicio.estado.replace(/_/g, ' ');

  return (
    <View style={styles.tarjeta}>
      <View style={styles.filaHeader}>
        <View style={styles.badgePlaca}>
          <MaterialCommunityIcons name="car" size={16} color={colores.azulProfundo} />
          <Text style={styles.textoPlaca}>{placa}</Text>
        </View>

        <View
          style={[
            styles.badgeEstado,
            esFinalizado ? styles.badgeEstadoFinalizado : styles.badgeEstadoEnProceso,
          ]}
        >
          {esFinalizado && (
            <MaterialCommunityIcons name="check-circle" size={13} color="#03543F" />
          )}
          <Text
            style={[
              styles.textoEstado,
              esFinalizado ? styles.textoEstadoFinalizado : styles.textoEstadoEnProceso,
            ]}
          >
            {textoEstado}
          </Text>
        </View>
      </View>

      <View style={styles.filaInfo}>
        <View style={styles.columnaInfo}>
          <Text style={styles.label}>Tipo de lavado</Text>
          <Text style={styles.valorPrincipal}>{servicio.tipoLavado?.nombre || 'General'}</Text>
        </View>
        <View style={styles.columnaInfoDerecha}>
          <Text style={styles.label}>{esFinalizado ? 'Cobrado' : 'Tarifa'}</Text>
          <Text style={styles.valorPrecio}>{formatearCop(servicio.precio)}</Text>
        </View>
      </View>

      <View style={styles.filaFecha}>
        <MaterialCommunityIcons
          name={esFinalizado ? 'calendar-check' : 'calendar-clock'}
          size={14}
          color={colores.textoSuave}
        />
        <Text style={styles.textoFecha}>{textoFecha}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 16,
    borderWidth: 1.5,
    borderColor: colores.borde,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
    marginBottom: 12,
  },
  filaHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  badgePlaca: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 6,
  },
  textoPlaca: {
    ...tipografia.cuerpoFuerte,
    fontFamily: 'monospace',
    fontSize: 14,
    color: colores.azulProfundo,
    letterSpacing: 0.5,
  },
  badgeEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  badgeEstadoEnProceso: {
    backgroundColor: '#E0F2FE',
  },
  badgeEstadoFinalizado: {
    backgroundColor: '#DEF7EC',
  },
  textoEstado: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  textoEstadoEnProceso: {
    color: '#0369A1',
  },
  textoEstadoFinalizado: {
    color: '#03543F',
  },
  filaInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
  },
  columnaInfo: {
    flex: 1,
    gap: 2,
  },
  columnaInfoDerecha: {
    alignItems: 'flex-end',
    gap: 2,
  },
  label: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 11,
    textTransform: 'uppercase',
  },
  valorPrincipal: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 14,
  },
  valorPrecio: {
    ...tipografia.cuerpoFuerte,
    color: colores.azulProfundo,
    fontSize: 15,
  },
  filaFecha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  textoFecha: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 12,
  },
});
