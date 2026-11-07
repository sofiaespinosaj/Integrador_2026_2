import React, { useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { mensajeDeError } from '@/core/api/client';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { BANCOS_COLOMBIA, TIPOS_CUENTA, type BancoColombia } from '@/features/cuenta/domain/datosBancarios';
import {
  formatearPesos,
  MSG_DEVOLUCION_RADICADA,
  type CotizacionDevolucion,
  type SolicitudDevolucionRespuesta,
} from '../domain/devolucion';
import { radicarDevolucion } from '../infrastructure/servicios.api';

interface Props {
  visible: boolean;
  servicioId: string;
  cotizacion: CotizacionDevolucion;
  /** Si ya existe un radicado previo (idempotencia), se muestra directamente. */
  radicadoPrevio?: SolicitudDevolucionRespuesta | null;
  onCerrar: () => void;
  onExito?: (radicado: SolicitudDevolucionRespuesta) => void;
}

/**
 * Modal de solicitud de devolución (HU42).
 * Reutiliza los mismos selectores de banco y tipo de cuenta de PantallaDatosBancarios (HU40).
 * Los campos de identidad son siempre readonly (vienen del perfil del cliente, servidor).
 * No requiere certificación bancaria (cliente solo aporta número de cuenta).
 */
export function ModalSolicitudDevolucion({ visible, servicioId, cotizacion, radicadoPrevio, onCerrar, onExito }: Props) {
  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="slide" onRequestClose={onCerrar}>
      <View style={styles.fondo}>
        <KeyboardAvoidingView
          style={styles.avoidingView}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.hoja} accessibilityViewIsModal>
            <ContenidoModal
              servicioId={servicioId}
              cotizacion={cotizacion}
              radicadoPrevio={radicadoPrevio}
              onCerrar={onCerrar}
              onExito={onExito}
            />
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

type Fase = 'formulario' | 'enviando' | 'exito';

function ContenidoModal({
  servicioId,
  cotizacion,
  radicadoPrevio,
  onCerrar,
  onExito,
}: Omit<Props, 'visible'>) {
  const { datosPrecargados } = cotizacion;

  // Si ya existe radicado (idempotencia o CA-09 reingreso), ir directo a éxito.
  const [fase, setFase] = useState<Fase>(radicadoPrevio ? 'exito' : 'formulario');
  const [radicado, setRadicado] = useState<SolicitudDevolucionRespuesta | null>(radicadoPrevio ?? null);
  const [error, setError] = useState<string | null>(null);
  const enviando = useRef(false);

  // Campos del formulario — precargados desde cotizacion.datosPrecargados
  const [banco, setBanco] = useState<BancoColombia | ''>(
    (datosPrecargados.banco as BancoColombia) ?? '',
  );
  const [tipoCuenta, setTipoCuenta] = useState<string>(
    datosPrecargados.tipoCuenta ?? 'Ahorros',
  );
  const [numeroCuenta, setNumeroCuenta] = useState('');
  const [confirmacionCuenta, setConfirmacionCuenta] = useState('');
  const [copiado, setCopiado] = useState(false);

  // Modales de selección (mismo patrón que PantallaDatosBancarios)
  const [modalBancosVisible, setModalBancosVisible] = useState(false);
  const [modalTipoVisible, setModalTipoVisible] = useState(false);

  const tieneCuentaPrevia = datosPrecargados.tieneCuentaPrevia;
  const cuentasCoinciden = numeroCuenta.length > 0 && numeroCuenta === confirmacionCuenta;
  const cuentaEsInvalidaNequi =
    (banco === 'Nequi' || banco === 'Daviplata') &&
    numeroCuenta.length > 0 &&
    !/^3\d{9}$/.test(numeroCuenta);

  const validar = (): string | null => {
    if (!banco) return 'Debes seleccionar una entidad financiera.';
    const vaACambiarCuenta = numeroCuenta.trim().length > 0;
    if (!tieneCuentaPrevia && !vaACambiarCuenta) return 'El número de cuenta es obligatorio.';
    if (vaACambiarCuenta) {
      if (!/^\d{5,20}$/.test(numeroCuenta.trim()))
        return 'El número de cuenta debe tener entre 5 y 20 dígitos numéricos.';
      if (!confirmacionCuenta.trim()) return 'Debes confirmar el número de cuenta.';
      if (numeroCuenta !== confirmacionCuenta) return 'El número de cuenta y la confirmación no coinciden.';
      if (cuentaEsInvalidaNequi)
        return `Para ${banco}, el número debe ser tu celular de 10 dígitos comenzando en 3.`;
    }
    return null;
  };

  const confirmar = async () => {
    if (enviando.current || fase !== 'formulario') return;
    const errorVal = validar();
    if (errorVal) { setError(errorVal); return; }
    enviando.current = true;
    setFase('enviando');
    setError(null);
    try {
      const res = await radicarDevolucion(servicioId, {
        banco,
        tipo_cuenta: tipoCuenta,
        numero_cuenta: numeroCuenta.trim() || '',
        confirmacion_cuenta: confirmacionCuenta.trim() || '',
      });
      setRadicado(res);
      setFase('exito');
    } catch (e) {
      setError(mensajeDeError(e));
      setFase('formulario');
    } finally {
      enviando.current = false;
    }
  };

  const copiarRadicado = async () => {
    if (!radicado) return;
    await Clipboard.setStringAsync(radicado.radicado);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  // ── Pantalla de éxito ──────────────────────────────────────────────────────
  if (fase === 'exito' && radicado) {
    const estado = radicado.estado ?? 'pendiente';
    const esReembolsado = estado === 'reembolsado';
    const esEnProceso = estado === 'en_proceso';
    const esRechazado = estado === 'rechazado';

    const estadoConfig = esReembolsado
      ? {
          titulo: 'Reembolso completado',
          aviso: 'El dinero fue transferido exitosamente a tu cuenta bancaria.',
          bg: '#E8F5E9',
          color: '#2E7D32',
          icono: 'check-circle-outline' as const,
          etiqueta: 'Reembolsado',
        }
      : esEnProceso
        ? {
            titulo: 'En proceso de transferencia',
            aviso: 'Tu solicitud de reembolso fue aprobada y se encuentra en trámite de transferencia bancaria.',
            bg: '#E3F2FD',
            color: '#1565C0',
            icono: 'progress-clock' as const,
            etiqueta: 'En Proceso',
          }
        : esRechazado
          ? {
              titulo: 'Solicitud rechazada',
              aviso: 'Esta solicitud de reembolso fue rechazada por administración.',
              bg: '#FFEBEE',
              color: '#C62828',
              icono: 'alert-circle-outline' as const,
              etiqueta: 'Rechazada',
            }
          : {
              titulo: 'Solicitud enviada',
              aviso: MSG_DEVOLUCION_RADICADA,
              bg: '#FFF8E1',
              color: '#B78103',
              icono: 'clock-outline' as const,
              etiqueta: 'Pendiente',
            };

    return (
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.exitoIcono}>
          <MaterialCommunityIcons name={estadoConfig.icono} size={56} color={estadoConfig.color} />
        </View>
        <Text style={styles.exitoTitulo} accessibilityRole="header">
          {estadoConfig.titulo}
        </Text>

        <View
          style={{
            alignSelf: 'center',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: estadoConfig.bg,
            paddingHorizontal: 12,
            paddingVertical: 5,
            borderRadius: 12,
            marginBottom: 10,
          }}
        >
          <MaterialCommunityIcons name={estadoConfig.icono} size={15} color={estadoConfig.color} />
          <Text style={{ ...tipografia.etiqueta, color: estadoConfig.color, fontWeight: '700' }}>
            Estado: {estadoConfig.etiqueta}
          </Text>
        </View>

        <Text style={styles.exitoAviso}>{estadoConfig.aviso}</Text>

        {esReembolsado && radicado.referenciaTransferencia ? (
          <View
            style={{
              backgroundColor: '#E8F5E9',
              borderColor: '#A5D6A7',
              borderWidth: 1,
              borderRadius: radio.tarjeta,
              padding: 12,
              marginBottom: 16,
            }}
          >
            <Text style={{ ...tipografia.detalle, color: '#2E7D32', fontWeight: '700' }}>
              Comprobante / Referencia de transferencia:
            </Text>
            <Text style={{ ...tipografia.cuerpoFuerte, color: '#1B5E20', marginTop: 2 }}>
              {radicado.referenciaTransferencia}
            </Text>
          </View>
        ) : null}

        {esRechazado && radicado.motivoRechazo ? (
          <View
            style={{
              backgroundColor: '#FFEBEE',
              borderColor: '#EF9A9A',
              borderWidth: 1,
              borderRadius: radio.tarjeta,
              padding: 12,
              marginBottom: 16,
            }}
          >
            <Text style={{ ...tipografia.detalle, color: '#C62828', fontWeight: '700' }}>
              Motivo de rechazo:
            </Text>
            <Text style={{ ...tipografia.cuerpo, color: '#B71C1C', marginTop: 2 }}>
              {radicado.motivoRechazo}
            </Text>
          </View>
        ) : null}

        {/* Radicado prominente */}
        <View style={styles.radicadoCard}>
          <Text style={styles.radicadoLabel}>Número de radicado</Text>
          <Text style={styles.radicadoValor} accessibilityLabel={`Radicado ${radicado.radicado}`}>
            {radicado.radicado}
          </Text>
          <Pressable style={styles.botonCopiar} onPress={() => void copiarRadicado()} accessibilityRole="button">
            <MaterialCommunityIcons
              name={copiado ? 'check' : 'content-copy'}
              size={18}
              color={colores.azul}
            />
            <Text style={styles.textoCopiar}>{copiado ? 'Copiado' : 'Copiar radicado'}</Text>
          </Pressable>
        </View>

        {/* Desglose del reembolso */}
        <View style={styles.desglose}>
          <FilaDesglose etiqueta="Monto abonado" valor={formatearPesos(radicado.montoPagado ?? radicado.montoAbonado)} />
          {radicado.esCancelacionTardia ? (
            <FilaDesglose
              etiqueta={`Penalización (${radicado.porcentajePenalizacion}%)`}
              valor={`−${formatearPesos(radicado.montoPenalizacion)}`}
              error
            />
          ) : null}
          <View style={styles.separador} />
          <FilaDesglose
            etiqueta="A devolver"
            valor={formatearPesos(radicado.montoADevolver)}
            destacado
          />
        </View>

        <View style={styles.botonCerrar}>
          <Boton
            texto="Cerrar"
            onPress={() => {
              if (onExito && radicado) {
                onExito(radicado);
              } else {
                onCerrar();
              }
            }}
          />
        </View>
      </ScrollView>
    );
  }

  // ── Formulario ─────────────────────────────────────────────────────────────
  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Text style={styles.titulo} accessibilityRole="header">
        Solicitud de devolución
      </Text>

      {/* Desglose */}
      <View style={styles.desglose}>
        <FilaDesglose etiqueta="Monto abonado" valor={formatearPesos(cotizacion.montoPagado ?? cotizacion.montoAbonado)} />
        {cotizacion.esCancelacionTardia ? (
          <>
            <FilaDesglose
              etiqueta={`Penalización (${cotizacion.porcentajePenalizacion}%)`}
              valor={`−${formatearPesos(cotizacion.montoPenalizacion)}`}
              error
            />
            <Aviso
              tipo="error"
              texto={`Cancelación tardía: se aplicará el ${cotizacion.porcentajePenalizacion}% de penalización sobre el valor abonado.`}
            />
          </>
        ) : (
          <Aviso tipo="info" texto="Cancelación a tiempo: recibirás el 100% del valor abonado." />
        )}
        <View style={styles.separador} />
        <FilaDesglose
          etiqueta="A devolver"
          valor={formatearPesos(cotizacion.montoADevolver)}
          destacado
        />
      </View>

      {/* Identidad (readonly — viene del perfil oficial del cliente) */}
      <View style={styles.seccion}>
        <Text style={styles.subtitulo}>Identidad del Titular</Text>
        <CampoTexto
          etiqueta="Titular de la Cuenta"
          icono="account"
          value={datosPrecargados.titularNombre}
          editable={false}
          lineas={2}
          multiline={true}
          textAlignVertical="top"
          ayuda="Datos precargados de tu perfil oficial verificado"
        />
        <View style={styles.filaDos}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <CampoTexto
              etiqueta="Tipo Doc."
              icono="card-account-details-outline"
              value={datosPrecargados.tipoDocumento}
              editable={false}
            />
          </View>
          <View style={{ flex: 2 }}>
            <CampoTexto
              etiqueta="Número de Documento"
              icono="numeric"
              value={datosPrecargados.numeroDocumento}
              editable={false}
            />
          </View>
        </View>
        <CampoTexto
          etiqueta="Correo para Comprobantes"
          icono="email-outline"
          value={datosPrecargados.correoNotificacion}
          editable={false}
          ayuda="Correo registrado en tu cuenta (no editable)"
        />
      </View>

      {/* Datos bancarios */}
      <View style={styles.seccion}>
        <Text style={styles.subtitulo}>Cuenta de Reembolso</Text>

        {tieneCuentaPrevia && datosPrecargados.numeroCuentaMascara ? (
          <Aviso
            tipo="info"
            texto={`Tienes una cuenta previa registrada (${datosPrecargados.numeroCuentaMascara}). Puedes usarla o ingresar una nueva.`}
          />
        ) : null}

        {/* Selector de Banco */}
        <Text style={styles.etiquetaCampo}>Entidad Financiera *</Text>
        <Pressable
          style={styles.selectorPressable}
          onPress={() => setModalBancosVisible(true)}
          accessibilityRole="button"
        >
          <MaterialCommunityIcons name="bank" size={20} color={colores.azul} />
          <Text style={[styles.selectorTexto, !banco && styles.selectorPlaceholder]}>
            {banco ? banco : 'Selecciona tu banco o neobanco'}
          </Text>
          <MaterialCommunityIcons name="chevron-down" size={22} color={colores.textoSuave} />
        </Pressable>

        {/* Selector de Tipo de Cuenta */}
        <Text style={[styles.etiquetaCampo, { marginTop: 12 }]}>Tipo de Cuenta *</Text>
        <Pressable
          style={styles.selectorPressable}
          onPress={() => setModalTipoVisible(true)}
          accessibilityRole="button"
        >
          <MaterialCommunityIcons name="wallet-outline" size={20} color={colores.azul} />
          <Text style={styles.selectorTexto}>
            {TIPOS_CUENTA.find((t) => t.id === tipoCuenta)?.etiqueta ?? 'Cuenta de Ahorros'}
          </Text>
          <MaterialCommunityIcons name="chevron-down" size={22} color={colores.textoSuave} />
        </Pressable>

        {/* Número de Cuenta */}
        <View style={{ marginTop: 12 }}>
          <CampoTexto
            etiqueta={tieneCuentaPrevia ? 'Número de Cuenta (opcional si usas la previa)' : 'Número de Cuenta *'}
            icono="credit-card-outline"
            value={numeroCuenta}
            onChangeText={(txt) => setNumeroCuenta(txt.replace(/\D/g, ''))}
            placeholder={
              tieneCuentaPrevia && datosPrecargados.numeroCuentaMascara
                ? `Actual: ${datosPrecargados.numeroCuentaMascara}`
                : 'Entre 5 y 20 dígitos'
            }
            keyboardType="number-pad"
            maxLength={20}
            ayuda={
              cuentaEsInvalidaNequi
                ? `Para ${banco}, debe ser tu celular de 10 dígitos (ej: 3001234567)`
                : tieneCuentaPrevia && datosPrecargados.numeroCuentaMascara
                ? `Cuenta actual: ${datosPrecargados.numeroCuentaMascara}. Déjalo vacío para usarla.`
                : 'Entre 5 y 20 dígitos numéricos'
            }
            ayudaError={cuentaEsInvalidaNequi}
          />
        </View>

        {/* Confirmación de Cuenta */}
        {(!tieneCuentaPrevia || numeroCuenta.length > 0) && (
          <CampoTexto
            etiqueta="Repite el Número de Cuenta *"
            icono="credit-card-check-outline"
            value={confirmacionCuenta}
            onChangeText={(txt) => setConfirmacionCuenta(txt.replace(/\D/g, ''))}
            placeholder="Digita nuevamente el número"
            keyboardType="number-pad"
            maxLength={20}
            ayuda={
              confirmacionCuenta.length > 0 && !cuentasCoinciden
                ? 'Los números de cuenta no coinciden'
                : undefined
            }
            ayudaError={confirmacionCuenta.length > 0 && !cuentasCoinciden}
          />
        )}
      </View>

      {error ? (
        <View style={{ marginBottom: 12 }}>
          <Aviso tipo="error" texto={error} />
        </View>
      ) : null}

      <View style={styles.botones}>
        <Boton
          texto={fase === 'enviando' ? 'Enviando…' : 'Confirmar solicitud de reembolso'}
          onPress={() => void confirmar()}
          cargando={fase === 'enviando'}
          deshabilitado={
            fase === 'enviando' ||
            (numeroCuenta.length > 0 && !cuentasCoinciden)
          }
        />
        <Boton texto="Volver al servicio" variante="secundario" onPress={onCerrar} deshabilitado={fase === 'enviando'} />
      </View>

      {/* ── MODAL SELECTOR DE BANCOS ────────────────────────────────────── */}
      <Modal visible={modalBancosVisible} animationType="slide" transparent>
        <View style={styles.modalFondo}>
          <View style={styles.modalCaja}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitulo}>Selecciona tu Entidad Financiera</Text>
              <Pressable onPress={() => setModalBancosVisible(false)}>
                <MaterialCommunityIcons name="close" size={24} color={colores.texto} />
              </Pressable>
            </View>
            <FlatList
              data={BANCOS_COLOMBIA}
              keyExtractor={(item) => item}
              renderItem={({ item }) => (
                <Pressable
                  style={[styles.itemModal, banco === item && styles.itemModalSeleccionado]}
                  onPress={() => {
                    setBanco(item);
                    // Nequi / Daviplata → forzar tipo Depósito Bajo Monto
                    if (item === 'Nequi' || item === 'Daviplata') {
                      setTipoCuenta('Deposito_Bajo_Monto');
                    }
                    setModalBancosVisible(false);
                  }}
                >
                  <Text style={[styles.itemTexto, banco === item && { color: colores.azul, fontWeight: '700' }]}>
                    {item}
                  </Text>
                  {banco === item ? (
                    <MaterialCommunityIcons name="check" size={20} color={colores.azul} />
                  ) : null}
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>

      {/* ── MODAL SELECTOR DE TIPO DE CUENTA ───────────────────────────── */}
      <Modal visible={modalTipoVisible} animationType="slide" transparent>
        <View style={styles.modalFondo}>
          <View style={styles.modalCaja}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitulo}>Tipo de Cuenta</Text>
              <Pressable onPress={() => setModalTipoVisible(false)}>
                <MaterialCommunityIcons name="close" size={24} color={colores.texto} />
              </Pressable>
            </View>
            {TIPOS_CUENTA.map((tc) => (
              <Pressable
                key={tc.id}
                style={[styles.itemModal, tipoCuenta === tc.id && styles.itemModalSeleccionado]}
                onPress={() => {
                  setTipoCuenta(tc.id);
                  setModalTipoVisible(false);
                }}
              >
                <Text style={[styles.itemTexto, tipoCuenta === tc.id && { color: colores.azul, fontWeight: '700' }]}>
                  {tc.etiqueta}
                </Text>
                {tipoCuenta === tc.id ? (
                  <MaterialCommunityIcons name="check" size={20} color={colores.azul} />
                ) : null}
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

// ── Componente auxiliar de fila de desglose ──────────────────────────────────
function FilaDesglose({
  etiqueta,
  valor,
  error,
  destacado,
}: {
  etiqueta: string;
  valor: string;
  error?: boolean;
  destacado?: boolean;
}) {
  return (
    <View style={styles.filaDesglose}>
      <Text style={[styles.etiquetaDesglose, destacado && styles.etiquetaDestacada]}>{etiqueta}</Text>
      <Text
        style={[styles.valorDesglose, error && { color: colores.error }, destacado && styles.valorDestacado]}
      >
        {valor}
      </Text>
    </View>
  );
}

// ── Estilos ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  fondo: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(13, 27, 42, 0.5)' },
  avoidingView: { width: '100%', maxHeight: '92%' },
  hoja: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: radio.tarjeta,
    borderTopRightRadius: radio.tarjeta,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 32,
    maxHeight: '100%',
  },
  scroll: { paddingBottom: 8 },
  titulo: { ...tipografia.seccion, color: colores.texto, marginBottom: 16 },
  exitoIcono: { alignItems: 'center', marginBottom: 12 },
  exitoTitulo: { ...tipografia.seccion, color: colores.texto, textAlign: 'center', marginBottom: 8 },
  exitoAviso: { ...tipografia.cuerpo, color: colores.textoSuave, textAlign: 'center', marginBottom: 16 },

  radicadoCard: {
    backgroundColor: colores.infoFondo,
    borderRadius: radio.tarjeta,
    padding: 16,
    alignItems: 'center',
    marginBottom: 20,
  },
  radicadoLabel: { ...tipografia.detalle, color: colores.textoSuave, marginBottom: 4 },
  radicadoValor: { ...tipografia.cuerpoFuerte, color: colores.azul, fontSize: 18, letterSpacing: 1 },
  botonCopiar: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 6 },
  textoCopiar: { ...tipografia.detalle, color: colores.azul },

  desglose: {
    backgroundColor: '#F8FAFC',
    borderRadius: radio.tarjeta,
    padding: 14,
    marginBottom: 16,
    gap: 6,
  },
  filaDesglose: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  etiquetaDesglose: { ...tipografia.cuerpo, color: colores.textoSuave },
  etiquetaDestacada: { ...tipografia.cuerpoFuerte, color: colores.texto },
  valorDesglose: { ...tipografia.cuerpo, color: colores.texto },
  valorDestacado: { ...tipografia.cuerpoFuerte, color: colores.azul, fontSize: 16 },
  separador: { height: 1, backgroundColor: colores.borde, marginVertical: 4 },

  seccion: { marginBottom: 16, gap: 4 },
  subtitulo: { ...tipografia.etiqueta, color: colores.textoSuave, marginBottom: 8 },
  filaDos: { flexDirection: 'row' },
  etiquetaCampo: { ...tipografia.etiqueta, color: colores.texto, marginBottom: 6 },

  selectorPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colores.blanco,
    borderWidth: 1.5,
    borderColor: colores.borde,
    borderRadius: radio.boton,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 10,
  },
  selectorTexto: { ...tipografia.cuerpo, color: colores.texto, flex: 1 },
  selectorPlaceholder: { color: colores.textoSuave },

  botones: { gap: 12, marginTop: 8 },
  botonCerrar: { marginTop: 16 },

  // Modales de selección (mismo patrón que PantallaDatosBancarios)
  modalFondo: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalCaja: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: radio.tarjeta,
    borderTopRightRadius: radio.tarjeta,
    padding: 20,
    maxHeight: '70%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitulo: { ...tipografia.seccion, color: colores.texto },
  itemModal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 0.5,
    borderBottomColor: colores.borde,
  },
  itemModalSeleccionado: { backgroundColor: '#F0F7FF' },
  itemTexto: { ...tipografia.cuerpo, color: colores.texto },
});
