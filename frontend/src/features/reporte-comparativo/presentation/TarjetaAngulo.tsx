import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { botonDeMarca } from '../domain/acciones';
import { textoDelAngulo, textoMarca } from '../domain/textos';
import type { EntradaAuditoria, PreexistenteSugerido, VistaAnguloComparativo } from '../domain/tipos';
import { FilaDiferencia } from './FilaDiferencia';
import { FotoDelPar } from './FotoDelPar';

// HU19 · T38 · RH19-28, RH19-35 — Un ángulo del reporte comparativo: el PAR de fotos (antes y después, lado a lado, ampliables), las diferencias que el análisis
// propuso o el conductor agregó, y las acciones del ángulo: «Sin diferencias» (marcar igual), «Agregar diferencia». Un ángulo que no se pudo comparar solo muestra
// el motivo. La marca del ángulo se dice con texto, no solo con color.
interface Props {
  servicioId: string;
  angulo: VistaAnguloComparativo;
  auditable: boolean;
  // Hay una acción en curso sobre ESTE ángulo (o una acción masiva). Los otros ángulos no se ven afectados.
  ocupadoAngulo: boolean;
  // ¿Hay una acción en curso sobre esta diferencia (o una acción masiva)?
  ocupadoDiferencia: (diferenciaId: string) => boolean;
  onAuditar: (diferenciaId: string, entrada: EntradaAuditoria) => void;
  onMarcar: (marca: 'igual' | 'pendiente') => void;
  onAgregar: () => void;
}

export function TarjetaAngulo({ servicioId, angulo, auditable, ocupadoAngulo, ocupadoDiferencia, onAuditar, onMarcar, onAgregar }: Props) {
  // El indicador de ocupado va solo en el botón de marca que se tocó (no en «Agregar diferencia» ni mientras se guarda el formulario).
  const [marcando, setMarcando] = useState(false);
  const motivo = textoDelAngulo(angulo);
  const hayPar = angulo.fotoInicialId !== undefined && angulo.fotoFinalId !== undefined;
  const botonMarca = botonDeMarca(angulo);
  const preexistentes: readonly PreexistenteSugerido[] = angulo.preexistentesSugeridos;

  return (
    <View style={styles.tarjeta}>
      <View style={styles.cabecera}>
        <Text style={styles.titulo} accessibilityRole="header">
          {angulo.etiqueta}
        </Text>
        {motivo === null ? <Text style={[styles.marca, angulo.marca === 'pendiente' && styles.marcaPendiente]}>{textoMarca(angulo.marca)}</Text> : null}
      </View>

      {motivo !== null ? (
        <View style={styles.motivo}>
          <MaterialCommunityIcons name="camera-off-outline" size={20} color={colores.textoSuave} />
          <Text style={styles.detalle}>{motivo}</Text>
        </View>
      ) : null}

      {hayPar ? (
        <View style={styles.par}>
          <FotoDelPar servicioId={servicioId} fotoId={angulo.fotoInicialId as string} titulo="Antes" anguloEtiqueta={angulo.etiqueta} />
          <FotoDelPar servicioId={servicioId} fotoId={angulo.fotoFinalId as string} titulo="Después" anguloEtiqueta={angulo.etiqueta} />
        </View>
      ) : null}

      {angulo.diferencias.map((d, i) => (
        <FilaDiferencia key={d.id} diferencia={d} numero={i + 1} anguloEtiqueta={angulo.etiqueta} preexistentes={preexistentes} auditable={auditable} ocupado={ocupadoDiferencia(d.id)} onAuditar={(entrada) => onAuditar(d.id, entrada)} />
      ))}

      {motivo === null && angulo.diferencias.length === 0 ? <Text style={styles.detalle}>No se propuso ninguna diferencia en este ángulo.</Text> : null}

      {motivo === null && auditable ? (
        <View style={styles.acciones}>
          {/* Cada botón lleva su propia key: al pasar de uno a otro React monta un botón NUEVO (en Android el mismo botón cambiando de estilo llegó a quedarse invisible). */}
          {botonMarca === 'quitar' ? (
            <Boton key="quitar-marca" texto="Quitar «sin diferencias»" variante="secundario" icono="undo" onPress={() => { setMarcando(true); onMarcar('pendiente'); }} deshabilitado={ocupadoAngulo} cargando={ocupadoAngulo && marcando} />
          ) : botonMarca === 'marcar' ? (
            <Boton key="poner-marca" texto="Sin diferencias en este ángulo" icono="check" onPress={() => { setMarcando(true); onMarcar('igual'); }} deshabilitado={ocupadoAngulo} cargando={ocupadoAngulo && marcando} />
          ) : null}
          <Boton texto="Agregar diferencia" variante="secundario" icono="plus-circle-outline" onPress={() => { setMarcando(false); onAgregar(); }} deshabilitado={ocupadoAngulo} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: { gap: 12, backgroundColor: colores.blanco, borderRadius: radio.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 14 },
  cabecera: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto, flexShrink: 1 },
  marca: { ...tipografia.etiqueta, color: colores.info },
  marcaPendiente: { color: colores.textoSuave },
  motivo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  par: { flexDirection: 'row', gap: 10 },
  detalle: { ...tipografia.detalle, color: colores.textoSuave, flexShrink: 1 },
  acciones: { gap: 8 },
});
