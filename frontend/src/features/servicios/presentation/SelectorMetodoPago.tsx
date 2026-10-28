import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { BancoPSE, SubMetodoVirtual } from '../domain/pagos';

interface Props {
  subMetodo: SubMetodoVirtual;
  onCambioSubMetodo: (metodo: SubMetodoVirtual) => void;
  bancos: BancoPSE[];
  bancoSeleccionado: string;
  onCambioBanco: (codigo: string) => void;
  cargandoBancos?: boolean;
  onReintentarBancos?: () => void;
}

export function SelectorMetodoPago({
  subMetodo,
  onCambioSubMetodo,
  bancos,
  bancoSeleccionado,
  onCambioBanco,
  cargandoBancos,
  onReintentarBancos,
}: Props) {
  const [modalBancosVisible, setModalBancosVisible] = useState(false);
  const [busquedaBanco, setBusquedaBanco] = useState('');

  const bancoActual = bancos.find((b) => b.bankCode === bancoSeleccionado);

  const bancosFiltrados = bancos.filter((b) =>
    b.bankName.toLowerCase().includes(busquedaBanco.toLowerCase()),
  );

  return (
    <View style={styles.contenedor}>
      <Text style={styles.tituloSeccion}>Método de pago</Text>

      {/* Opción 1: Pago Virtual (Habilitado) */}
      <View style={[styles.tarjetaOpcion, styles.tarjetaSeleccionada]}>
        <View style={styles.encabezadoOpcion}>
          <View style={styles.filaIzquierda}>
            <View style={styles.radioExterno}>
              <View style={styles.radioInterno} />
            </View>
            <View style={styles.textosOpcion}>
              <View style={styles.filaTitulo}>
                <Text style={styles.tituloOpcion}>Pago Virtual / Pasarela Digital</Text>
                <View style={styles.chipRecomendado}>
                  <Text style={styles.textoChipRecomendado}>Recomendado</Text>
                </View>
              </View>
              <Text style={styles.subtituloOpcion}>
                Paga de forma rápida y segura con tu cuenta digital
              </Text>
            </View>
          </View>
        </View>

        {/* Sub-selector de métodos disponibles: PSE y Bre-B */}
        <View style={styles.contenedorSubMetodos}>
          <Pressable
            onPress={() => onCambioSubMetodo('pse')}
            style={({ pressed }) => [
              styles.botonSubMetodo,
              subMetodo === 'pse' && styles.botonSubMetodoActivo,
              pressed && styles.presionado,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: subMetodo === 'pse' }}
            accessibilityLabel="Pagar con PSE"
          >
            <MaterialCommunityIcons
              name="bank-outline"
              size={20}
              color={subMetodo === 'pse' ? colores.azul : colores.textoSuave}
            />
            <Text
              style={[
                styles.textoSubMetodo,
                subMetodo === 'pse' && styles.textoSubMetodoActivo,
              ]}
            >
              PSE
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onCambioSubMetodo('breb')}
            style={({ pressed }) => [
              styles.botonSubMetodo,
              subMetodo === 'breb' && styles.botonSubMetodoActivo,
              pressed && styles.presionado,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: subMetodo === 'breb' }}
            accessibilityLabel="Pagar con Bre-B"
          >
            <MaterialCommunityIcons
              name="qrcode-scan"
              size={20}
              color={subMetodo === 'breb' ? colores.azul : colores.textoSuave}
            />
            <Text
              style={[
                styles.textoSubMetodo,
                subMetodo === 'breb' && styles.textoSubMetodoActivo,
              ]}
            >
              Bre-B
            </Text>
          </Pressable>
        </View>

        {/* Contenido según sub-método seleccionado */}
        {subMetodo === 'pse' ? (
          <View style={styles.detallePse}>
            <Text style={styles.etiquetaCampo}>Selecciona tu banco:</Text>
            <Pressable
              onPress={() => {
                if (bancos.length === 0 && onReintentarBancos) {
                  onReintentarBancos();
                }
                setModalBancosVisible(true);
              }}
              style={({ pressed }) => [
                styles.selectorBanco,
                pressed && styles.presionado,
              ]}
              accessibilityRole="combobox"
              accessibilityLabel="Selector de banco para PSE"
            >
              <Text
                style={[
                  styles.textoBanco,
                  !bancoActual && styles.textoBancoPlaceholder,
                ]}
                numberOfLines={1}
              >
                {cargandoBancos
                  ? 'Cargando bancos disponibles...'
                  : bancoActual
                    ? bancoActual.bankName
                    : 'Seleccionar entidad financiera'}
              </Text>
              <MaterialCommunityIcons
                name="chevron-down"
                size={22}
                color={colores.textoSuave}
              />
            </Pressable>
          </View>
        ) : (
          <View style={styles.detalleBreb}>
            <MaterialCommunityIcons
              name="information-outline"
              size={18}
              color={colores.info}
            />
            <Text style={styles.textoDetalleBreb}>
              Al agendar generaremos tu código QR y llave dinámica para transferencia inmediata.
            </Text>
          </View>
        )}
      </View>

      {/* Opción 2: Pago en Efectivo (Deshabilitado con badge "Próximamente") */}
      <View style={[styles.tarjetaOpcion, styles.tarjetaDeshabilitada]}>
        <View style={styles.encabezadoOpcion}>
          <View style={styles.filaIzquierda}>
            <View style={[styles.radioExterno, styles.radioDeshabilitado]} />
            <View style={styles.textosOpcion}>
              <View style={styles.filaTitulo}>
                <Text style={[styles.tituloOpcion, styles.textoDeshabilitado]}>
                  Pago en Efectivo
                </Text>
                <View style={styles.chipProximamente}>
                  <Text style={styles.textoChipProximamente}>Próximamente</Text>
                </View>
              </View>
              <Text style={styles.mensajeSeguridad}>
                Por seguridad de clientes y conductores, actualmente solo admitimos pagos digitales anticipados.
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Modal Desplegable de Bancos PSE */}
      <Modal
        visible={modalBancosVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalBancosVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.overlayModal}
        >
          <View style={styles.contenidoModal}>
            <View style={styles.encabezadoModal}>
              <Text style={styles.tituloModal}>Elige tu entidad bancaria</Text>
              <Pressable
                onPress={() => setModalBancosVisible(false)}
                hitSlop={12}
                accessibilityLabel="Cerrar selección de banco"
              >
                <MaterialCommunityIcons name="close" size={24} color={colores.texto} />
              </Pressable>
            </View>

            <TextInput
              style={styles.buscadorBanco}
              placeholder="Buscar banco..."
              placeholderTextColor={colores.textoSuave}
              value={busquedaBanco}
              onChangeText={setBusquedaBanco}
              autoCorrect={false}
            />

            <FlatList
              data={bancosFiltrados}
              keyExtractor={(item) => item.bankCode}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const seleccionado = item.bankCode === bancoSeleccionado;
                return (
                  <Pressable
                    onPress={() => {
                      onCambioBanco(item.bankCode);
                      setModalBancosVisible(false);
                      setBusquedaBanco('');
                    }}
                    style={({ pressed }) => [
                      styles.itemBanco,
                      seleccionado && styles.itemBancoSeleccionado,
                      pressed && styles.presionado,
                    ]}
                  >
                    <Text
                      style={[
                        styles.nombreBancoItem,
                        seleccionado && styles.nombreBancoItemActivo,
                      ]}
                    >
                      {item.bankName}
                    </Text>
                    {seleccionado ? (
                      <MaterialCommunityIcons
                        name="check"
                        size={20}
                        color={colores.azul}
                      />
                    ) : null}
                  </Pressable>
                );
              }}
              ListEmptyComponent={
                cargandoBancos ? (
                  <View style={styles.cargandoContenedor}>
                    <ActivityIndicator size="small" color={colores.azul} />
                    <Text style={styles.sinBancos}>Cargando entidades bancarias...</Text>
                  </View>
                ) : bancos.length === 0 ? (
                  <View style={styles.cargandoContenedor}>
                    <Text style={styles.sinBancos}>No se pudieron obtener los bancos.</Text>
                    {onReintentarBancos ? (
                      <Pressable
                        onPress={onReintentarBancos}
                        style={styles.botonReintentarModal}
                      >
                        <Text style={styles.textoReintentarModal}>Reintentar carga</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : (
                  <Text style={styles.sinBancos}>No encontramos bancos coincidentes</Text>
                )
              }
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    marginVertical: 12,
  },
  tituloSeccion: {
    ...tipografia.etiqueta,
    color: colores.texto,
    marginBottom: 8,
  },
  tarjetaOpcion: {
    backgroundColor: colores.blanco,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.borde,
    padding: 14,
    marginBottom: 10,
  },
  tarjetaSeleccionada: {
    borderColor: colores.azul,
    backgroundColor: '#F8FBFF',
  },
  tarjetaDeshabilitada: {
    opacity: 0.6,
    backgroundColor: '#F9FAFB',
    borderColor: '#E5E7EB',
  },
  encabezadoOpcion: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  filaIzquierda: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
  },
  radioExterno: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colores.azul,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginTop: 2,
  },
  radioInterno: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colores.azul,
  },
  radioDeshabilitado: {
    borderColor: '#9CA3AF',
  },
  textosOpcion: {
    flex: 1,
  },
  filaTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 2,
  },
  tituloOpcion: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
  },
  subtituloOpcion: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
  },
  textoDeshabilitado: {
    color: '#6B7280',
  },
  chipRecomendado: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  textoChipRecomendado: {
    ...tipografia.ayuda,
    color: '#059669',
    fontWeight: '700',
  },
  chipProximamente: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  textoChipProximamente: {
    ...tipografia.ayuda,
    color: '#6B7280',
    fontWeight: '600',
  },
  mensajeSeguridad: {
    ...tipografia.ayuda,
    color: '#6B7280',
    marginTop: 4,
    lineHeight: 16,
  },
  contenedorSubMetodos: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  botonSubMetodo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.blanco,
  },
  botonSubMetodoActivo: {
    borderColor: colores.azul,
    backgroundColor: colores.espuma,
  },
  textoSubMetodo: {
    ...tipografia.etiqueta,
    color: colores.textoSuave,
  },
  textoSubMetodoActivo: {
    color: colores.azul,
    fontWeight: '700',
  },
  detallePse: {
    marginTop: 12,
  },
  etiquetaCampo: {
    ...tipografia.ayuda,
    color: colores.texto,
    marginBottom: 4,
    fontWeight: '600',
  },
  selectorBanco: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colores.blanco,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  textoBanco: {
    ...tipografia.cuerpo,
    color: colores.texto,
    flex: 1,
    marginRight: 8,
  },
  textoBancoPlaceholder: {
    color: colores.textoSuave,
  },
  detalleBreb: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    padding: 10,
    backgroundColor: colores.infoFondo,
    borderRadius: 10,
  },
  textoDetalleBreb: {
    ...tipografia.ayuda,
    color: colores.info,
    flex: 1,
    lineHeight: 16,
  },
  presionado: {
    opacity: 0.8,
  },
  overlayModal: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  contenidoModal: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: radio.tarjeta,
    borderTopRightRadius: radio.tarjeta,
    padding: 20,
    maxHeight: '80%',
  },
  encabezadoModal: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  tituloModal: {
    ...tipografia.seccion,
    color: colores.texto,
  },
  buscadorBanco: {
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...tipografia.cuerpo,
    color: colores.texto,
    marginBottom: 12,
  },
  itemBanco: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  itemBancoSeleccionado: {
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  nombreBancoItem: {
    ...tipografia.cuerpo,
    color: colores.texto,
    flex: 1,
  },
  nombreBancoItemActivo: {
    color: colores.azul,
    fontWeight: '700',
  },
  sinBancos: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    textAlign: 'center',
    marginVertical: 12,
  },
  cargandoContenedor: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  botonReintentarModal: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radio.boton,
    backgroundColor: colores.espuma,
  },
  textoReintentarModal: {
    ...tipografia.cuerpoFuerte,
    color: colores.azul,
  },
});
