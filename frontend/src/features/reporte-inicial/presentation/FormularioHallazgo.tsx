import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { CELDAS, LIMITE_COMENTARIO, OPCIONES_TIPO, construirEntradaHallazgo, validarFormularioHallazgo, type FormularioHallazgo as Formulario } from '../domain/formulario';
import type { EntradaHallazgo, FotoVista } from '../domain/tipos';
import { SelectorDesplegable } from './SelectorDesplegable';

// HU15 · T35 · RH15-24, RH15-63 — «Agregar hallazgo» a mano (el conductor agrega lo que la IA no vio, o todo en modo manual). Tres decisiones en menús desplegables
// (accesibles, ≥ 44 dp, sin dibujar con el dedo): la FOTO, el TIPO de daño (enum cerrado) y la PARTE aproximada de la foto (cuadrícula de 3 × 3, opcional), más un
// comentario corto. Las reglas viven en el dominio (formulario.ts); aquí solo se pinta.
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

const claveCelda = (fila: number, columna: number) => `${fila}-${columna}`;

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

      <SelectorDesplegable
        etiqueta="¿En qué foto se ve?"
        textoSinElegir="Elige la foto"
        opciones={fotos.map((f) => ({ valor: f.fotoId, etiqueta: f.etiqueta }))}
        valor={fotoId}
        onElegir={setFotoId}
      />

      <SelectorDesplegable
        etiqueta="Tipo de daño"
        textoSinElegir="Elige el tipo de daño"
        opciones={OPCIONES_TIPO.map((o) => ({ valor: o.tipo, etiqueta: o.etiqueta }))}
        valor={tipo}
        onElegir={setTipo}
      />

      <SelectorDesplegable
        etiqueta="Parte de la foto (aproximada, opcional)"
        textoSinElegir="Sin parte (sin ubicar)"
        permitirQuitar="Sin parte (sin ubicar)"
        opciones={CELDAS.map((c) => ({ valor: claveCelda(c.fila, c.columna), etiqueta: `${c.corto}: ${c.largo}` }))}
        valor={celda ? claveCelda(celda.fila, celda.columna) : null}
        onElegir={(valor) => {
          const elegida = CELDAS.find((c) => claveCelda(c.fila, c.columna) === valor);
          setCelda(elegida ? { fila: elegida.fila, columna: elegida.columna } : null);
        }}
      />
      <Text style={styles.ayuda}>Sin parte, el hallazgo queda sin ubicar.</Text>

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
  ayuda: { ...tipografia.ayuda, color: colores.textoSuave },
});
