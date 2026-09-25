import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { mensajeDeError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { CampoTexto } from '../ui/CampoTexto';
import { FondoLavado } from '../ui/FondoLavado';

export default function Login() {
  const { login, aviso, limpiarAviso } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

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

  return (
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
        <Boton texto="Iniciar sesión" onPress={entrar} cargando={enviando} deshabilitado={!completo} />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  boton: { marginTop: 8 },
});
