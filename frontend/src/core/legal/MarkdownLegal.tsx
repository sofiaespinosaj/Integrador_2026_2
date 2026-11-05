import { View, Text, StyleSheet } from 'react-native';
import Markdown, { hasParents, type ASTNode, type RenderRules } from 'react-native-markdown-display';
import { columnasDeTabla, TAMANO_TEXTO_TABLA, type Columna } from '@/core/legal/tablas';
import { colores } from '@/core/ui/tema';

// Texto de un documento legal en Markdown, con las reglas de tablas y los estilos del visor (HU32). Se comparte entre
// el visor de documentos (`app/legal/[doc].tsx`) y el aviso del chat (HU45): el mismo documento se ve igual en los dos.
export function MarkdownLegal({ contenido }: { contenido: string }) {
  return (
    <Markdown style={estilosMarkdown} rules={reglasMarkdown}>
      {sinEncabezado(contenido)}
    </Markdown>
  );
}

// Ancho de cada columna según su contenido (calculado una vez por tabla).
const columnasPorTabla = new WeakMap<ASTNode, Columna[]>();
function columnaDe(celda: ASTNode, ancestros: ASTNode[]): Columna {
  const tabla = ancestros.find((a) => a.type === 'table');
  if (!tabla) return { peso: 1, minimo: 0 };
  let columnas = columnasPorTabla.get(tabla);
  if (!columnas) {
    columnas = columnasDeTabla(tabla);
    columnasPorTabla.set(tabla, columnas);
  }
  return columnas[celda.index] ?? { peso: 1, minimo: 0 };
}

// flexBasis = ancho mínimo de la palabra más larga; flexShrink 1 para que, si no caben, se encojan en
// vez de salirse de la pantalla.
const celda = (tipo: 'th' | 'td'): RenderRules[string] => {
  const CeldaRender = (node: any, children: any, ancestros: any, styles: any) => {
    const { peso, minimo } = columnaDe(node, ancestros);
    return (
      <View key={node.key} style={[styles[`_VIEW_SAFE_${tipo}`], { flexGrow: peso, flexShrink: 1, flexBasis: minimo }]}>
        {children}
      </View>
    );
  };
  CeldaRender.displayName = `Celda_${tipo}`;
  return CeldaRender as unknown as RenderRules[string];
};

const reglasMarkdown: RenderRules = {
  th: celda('th'),
  td: celda('td'),
  // Texto algo más chico dentro de las tablas, que son angostas en el celular. Se hace en `text` porque
  // la librería le pasa a cada texto el tamaño del cuerpo (16) ya resuelto.
  text: (node, children, ancestros, styles, heredados = {}) => (
    <Text
      key={node.key}
      style={[heredados, styles.text, hasParents(ancestros, 'table') && { fontSize: TAMANO_TEXTO_TABLA }]}
    >
      {node.content}
    </Text>
  ),
};

// El título, la versión y la vigencia ya se muestran arriba; se quitan del Markdown para no repetirlos.
function sinEncabezado(md: string): string {
  return md
    .replace(/\r\n/g, '\n')
    .replace(/^# .+\n/m, '')
    .replace(/^- \*\*Versión:\*\*.*\n/m, '')
    .replace(/^- \*\*Vigente desde:\*\*.*\n/m, '');
}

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
  th: { padding: 6, borderColor: colores.borde },
  tr: { borderBottomWidth: 1, borderColor: colores.borde },
  td: { padding: 6, borderColor: colores.borde },
});
