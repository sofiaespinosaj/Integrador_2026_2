import { useState } from 'react';
import {
  Animated,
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
import { CampoTexto } from '@/core/ui/CampoTexto';
import { Boton } from '@/core/ui/Boton';
import { useOCR } from '../application/useOCR';
import { CamaraCedula } from './CamaraCedula';

interface DatosFormulario {
  numeroCedula: string;
  nombres: string;
  apellidos: string;
  fechaNacimiento: string;
  tipoSangre: string;
  fechaExpedicion: string;
  lugarExpedicion: string;
  genero: string;
}

interface Props {
  /** Se llama al guardar los datos pre-llenados para continuar el flujo de registro. */
  onGuardar: (datos: DatosFormulario) => void;
  /** Se llama al cerrar/cancelar la pantalla. */
  onCancelar: () => void;
}

/**
 * Pantalla completa de escaneo de cédula colombiana.
 */
export function PantallaEscanearCedula({ onGuardar, onCancelar }: Props) {
  const { estado, escanear, reiniciar } = useOCR();

  const [cameraVisible, setCameraVisible] = useState(false);
  const [lado, setLado] = useState<'frente' | 'reverso'>('frente');
  const [datosFrente, setDatosFrente] = useState<{
    documentNumber: string;
    names: string;
    lastNames: string;
  } | null>(null);
  const [errorCaptura, setErrorCaptura] = useState<string | null>(null);

  const [form, setForm] = useState<DatosFormulario>({
    numeroCedula: '',
    nombres: '',
    apellidos: '',
    fechaNacimiento: '',
    tipoSangre: '',
    fechaExpedicion: '',
    lugarExpedicion: '',
    genero: '',
  });

  const [bannerOpacity] = useState(() => new Animated.Value(0));

  const alCapturar = async (uri: string) => {
    setErrorCaptura(null);
    const resultado = await escanear(uri);
    if (!resultado) {
      setErrorCaptura(
        lado === 'frente'
          ? 'No se pudo leer la cédula. Intente de nuevo enfocando bien con buena luz.'
          : 'No se pudieron leer los datos del reverso. Intente de nuevo enfocando la huella y código de barras.'
      );
      return;
    }

    if (lado === 'frente') {
      const docValido = !!resultado.documentNumber && resultado.documentNumber.length >= 6;
      const nombreValido = !!resultado.names && resultado.names.trim().length > 0;
      const apellidoValido = !!resultado.lastNames && resultado.lastNames.trim().length > 0;

      if (docValido && nombreValido && apellidoValido) {
        // Éxito completo del frente
        setForm((f) => ({
          ...f,
          numeroCedula: resultado.documentNumber || f.numeroCedula,
          nombres: resultado.names || f.nombres,
          apellidos: resultado.lastNames || f.apellidos,
        }));
        setDatosFrente({
          documentNumber: resultado.documentNumber!,
          names: resultado.names!,
          lastNames: resultado.lastNames!,
        });
        setErrorCaptura(null);
      } else {
        // Falta algún campo clave en la primera cara
        let motivo = 'La cédula no está bien encuadrada o no es legible.';
        if (!nombreValido && !docValido) {
          motivo = 'No se pudo leer la información de la cédula. Asegúrate de encuadrar el frente completo con buena luz y sin sombras.';
        } else if (!nombreValido) {
          motivo = 'No se pudo leer el nombre (el reflejo del holograma o la sombra lo tapó). Por favor inclina un poco la cédula para evitar el brillo y vuelve a capturar.';
        } else if (!docValido) {
          motivo = 'No se pudo leer el número de documento. Asegúrate de que la parte superior de la cédula esté visible y nítida.';
        } else if (!apellidoValido) {
          motivo = 'No se pudieron leer los apellidos. Asegúrate de que toda la cédula esté completa dentro del marco.';
        }
        setErrorCaptura(motivo);
      }
    } else {
      // Lado reverso
      const datosReversoValidos =
        !!resultado.birthDate || !!resultado.expeditionDate || !!resultado.bloodType || !!resultado.gender;

      if (datosReversoValidos) {
        setForm((f) => ({
          ...f,
          numeroCedula: resultado.documentNumber || f.numeroCedula,
          fechaNacimiento: resultado.birthDate || f.fechaNacimiento,
          tipoSangre: resultado.bloodType || f.tipoSangre,
          fechaExpedicion: resultado.expeditionDate || f.fechaExpedicion,
          lugarExpedicion: resultado.expeditionPlace || f.lugarExpedicion,
          genero: resultado.gender || f.genero,
        }));
        setCameraVisible(false);
        setLado('frente');
        setDatosFrente(null);
        setErrorCaptura(null);

        // Animar banner de éxito
        Animated.sequence([
          Animated.timing(bannerOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
          Animated.delay(2500),
          Animated.timing(bannerOpacity, { toValue: 0, duration: 400, useNativeDriver: true }),
        ]).start();
      } else {
        setErrorCaptura(
          'No se pudieron leer los datos del reverso. Por favor encuadra bien la huella y el código de barras con buena iluminación.',
        );
      }
    }
  };

  const alReintentar = () => {
    setErrorCaptura(null);
    reiniciar();
  };

  const alContinuarReverso = () => {
    setLado('reverso');
    setErrorCaptura(null);
    setDatosFrente(null);
    reiniciar();
  };

  const alCerrarCamara = () => {
    setCameraVisible(false);
    setLado('frente');
    setDatosFrente(null);
    setErrorCaptura(null);
    reiniciar();
  };

  const insets = useSafeAreaInsets();
  const topInset = Platform.OS === 'ios'
    ? Math.max(insets.top, 50)
    : (StatusBar.currentHeight || insets.top || 16);

  const formValido = form.numeroCedula.trim().length >= 6 || form.nombres.trim().length > 0;

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      {/* Cabecera */}
      <View style={styles.header}>
        <Pressable onPress={onCancelar} style={styles.btnAtras} accessibilityRole="button" accessibilityLabel="Volver">
          <MaterialCommunityIcons name="arrow-left" size={24} color={colores.azulProfundo} />
        </Pressable>
        <Text style={styles.titulo}>Escanear Cédula</Text>
      </View>

      {/* Botón de cámara */}
      <Pressable
        style={styles.tarjetaCamara}
        onPress={() => { reiniciar(); setCameraVisible(true); }}
        accessibilityRole="button"
        accessibilityLabel="Abrir cámara para escanear cédula"
      >
        <View style={styles.iconoCamara}>
          <MaterialCommunityIcons name="card-account-details-outline" size={36} color={colores.azul} />
        </View>
        <View style={styles.tarjetaTexto}>
          <Text style={styles.tarjetaTitulo}>Escanear con cámara</Text>
          <Text style={styles.tarjetaSub}>Detecta automáticamente nombres, apellidos y número</Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={22} color={colores.azulMedio} />
      </Pressable>

      {/* Banner de éxito */}
      <Animated.View style={[styles.bannerExito, { opacity: bannerOpacity }]}>
        <MaterialCommunityIcons name="check-circle" size={20} color="#2E7D32" />
        <Text style={styles.bannerTexto}>¡Datos extraídos correctamente! Revise y confirme.</Text>
      </Animated.View>

      {/* Divider */}
      <View style={styles.divider}>
        <View style={styles.linea} />
        <Text style={styles.oTexto}>o complete manualmente</Text>
        <View style={styles.linea} />
      </View>

      {/* Campos prellenados / manuales */}
      <CampoTexto
        etiqueta="Número de cédula"
        icono="card-account-details"
        placeholder="Ej: 1032456789"
        value={form.numeroCedula}
        onChangeText={(v) => setForm((f) => ({ ...f, numeroCedula: v }))}
        keyboardType="numeric"
      />
      <CampoTexto
        etiqueta="Nombres"
        icono="account-outline"
        placeholder="Ej: JUAN CARLOS"
        value={form.nombres}
        onChangeText={(v) => setForm((f) => ({ ...f, nombres: v }))}
        autoCapitalize="characters"
      />
      <CampoTexto
        etiqueta="Apellidos"
        icono="account-outline"
        placeholder="Ej: PEREZ GOMEZ"
        value={form.apellidos}
        onChangeText={(v) => setForm((f) => ({ ...f, apellidos: v }))}
        autoCapitalize="characters"
      />

      <View style={styles.botones}>
        <Boton
          texto="Confirmar datos"
          onPress={() => onGuardar(form)}
          deshabilitado={!formValido}
        />
        <Boton
          texto="Cancelar"
          variante="secundario"
          onPress={onCancelar}
        />
      </View>

      <Modal
        visible={cameraVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setCameraVisible(false)}
      >
        <StatusBar barStyle="light-content" backgroundColor={colores.azulProfundo} />
        <View style={styles.modalContainer}>
          <View style={[styles.modalHeader, { paddingTop: topInset }]}>
            <View style={styles.modalHeaderContenido}>
              <View style={styles.modalTituloContainer}>
                <Text style={styles.modalTitulo}>Fotografía tu cédula</Text>
                <Text style={styles.modalSubtitulo}>
                  {lado === 'frente' ? 'Lado 1 de 2: Frente' : 'Lado 2 de 2: Reverso'}
                </Text>
              </View>
              <Pressable
                onPress={alCerrarCamara}
                style={styles.cerrar}
                hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
                accessibilityRole="button"
                accessibilityLabel="Cerrar cámara"
              >
                <MaterialCommunityIcons name="close" size={24} color={colores.blanco} />
              </Pressable>
            </View>
          </View>
          <View style={{ flex: 1, backgroundColor: '#000' }}>
            <CamaraCedula
              procesando={estado === 'procesando'}
              onFotoCapturada={alCapturar}
              lado={lado}
              errorMensaje={errorCaptura}
              onReintentar={alReintentar}
              datosFrenteExito={lado === 'frente' ? datosFrente : null}
              onContinuarReverso={alContinuarReverso}
            />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, backgroundColor: colores.fondo, flexGrow: 1 },

  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 24, gap: 12 },
  btnAtras: { padding: 4 },
  titulo: { fontSize: 22, fontWeight: '700', color: colores.azulProfundo },

  tarjetaCamara: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colores.espuma,
    borderWidth: 1.5,
    borderColor: colores.azulMedio,
    borderRadius: radio.tarjeta,
    padding: 16,
    marginBottom: 8,
  },
  iconoCamara: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colores.blanco,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colores.borde,
  },
  tarjetaTexto: { flex: 1 },
  tarjetaTitulo: { fontSize: 16, fontWeight: '700', color: colores.azulProfundo },
  tarjetaSub: { fontSize: 13, color: colores.textoSuave, marginTop: 3 },

  bannerExito: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    padding: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#A5D6A7',
  },
  bannerTexto: { flex: 1, fontSize: 13, color: '#1B5E20', fontWeight: '500' },

  divider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 20 },
  linea: { flex: 1, height: 1, backgroundColor: colores.borde },
  oTexto: { fontSize: 13, color: colores.textoSuave },

  botones: { gap: 12, marginTop: 8 },

  // Modal
  modalContainer: { flex: 1, backgroundColor: '#000' },
  modalHeader: {
    backgroundColor: colores.azulProfundo,
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.12)',
  },
  modalHeaderContenido: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
  },
  modalTituloContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  modalTitulo: {
    color: colores.blanco,
    fontSize: 18,
    fontWeight: '700',
  },
  modalSubtitulo: {
    color: colores.celeste,
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
  },
  cerrar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
});
