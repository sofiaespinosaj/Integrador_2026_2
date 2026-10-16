import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { ServicioActivoConductorDetalle } from '@/features/didit/infrastructure/didit-licencia-api';

const COMISION_CONDUCTOR = 0.15;

interface TarjetaServicioConductorCompactaProps {
  servicio: ServicioActivoConductorDetalle;
  onPress: () => void;
}

export function TarjetaServicioConductorCompacta({
  servicio,
  onPress,
}: TarjetaServicioConductorCompactaProps) {
  const vehiculo = Array.isArray(servicio.vehiculos) ? servicio.vehiculos[0] : servicio.vehiculos;
  const cliente = Array.isArray(servicio.clientes) ? servicio.clientes[0] : servicio.clientes;
  const tipoLavado = Array.isArray(servicio.tipos_lavado) ? servicio.tipos_lavado[0] : servicio.tipos_lavado;

  const clienteNombre = cliente ? `${cliente.nombre ?? ''} ${cliente.apellido ?? ''}`.trim() : 'Cliente';
  const precioTotal = servicio.precio ? Number(servicio.precio) : 50000;
  const gananciaMonto = Math.round(precioTotal * COMISION_CONDUCTOR);

  const gananciaFormateada = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(gananciaMonto);

  const estadoTexto = servicio.estado ? servicio.estado.replace(/_/g, ' ') : 'Asignado';
  const esFinalizado = servicio.estado === 'servicio_finalizado' || servicio.estado === 'vehiculo_entregado';
  const esCancelado = servicio.estado === 'cancelado';

  const estadoConfig = esFinalizado
    ? { color: '#059669', fondo: '#D1FAE5', icono: 'check-circle-outline' as const, acento: '#059669', texto: 'Finalizado' }
    : esCancelado
      ? { color: '#DC2626', fondo: '#FEE2E2', icono: 'close-circle-outline' as const, acento: '#DC2626', texto: 'Cancelado' }
      : { color: '#0284C7', fondo: '#E0F2FE', icono: 'car-connected' as const, acento: '#0284C7', texto: estadoTexto };

  return (
    <TouchableOpacity style={styles.tarjeta} activeOpacity={0.88} onPress={onPress}>
      <View style={[styles.barraAcento, { backgroundColor: estadoConfig.acento }]} />

      <View style={styles.contenido}>
        {/* Cabecera compacta: Estado y Ganancia */}
        <View style={styles.filaCabecera}>
          <View style={[styles.badgeEstado, { backgroundColor: estadoConfig.fondo }]}>
            <MaterialCommunityIcons name={estadoConfig.icono} size={14} color={estadoConfig.color} />
            <Text style={[styles.textoBadgeEstado, { color: estadoConfig.color }]} numberOfLines={1}>
              {estadoConfig.texto.toUpperCase()}
            </Text>
          </View>

          <View style={styles.badgeGanancia}>
            <Text style={styles.textoGanancia}>{gananciaFormateada}</Text>
          </View>
        </View>

        {/* Fila Vehículo y Cliente */}
        <View style={styles.filaVehiculo}>
          <View style={styles.placaBadge}>
            <Text style={styles.placaTexto}>{vehiculo?.placa || 'COLOMBIA'}</Text>
          </View>

          <View style={styles.infoVehiculo}>
            <Text style={styles.modeloTexto} numberOfLines={1}>
              {vehiculo?.marca} {vehiculo?.linea}
            </Text>
            <Text style={styles.clienteTexto} numberOfLines={1}>
              Cliente: {clienteNombre} • {tipoLavado?.nombre || 'Lavado'}
            </Text>
          </View>
        </View>

        {/* Dirección de recogida */}
        <View style={styles.filaDireccion}>
          <MaterialCommunityIcons name="map-marker-outline" size={16} color="#64748B" />
          <Text style={styles.direccionTexto} numberOfLines={1}>
            {servicio.direccion_recogida}
          </Text>
        </View>

        {/* Pie con llamada a la acción */}
        <View style={styles.pie}>
          <Text style={styles.textoAccion}>Ver detalle del servicio</Text>
          <MaterialCommunityIcons name="chevron-right" size={18} color="#0284C7" />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: radio.boton,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    marginBottom: 14,
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  barraAcento: {
    height: 4,
    backgroundColor: '#0284C7',
  },
  contenido: {
    padding: 14,
  },
  filaCabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  badgeEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  textoBadgeEstado: {
    ...tipografia.etiqueta,
    fontSize: 11,
    color: '#0284C7',
    fontWeight: '700',
  },
  badgeGanancia: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  textoGanancia: {
    ...tipografia.etiqueta,
    fontSize: 13,
    color: '#059669',
    fontWeight: '800',
  },
  filaVehiculo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  placaBadge: {
    backgroundColor: '#FDE047',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#0F172A',
  },
  placaTexto: {
    fontWeight: '900',
    fontSize: 13,
    color: '#0F172A',
    letterSpacing: 0.5,
  },
  infoVehiculo: {
    flex: 1,
  },
  modeloTexto: {
    ...tipografia.cuerpoFuerte,
    fontSize: 14,
    color: '#0F172A',
  },
  clienteTexto: {
    ...tipografia.etiqueta,
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  filaDireccion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 10,
  },
  direccionTexto: {
    ...tipografia.etiqueta,
    fontSize: 12,
    color: '#64748B',
    flex: 1,
  },
  pie: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  textoAccion: {
    ...tipografia.etiqueta,
    fontSize: 13,
    color: '#0284C7',
    fontWeight: '700',
  },
});
