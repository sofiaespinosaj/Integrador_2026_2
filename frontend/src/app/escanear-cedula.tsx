import { router } from 'expo-router';
import { SafeAreaView, StyleSheet } from 'react-native';
import { colores } from '@/core/ui/tema';
import { PantallaEscanearCedula } from '@/features/ocr/presentation/PantallaEscanearCedula';

/**
 * Ruta: /escanear-cedula
 * Pantalla completa de escaneo de cédula colombiana con cámara + OCR.
 * Al confirmar los datos, los pasa de regreso a la pantalla anterior
 * usando params de navegación de Expo Router.
 */
export default function EscanearCedula() {
  const handleGuardar = (datos: { numeroCedula: string; nombres: string; apellidos: string }) => {
    // Regresar a completar-registro pasando los datos via params
    router.replace({
      pathname: '/completar-registro',
      params: {
        numeroCedula: datos.numeroCedula,
        nombres: datos.nombres,
        apellidos: datos.apellidos,
      },
    });
  };

  const handleCancelar = () => {
    router.back();
  };

  return (
    <SafeAreaView style={styles.contenedor}>
      <PantallaEscanearCedula onGuardar={handleGuardar} onCancelar={handleCancelar} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: colores.fondo },
});
