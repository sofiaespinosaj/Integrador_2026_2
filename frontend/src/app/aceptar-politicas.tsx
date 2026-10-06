import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { aceptar, obtenerPendientes, type DocumentoPendiente } from '@/core/legal/aceptaciones';
import type { TipoDocumento } from '@/core/legal/documentos';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { Casilla } from '@/core/ui/Casilla';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { EnlaceEliminarCuenta } from '@/features/cuenta/presentation/EnlaceEliminarCuenta';
import { colores } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';

// Estado politicasPendientes (HU32, RF-12 a RF-14): una casilla NO premarcada por documento
// que cambió, con su versión nueva; o cerrar sesión.
export default function AceptarPoliticas() {
  const { refrescarUsuario, logout } = useAuth();
  const [pendientes, setPendientes] = useState<DocumentoPendiente[] | null>(null);
  const [marcadas, setMarcadas] = useState<ReadonlySet<TipoDocumento>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    obtenerPendientes()
      .then((docs) => vigente && setPendientes(docs))
      .catch((e: unknown) => vigente && setError(mensajeDeError(e)));
    return () => {
      vigente = false;
    };
  }, [intento]);

  const marcar = (tipo: TipoDocumento, marcada: boolean) =>
    setMarcadas((actuales) => {
      const siguientes = new Set(actuales);
      if (marcada) siguientes.add(tipo);
      else siguientes.delete(tipo);
      return siguientes;
    });

  const todas = pendientes !== null && pendientes.length > 0 && pendientes.every((p) => marcadas.has(p.tipo));

  const aceptarYContinuar = async () => {
    if (!pendientes) return;
    setEnviando(true);
    setError(null);
    try {
      for (const p of pendientes) await aceptar(p.tipo);
      // La sesión renovada ya no trae pendientes: AuthContext pasa al siguiente estado.
      await refrescarUsuario();
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  const reintentar = () => {
    setError(null);
    setIntento((i) => i + 1);
  };

  return (
    <FondoLavado titulo="Actualizamos nuestras políticas" subtitulo="Revísalas para seguir usando la app">
      {error ? <Aviso texto={error} /> : null}

      {pendientes === null && !error ? (
        <ActivityIndicator size="large" color={colores.azul} style={styles.cargando} />
      ) : null}
      {pendientes === null && error ? <Boton texto="Reintentar" variante="secundario" onPress={reintentar} /> : null}

      {pendientes?.map((p) => (
        <View key={p.tipo} style={styles.documento}>
          <Text style={styles.cambio}>
            {p.versionAceptada
              ? `Cambió de la versión ${p.versionAceptada} a la ${p.versionVigente}.`
              : `Versión ${p.versionVigente}; aún no la habías aceptado.`}
          </Text>
          <Casilla marcada={marcadas.has(p.tipo)} onCambiar={(m) => marcar(p.tipo, m)}>
            He leído y acepto la nueva versión de{' '}
            <Text
              style={styles.enlace}
              onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: p.slug } })}
            >
              {p.titulo}
            </Text>
          </Casilla>
        </View>
      ))}

      <View style={styles.botones}>
        <Boton
          texto="Aceptar y continuar"
          onPress={aceptarYContinuar}
          cargando={enviando}
          deshabilitado={!todas || saliendo}
        />
        <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} deshabilitado={enviando} />
        <EnlaceEliminarCuenta />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  cargando: { marginVertical: 24 },
  documento: { marginBottom: 8 },
  cambio: { fontSize: 13, color: colores.textoSuave, marginBottom: 8 },
  enlace: { color: colores.azul, fontWeight: '700' },
  botones: { marginTop: 12, gap: 12 },
});
