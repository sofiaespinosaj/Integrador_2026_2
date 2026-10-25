import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { colores, tipografia } from '@/core/ui/tema';
import { SelectorDesplegable } from '@/features/reporte-inicial/presentation/SelectorDesplegable';
import { LIMITE_COMENTARIO, OPCIONES_TIPO, construirEntradaDiferencia, validarFormularioDiferencia } from '../domain/formulario';
import type { EntradaDiferencia, PreexistenteSugerido, VistaAnguloComparativo } from '../domain/tipos';

// HU19 · T38 · RH19-24, RH19-28 — «Agregar diferencia» a mano en un ángulo (lo que el análisis no vio, o todo en modo manual). Dos decisiones en menús desplegables
// (accesibles, ≥ 44 dp): el TIPO de daño y, si el reporte inicial ya mostraba ese daño, el hallazgo del que viene («ya estaba»); más un comentario corto. Las reglas
// viven en el dominio (formulario.ts); aquí solo se pinta. «Ya estaba» solo lo fija el conductor: la IA no clasifica preexistentes.
interface Props {
  angulo: VistaAnguloComparativo;
  guardando: boolean;
  // Error del servidor al guardar.
  error: string | null;
  onGuardar: (entrada: EntradaDiferencia) => void;
  onCancelar: () => void;
}

export const opcionesPreexistentes = (sugeridos: readonly PreexistenteSugerido[]) => sugeridos.map((p) => ({ valor: p.hallazgoId, etiqueta: p.tipoEtiqueta }));

export function FormularioDiferencia({ angulo, guardando, error, onGuardar, onCancelar }: Props) {
  const [tipo, setTipo] = useState<string | null>(null);
  const [hallazgoInicialId, setHallazgoInicialId] = useState<string | null>(null);
  const [comentario, setComentario] = useState('');
  const [intentado, setIntentado] = useState(false);

  const formulario = { tipo, hallazgoInicialId, comentario };
  const { valido, error: errorDeFormulario } = validarFormularioDiferencia(formulario);

  const guardar = () => {
    setIntentado(true);
    if (!valido) return;
    onGuardar(construirEntradaDiferencia(angulo.angulo, formulario));
  };

  return (
    <View style={styles.caja}>
      <Text style={styles.titulo} accessibilityRole="header">{`Agregar diferencia en ${angulo.etiqueta}`}</Text>

      <SelectorDesplegable
        etiqueta="Tipo de daño"
        icono="alert-circle-outline"
        textoSinElegir="Elige el tipo de daño"
        opciones={OPCIONES_TIPO.map((o) => ({ valor: o.tipo, etiqueta: o.etiqueta }))}
        valor={tipo}
        onElegir={setTipo}
      />

      {angulo.preexistentesSugeridos.length > 0 ? (
        <SelectorDesplegable
          etiqueta="¿Ya estaba en el reporte inicial? (opcional)"
          icono="history"
          textoSinElegir="No, es un cambio nuevo"
          permitirQuitar="No, es un cambio nuevo"
          opciones={opcionesPreexistentes(angulo.preexistentesSugeridos)}
          valor={hallazgoInicialId}
          onElegir={setHallazgoInicialId}
        />
      ) : null}

      <CampoTexto etiqueta="Comentario (opcional)" icono="comment-text-outline" value={comentario} onChangeText={setComentario} maxLength={LIMITE_COMENTARIO} lineas={3} ayuda={`Hasta ${LIMITE_COMENTARIO} caracteres.`} />

      {intentado && errorDeFormulario ? <Aviso tipo="error" texto={errorDeFormulario} /> : null}
      {error ? <Aviso tipo="error" texto={error} /> : null}

      <Boton texto="Guardar diferencia" onPress={guardar} cargando={guardando} icono="content-save-outline" />
      <Boton texto="Cancelar" variante="secundario" onPress={onCancelar} deshabilitado={guardando} />
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { gap: 14 },
  titulo: { ...tipografia.seccion, color: colores.texto },
});
