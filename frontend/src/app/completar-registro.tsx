import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import type { RolRegistrable } from '@/features/auth/domain/tipos';
import { useAuth } from '@/features/auth/application/AuthContext';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { Casilla } from '@/core/ui/Casilla';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { SelectorRol } from '@/core/ui/SelectorRol';
import { colores } from '@/core/ui/tema';
import { useDocumentos } from '@/core/legal/useDocumentos';

// Primer ingreso con Google: la cuenta existe pero no tiene rol ni aceptaciones (RF-29, RF-30).
export default function CompletarRegistro() {
  const { user, completarRegistro, logout } = useAuth();
  const { deTipo } = useDocumentos();

  const [rol, setRol] = useState<RolRegistrable | null>(null);
  // No premarcadas (RF-02).
  const [aceptaTerminos, setAceptaTerminos] = useState(false);
  const [aceptaPrivacidad, setAceptaPrivacidad] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);

  const valido = rol !== null && aceptaTerminos && aceptaPrivacidad;

  const continuar = async () => {
    if (!rol) return;
    setEnviando(true);
    setError(null);
    try {
      await completarRegistro(rol, aceptaTerminos, aceptaPrivacidad);
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  return (
    <FondoLavado titulo="Completa tu registro" subtitulo="Solo falta un paso para empezar">
      <Text style={styles.hola}>
        Hola, <Text style={styles.correo}>{user?.email}</Text>
      </Text>
      {error ? <Aviso texto={error} /> : null}

      <SelectorRol valor={rol} onCambiar={setRol} />

      <Casilla marcada={aceptaTerminos} onCambiar={setAceptaTerminos}>
        Acepto los{' '}
        <Text style={styles.enlace} onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: deTipo('terminos')?.slug ?? 'terminos-clientes' } })}>
          términos y condiciones
        </Text>
      </Casilla>
      <Casilla marcada={aceptaPrivacidad} onCambiar={setAceptaPrivacidad}>
        Acepto la{' '}
        <Text style={styles.enlace} onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: deTipo('privacidad')?.slug ?? 'politica-tratamiento-datos' } })}>
          política de privacidad
        </Text>
      </Casilla>

      <View style={styles.botones}>
        <Boton texto="Continuar" onPress={continuar} cargando={enviando} deshabilitado={!valido || saliendo} />
        <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} deshabilitado={enviando} />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  hola: { marginTop: -8, marginBottom: 18, fontSize: 15, color: colores.textoSuave },
  correo: { fontWeight: '700', color: colores.texto },
  enlace: { color: colores.azul, fontWeight: '700' },
  botones: { marginTop: 8, gap: 12 },
});
