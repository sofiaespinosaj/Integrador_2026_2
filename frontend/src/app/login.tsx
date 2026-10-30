import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { MSG_ERROR_GOOGLE, MSG_GOOGLE_REQUIERE_TUNEL } from '@/features/auth/infrastructure/google';
import { MSG_GOOGLE_NO_CONFIGURADO } from '@/core/lib/supabase';
import { useAuth } from '@/features/auth/application/AuthContext';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores } from '@/core/ui/tema';
import { ChatbotWidget } from '@/features/chatbot/presentation/ChatbotWidget';

export default function Login() {
  const { login, loginConGoogle, aviso, limpiarAviso } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [conGoogle, setConGoogle] = useState(false);

  const completo = email.trim() !== '' && password !== '';

  const alEscribir = (set: (v: string) => void) => (valor: string) => {
    set(valor);
    setError(null);
    if (aviso) limpiarAviso();
  };

  const entrar = async () => {
    setEnviando(true);
    setError(null);
    try {
      await login(email, password);
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  const entrarConGoogle = async () => {
    setConGoogle(true);
    setError(null);
    if (aviso) limpiarAviso();
    try {
      await loginConGoogle();
    } catch (e) {
      const conocidos = [MSG_GOOGLE_NO_CONFIGURADO, MSG_GOOGLE_REQUIERE_TUNEL];
      setError(e instanceof Error && conocidos.includes(e.message) ? e.message : MSG_ERROR_GOOGLE);
    } finally {
      setConGoogle(false);
    }
  };

  return (
    <View style={styles.contenedor}>
      <FondoLavado titulo="Bienvenido de nuevo" subtitulo="Inicia sesión para agendar tu próximo lavado">
        {aviso ? <Aviso texto={aviso} tipo="info" /> : null}
        {error ? <Aviso texto={error} /> : null}

        <CampoTexto
          etiqueta="Correo electrónico"
          icono="email-outline"
          placeholder="tucorreo@ejemplo.com"
          value={email}
          onChangeText={alEscribir(setEmail)}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
        />
        <CampoTexto
          etiqueta="Contraseña"
          icono="lock-outline"
          placeholder="Tu contraseña"
          value={password}
          onChangeText={alEscribir(setPassword)}
          esContrasena
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => completo && void entrar()}
        />

        <View style={styles.boton}>
          <Boton texto="Iniciar sesión" onPress={entrar} cargando={enviando} deshabilitado={!completo || conGoogle} />
        </View>

        <View style={styles.separador}>
          <View style={styles.linea} />
          <Text style={styles.separadorTexto}>o</Text>
          <View style={styles.linea} />
        </View>

        <Boton
          texto="Continuar con Google"
          icono="google"
          variante="secundario"
          onPress={entrarConGoogle}
          cargando={conGoogle}
          deshabilitado={enviando}
        />

        <View style={styles.pie}>
          <Text style={styles.pieTexto}>¿No tienes cuenta? </Text>
          <Link href="/registro" style={styles.enlace}>
            Crea una
          </Link>
        </View>
      </FondoLavado>

      <ChatbotWidget />
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1 },
  boton: { marginTop: 8 },
  separador: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 18 },
  linea: { flex: 1, height: 1, backgroundColor: colores.borde },
  separadorTexto: { fontSize: 14, color: colores.textoSuave },
  pie: { flexDirection: 'row', justifyContent: 'center', marginTop: 20, marginBottom: 64 },
  pieTexto: { fontSize: 14, color: colores.textoSuave },
  enlace: { fontSize: 14, color: colores.azul, fontWeight: '700' },
});
