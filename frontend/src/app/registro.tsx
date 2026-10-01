import { Link, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import type { RolRegistrable } from '@/features/auth/domain/tipos';
import { useAuth } from '@/features/auth/application/AuthContext';
import { esCorreoValido, MSG_PASSWORD, PASSWORD_REGEX } from '@/features/auth/domain/validacion';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { Casilla } from '@/core/ui/Casilla';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { SelectorRol } from '@/core/ui/SelectorRol';
import { colores } from '@/core/ui/tema';
import { useDocumentos } from '@/core/legal/useDocumentos';

export default function Registro() {
  const { register } = useAuth();
  const { deTipo } = useDocumentos();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rol, setRol] = useState<RolRegistrable | null>(null);
  // No premarcadas (RF-02).
  const [aceptaTerminos, setAceptaTerminos] = useState(false);
  const [aceptaPrivacidad, setAceptaPrivacidad] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const passwordValida = PASSWORD_REGEX.test(password);
  const valido = esCorreoValido(email) && passwordValida && rol !== null && aceptaTerminos && aceptaPrivacidad;

  const crearCuenta = async () => {
    if (!rol) return;
    setEnviando(true);
    setError(null);
    try {
      await register({ email, password, rol, aceptaTerminos, aceptaPrivacidad });
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  return (
    <FondoLavado titulo="Crea tu cuenta" subtitulo="Regístrate en menos de un minuto">
      {error ? <Aviso texto={error} /> : null}

      <CampoTexto
        etiqueta="Correo electrónico"
        icono="email-outline"
        placeholder="tucorreo@ejemplo.com"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setError(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
      />
      <CampoTexto
        etiqueta="Contraseña"
        icono="lock-outline"
        placeholder="Crea una contraseña"
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          setError(null);
        }}
        esContrasena
        autoComplete="new-password"
        textContentType="newPassword"
        ayuda={password === '' || passwordValida ? 'Mínimo 8 caracteres, con letras y números' : MSG_PASSWORD}
        ayudaError={password !== '' && !passwordValida}
      />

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

      <View style={styles.boton}>
        <Boton texto="Crear cuenta" onPress={crearCuenta} cargando={enviando} deshabilitado={!valido} />
      </View>

      <View style={styles.pie}>
        <Text style={styles.pieTexto}>¿Ya tienes cuenta? </Text>
        <Link href="/login" replace style={styles.enlace}>
          Inicia sesión
        </Link>
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  enlace: { color: colores.azul, fontWeight: '700' },
  boton: { marginTop: 8 },
  pie: { flexDirection: 'row', justifyContent: 'center', marginTop: 20 },
  pieTexto: { fontSize: 14, color: colores.textoSuave },
});
