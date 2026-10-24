import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { SelectorDesplegable } from '@/features/reporte-inicial/presentation/SelectorDesplegable';
import { OPCIONES_TIPO, construirCorreccion } from '../domain/formulario';
import { estaRevisada, etiquetaAccesibleDiferencia, etiquetaEstadoDiferencia, tituloDiferencia } from '../domain/textos';
import type { EntradaAuditoria, PreexistenteSugerido, TipoDano, VistaDiferenciaComparativa } from '../domain/tipos';
import { opcionesPreexistentes } from './FormularioDiferencia';

// HU19 · T38 · RH19-24, RH19-28, RH19-35 — Una fila de la lista de diferencias de un ángulo. Dice qué daño, con qué banda de confianza (solo la banda, nunca el
// número), en qué estado y de qué categoría. Si es del análisis, el conductor la confirma, la corrige (otro tipo o «ya estaba en el reporte inicial») o la descarta;
// si la agregó él, la corrige, la descarta o la reabre. Todos los botones son de al menos 44 dp. La banda baja se distingue con ícono y texto, no solo con el color.
interface Props {
  diferencia: VistaDiferenciaComparativa;
  numero: number;
  anguloEtiqueta: string;
  preexistentes: readonly PreexistenteSugerido[];
  // true = el conductor puede auditar (reporte en borrador).
  auditable: boolean;
  // Hay una acción en curso sobre ESTA diferencia (o una acción masiva): sus botones quedan desactivados. Las demás diferencias no se ven afectadas.
  ocupado: boolean;
  onAuditar: (entrada: EntradaAuditoria) => void;
}

