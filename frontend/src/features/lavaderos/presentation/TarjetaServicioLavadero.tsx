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

  const gananciaMonto =
    servicio.gananciaLavadero?.monto ?? Math.round(Number(servicio.precio || 0) * 0.4);
  const porcentajeGanancia = servicio.gananciaLavadero?.porcentaje ?? 40;
  const estadoPago = servicio.gananciaLavadero?.estadoPago ?? 'pendiente';
  const esPagado = estadoPago === 'liquidado';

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
          <Text style={styles.label}>{esFinalizado ? 'Cobrado cliente' : 'Tarifa total'}</Text>
          <Text style={styles.valorPrecio}>{formatearCop(servicio.precio)}</Text>
        </View>
      </View>

      {/* Caja de Ganancia del Lavadero Aliado */}
      <View style={styles.cajaGanancia}>
        <View style={styles.filaGananciaTexto}>
          <View style={styles.iconoGanancia}>
            <MaterialCommunityIcons name="wallet-outline" size={16} color="#047857" />
          </View>
          <View>
            <Text style={styles.labelGanancia}>Tu ganancia ({porcentajeGanancia}%)</Text>
            <Text style={styles.valorGanancia}>{formatearCop(gananciaMonto)}</Text>
          </View>
        </View>
        <View
          style={[
            styles.badgePago,
            esPagado ? styles.badgePagoRealizado : styles.badgePagoPendiente,
          ]}
        >
          <Text
            style={[
              styles.textoBadgePago,
              esPagado ? styles.textoBadgePagoRealizado : styles.textoBadgePagoPendiente,
            ]}
          >
            {esPagado ? 'Pagado' : 'Sin retirar'}
          </Text>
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
  cajaGanancia: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  filaGananciaTexto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconoGanancia: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelGanancia: {
    fontSize: 11,
    color: '#15803D',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  valorGanancia: {
    ...tipografia.cuerpoFuerte,
    fontSize: 15,
    color: '#047857',
  },
  badgePago: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgePagoPendiente: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  badgePagoRealizado: {
    backgroundColor: '#DBEAFE',
    borderWidth: 1,
    borderColor: '#93C5FD',
  },
  textoBadgePago: {
    fontSize: 11,
    fontWeight: '700',
  },
  textoBadgePagoPendiente: {
    color: '#15803D',
  },
  textoBadgePagoRealizado: {
    color: '#1D4ED8',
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
