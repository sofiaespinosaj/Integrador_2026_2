import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text } from 'react-native';
import Markdown from 'react-native-markdown-display';
import { mensajeDeError } from '@/core/api/client';
import { obtenerDocumento, type DocumentoConContenido } from '@/core/legal/documentos';
import { fechaLegible } from '@/core/legal/fecha';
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
            <Markdown style={estilosMarkdown}>{sinEncabezado(documento.contenido)}</Markdown>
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

// El título, la versión y la vigencia ya se muestran arriba; se quitan del Markdown para no repetirlos.
function sinEncabezado(md: string): string {
  return md
    .replace(/\r\n/g, '\n')
    .replace(/^# .+\n/m, '')
    .replace(/^- \*\*Versión:\*\*.*\n/m, '')
    .replace(/^- \*\*Vigente desde:\*\*.*\n/m, '');
}

const styles = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 20, paddingBottom: 40 },
  cargando: { marginTop: 40 },
  version: { fontSize: 13, color: colores.textoSuave, marginBottom: 12 },
  enlaceWeb: { marginTop: 24, fontSize: 15, fontWeight: '600', color: colores.azul },
});

const estilosMarkdown = StyleSheet.create({
  body: { fontSize: 16, lineHeight: 24, color: colores.texto },
  heading2: { fontSize: 20, fontWeight: '700', color: colores.azulProfundo, marginTop: 20, marginBottom: 8 },
  heading3: { fontSize: 17, fontWeight: '700', color: colores.texto, marginTop: 16, marginBottom: 6 },
  strong: { fontWeight: '700' },
  link: { color: colores.azul },
  hr: { backgroundColor: colores.borde, marginVertical: 16 },
  // La leyenda de borrador y las casillas «☐ Autorizo» vienen como citas.
  blockquote: {
    backgroundColor: '#FFF4D6',
    borderLeftColor: '#8D5A00',
    borderLeftWidth: 4,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginVertical: 12,
  },
  table: { borderWidth: 1, borderColor: colores.borde, borderRadius: 8, marginVertical: 12 },
  thead: { backgroundColor: colores.espuma },
  th: { padding: 8, borderColor: colores.borde },
  tr: { borderBottomWidth: 1, borderColor: colores.borde },
  td: { padding: 8, borderColor: colores.borde },
});