export function FilaDiferencia({ diferencia: d, numero, anguloEtiqueta, preexistentes, auditable, ocupado, onAuditar }: Props) {
  const revisada = estaRevisada(d);
  const deIa = d.origen === 'ia';
  const baja = d.banda === 'baja' && !revisada;
  const [cambiando, setCambiando] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [tipo, setTipo] = useState<string | null>(d.tipo ?? null);
  const [enlace, setEnlace] = useState<string | null>(d.hallazgoInicialId ?? null);
  // Qué botón tocó la persona: solo ese muestra el estado ocupado; los demás de la fila quedan desactivados sin indicador.
  const [pulsada, setPulsada] = useState<AccionPulsada | null>(null);
  const bloqueado = ocupado || (revisada && !cambiando);
  const cargando = (cual: AccionPulsada) => ocupado && pulsada === cual;

  const actuar = (entrada: EntradaAuditoria, cual: AccionPulsada) => {
    setCambiando(false);
    setCorrigiendo(false);
    setPulsada(cual);
    onAuditar(entrada);
  };

  return (
    <View style={[styles.fila, baja && styles.filaBaja, revisada && styles.filaRevisada]}>
      {/* Texto de la fila: un solo bloque para el lector de pantalla, cuya etiqueta EMPIEZA por el título visible. */}
      <View style={styles.textos} accessible accessibilityLabel={etiquetaAccesibleDiferencia(d, numero, anguloEtiqueta)}>
        <Text style={[styles.titulo, d.estado === 'descartada' && styles.tituloDescartado]}>{tituloDiferencia(d, numero)}</Text>
        {d.textoBanda ? (
          <View style={styles.banda}>
            {baja ? <MaterialCommunityIcons name="alert-circle-outline" size={16} color={colores.error} /> : null}
            <Text style={[styles.detalle, baja && styles.bandaBaja]}>{d.textoBanda}</Text>
          </View>
        ) : null}
        <Text style={styles.estado}>{etiquetaEstadoDiferencia(d)}</Text>
        {d.categoriaEtiqueta ? <Text style={styles.detalle}>{d.categoriaEtiqueta}</Text> : null}
        {d.descripcion ? <Text style={styles.detalle}>{d.descripcion}</Text> : null}
        {d.comentario ? <Text style={styles.detalle}>{`Comentario: ${d.comentario}`}</Text> : null}
      </View>

      {auditable ? (
        <View style={styles.botones}>
          {deIa ? <Accion texto="Confirmar" icono="check-circle-outline" etiqueta={`Confirmar diferencia ${numero}`} activa={d.estado === 'confirmada'} bloqueado={bloqueado} enCurso={cargando('confirmar')} onPress={() => actuar({ accion: 'confirmar' }, 'confirmar')} /> : null}
          <Accion texto="Corregir" icono="pencil-outline" etiqueta={`Corregir diferencia ${numero}`} activa={d.estado === 'corregida'} bloqueado={ocupado} enCurso={cargando('corregir')} onPress={() => setCorrigiendo((v) => !v)} />
          {!deIa && d.estado === 'descartada' ? (
            <Accion texto="Reabrir" icono="restore" etiqueta={`Reabrir diferencia ${numero}`} activa={false} bloqueado={ocupado} enCurso={cargando('reabrir')} onPress={() => actuar({ accion: 'reabrir' }, 'reabrir')} />
          ) : (
            <Accion texto="Descartar" icono="close-circle-outline" etiqueta={`Descartar diferencia ${numero}`} activa={d.estado === 'descartada'} bloqueado={bloqueado} enCurso={cargando('descartar')} onPress={() => actuar({ accion: 'descartar' }, 'descartar')} />
          )}
          {deIa && revisada && !cambiando ? (
            <Pressable
              onPress={() => setCambiando(true)}
              disabled={ocupado}
              accessibilityRole="button"
              accessibilityLabel={`Cambiar respuesta de la diferencia ${numero}`}
              style={({ pressed }) => [styles.cambiar, pressed && styles.presionado]}
            >
              <MaterialCommunityIcons name="pencil-outline" size={18} color={colores.azul} />
              <Text style={styles.botonTexto}>Cambiar respuesta</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {auditable && corrigiendo ? (
        <View style={styles.correccion}>
          <SelectorDesplegable
            etiqueta="Tipo de daño"
            icono="alert-circle-outline"
            textoSinElegir="Elige el tipo de daño"
            opciones={OPCIONES_TIPO.map((o) => ({ valor: o.tipo, etiqueta: o.etiqueta }))}
            valor={tipo}
            onElegir={setTipo}
          />
          {preexistentes.length > 0 ? (
            <SelectorDesplegable
              etiqueta="¿Ya estaba en el reporte inicial? (opcional)"
              icono="history"
              textoSinElegir="No, es un cambio nuevo"
              permitirQuitar="No, es un cambio nuevo"
              opciones={opcionesPreexistentes(preexistentes)}
              valor={enlace}
              onElegir={setEnlace}
            />
          ) : null}
          <Boton texto="Aplicar corrección" icono="check" deshabilitado={tipo === null} cargando={cargando('corregir')} onPress={() => tipo !== null && actuar(construirCorreccion(tipo as TipoDano, enlace), 'corregir')} />
        </View>
      ) : null}
    </View>
  );
}

type AccionPulsada = 'confirmar' | 'corregir' | 'descartar' | 'reabrir';

interface AccionProps {
  texto: string;
  icono: 'check-circle-outline' | 'pencil-outline' | 'close-circle-outline' | 'restore';
  etiqueta: string;
  activa: boolean;
  bloqueado: boolean;
  // Este botón es el que está ejecutando su acción: muestra el indicador y se anuncia como «ocupado».
  enCurso: boolean;
  onPress: () => void;
}

function Accion({ texto, icono, etiqueta, activa, bloqueado, enCurso, onPress }: AccionProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={bloqueado}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityState={{ disabled: bloqueado || enCurso, selected: activa, busy: enCurso }}
      style={({ pressed }) => [styles.boton, activa && styles.botonActivo, bloqueado && styles.botonInactivo, pressed && styles.presionado]}
    >
      {enCurso ? <ActivityIndicator size="small" color={activa ? colores.blanco : colores.azul} /> : <MaterialCommunityIcons name={icono} size={20} color={activa ? colores.blanco : colores.azul} />}
      <Text style={[styles.botonTexto, activa && styles.botonTextoActivo]}>{texto}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fila: { gap: 10, backgroundColor: colores.blanco, borderRadius: radio.campo, borderWidth: 1, borderColor: colores.borde, padding: 14 },
  // Banda baja: borde más grueso y del color de error, además del ícono y del texto.
  filaBaja: { borderWidth: 2, borderColor: colores.error },
  // Ya revisada: fondo gris claro y borde punteado, sin bajar el contraste del texto; la descartada además va tachada.
  filaRevisada: { backgroundColor: colores.fondo, borderStyle: 'dashed', borderColor: colores.textoSuave },
  textos: { gap: 2 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  tituloDescartado: { textDecorationLine: 'line-through' },
  detalle: { ...tipografia.detalle, color: colores.textoSuave },
  banda: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bandaBaja: { ...tipografia.etiqueta, color: colores.error },
  estado: { ...tipografia.etiqueta, color: colores.info },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  correccion: { gap: 12 },
  boton: {
    minHeight: 44,
    minWidth: 44,
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  botonActivo: { backgroundColor: colores.azul },
  cambiar: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12 },
  botonInactivo: { opacity: 0.5 },
  presionado: { opacity: 0.85 },
  botonTexto: { ...tipografia.etiqueta, color: colores.azul },
  botonTextoActivo: { color: colores.blanco },
});
