import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio } from '@/core/ui/tema';
import { useEscanearTarjeta } from '../application/useEscanearTarjeta';
import { CamaraTarjeta } from './CamaraTarjeta';

interface Props {
  /** Callback al registrar el vehículo con éxito. */
  onGuardado: () => void;
  /** Callback al cancelar/cerrar la pantalla. */
  onCancelar: () => void;
}

/** Definición de los grupos de campos organizados por cara de la tarjeta física */
const GRUPOS_CAMPOS = [
  {
    titulo: '📄 Datos del Vehículo (Frente)',
    campos: [
      { clave: 'placa',          etiqueta: 'Placa',                critico: true },
      { clave: 'marca',          etiqueta: 'Marca',                critico: true },
      { clave: 'linea',          etiqueta: 'Línea' },
      { clave: 'modelo',         etiqueta: 'Modelo (Año)' },
      { clave: 'cilindraje',     etiqueta: 'Cilindrada (CC)' },
      { clave: 'color',          etiqueta: 'Color' },
      { clave: 'servicio',       etiqueta: 'Servicio' },
      { clave: 'claseVehiculo',  etiqueta: 'Clase de Vehículo' },
      { clave: 'tipoCarroceria', etiqueta: 'Tipo de Carrocería' },
      { clave: 'combustible',    etiqueta: 'Combustible' },
      { clave: 'capacidadPasajeros', etiqueta: 'Capacidad (Kg/Psj)' },
    ],
  },
  {
    titulo: '🔧 Números Técnicos (Frente)',
    campos: [
      { clave: 'licenciaTransito', etiqueta: 'Licencia de Tránsito N°', critico: true },
      { clave: 'numeroMotor',      etiqueta: 'Número de Motor',         critico: true },
      { clave: 'vin',              etiqueta: 'VIN',                     critico: true },
      { clave: 'chasis',           etiqueta: 'Número de Chasis' },
    ],
  },
  {
    titulo: '👤 Propietario (Frente)',
    campos: [
      { clave: 'propietarioNombres', etiqueta: 'Apellidos y Nombres' },
      { clave: 'cedulaPropietario',  etiqueta: 'Identificación (C.C.)', critico: true },
    ],
  },
  {
    titulo: '🏛️ Tránsito y Legalidad (Reverso)',
    campos: [
      { clave: 'autoridadTransito',     etiqueta: 'Organismo de Tránsito' },
      { clave: 'fechaMatricula',        etiqueta: 'Fecha de Matrícula' },
      { clave: 'fechaExpedicion',       etiqueta: 'Fecha Exp. Lic. Tránsito' },
      { clave: 'declaracionImportacion',etiqueta: 'Declaración de Importación' },
      { clave: 'limitacionPropiedad',   etiqueta: 'Limitación a la Propiedad' },
      { clave: 'puertas',               etiqueta: 'Puertas' },
      { clave: 'potenciaHp',            etiqueta: 'Potencia HP' },
    ],
  },
] as const;

/**
 * Pantalla completa de escaneo y confirmación de Tarjeta de Propiedad (HU03).
 * – Abre la cámara, envía al OCR, muestra los campos en modo SOLO LECTURA.
 * – El usuario solo puede confirmar (guardar) o re-escanear; NO puede editar.
 */
