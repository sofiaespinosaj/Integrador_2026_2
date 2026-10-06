import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { mensajeDeError } from '@/core/api/client';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { EnlaceEliminarCuenta } from '@/features/cuenta/presentation/EnlaceEliminarCuenta';
import { colores } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import { BotonVerificacionDidit } from '@/features/didit/presentation/BotonVerificacionDidit';
import { ConAutorizacionBiometrica } from '@/features/legal/ConAutorizacionBiometrica';

// Estado sinVerificar (HU32, RF-37, CA-21): antes del Home la persona verifica su identidad.
export default function VerificaIdentidad() {
  const router = useRouter();
  const { user, refrescarUsuario, logout } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [saliendo, setSaliendo] = useState(false);

  // Con la verificación aprobada, la sesión renovada trae identidadVerificada y la app pasa al Home o a licencia si es conductor.
  const alVerificar = async () => {
    setError(null);
    try {
      await refrescarUsuario();
      if (user?.role === 'conductor') {
        router.replace('/conductor/registrar-licencia' as never);
      }
    } catch (e) {
      setError(mensajeDeError(e));
    }
  };

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  return (
    <FondoLavado titulo="Verifica tu identidad" subtitulo="Es el último paso para usar la app">
      <Text style={styles.texto}>
        Para prestar el servicio con seguridad verificamos que eres quien dices ser y que eres mayor de edad,
        con una foto de tu cédula, una foto de tu rostro y una prueba de vida.
      </Text>
      {error ? <Aviso texto={error} /> : null}

      <ConAutorizacionBiometrica>
        <BotonVerificacionDidit texto="Verificar identidad con Didit" onVerificacionExitosa={alVerificar} />
      </ConAutorizacionBiometrica>

      <View style={styles.botones}>
        <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} />
        <EnlaceEliminarCuenta />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  texto: { fontSize: 15, lineHeight: 22, color: colores.texto, marginBottom: 4 },
  botones: { marginTop: 12, gap: 12 },
});
