import React, { useState } from 'react';
import { StyleSheet, Text, View, Pressable, Modal, FlatList } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { ItemLiquidacionConductor } from '../infrastructure/transicion-conductor.api';

export interface ItemLiquidacionVisual {
  id: string;
  servicioId: string;
  montoTotal: number;
  porcentaje?: number;
  montoNeto?: number;
  estadoPago?: 'pendiente' | 'liquidado' | string;
  createdAt: string;
  liquidadoAt?: string | null;
  porcentajeConductor?: number;
  montoNetoConductor?: number;
  estadoPagoConductor?: 'pendiente' | 'liquidado';
  porcentajeLavadero?: number;
  montoNetoLavadero?: number;
  estadoPagoLavadero?: 'pendiente' | 'liquidado';
}

interface TarjetasMetricasProps {
  saldoPendiente?: number;
  saldoLiquidado?: number;
  totalGanado?: number;
  serviciosCompletados?: number;
  liquidaciones?: (ItemLiquidacionConductor | ItemLiquidacionVisual)[];
  tituloModal?: string;
  subtituloModal?: string;
}

function formatearCOP(valor: number): string {
  try {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(valor);
  } catch {
    return `$${valor.toLocaleString()} COP`;
  }
}

function formatearFecha(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('es-CO', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function TarjetasMetricas({
  saldoPendiente = 0,
  saldoLiquidado = 0,
  totalGanado = 0,
  serviciosCompletados = 0,
  liquidaciones = [],
  tituloModal = 'Tus Ganancias',
  subtituloModal = 'Acreditación automática por servicios',
}: TarjetasMetricasProps) {
  const [modalVisible, setModalVisible] = useState(false);

  return (
    <View style={styles.contenedorGeneral}>
      {/* Fila de Tarjetas Resumen */}
      <View style={styles.filaTarjetas}>
        {/* Tarjeta 1: Saldo Acumulado Sin Retirar (Pendiente Nómina) */}
        <Pressable
          style={[styles.tarjeta, styles.tarjetaClickable]}
          onPress={() => setModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Ver detalle de saldo acumulado sin retirar"
        >
          <View style={styles.filaCabecera}>
            <View style={styles.badgeEstadoPendiente}>
              <Text style={styles.textoBadgePendiente}>Sin retirar</Text>
            </View>
            <View style={[styles.iconoBadge, { backgroundColor: '#ECFDF5' }]}>
              <MaterialCommunityIcons name="wallet-outline" size={17} color="#059669" />
            </View>
          </View>
          <View style={styles.cuerpoMetrica}>
            <Text style={[styles.valorPrincipal, { color: '#047857' }]} numberOfLines={1}>
              {formatearCOP(saldoPendiente)}
            </Text>
            <Text style={styles.subtituloMetrica}>Saldo acumulado</Text>
          </View>
        </Pressable>

        {/* Tarjeta 2: Ya Pagado / Transferido por Nómina */}
        <Pressable
          style={[styles.tarjeta, styles.tarjetaClickable]}
          onPress={() => setModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Ver detalle de saldos pagados"
        >
          <View style={styles.filaCabecera}>
            <View style={styles.badgeEstadoPagado}>
              <Text style={styles.textoBadgePagado}>Pagado</Text>
            </View>
            <View style={[styles.iconoBadge, { backgroundColor: '#EFF6FF' }]}>
              <MaterialCommunityIcons name="cash-check" size={17} color={colores.azul} />
            </View>
          </View>
          <View style={styles.cuerpoMetrica}>
            <Text style={[styles.valorPrincipal, { color: colores.azulProfundo }]} numberOfLines={1}>
              {formatearCOP(saldoLiquidado)}
            </Text>
            <Text style={styles.subtituloMetrica}>Transferido a cuenta</Text>
          </View>
        </Pressable>

        {/* Tarjeta 3: Servicios Completados */}
        <View style={styles.tarjetaPequena}>
          <View style={styles.filaCabecera}>
            <Text style={styles.etiqueta}>Servicios</Text>
            <View style={styles.iconoBadge}>
              <MaterialCommunityIcons name="car-wash" size={16} color={colores.azul} />
            </View>
          </View>
          <View style={styles.cuerpoMetrica}>
            <Text style={styles.valorPrincipal}>{serviciosCompletados}</Text>
            <Text style={styles.subtituloMetrica}>Finalizados</Text>
          </View>
        </View>
      </View>

      {/* Botón sutil para ver desglose completo */}
      <Pressable
        style={styles.botonDesglose}
        onPress={() => setModalVisible(true)}
        accessibilityRole="button"
        accessibilityLabel="Consultar detalle de ingresos y liquidaciones"
      >
        <MaterialCommunityIcons name="format-list-bulleted" size={16} color={colores.azul} />
        <Text style={styles.textoBotonDesglose}>Ver desglose detallado de ganancias</Text>
        <MaterialCommunityIcons name="chevron-right" size={16} color={colores.azul} />
      </Pressable>

      {/* Modal Desglose de Ganancias y Liquidaciones */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.overlayModal}>
          <View style={styles.contenidoModal}>
            {/* Cabecera del Modal */}
            <View style={styles.cabeceraModal}>
              <View>
                <Text style={styles.tituloModal}>{tituloModal}</Text>
                <Text style={styles.subtituloModal}>{subtituloModal}</Text>
              </View>
              <Pressable
                onPress={() => setModalVisible(false)}
                style={styles.botonCerrar}
                accessibilityRole="button"
                accessibilityLabel="Cerrar modal"
              >
                <MaterialCommunityIcons name="close" size={22} color={colores.textoSuave} />
              </Pressable>
            </View>

            {/* Resumen Total */}
            <View style={styles.cajaResumenModal}>
              <View style={styles.filaResumenItem}>
                <Text style={styles.etiquetaResumen}>Saldo acumulado sin retirar:</Text>
                <Text style={styles.valorResumenPendiente}>{formatearCOP(saldoPendiente)}</Text>
              </View>
              <Text style={styles.ayudaResumen}>
                Disponible para el próximo ciclo de corte y dispersión de nómina quincenal.
              </Text>
              <View style={styles.separadorModal} />
              <View style={styles.filaResumenItem}>
                <Text style={styles.etiquetaResumen}>Total pagado a la fecha:</Text>
                <Text style={styles.valorResumenPagado}>{formatearCOP(saldoLiquidado)}</Text>
              </View>
              <View style={styles.filaResumenItem}>
                <Text style={styles.etiquetaResumen}>Ganancia histórica total:</Text>
                <Text style={styles.valorResumenTotal}>{formatearCOP(totalGanado)}</Text>
              </View>
            </View>

            {/* Lista de Liquidaciones */}
            <Text style={styles.tituloSeccionHistorial}>Historial de Servicios Liquidados</Text>

            {liquidaciones.length === 0 ? (
              <View style={styles.cajaVacia}>
                <MaterialCommunityIcons name="cash-remove" size={40} color={colores.textoSuave} />
                <Text style={styles.textoVacio}>Aún no tienes servicios liquidados registrados.</Text>
              </View>
            ) : (
              <FlatList
                data={liquidaciones}
                keyExtractor={(item) => item.id}
                showsVerticalScrollIndicator={false}
                renderItem={({ item }) => {
                  const itemVis = item as ItemLiquidacionVisual;
                  const estadoPago =
                    itemVis.estadoPagoLavadero ??
                    itemVis.estadoPagoConductor ??
                    itemVis.estadoPago ??
                    'pendiente';
                  const montoNeto =
                    itemVis.montoNetoLavadero ??
                    itemVis.montoNetoConductor ??
                    itemVis.montoNeto ??
                    0;
                  const porcentaje =
                    itemVis.porcentajeLavadero ??
                    itemVis.porcentajeConductor ??
                    itemVis.porcentaje ??
                    0;
                  const esPagado = estadoPago === 'liquidado';

                  return (
                    <View style={styles.itemLiquidacion}>
                      <View style={styles.itemCabecera}>
                        <Text style={styles.itemServicioId}>
                          Servicio #{item.servicioId.slice(0, 8)}
                        </Text>
                        <View
                          style={
                            esPagado
                              ? styles.badgeItemPagado
                              : styles.badgeItemPendiente
                          }
                        >
                          <Text
                            style={
                              esPagado
                                ? styles.textoBadgeItemPagado
                                : styles.textoBadgeItemPendiente
                            }
                          >
                            {esPagado ? 'Pagado' : 'Sin retirar'}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.itemDetalle}>
                        <Text style={styles.itemFecha}>{formatearFecha(item.createdAt)}</Text>
                        <View style={styles.itemMontos}>
                          <Text style={styles.itemTotalServicio}>
                            Total servicio: {formatearCOP(item.montoTotal)}
                          </Text>
                          <Text style={styles.itemGananciaConductor}>
                            + {formatearCOP(montoNeto)} ({porcentaje}%)
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                }}
                contentContainerStyle={{ paddingBottom: 16 }}
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedorGeneral: {
    gap: 8,
  },
  filaTarjetas: {
    flexDirection: 'row',
    gap: 8,
  },
  tarjeta: {
    flex: 1.1,
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 12,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colores.borde,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
    minHeight: 96,
  },
  tarjetaPequena: {
    flex: 0.9,
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 12,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colores.borde,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
    minHeight: 96,
  },
  tarjetaClickable: {
    borderColor: '#E2E8F0',
  },
  filaCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  etiqueta: {
    ...tipografia.etiqueta,
    color: colores.textoSuave,
    fontSize: 11,
  },
  badgeEstadoPendiente: {
    backgroundColor: '#DEF7EC',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  textoBadgePendiente: {
    fontSize: 10,
    fontWeight: '700',
    color: '#03543F',
  },
  badgeEstadoPagado: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  textoBadgePagado: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1E40AF',
  },
  iconoBadge: {
    width: 28,
    height: 28,
    borderRadius: radio.campo,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cuerpoMetrica: {
    marginTop: 6,
    gap: 1,
  },
  valorPrincipal: {
    fontSize: 14,
    color: colores.azulProfundo,
    fontWeight: '800',
  },
  subtituloMetrica: {
    fontSize: 11,
    color: colores.textoSuave,
  },
  botonDesglose: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: colores.espuma,
    borderRadius: radio.campo,
  },
  textoBotonDesglose: {
    fontSize: 12,
    fontWeight: '600',
    color: colores.azul,
  },
  overlayModal: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  contenidoModal: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 32,
    maxHeight: '85%',
  },
  cabeceraModal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  tituloModal: {
    ...tipografia.seccion,
    color: colores.azulProfundo,
    fontWeight: '800',
  },
  subtituloModal: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
  },
  botonCerrar: {
    padding: 6,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  cajaResumenModal: {
    backgroundColor: '#F8FAFC',
    borderRadius: radio.tarjeta,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
    gap: 6,
  },
  filaResumenItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  etiquetaResumen: {
    fontSize: 13,
    color: colores.textoSuave,
    fontWeight: '500',
  },
  valorResumenPendiente: {
    fontSize: 16,
    fontWeight: '800',
    color: '#047857',
  },
  valorResumenPagado: {
    fontSize: 15,
    fontWeight: '700',
    color: colores.azulProfundo,
  },
  valorResumenTotal: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  ayudaResumen: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 15,
  },
  separadorModal: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 4,
  },
  tituloSeccionHistorial: {
    ...tipografia.cuerpoFuerte,
    color: colores.azulProfundo,
    fontWeight: '700',
    marginBottom: 12,
  },
  cajaVacia: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  textoVacio: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    textAlign: 'center',
  },
  itemLiquidacion: {
    backgroundColor: colores.blanco,
    borderRadius: radio.campo,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
    gap: 6,
  },
  itemCabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemServicioId: {
    fontSize: 13,
    fontWeight: '700',
    color: colores.azulProfundo,
  },
  badgeItemPendiente: {
    backgroundColor: '#DEF7EC',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  textoBadgeItemPendiente: {
    fontSize: 11,
    fontWeight: '700',
    color: '#03543F',
  },
  badgeItemPagado: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  textoBadgeItemPagado: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1E40AF',
  },
  itemDetalle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  itemFecha: {
    fontSize: 12,
    color: colores.textoSuave,
  },
  itemMontos: {
    alignItems: 'flex-end',
  },
  itemTotalServicio: {
    fontSize: 11,
    color: colores.textoSuave,
  },
  itemGananciaConductor: {
    fontSize: 14,
    fontWeight: '800',
    color: '#047857',
  },
});