export function PantallaEscanearTarjeta({ onGuardado, onCancelar }: Props) {
  const { estado, datos, alertas, mensajeError, escanear, combinarDatos, confirmar, reiniciar } =
    useEscanearTarjeta();
  const [cameraVisible, setCameraVisible] = useState(false);
  const [lado, setLado] = useState<'frente' | 'reverso'>('frente');
  const [datosFrente, setDatosFrente] = useState<any>(null);
  const [datosFrenteExito, setDatosFrenteExito] = useState<{
    placa?: string | null;
    marca?: string | null;
    modelo?: number | null;
  } | null>(null);
  const [errorCaptura, setErrorCaptura] = useState<string | null>(null);
  const insets = useSafeAreaInsets();

  /** Flujo de escaneo: Frente → confirmación frente → Reverso → combinación de 24 campos */
  const alCapturar = async (uri: string) => {
    setErrorCaptura(null);
    const resultado = await escanear(uri, lado);

    if (!resultado) {
      setErrorCaptura(
        mensajeError ??
          (lado === 'frente'
            ? 'No se pudo leer el frente de la tarjeta. Asegúrate de encuadrarla completamente con buena iluminación.'
            : 'No se pudo leer el reverso de la tarjeta. Asegúrate de que el organismo de tránsito y las fechas estén visibles.')
      );
      return;
    }

    if (lado === 'frente') {
      // Éxito en lectura del frente
      setDatosFrente(resultado);
      setDatosFrenteExito({
        placa: resultado.placa,
        marca: resultado.marca,
        modelo: resultado.modelo,
      });
      setErrorCaptura(null);
    } else {
      // Éxito en lectura del reverso: unificar ambos lados
      if (datosFrente) {
        combinarDatos(datosFrente, resultado, alertas);
      }
      setCameraVisible(false);
      setLado('frente');
      setDatosFrenteExito(null);
    }
  };

  const alContinuarReverso = () => {
    setLado('reverso');
    setDatosFrenteExito(null);
    setErrorCaptura(null);
  };

  const alOmitirReverso = () => {
    setCameraVisible(false);
    setLado('frente');
    setDatosFrenteExito(null);
  };

  const alReintentar = () => {
    setErrorCaptura(null);
  };

  const alConfirmar = async () => {
    const ok = await confirmar();
    if (ok) onGuardado();
  };

  const abrirCamara = () => {
    reiniciar();
    setLado('frente');
    setDatosFrente(null);
    setDatosFrenteExito(null);
    setErrorCaptura(null);
    setCameraVisible(true);
  };

  /** Formatea el valor para mostrarlo (null/undefined → "No detectado") */
  const formatearValor = (valor: unknown): string => {
    if (valor === null || valor === undefined || valor === '') return 'No detectado';
    return String(valor);
  };

  const confirmando = estado === 'confirmando';
  const tienesDatos = datos !== null;

  return (
    <View style={[styles.contenedor, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={colores.fondo} />

      {/* ── Cabecera ─────────────────────────────────────────────────── */}
      <View style={styles.cabecera}>
        <Pressable
          onPress={onCancelar}
          style={styles.botonVolver}
          accessibilityRole="button"
          accessibilityLabel="Volver"
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={colores.azul} />
        </Pressable>
        <View style={styles.cabeceraTexto}>
          <Text style={styles.titulo}>Tarjeta de Propiedad</Text>
          <Text style={styles.subtitulo}>Escanea el documento de tu vehículo</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Estado inicial: botón para abrir cámara ───────────────── */}
        {!tienesDatos && estado === 'idle' && (
          <View style={styles.seccionInicial}>
            <View style={styles.iconoTarjeta}>
              <MaterialCommunityIcons name="card-account-details" size={64} color={colores.celeste} />
            </View>
            <Text style={styles.textoInicial}>
              Prepara la Tarjeta de Propiedad de tu vehículo.
            </Text>
            <Text style={styles.textoInicialSub}>
              Tomaremos una foto y extraeremos los datos automáticamente.
              No podrás editar los datos — si hay errores, deberás re-escanear.
            </Text>
            <Pressable
              style={styles.botonEscanear}
              onPress={abrirCamara}
              accessibilityRole="button"
              accessibilityLabel="Escanear tarjeta de propiedad"
            >
              <MaterialCommunityIcons name="camera-plus" size={22} color={colores.blanco} />
              <Text style={styles.botonEscanearTexto}>Escanear Tarjeta</Text>
            </Pressable>
          </View>
        )}

        {/* ── Vista de solo lectura de los datos extraídos ──────────── */}
        {tienesDatos && (
          <>
            {/* Alertas del OCR (campos críticos faltantes) */}
            {alertas.length > 0 && (
              <View style={styles.alertasContainer}>
                <MaterialCommunityIcons name="alert-outline" size={18} color="#E65100" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.alertasTitulo}>Datos incompletos detectados:</Text>
                  {alertas.map((a, i) => (
                    <Text key={i} style={styles.alertasItem}>· {a}</Text>
                  ))}
                </View>
              </View>
            )}

            {/* Aviso de solo lectura */}
            <View style={styles.avisoLectura}>
              <MaterialCommunityIcons name="lock-outline" size={16} color={colores.azul} />
              <Text style={styles.avisoLecturaTexto}>
                Datos extraídos automáticamente. Solo lectura — no es posible editar.
              </Text>
            </View>

            {/* Grupos de campos */}
            {GRUPOS_CAMPOS.map((grupo) => (
              <View key={grupo.titulo} style={styles.grupo}>
                <Text style={styles.grupoTitulo}>{grupo.titulo}</Text>
                {grupo.campos.map((campo) => {
                  const valor = datos[campo.clave as keyof typeof datos];
                  const faltante = valor === null || valor === undefined || valor === '';
                  return (
                    <View key={campo.clave} style={styles.campoFila}>
                      <Text style={styles.campoEtiqueta}>
                        {campo.etiqueta}
                        {'critico' in campo && campo.critico && (
                          <Text style={styles.campoAsteriscoRojo}> *</Text>
                        )}
                      </Text>
                      <View style={[styles.campoValorBox, faltante && styles.campoValorBoxVacio]}>
                        <Text style={[styles.campoValor, faltante && styles.campoValorVacio]}>
                          {formatearValor(valor)}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}

            {/* Confianza del OCR */}
            {datos.confianzaGeneral !== null && (
              <View style={styles.confianzaRow}>
                <MaterialCommunityIcons name="chart-line" size={14} color={colores.textoSuave} />
                <Text style={styles.confianzaTexto}>
                  Confianza OCR: {Math.round((datos.confianzaGeneral ?? 0) * 100)}%
                </Text>
              </View>
            )}

            {/* Mensaje de error al confirmar */}
            {mensajeError && estado === 'error' && (
              <View style={styles.errorBox}>
                <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colores.error} />
                <Text style={styles.errorTexto}>{mensajeError}</Text>
              </View>
            )}

            {/* ── Acciones ─────────────────────────────────────────── */}
            <View style={styles.acciones}>
              {/* Re-escanear: única opción si los datos son incorrectos */}
              <Pressable
                style={styles.botonSecundario}
                onPress={abrirCamara}
                disabled={confirmando}
                accessibilityRole="button"
                accessibilityLabel="Escanear de nuevo"
              >
                <MaterialCommunityIcons name="camera-retake" size={20} color={colores.azul} />
                <Text style={styles.botonSecundarioTexto}>Escanear de nuevo</Text>
              </Pressable>

              {/* Confirmar y guardar */}
              <Pressable
                style={[styles.botonPrimario, confirmando && styles.botonPrimarioDesactivado]}
                onPress={alConfirmar}
                disabled={confirmando}
                accessibilityRole="button"
                accessibilityLabel="Confirmar y guardar vehículo"
              >
                {confirmando
                  ? <ActivityIndicator size="small" color={colores.blanco} />
                  : (
                    <>
                      <MaterialCommunityIcons name="check-circle" size={20} color={colores.blanco} />
                      <Text style={styles.botonPrimarioTexto}>Confirmar y Guardar</Text>
                    </>
                  )
                }
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>

      {/* ── Modal de cámara ────────────────────────────────────────── */}
      <Modal
        visible={cameraVisible}
        animationType="slide"
        presentationStyle={Platform.OS === 'ios' ? 'fullScreen' : undefined}
        statusBarTranslucent
        onRequestClose={() => setCameraVisible(false)}
      >
        <StatusBar barStyle="light-content" backgroundColor="#000" />
        <View style={{ flex: 1 }}>
          {/* Botón de cierre dentro del modal */}
          <Pressable
            style={[styles.botonCerrarModal, { top: insets.top + 8 }]}
            onPress={() => setCameraVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Cerrar cámara"
          >
            <MaterialCommunityIcons name="close" size={24} color="#fff" />
          </Pressable>

          <CamaraTarjeta
            onFotoCapturada={alCapturar}
            procesando={estado === 'procesando'}
            lado={lado}
            datosFrenteExito={datosFrenteExito}
            onContinuarReverso={alContinuarReverso}
            onOmitirReverso={alOmitirReverso}
            errorMensaje={errorCaptura}
            onReintentar={alReintentar}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: colores.fondo },

  cabecera: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colores.borde, backgroundColor: colores.blanco, gap: 12 },
  botonVolver: { padding: 4 },
  cabeceraTexto: { flex: 1 },
  titulo:    { fontSize: 18, fontWeight: '800', color: colores.texto },
  subtitulo: { fontSize: 12, color: colores.textoSuave, marginTop: 2 },

  scroll: { padding: 16, gap: 16 },

  seccionInicial: { alignItems: 'center', gap: 16, paddingVertical: 32 },
  iconoTarjeta:   { backgroundColor: colores.espuma, borderRadius: 56, padding: 20 },
  textoInicial:    { fontSize: 16, fontWeight: '700', color: colores.texto, textAlign: 'center' },
  textoInicialSub: { fontSize: 13, color: colores.textoSuave, textAlign: 'center', lineHeight: 19, paddingHorizontal: 16 },
  botonEscanear:       { backgroundColor: colores.azul, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 28, paddingVertical: 14, borderRadius: radio.boton, elevation: 4 },
  botonEscanearTexto:  { color: colores.blanco, fontWeight: '800', fontSize: 16 },

  alertasContainer: { backgroundColor: '#FFF3E0', borderRadius: radio.campo, padding: 14, flexDirection: 'row', gap: 10, borderLeftWidth: 4, borderLeftColor: '#E65100' },
  alertasTitulo:    { fontSize: 13, fontWeight: '700', color: '#E65100' },
  alertasItem:      { fontSize: 12, color: '#5D4037', marginTop: 2 },

  avisoLectura: { backgroundColor: colores.infoFondo, borderRadius: radio.campo, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  avisoLecturaTexto: { flex: 1, fontSize: 12, color: colores.info, lineHeight: 17 },

  grupo:       { backgroundColor: colores.blanco, borderRadius: radio.tarjeta, padding: 16, gap: 12, elevation: 1, shadowColor: colores.azulProfundo, shadowOpacity: 0.05, shadowRadius: 6 },
  grupoTitulo: { fontSize: 14, fontWeight: '800', color: colores.azulProfundo, marginBottom: 4 },

  campoFila:     { gap: 4 },
  campoEtiqueta: { fontSize: 11, fontWeight: '700', color: colores.textoSuave, textTransform: 'uppercase', letterSpacing: 0.5 },
  campoAsteriscoRojo: { color: colores.error },
  campoValorBox: { backgroundColor: colores.fondo, borderRadius: radio.campo, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: colores.borde },
  campoValorBoxVacio: { backgroundColor: '#FFF8F8', borderColor: '#FFCDD2' },
  campoValor:    { fontSize: 14, color: colores.texto, fontWeight: '500' },
  campoValorVacio: { color: '#BDBDBD', fontStyle: 'italic' },

  confianzaRow:  { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-end', opacity: 0.7 },
  confianzaTexto: { fontSize: 11, color: colores.textoSuave },

  errorBox:  { backgroundColor: colores.errorFondo, borderRadius: radio.campo, padding: 14, flexDirection: 'row', gap: 10, borderLeftWidth: 4, borderLeftColor: colores.error },
  errorTexto: { flex: 1, fontSize: 13, color: colores.error, lineHeight: 18 },

  acciones: { flexDirection: 'row', gap: 12, marginTop: 4 },
  botonSecundario: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 2, borderColor: colores.azul, borderRadius: radio.boton, paddingVertical: 14 },
  botonSecundarioTexto: { color: colores.azul, fontWeight: '700', fontSize: 14 },
  botonPrimario: { flex: 1.4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colores.azul, borderRadius: radio.boton, paddingVertical: 14, elevation: 4 },
  botonPrimarioDesactivado: { opacity: 0.5 },
  botonPrimarioTexto: { color: colores.blanco, fontWeight: '800', fontSize: 14 },

  botonCerrarModal: { position: 'absolute', left: 16, zIndex: 10, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 24, padding: 8 },
});
