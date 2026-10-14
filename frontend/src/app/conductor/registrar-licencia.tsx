import React, { useState } from 'react';
import { StyleSheet, Text, View, ScrollView, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { Boton } from '@/core/ui/Boton';
import { Aviso } from '@/core/ui/Aviso';
import { colores } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import { ConAutorizacionBiometrica } from '@/features/legal/ConAutorizacionBiometrica';
import { BotonLicenciaDidit } from '@/features/didit/presentation/BotonLicenciaDidit';
import type { DiditLicenciaVerifyResult } from '@/features/didit/infrastructure/didit-licencia-api';

export default function RegistrarLicenciaScreen() {
  const router = useRouter();
  const { user, refrescarUsuario } = useAuth();
  const [error, setError] = useState<string | null>(null);

  // Prerrequisito HU31: Identidad biométrica (cédula + rostro) verificada
  const identidadVerificada = Boolean(user?.identidadVerificada);

  const alVerificarLicenciaExitosa = async (resultado: DiditLicenciaVerifyResult) => {
    try {
      await refrescarUsuario();
      Alert.alert(
        '¡Licencia Validada!',
        resultado.mensaje ||
          'Tu licencia fue validada correctamente y tu perfil ha pasado a estado "Pendiente de verificación" mientras se consultan antecedentes.',
        [
          {
            text: 'Ir a mi perfil',
            onPress: () => router.replace('/(app)/perfil' as never),
          },
        ],
      );
    } catch {
      router.replace('/(app)/perfil' as never);
    }
  };

  // Si no cumple el prerrequisito HU31
  if (!identidadVerificada) {
    return (
      <FondoLavado titulo="Identidad Requerida" subtitulo="Prerrequisito de seguridad">
        <View style={styles.cardBloqueada}>
          <MaterialCommunityIcons name="shield-alert-outline" size={48} color="#D32F2F" />
          <Text style={styles.tituloBloqueado}>Verificación previa obligatoria</Text>
          <Text style={styles.descripcionBloqueado}>
            Por motivos de seguridad y normatividad, antes de registrar tu licencia de conducción debes haber
            completado con éxito la verificación de identidad (cédula y prueba de vida facial).
          </Text>
          <Boton
            texto="Verificar mi identidad ahora"
            onPress={() => router.replace('/verifica-identidad' as never)}
          />
        </View>
      </FondoLavado>
    );
  }

  return (
    <FondoLavado
      titulo="Licencia de Conducción"
      subtitulo="Habilita tu disponibilidad como conductor"
    >
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {error ? <Aviso texto={error} /> : null}

        {/* Tarjeta de Requisitos */}
        <View style={styles.cardRequisitos}>
          <View style={styles.headerRequisitos}>
            <MaterialCommunityIcons
              name="card-account-details-outline"
              size={28}
              color={colores.azul}
            />
            <Text style={styles.tituloRequisitos}>Requisitos para la validación</Text>
          </View>

          <Text style={styles.descripcionRequisitos}>
            Escanearemos tu licencia física original mediante Didit para extraer de forma segura tu categoría y
            vigencia:
          </Text>

          <View style={styles.itemRequisito}>
            <MaterialCommunityIcons name="check-circle" size={20} color="#2E7D32" />
            <Text style={styles.textoItem}>
              <Text style={styles.textoNegrita}>Vigente: </Text>
              Debe encontrarse al día y expedida en Colombia.
            </Text>
          </View>

          <View style={styles.itemRequisito}>
            <MaterialCommunityIcons name="check-circle" size={20} color="#2E7D32" />
            <Text style={styles.textoItem}>
              <Text style={styles.textoNegrita}>Categoría para autos: </Text>
              Mínimo B1 (particular) o C1 (público) autorizada.
            </Text>
          </View>

          <View style={styles.itemRequisito}>
            <MaterialCommunityIcons name="check-circle" size={20} color="#2E7D32" />
            <Text style={styles.textoItem}>
              <Text style={styles.textoNegrita}>Titular idéntico: </Text>
              El número debe coincidir exactamente con tu cédula verificada.
            </Text>
          </View>

          {/* Consejo para la captura automática de Didit */}
          <View style={styles.cardConsejo}>
            <MaterialCommunityIcons name="lightbulb-on-outline" size={20} color="#E65100" />
            <View style={{ flex: 1 }}>
              <Text style={styles.tituloConsejo}>Recomendación para enfocar:</Text>
              <Text style={styles.textoConsejo}>
                Didit toma la foto de forma automática en cuanto detecta el marco de la tarjeta.
                Coloca tu licencia sobre una mesa bien iluminada y sin brillos antes de enfocar con el celular.
              </Text>
            </View>
          </View>
        </View>

        {/* Botón de Escaneo con Didit */}
        <ConAutorizacionBiometrica>
          <BotonLicenciaDidit
            texto="Escanear licencia con Didit"
            onIniciar={() => setError(null)}
            onVerificacionExitosa={alVerificarLicenciaExitosa}
            onVerificacionFallida={(msg) => setError(msg)}
          />
        </ConAutorizacionBiometrica>

        <View style={styles.botonesInferiores}>
          <Boton
            texto="Volver a mi perfil"
            variante="secundario"
            onPress={() => router.replace('/(app)/perfil' as never)}
          />
        </View>
      </ScrollView>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 24,
  },
  cardBloqueada: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 16,
    marginTop: 20,
    borderWidth: 1,
    borderColor: '#FFCDD2',
    elevation: 3,
    shadowColor: '#D32F2F',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  tituloBloqueado: {
    fontSize: 18,
    fontWeight: '700',
    color: '#D32F2F',
    textAlign: 'center',
  },
  descripcionBloqueado: {
    fontSize: 14,
    lineHeight: 22,
    color: colores.texto,
    textAlign: 'center',
  },
  cardRequisitos: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    gap: 12,
    marginVertical: 14,
    borderWidth: 1,
    borderColor: colores.borde,
    elevation: 2,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  headerRequisitos: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tituloRequisitos: {
    fontSize: 16,
    fontWeight: '700',
    color: colores.azulProfundo,
  },
  descripcionRequisitos: {
    fontSize: 14,
    lineHeight: 20,
    color: colores.textoSuave,
  },
  itemRequisito: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 4,
  },
  textoItem: {
    fontSize: 13,
    lineHeight: 18,
    color: colores.texto,
    flex: 1,
  },
  textoNegrita: {
    fontWeight: '700',
    color: colores.azulProfundo,
  },
  cardConsejo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFF8E1',
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#FFE082',
  },
  tituloConsejo: {
    fontSize: 12,
    fontWeight: '700',
    color: '#E65100',
    marginBottom: 2,
  },
  textoConsejo: {
    fontSize: 12,
    lineHeight: 17,
    color: '#795548',
  },
  botonesInferiores: {
    marginTop: 16,
  },
});
