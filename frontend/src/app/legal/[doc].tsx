import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { obtenerDocumento, type DocumentoConContenido } from '@/core/legal/documentos';
import { fechaLegible } from '@/core/legal/fecha';
import { MarkdownLegal } from '@/core/legal/MarkdownLegal';
import { urlPublica } from '@/core/legal/urlPublica';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores } from '@/core/ui/tema';

// Visor de un documento legal vigente (HU32, RF-06). `doc` es el slug que devuelve GET /legal.
export default function DocumentoLegal() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const [intento, setIntento] = useState(0);
  // El resultado recuerda a qué carga pertenece: si cambia el documento o se reintenta, se muestra «cargando».
  const [resultado, setResultado] = useState<{
    clave: string;
    documento?: DocumentoConContenido;
    error?: string;
  } | null>(null);
  const clave = `${doc}#${intento}`;

  useEffect(() => {
    let vigente = true;
    obtenerDocumento(doc)
      .then((documento) => vigente && setResultado({ clave, documento }))
      .catch((e: unknown) => vigente && setResultado({ clave, error: mensajeDeError(e) }));
    return () => {
      vigente = false;
    };
  }, [doc, clave]);

  const actual = resultado?.clave === clave ? resultado : null;
  const documento = actual?.documento ?? null;
  const error = actual?.error ?? null;
  const cargar = useCallback(() => setIntento((i) => i + 1), []);
  const web = urlPublica(doc);

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: documento?.titulo ?? 'Documento',
          headerTintColor: colores.blanco,
          headerStyle: { backgroundColor: colores.azul },
          headerBackTitle: 'Volver',
        }}
      />
      <ScrollView style={styles.raiz} contentContainerStyle={styles.contenido}>
        {error ? (
          <>
            <Aviso texto={error} />
            <Boton texto="Reintentar" variante="secundario" onPress={cargar} />
          </>
        ) : !documento ? (
          <ActivityIndicator size="large" color={colores.azul} style={styles.cargando} />
        ) : (
          <>
            <Text style={styles.version}>
              Versión {documento.version} · Vigente desde {fechaLegible(documento.vigenteDesde)}
            </Text>
            <MarkdownLegal contenido={documento.contenido} />
            {web && (
              <Text style={styles.enlaceWeb} onPress={() => WebBrowser.openBrowserAsync(web)}>
                <MaterialCommunityIcons name="open-in-new" size={14} /> Ver en la web
              </Text>
            )}
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 20, paddingBottom: 40 },
  cargando: { marginTop: 40 },
  version: { fontSize: 13, color: colores.textoSuave, marginBottom: 12 },
  enlaceWeb: { marginTop: 24, fontSize: 15, fontWeight: '600', color: colores.azul },
});
