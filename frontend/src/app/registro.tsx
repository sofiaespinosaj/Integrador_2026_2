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
import { FondoLavado } from '@/core/ui/FondoLavado';
import { SelectorRol } from '@/core/ui/SelectorRol';
import { colores } from '@/core/ui/tema';
import { CasillasRegistro } from '@/core/legal/CasillasRegistro';
import type { TipoDocumento } from '@/core/legal/documentos';
import { aceptoTodo } from '@/core/legal/registro';
import { ChatbotWidget } from '@/features/chatbot/presentation/ChatbotWidget';

export default function Registro() {
  const { register } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rol, setRolElegido] = useState<RolRegistrable | null>(null);
  // No premarcadas (RF-08). Al cambiar de rol cambian los documentos, así que se desmarcan todas.
  const [marcadas, setMarcadas] = useState<ReadonlySet<TipoDocumento>>(new Set());
  const setRol = (nuevo: RolRegistrable) => {
    setRolElegido(nuevo);
    setMarcadas(new Set());
  };
  const marcar = (tipo: TipoDocumento, marcada: boolean) =>
    setMarcadas((actuales) => {
      const siguientes = new Set(actuales);
      if (marcada) siguientes.add(tipo);
      else siguientes.delete(tipo);
      return siguientes;
    });
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const passwordValida = PASSWORD_REGEX.test(password);
  const valido = esCorreoValido(email) && passwordValida && aceptoTodo(rol, marcadas);

  const crearCuenta = async () => {
    if (!rol) return;
    setEnviando(true);
    setError(null);
    try {
      await register({ email, password, rol, aceptaciones: [...marcadas] });
      if (rol === 'lavadero') {
        router.replace('/lavadero/registro' as any);
      }
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  return (
    <View style={styles.contenedor}>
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

        <CasillasRegistro rol={rol} marcadas={marcadas} onCambiar={marcar} />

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

      <ChatbotWidget />
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1 },
  enlace: { color: colores.azul, fontWeight: '700' },
  boton: { marginTop: 8 },
  pie: { flexDirection: 'row', justifyContent: 'center', marginTop: 20, marginBottom: 64 },
  pieTexto: { fontSize: 14, color: colores.textoSuave },
});
