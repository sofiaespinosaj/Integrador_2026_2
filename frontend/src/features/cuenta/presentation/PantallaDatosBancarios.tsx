import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  Modal,
  FlatList,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { Boton } from '@/core/ui/Boton';
import { Aviso } from '@/core/ui/Aviso';
import { mensajeDeError } from '@/core/api/client';
import { useAuth } from '@/features/auth/application/AuthContext';
import {
  BANCOS_COLOMBIA,
  TIPOS_CUENTA,
  type BancoColombia,
  type DatosBancariosRespuesta,
} from '../domain/datosBancarios';
import {
  getMisDatosBancarios,
  guardarDatosBancarios,
  subirCertificacionBancaria,
} from '../infrastructure/datosBancariosApi';

export function PantallaDatosBancarios() {
  const { user } = useAuth();
  const [cargandoInicial, setCargandoInicial] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [errorGlobal, setErrorGlobal] = useState<string | null>(null);
  const [exitoMensaje, setExitoMensaje] = useState<string | null>(null);
  const [estaRegistrado, setEstaRegistrado] = useState(false);
  const [mascaraExistente, setMascaraExistente] = useState('');
  const [motivoRechazo, setMotivoRechazo] = useState<string | null>(null);

  // Estados del formulario
  const [titular, setTitular] = useState('');
  const [tipoDocumento, setTipoDocumento] = useState('CC');
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [banco, setBanco] = useState<BancoColombia | ''>('');
  const [tipoCuenta, setTipoCuenta] = useState<'Ahorros' | 'Corriente' | 'Deposito_Bajo_Monto'>('Ahorros');
  const [numeroCuenta, setNumeroCuenta] = useState('');
  const [confirmacionCuenta, setConfirmacionCuenta] = useState('');
  const [correo, setCorreo] = useState('');
  const [tieneCertificacion, setTieneCertificacion] = useState(false);
  const [archivoSeleccionado, setArchivoSeleccionado] = useState<{
    uri: string;
    name: string;
    size?: number;
    type: string;
  } | null>(null);
  const [subiendoArchivo, setSubiendoArchivo] = useState(false);

  // Modales selectores
  const [modalBancosVisible, setModalBancosVisible] = useState(false);
  const [modalTipoCuentaVisible, setModalTipoCuentaVisible] = useState(false);

  useEffect(() => {
    let cancelado = false;

    const inicializar = async () => {
      try {
        setErrorGlobal(null);
        const res: DatosBancariosRespuesta = await getMisDatosBancarios();
        if (cancelado) return;

        setTitular(res.titular_nombre || '');
        setTipoDocumento(res.tipo_documento || 'CC');
        setNumeroDocumento(res.numero_documento || '');
        setCorreo(user?.email || res.correo_notificacion || '');
        setTieneCertificacion(res.tiene_certificacion);
        setEstaRegistrado(Boolean(res.registrado));
        setMascaraExistente(res.numero_cuenta_mascara || '');
        setMotivoRechazo(res.motivo_rechazo || null);

        if (res.registrado) {
          setBanco((res.banco as BancoColombia) || '');
          setTipoCuenta((res.tipo_cuenta as any) || 'Ahorros');
          // Por seguridad, el número descifrado nunca se almacena en memoria del cliente.
          // Los campos de cuenta quedan vacíos con placeholder de la máscara registrada.
          setNumeroCuenta('');
          setConfirmacionCuenta('');
        }
      } catch (e: unknown) {
        if (!cancelado) {
          setErrorGlobal(mensajeDeError(e));
        }
      } finally {
        if (!cancelado) {
          setCargandoInicial(false);
        }
      }
    };

    void inicializar();

    return () => {
      cancelado = true;
    };
  }, [user?.id, user?.email]);

  const cuentasCoinciden =
    numeroCuenta.length > 0 &&
    confirmacionCuenta.length > 0 &&
    numeroCuenta === confirmacionCuenta;

  const cuentaEsInvalidaNequi =
    (banco === 'Nequi' || banco === 'Daviplata') &&
    numeroCuenta.length > 0 &&
    !/^3\d{9}$/.test(numeroCuenta);

  const seleccionarArchivo = async () => {
    try {
      setErrorGlobal(null);
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/jpeg', 'image/png'],
        copyToCacheDirectory: true,
      });

      if (res.canceled) return;

      const asset = res.assets?.[0];
      if (!asset) return;

      if (asset.size && asset.size > 5 * 1024 * 1024) {
        Alert.alert(
          'Archivo demasiado grande',
          'El archivo excede el tamaño máximo permitido de 5 MB. Por favor elige otro.',
        );
        return;
      }

      let mimeType = asset.mimeType;
      if (!mimeType) {
        const lowerName = (asset.name || '').toLowerCase();
        if (lowerName.endsWith('.png')) mimeType = 'image/png';
        else if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) mimeType = 'image/jpeg';
        else mimeType = 'application/pdf';
      }

      setArchivoSeleccionado({
        uri: asset.uri,
        name: asset.name,
        size: asset.size,
        type: mimeType,
      });
    } catch (e: unknown) {
      setErrorGlobal('No se pudo abrir el selector de archivos: ' + mensajeDeError(e));
    }
  };

  const validarFormulario = (): string | null => {
    if (!titular.trim()) return 'El nombre del titular es obligatorio.';
    if (!numeroDocumento.trim()) return 'El número de documento es obligatorio.';
    if (!banco) return 'Debes seleccionar una entidad financiera.';

    // Si ya tiene cuenta registrada y no ingresó nuevo número, se conserva la cuenta existente
    const vaACambiarCuenta = numeroCuenta.trim().length > 0;
    if (!estaRegistrado && !vaACambiarCuenta) {
      return 'El número de cuenta es obligatorio.';
    }

    if (vaACambiarCuenta) {
      // En Colombia las cuentas tienen entre 5 y 20 dígitos numéricos (sin signos ni letras)
      if (!/^\d{5,20}$/.test(numeroCuenta.trim())) {
        return 'El número de cuenta debe tener entre 5 y 20 dígitos numéricos (sin letras, espacios ni caracteres especiales).';
      }
      if (!confirmacionCuenta.trim()) return 'Debes confirmar el número de cuenta.';
      if (numeroCuenta !== confirmacionCuenta) {
        return 'El número de cuenta y la confirmación no coinciden.';
      }
      if (cuentaEsInvalidaNequi) {
        return `Para cuentas ${banco}, el número de cuenta debe ser tu celular de 10 dígitos iniciando en 3.`;
      }
    }

    if (!correo.trim() || !correo.includes('@')) {
      return 'Ingresa un correo electrónico válido para comprobantes.';
    }
    if (!tieneCertificacion && !archivoSeleccionado) {
      return 'Debes adjuntar obligatoriamente la Certificación Bancaria en formato PDF o imagen JPG/PNG (máx. 5 MB).';
    }
    return null;
  };

  const handleGuardar = async () => {
    const errorValidacion = validarFormulario();
    if (errorValidacion) {
      Alert.alert('Datos incompletos o incorrectos', errorValidacion);
      return;
    }

    try {
      setGuardando(true);
      setErrorGlobal(null);
      setExitoMensaje(null);

      await guardarDatosBancarios({
        titular_nombre: titular.trim(),
        tipo_documento: tipoDocumento,
        numero_documento: numeroDocumento.trim(),
        banco,
        tipo_cuenta: tipoCuenta,
        numero_cuenta: numeroCuenta.trim(),
        confirmacion_cuenta: confirmacionCuenta.trim(),
        correo_notificacion: correo.trim().toLowerCase(),
      });

      if (archivoSeleccionado) {
        setSubiendoArchivo(true);
        await subirCertificacionBancaria({
          uri: archivoSeleccionado.uri,
          name: archivoSeleccionado.name,
          type: archivoSeleccionado.type || 'application/pdf',
        });
        setTieneCertificacion(true);
        setArchivoSeleccionado(null);
      }

      setExitoMensaje('¡Información bancaria y certificación guardadas exitosamente!');
      Alert.alert(
        'Cuenta Registrada',
        'Tu información bancaria y certificación fueron guardadas correctamente para la liquidación de nómina.',
        [
          {
            text: 'Aceptar',
            onPress: () => (router.canGoBack() ? router.back() : router.replace('/perfil' as any)),
          },
        ],
      );
    } catch (e: unknown) {
      setErrorGlobal(mensajeDeError(e));
    } finally {
      setGuardando(false);
      setSubiendoArchivo(false);
    }
  };

  if (cargandoInicial) {
    return (
      <View style={styles.cargandoContenedor}>
        <ActivityIndicator size="large" color={colores.azul} />
        <Text style={styles.textoCargando}>Cargando información bancaria...</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Encabezado */}
        <View style={styles.encabezado}>
          <Pressable
            style={styles.botonVolver}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/perfil' as any))}
            accessibilityRole="button"
            accessibilityLabel="Volver al perfil"
          >
            <MaterialCommunityIcons name="arrow-left" size={24} color={colores.texto} />
          </Pressable>
          <Text style={styles.tituloHeader}>Datos Bancarios de Nómina</Text>
        </View>

        {/* Tarjeta explicativa de seguridad */}
        <View style={styles.tarjetaInfo}>
          <MaterialCommunityIcons name="shield-check-outline" size={24} color={colores.azul} />
          <Text style={styles.textoInfo}>
            Por normas bancarias colombianas y dispersión ACH, la cuenta receptora debe coincidir
            con el titular verificado en tu perfil.
          </Text>
        </View>

        {/* Motivo de rechazo por el administrador */}
        {motivoRechazo ? (
          <View style={{ marginBottom: 16 }}>
            <Aviso
              tipo="error"
              texto={`Documentación rechazada por la administración: "${motivoRechazo}". Por favor corrige los datos o sube una nueva certificación bancaria.`}
            />
          </View>
        ) : null}

        {errorGlobal ? (
          <View style={{ marginBottom: 16 }}>
            <Aviso tipo="error" texto={errorGlobal} />
          </View>
        ) : null}

        {exitoMensaje ? (
          <View style={{ marginBottom: 16 }}>
            <Aviso tipo="info" texto={exitoMensaje} />
          </View>
        ) : null}

        {/* Campos de Identidad (Precargados y protegidos antifraude) */}
        <View style={styles.seccion}>
          <Text style={styles.subtituloSeccion}>Identidad del Titular</Text>
          <CampoTexto
            etiqueta="Titular de la Cuenta"
            icono="account"
            value={titular}
            onChangeText={setTitular}
            placeholder="Nombre completo o Razón Social"
            editable={false}
            multiline={true}
            ayuda="Datos precargados de tu perfil oficial verificado"
          />

          <View style={styles.filaDosColumnas}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <CampoTexto
                etiqueta="Tipo Doc."
                icono="card-account-details-outline"
                value={tipoDocumento}
                editable={false}
              />
            </View>
            <View style={{ flex: 2 }}>
              <CampoTexto
                etiqueta="Número de Documento"
                icono="numeric"
                value={numeroDocumento}
                editable={false}
              />
            </View>
          </View>
        </View>

        {/* Campos de la Entidad Bancaria */}
        <View style={styles.seccion}>
          <Text style={styles.subtituloSeccion}>Detalles de la Cuenta</Text>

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
            onPress={() => setModalTipoCuentaVisible(true)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="wallet-outline" size={20} color={colores.azul} />
            <Text style={styles.selectorTexto}>
              {TIPOS_CUENTA.find((t) => t.id === tipoCuenta)?.etiqueta || 'Cuenta de Ahorros'}
            </Text>
            <MaterialCommunityIcons name="chevron-down" size={22} color={colores.textoSuave} />
          </Pressable>

          {/* Número de Cuenta (Solo dígitos, 5-20 dígitos, sin negativos ni caracteres) */}
          <View style={{ marginTop: 12 }}>
            <CampoTexto
              etiqueta={estaRegistrado ? 'Número de Cuenta (opcional si conservas la actual)' : 'Número de Cuenta *'}
              icono="credit-card-outline"
              value={numeroCuenta}
              onChangeText={(txt) => setNumeroCuenta(txt.replace(/\D/g, ''))}
              placeholder={estaRegistrado && mascaraExistente ? `Registrada: ${mascaraExistente}` : 'Entre 5 y 20 dígitos'}
              keyboardType="number-pad"
              maxLength={20}
              ayuda={
                cuentaEsInvalidaNequi
                  ? `Para ${banco}, debe ser tu celular de 10 dígitos (ej: 3001234567)`
                  : estaRegistrado && mascaraExistente
                  ? `Cuenta actual: ${mascaraExistente}. Déjalo en blanco para conservarla.`
                  : 'Entre 5 y 20 dígitos numéricos (solo números, sin signos)'
              }
              ayudaError={cuentaEsInvalidaNequi}
            />
          </View>

          {/* Confirmación del Número de Cuenta */}
          {(!estaRegistrado || numeroCuenta.length > 0) && (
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

          {/* Correo de Comprobantes (No editable, toma el correo registrado) */}
          <CampoTexto
            etiqueta="Correo Electrónico para Comprobantes"
            icono="email-outline"
            value={correo}
            editable={false}
            placeholder="correo@ejemplo.com"
            ayuda="Correo registrado en tu cuenta de LavaCarTi (no editable)"
          />
        </View>

        {/* Sección de Certificación Bancaria Oficial (OBLIGATORIA) */}
        <View style={styles.seccion}>
          <View style={styles.filaTituloCert}>
            <Text style={styles.subtituloSeccion}>Certificación Bancaria</Text>
            <View style={styles.badgeObligatorio}>
              <Text style={styles.textoObligatorio}>Obligatorio (PDF / Imagen)</Text>
            </View>
          </View>
          <Text style={styles.ayudaCertificacion}>
            Adjunta la certificación expedida por tu banco o neobanco (no mayor a 90 días) para verificar
            la titularidad de la cuenta y habilitar las dispersiones de nómina. Formatos aceptados: PDF, JPG, PNG.
          </Text>

          {archivoSeleccionado ? (
            <View style={styles.cajaArchivoSeleccionado}>
              <MaterialCommunityIcons
                name={
                  archivoSeleccionado.type?.startsWith('image/') ||
                  archivoSeleccionado.name.toLowerCase().match(/\.(png|jpe?g)$/)
                    ? 'file-image'
                    : 'file-pdf-box'
                }
                size={38}
                color={
                  archivoSeleccionado.type?.startsWith('image/') ||
                  archivoSeleccionado.name.toLowerCase().match(/\.(png|jpe?g)$/)
                    ? '#2563EB'
                    : '#DC2626'
                }
              />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.nombreArchivo} numberOfLines={1}>
                  {archivoSeleccionado.name}
                </Text>
                <Text style={styles.tamanoArchivo}>
                  {archivoSeleccionado.size
                    ? `${(archivoSeleccionado.size / (1024 * 1024)).toFixed(2)} MB • Listo para subir`
                    : 'Documento Seleccionado'}
                </Text>
              </View>
              <Pressable
                onPress={() => setArchivoSeleccionado(null)}
                style={styles.botonQuitarArchivo}
                accessibilityRole="button"
                accessibilityLabel="Quitar archivo seleccionado"
              >
                <MaterialCommunityIcons name="close-circle" size={24} color="#9CA3AF" />
              </Pressable>
            </View>
          ) : tieneCertificacion ? (
            <View style={styles.cajaCertificacionExistente}>
              <View style={styles.filaCertExistente}>
                <MaterialCommunityIcons name="check-decagram" size={26} color="#15803D" />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.tituloCertExistente}>Certificación bancaria registrada</Text>
                  <Text style={styles.descCertExistente}>
                    Ya cuentas con un documento de certificación válido registrado en el sistema.
                  </Text>
                </View>
              </View>
              <Pressable
                style={styles.botonCambiarCert}
                onPress={seleccionarArchivo}
                accessibilityRole="button"
              >
                <MaterialCommunityIcons name="file-replace-outline" size={18} color={colores.azul} />
                <Text style={styles.textoBotonCambiarCert}>Subir un nuevo documento de reemplazo</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              style={styles.cajaSelectorPdf}
              onPress={seleccionarArchivo}
              accessibilityRole="button"
              accessibilityLabel="Seleccionar certificación bancaria en PDF o imagen"
            >
              <View style={styles.iconoSubirCirculo}>
                <MaterialCommunityIcons name="file-upload-outline" size={30} color={colores.azul} />
              </View>
              <Text style={styles.textoSubirPdf}>Seleccionar archivo (PDF o Imagen)</Text>
              <Text style={styles.subtextoSubirPdf}>
                Toca aquí para adjuntar el certificado en formato PDF o imagen JPG/PNG (máx. 5 MB)
              </Text>
            </Pressable>
          )}
        </View>

        {/* Botón de Guardar */}
        <View style={{ marginTop: 10, marginBottom: 40 }}>
          <Boton
            texto={guardando || subiendoArchivo ? 'Guardando y subiendo...' : 'Guardar Datos Bancarios'}
            onPress={handleGuardar}
            cargando={guardando}
            deshabilitado={
              guardando ||
              (numeroCuenta.length > 0 && !cuentasCoinciden) ||
              (!estaRegistrado && (!numeroCuenta.trim() || !confirmacionCuenta.trim()))
            }
          />
        </View>

        {/* MODAL SELECTOR DE BANCOS */}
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
                      if (item === 'Nequi' || item === 'Daviplata') {
                        setTipoCuenta('Deposito_Bajo_Monto');
                      }
                      setModalBancosVisible(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.itemTexto,
                        banco === item && { color: colores.azul, fontWeight: '700' },
                      ]}
                    >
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

        {/* MODAL SELECTOR DE TIPO DE CUENTA */}
        <Modal visible={modalTipoCuentaVisible} animationType="slide" transparent>
          <View style={styles.modalFondo}>
            <View style={styles.modalCaja}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitulo}>Tipo de Cuenta</Text>
                <Pressable onPress={() => setModalTipoCuentaVisible(false)}>
                  <MaterialCommunityIcons name="close" size={24} color={colores.texto} />
                </Pressable>
              </View>
              {TIPOS_CUENTA.map((tc) => (
                <Pressable
                  key={tc.id}
                  style={[styles.itemModal, tipoCuenta === tc.id && styles.itemModalSeleccionado]}
                  onPress={() => {
                    setTipoCuenta(tc.id as any);
                    setModalTipoCuentaVisible(false);
                  }}
                >
                  <Text
                    style={[
                      styles.itemTexto,
                      tipoCuenta === tc.id && { color: colores.azul, fontWeight: '700' },
                    ]}
                  >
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
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  cargandoContenedor: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colores.fondo,
  },
  textoCargando: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    marginTop: 12,
  },
  scroll: {
    padding: 20,
    backgroundColor: colores.fondo,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 16,
  },
  botonVolver: {
    padding: 8,
    marginRight: 12,
  },
  tituloHeader: {
    ...tipografia.seccion,
    color: colores.texto,
  },
  tarjetaInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colores.espuma,
    padding: 14,
    borderRadius: radio.campo,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  textoInfo: {
    ...tipografia.ayuda,
    color: colores.azulProfundo,
    flex: 1,
    marginLeft: 10,
    lineHeight: 18,
  },
  seccion: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 18,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  subtituloSeccion: {
    ...tipografia.cuerpoFuerte,
    fontSize: 16,
    color: colores.texto,
    marginBottom: 14,
  },
  filaDosColumnas: {
    flexDirection: 'row',
  },
  etiquetaCampo: {
    ...tipografia.etiqueta,
    color: colores.texto,
    marginBottom: 6,
  },
  selectorPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: radio.campo,
    paddingHorizontal: 14,
    height: 52,
    marginBottom: 6,
  },
  selectorTexto: {
    ...tipografia.cuerpo,
    color: colores.texto,
    flex: 1,
    marginLeft: 10,
  },
  selectorPlaceholder: {
    color: '#94A3B8',
  },
  modalFondo: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCaja: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: radio.tarjeta,
    borderTopRightRadius: radio.tarjeta,
    padding: 20,
    maxHeight: '75%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitulo: {
    ...tipografia.seccion,
    fontSize: 17,
    color: colores.texto,
  },
  itemModal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  itemModalSeleccionado: {
    backgroundColor: colores.espuma,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  itemTexto: {
    ...tipografia.cuerpo,
    color: colores.texto,
  },
  filaTituloCert: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  badgeObligatorio: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  textoObligatorio: {
    color: '#B91C1C',
    fontSize: 11,
    fontWeight: '700',
  },
  ayudaCertificacion: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    marginBottom: 14,
    lineHeight: 18,
  },
  cajaSelectorPdf: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#93C5FD',
    backgroundColor: '#F0F9FF',
    borderRadius: radio.tarjeta,
    paddingVertical: 24,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconoSubirCirculo: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  textoSubirPdf: {
    ...tipografia.cuerpoFuerte,
    color: colores.azulProfundo,
    fontSize: 15,
  },
  subtextoSubirPdf: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    marginTop: 4,
    textAlign: 'center',
  },
  cajaArchivoSeleccionado: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radio.campo,
    padding: 14,
  },
  nombreArchivo: {
    ...tipografia.cuerpoFuerte,
    color: '#991B1B',
    fontSize: 14,
  },
  tamanoArchivo: {
    ...tipografia.ayuda,
    color: '#DC2626',
    marginTop: 2,
  },
  botonQuitarArchivo: {
    padding: 6,
  },
  cajaCertificacionExistente: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: radio.campo,
    padding: 14,
  },
  filaCertExistente: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tituloCertExistente: {
    ...tipografia.cuerpoFuerte,
    color: '#166534',
    fontSize: 14,
  },
  descCertExistente: {
    ...tipografia.ayuda,
    color: '#15803D',
    marginTop: 2,
  },
  botonCambiarCert: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#DCFCE7',
  },
  textoBotonCambiarCert: {
    ...tipografia.ayuda,
    color: colores.azul,
    fontWeight: '700',
  },
});
