import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { aceptar, estadoAceptacion } from '@/core/legal/aceptaciones';
import { useDocumentos } from '@/core/legal/useDocumentos';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { Casilla } from '@/core/ui/Casilla';
import { colores } from '@/core/ui/tema';

type Paso = 'consultando' | 'pedir' | 'noAutorizo' | 'autorizada';

// Pide la autorización de datos biométricos ANTES de mostrar lo que captura cédula o rostro
// (HU32, RF-15, RF-17, CA-05, CA-07). Envuelve los botones de HU02 y HU31 sin cambiarlos (RF-18, DD-5).
export function ConAutorizacionBiometrica({ children }: { children: ReactNode }) {
  const { deTipo } = useDocumentos();
  const [paso, setPaso] = useState<Paso>('consultando');
  const [marcada, setMarcada] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    estadoAceptacion('biometria')
      .then((estado) => vigente && setPaso(estado.aceptada ? 'autorizada' : 'pedir'))
      .catch((e: unknown) => vigente && setError(mensajeDeError(e)));
    return () => {
      vigente = false;
    };
  }, [intento]);

  const autorizar = async () => {
    setEnviando(true);
    setError(null);
    try {
      await aceptar('biometria');
      setPaso('autorizada');
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setEnviando(false);
    }
  };

  if (paso === 'autorizada') return <>{children}</>;

  if (paso === 'consultando') {
    return error ? (
      <View style={styles.caja}>
        <Aviso texto={error} />
        <Boton
          texto="Reintentar"
          variante="secundario"
          onPress={() => {
            setError(null);
            setIntento((i) => i + 1);
          }}
        />
      </View>
    ) : (
      <ActivityIndicator color={colores.azul} style={styles.cargando} />
    );
  }

  const documento = deTipo('biometria');

  return (
    <View style={styles.caja}>
      <View style={styles.titulo}>
        <MaterialCommunityIcons name="face-recognition" size={22} color={colores.azulProfundo} />
        <Text style={styles.tituloTexto}>Autorización de datos biométricos</Text>
      </View>
      <Text style={styles.texto}>
        Para verificar tu identidad y tu mayoría de edad usamos la foto de tu cédula, una foto de tu rostro y una
        prueba de vida. Son <Text style={styles.negrita}>datos sensibles</Text> y autorizarlo es{' '}
        <Text style={styles.negrita}>facultativo</Text>. Los procesa Didit, en la Unión Europea, y las fotos se borran
        30 días después de la verificación.
      </Text>
      {documento ? (
        <Text
          style={styles.enlace}
          onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: documento.slug } })}
        >
          Leer la autorización completa
        </Text>
      ) : null}

      {paso === 'noAutorizo' ? (
        <Aviso
          tipo="info"
          texto="Autorizar es facultativo. Sin esta autorización no podemos verificar tu identidad y no podrás usar el servicio. Puedes volver cuando quieras o cerrar sesión."
        />
      ) : null}
      {error ? <Aviso texto={error} /> : null}

      <Casilla marcada={marcada} onCambiar={setMarcada}>
        Autorizo el tratamiento de mis datos biométricos para verificar mi identidad y mi mayoría de edad.
      </Casilla>
      <View style={styles.botones}>
        <Boton texto="Autorizar y continuar" onPress={autorizar} cargando={enviando} deshabilitado={!marcada} />
        {paso === 'pedir' ? (
          <Boton texto="Ahora no" variante="secundario" onPress={() => setPaso('noAutorizo')} deshabilitado={enviando} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: {
    backgroundColor: colores.blanco,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 16,
    marginVertical: 8,
  },
  cargando: { marginVertical: 16 },
  titulo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  // flex: 1 para que el título se parta en dos líneas en vez de salirse del recuadro.
  tituloTexto: { flex: 1, fontSize: 16, fontWeight: '700', color: colores.azulProfundo },
  texto: { fontSize: 14, lineHeight: 21, color: colores.texto, marginBottom: 8 },
  negrita: { fontWeight: '700' },
  enlace: { fontSize: 14, fontWeight: '700', color: colores.azul, marginBottom: 12 },
  botones: { gap: 10, marginTop: 4 },
});
