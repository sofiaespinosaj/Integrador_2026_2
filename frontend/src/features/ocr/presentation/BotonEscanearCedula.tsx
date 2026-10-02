import { useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio } from '@/core/ui/tema';
import { useOCR } from '../application/useOCR';
import { CamaraCedula } from './CamaraCedula';
import type { DatosExtraidos } from '../domain/tipos';

interface Props {
  /** Se llama cuando el OCR extrae los datos correctamente. */
  onDatosExtraidos: (datos: DatosExtraidos) => void;
}

/**
 * Botón que abre un Modal con la cámara de cédula.
 * Al capturar y procesar exitosamente, cierra el modal y llama a `onDatosExtraidos`.
 * Si falla, muestra un Alert con opción de reintentar.
 */
export function BotonEscanearCedula({ onDatosExtraidos }: Props) {
  const [modalVisible, setModalVisible] = useState(false);
  const [lado, setLado] = useState<'frente' | 'reverso'>('frente');
  const datosAcumuladosRef = useRef<Partial<DatosExtraidos>>({});
  const [datosFrenteDetectados, setDatosFrenteDetectados] = useState<{
    documentNumber: string;
    names: string;
    lastNames: string;
  } | null>(null);
  const [errorCaptura, setErrorCaptura] = useState<string | null>(null);
  const { estado, escanear, reiniciar } = useOCR();
  const insets = useSafeAreaInsets();

  // En iOS, asegurarse de que el padding superior sea suficiente para la Dynamic Island / notch
  const topInset = Platform.OS === 'ios'
    ? Math.max(insets.top, 50)
    : (StatusBar.currentHeight || insets.top || 16);

  const abrirCamara = () => {
    setLado('frente');
    datosAcumuladosRef.current = {};
    setDatosFrenteDetectados(null);
    setErrorCaptura(null);
    reiniciar();
    setModalVisible(true);
  };

  const cerrarCamara = () => {
    setModalVisible(false);
    setLado('frente');
    datosAcumuladosRef.current = {};
    setDatosFrenteDetectados(null);
    setErrorCaptura(null);
    reiniciar();
  };

  const alCapturarFoto = async (uri: string) => {
    setErrorCaptura(null);
    const resultado = await escanear(uri);
    if (resultado) {
      const prev = datosAcumuladosRef.current;
      const nuevosDatos: DatosExtraidos = {
        documentNumber: resultado.documentNumber || prev.documentNumber || '',
        names: resultado.names || prev.names || '',
        lastNames: resultado.lastNames || prev.lastNames || '',
        birthDate: resultado.birthDate || prev.birthDate || null,
        bloodType: resultado.bloodType || prev.bloodType || null,
        expeditionDate: resultado.expeditionDate || prev.expeditionDate || null,
        expeditionPlace: resultado.expeditionPlace || prev.expeditionPlace || null,
        gender: resultado.gender || prev.gender || null,
        documentType: (resultado.documentType && resultado.documentType !== 'UNKNOWN')
          ? resultado.documentType
          : (prev.documentType || 'YELLOW_CLASSIC'),
        confidence: Math.max(prev.confidence || 0, resultado.confidence || 0),
      };

      datosAcumuladosRef.current = nuevosDatos;

      if (lado === 'frente') {
        const docValido = !!resultado.documentNumber && resultado.documentNumber.length >= 6;
        const nombreValido = !!resultado.names && resultado.names.trim().length > 0;
        const apellidoValido = !!resultado.lastNames && resultado.lastNames.trim().length > 0;

        if (docValido && nombreValido && apellidoValido) {
          // Éxito completo del frente
          setDatosFrenteDetectados({
            documentNumber: resultado.documentNumber!,
            names: resultado.names!,
            lastNames: resultado.lastNames!,
          });
          setErrorCaptura(null);
        } else {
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
          setModalVisible(false);
          setLado('frente');
          setDatosFrenteDetectados(null);
          setErrorCaptura(null);
          onDatosExtraidos(nuevosDatos);
        } else {
          setErrorCaptura(
            'No se pudieron leer los datos del reverso. Por favor encuadra bien la huella y el código de barras con buena iluminación.',
          );
        }
      }
    } else {
      setErrorCaptura(
        lado === 'frente'
          ? 'No logramos leer los datos del frente. Asegúrate de enfocar la cédula dentro del marco, con buena iluminación y sin reflejos.'
          : 'No logramos leer el reverso. Asegúrate de enfocar la huella y el código de barras.',
      );
    }
  };

  const alContinuarReverso = () => {
    setLado('reverso');
    setDatosFrenteDetectados(null);
    setErrorCaptura(null);
    reiniciar();
  };

  const alReintentar = () => {
    setErrorCaptura(null);
    reiniciar();
  };

  const procesando = estado === 'procesando';

  return (
    <>
      {/* Botón de escanear en el formulario */}
      <Pressable
        style={styles.boton}
        onPress={abrirCamara}
        accessibilityRole="button"
        accessibilityLabel="Escanear cédula automáticamente"
      >
        <MaterialCommunityIcons name="card-account-details-outline" size={22} color={colores.azul} />
        <Text style={styles.botonTexto}>Escanear cédula</Text>
        <MaterialCommunityIcons name="chevron-right" size={20} color={colores.azulMedio} />
      </Pressable>

      {/* Modal con cámara */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={cerrarCamara}
      >
        <StatusBar barStyle="light-content" backgroundColor={colores.azulProfundo} />
        <View style={styles.modalContenedor}>
          {/* Cabecera del modal protegida de notch e isla dinámica en iOS */}
          <View style={[styles.modalHeader, { paddingTop: topInset }]}>
            <View style={styles.modalHeaderContenido}>
              <View style={styles.modalTituloContainer}>
                <Text style={styles.modalTitulo}>Escanear Cédula</Text>
                <Text style={styles.modalSubtitulo}>
                  {lado === 'frente' ? 'Lado 1 de 2: Frente' : 'Lado 2 de 2: Reverso'}
                </Text>
              </View>

              <Pressable
                onPress={cerrarCamara}
                style={styles.cerrar}
                hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
                accessibilityRole="button"
                accessibilityLabel="Cerrar cámara"
              >
                <MaterialCommunityIcons name="close" size={24} color={colores.blanco} />
              </Pressable>
            </View>
          </View>

          {/* Cámara */}
          <View style={styles.camaraArea}>
            <CamaraCedula
              procesando={procesando}
              onFotoCapturada={alCapturarFoto}
              lado={lado}
              errorMensaje={errorCaptura}
              onReintentar={alReintentar}
              datosFrenteExito={lado === 'frente' ? datosFrenteDetectados : null}
              onContinuarReverso={alContinuarReverso}
            />
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azulMedio,
    backgroundColor: colores.espuma,
    marginBottom: 16,
  },
  botonTexto: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colores.azul,
  },
  modalContenedor: {
    flex: 1,
    backgroundColor: '#000',
  },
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
  camaraArea: {
    flex: 1,
    backgroundColor: '#000',
  },
});
