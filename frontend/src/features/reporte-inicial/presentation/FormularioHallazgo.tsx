import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { CELDAS, LIMITE_COMENTARIO, OPCIONES_TIPO, construirEntradaHallazgo, validarFormularioHallazgo, type FormularioHallazgo as Formulario } from '../domain/formulario';
import type { EntradaHallazgo, FotoVista } from '../domain/tipos';

// HU15 · T35 · RH15-24, RH15-63 — «Agregar hallazgo» a mano (el conductor agrega lo que la IA no vio, o todo en modo manual). Tres decisiones, todas con botones
// grandes (≥ 44 dp) y accesibles, sin dibujar con el dedo: la FOTO, el TIPO de daño (enum cerrado) y la PARTE aproximada de la foto (cuadrícula de 3 × 3,
// opcional) más un comentario corto. Las reglas viven en el dominio (formulario.ts); aquí solo se pinta.
interface Props {
  fotos: readonly FotoVista[];
  // Foto preseleccionada (la del botón «Agregar hallazgo aquí»).
  fotoInicial: string | null;
  guardando: boolean;
  // Error del servidor al guardar.
  error: string | null;
  onGuardar: (entrada: EntradaHallazgo) => void;
  onCancelar: () => void;
}

export function FormularioHallazgo({ fotos, fotoInicial, guardando, error, onGuardar, onCancelar }: Props) {
  const [fotoId, setFotoId] = useState<string | null>(fotoInicial);
  const [tipo, setTipo] = useState<string | null>(null);
  const [celda, setCelda] = useState<Formulario['celda']>(null);
  const [comentario, setComentario] = useState('');
  const [intentado, setIntentado] = useState(false);

  const formulario: Formulario = { fotoId, tipo, celda, comentario };
  const { valido, error: errorDeFormulario } = validarFormularioHallazgo(formulario);

  const guardar = () => {
    setIntentado(true);
    if (!valido) return;
    onGuardar(construirEntradaHallazgo(formulario));
  };

  return (
    <View style={styles.caja}>
      <Text style={styles.titulo} accessibilityRole="header">
        Agregar hallazgo
      </Text>

      <Text style={styles.etiqueta}>¿En qué foto se ve?</Text>
      <View style={styles.opciones}>
        {fotos.map((f) => {
          const elegida = f.fotoId === fotoId;
          return (
            <Pressable
              key={f.fotoId}
              onPress={() => setFotoId(f.fotoId)}
              accessibilityRole="radio"
              accessibilityLabel={f.etiqueta}
              accessibilityState={{ selected: elegida }}
              style={({ pressed }) => [styles.opcion, elegida && styles.opcionElegida, pressed && styles.presionado]}
            >
              <Text style={[styles.opcionTexto, elegida && styles.opcionTextoElegida]}>{f.etiqueta}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.etiqueta}>Tipo de daño</Text>
      <View style={styles.opciones}>
        {OPCIONES_TIPO.map((o) => {
          const elegida = o.tipo === tipo;
          return (
            <Pressable
              key={o.tipo}
              onPress={() => setTipo(o.tipo)}
              accessibilityRole="radio"
              accessibilityLabel={o.etiqueta}
              accessibilityState={{ selected: elegida }}
              style={({ pressed }) => [styles.opcion, elegida && styles.opcionElegida, pressed && styles.presionado]}
            >
              <Text style={[styles.opcionTexto, elegida && styles.opcionTextoElegida]}>{o.etiqueta}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.etiqueta}>Parte de la foto (aproximada, opcional)</Text>
      <View style={styles.cuadricula}>
        {CELDAS.map((c) => {
          const elegida = celda?.fila === c.fila && celda.columna === c.columna;
          return (
            <Pressable
              key={`${c.fila}-${c.columna}`}
              onPress={() => setCelda(elegida ? null : { fila: c.fila, columna: c.columna })}
              accessibilityRole="radio"
              accessibilityLabel={`${c.corto}: ${c.largo}`}
              accessibilityState={{ selected: elegida }}
              style={({ pressed }) => [styles.celda, elegida && styles.opcionElegida, pressed && styles.presionado]}
            >
              <Text style={[styles.opcionTexto, elegida && styles.opcionTextoElegida]}>{c.corto}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.ayuda}>Toca otra vez la parte elegida para quitarla. Sin parte, el hallazgo queda sin ubicar.</Text>

      <CampoTexto etiqueta="Comentario (opcional)" icono="comment-text-outline" value={comentario} onChangeText={setComentario} maxLength={LIMITE_COMENTARIO} lineas={3} ayuda={`Hasta ${LIMITE_COMENTARIO} caracteres.`} />

      {intentado && errorDeFormulario ? <Aviso tipo="error" texto={errorDeFormulario} /> : null}
      {error ? <Aviso tipo="error" texto={error} /> : null}

      <Boton texto="Guardar hallazgo" onPress={guardar} cargando={guardando} icono="content-save-outline" />
      <Boton texto="Cancelar" variante="secundario" onPress={onCancelar} deshabilitado={guardando} />
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { gap: 12, backgroundColor: colores.blanco, borderRadius: radio.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 18 },
  titulo: { ...tipografia.seccion, color: colores.texto },
  etiqueta: { ...tipografia.etiqueta, color: colores.texto },
  ayuda: { ...tipografia.ayuda, color: colores.textoSuave },
  opciones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opcion: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  opcionElegida: { backgroundColor: colores.azul },
  opcionTexto: { ...tipografia.etiqueta, color: colores.azul },
  opcionTextoElegida: { color: colores.blanco },
  cuadricula: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // Tres por fila: cada celda ocupa un tercio del ancho (menos el espacio).
  celda: {
    flexBasis: '31%',
    flexGrow: 1,
    minHeight: 56,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  presionado: { opacity: 0.85 },
});
