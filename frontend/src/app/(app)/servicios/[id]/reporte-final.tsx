import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useReporteComparativoCliente } from '@/features/reporte-comparativo/application/useReporteComparativoCliente';
import { useResponderComparativo } from '@/features/reporte-comparativo/application/useResponderComparativo';
import { textoPorcentaje } from '@/features/reporte-comparativo/domain/acciones';
import {
  LIMITE_COMENTARIO_RESPUESTA,
  accionesCliente,
  hayObservaciones,
  textoDeLaVista,
  textoEstadoCliente,
  type BorradorComparativo,
  type DecisionCliente,
  type MarcaDiferencia,
} from '@/features/reporte-comparativo/domain/respuestaCliente';
import { TarjetaAnguloCliente } from '@/features/reporte-comparativo/presentation/TarjetaAnguloCliente';

const BORRADOR_VACIO: BorradorComparativo = { comentario: '', marcas: {} };

// HU19 · T57 · RH19-40 a RH19-47, CA 26 a 29 — Reporte comparativo (antes y después del servicio) visto por el CLIENTE. Solo lo ve desde que su conductor lo confirma, y solo con lo
// que el conductor CONFIRMÓ: el servidor recorta todo lo demás (nunca IA, confianza ni borradores). Muestra el porcentaje de coincidencia con su frase y la cobertura, el par de
// fotos de cada ángulo (ampliables), las diferencias por categoría, los ángulos que no se pudieron comparar con su motivo y el acceso al reporte inicial. El cliente puede VALIDAR
// (con o sin observaciones) o decir que NO ESTÁ DE ACUERDO (con un comentario obligatorio); una vez que responde, es definitivo. El silencio nunca valida. Estados de carga, error, sin
// conexión y vacío; nunca NaN/undefined/null; sin reloj del teléfono.
export default function ReporteFinalClienteScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const servicioId = String(id);

  const carga = useReporteComparativoCliente(servicioId);
  const respuesta = useResponderComparativo(servicioId);
  const [borrador, setBorrador] = useState<BorradorComparativo>(BORRADOR_VACIO);

  const vista = carga.vista;
  const acciones = vista ? accionesCliente(vista) : null;
  const puedeResponder = acciones?.puedeResponder === true;
  const textoEstado = vista ? textoEstadoCliente(vista) : null;

  const cambiarMarca = (diferenciaId: string, marca: MarcaDiferencia) => setBorrador((b) => ({ ...b, marcas: { ...b.marcas, [diferenciaId]: marca } }));

  const enviar = async (decision: DecisionCliente) => {
    const resultado = await respuesta.responder(decision, borrador);
    if (!resultado) return;
    setBorrador(BORRADOR_VACIO);
    await carga.recargar();
  };

  const confirmarValidar = () => {
    Alert.alert(
      hayObservaciones(borrador) ? 'Validar con observaciones' : 'Validar el reporte',
      'Confirmas que revisaste las fotos y las diferencias. Después de validar no se puede cambiar.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Validar', onPress: () => void enviar('validar') },
      ],
    );
  };

  const confirmarDesacuerdo = () => {
    Alert.alert('No estoy de acuerdo', 'Un administrador revisará tu caso. Mientras tanto, la entrega del vehículo queda en espera. ¿Enviar tu desacuerdo?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Enviar', onPress: () => void enviar('desacuerdo') },
    ]);
  };

  return (
    <FondoLavado titulo="Reporte comparativo" subtitulo="Antes y después del servicio" encabezadoFijo sinTarjeta onVolver={() => router.back()}>
      {carga.fase === 'cargando' ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
          <Text style={styles.ayuda}>Cargando el reporte…</Text>
        </View>
      ) : carga.fase === 'error' ? (
        <View style={styles.bloque}>
          <Aviso tipo="error" texto={carga.error} />
          <Boton texto="Reintentar" icono="reload" onPress={() => void carga.recargar()} />
        </View>
      ) : !vista || !acciones ? (
        <View style={styles.bloque}>
          <Aviso tipo="info" texto="Todavía no hay un reporte para revisar. Cuando tu conductor lo confirme, te avisaremos aquí." />
          <Boton texto="Actualizar" variante="secundario" icono="refresh" onPress={() => void carga.recargar()} />
        </View>
      ) : (
        <View style={styles.pila}>
          {carga.recargaFallida ? <Aviso tipo="info" texto="No pudimos actualizar el reporte. Revisa tu conexión; te mostramos lo último que conocíamos." /> : null}
          {textoEstado ? <Aviso tipo="info" texto={textoEstado} /> : null}
          <Aviso tipo="info" texto={textoDeLaVista(vista)} />
          {vista.advertencias.map((texto) => (
            <Aviso key={texto} tipo="info" texto={texto} />
          ))}

          <View style={styles.resumen}>
            <Text style={styles.porcentaje} accessibilityLabel={`Coincidencia: ${textoPorcentaje(vista.porcentaje, false)}`}>
              {textoPorcentaje(vista.porcentaje, false)}
            </Text>
            {vista.explicacionPorcentaje ? <Text style={styles.ayuda}>{vista.explicacionPorcentaje}</Text> : null}
            {vista.explicacionCobertura ? <Text style={styles.ayuda}>{vista.explicacionCobertura}</Text> : null}
          </View>

          {vista.reporteInicialDisponible ? (
            <Boton texto="Ver el reporte inicial" variante="secundario" icono="file-document-outline" onPress={() => router.push(`/servicios/${encodeURIComponent(servicioId)}/reporte` as Href)} />
          ) : null}

          {vista.angulos.length === 0 ? <Text style={styles.ayuda}>Este reporte no tiene ángulos para comparar.</Text> : null}
          {vista.angulos.map((angulo) => (
            <TarjetaAnguloCliente
              key={angulo.angulo}
              servicioId={servicioId}
              angulo={angulo}
              marcas={puedeResponder ? borrador.marcas : undefined}
              deshabilitado={respuesta.enviando}
              onCambiarMarca={puedeResponder ? cambiarMarca : undefined}
            />
          ))}

          {!puedeResponder && vista.comentarioCliente ? <Aviso tipo="info" texto={`Tu comentario: ${vista.comentarioCliente}`} /> : null}

          {puedeResponder ? (
            <>
              <Text style={styles.seccion} accessibilityRole="header">
                Tu respuesta
              </Text>
              <CampoTexto
                etiqueta="Comentario (opcional; obligatorio si no estás de acuerdo)"
                icono="comment-text-outline"
                value={borrador.comentario}
                onChangeText={(comentario) => setBorrador((b) => ({ ...b, comentario }))}
                maxLength={LIMITE_COMENTARIO_RESPUESTA}
                lineas={3}
                ayuda={`Hasta ${LIMITE_COMENTARIO_RESPUESTA} caracteres.`}
              />

              {respuesta.error ? <Aviso tipo="error" texto={respuesta.error} /> : null}

              <View style={styles.bloque}>
                <Boton texto={hayObservaciones(borrador) ? 'Validar con observaciones' : 'Validar el reporte'} icono="check-circle-outline" onPress={confirmarValidar} cargando={respuesta.enviando} />
                <Boton texto="No estoy de acuerdo" variante="secundario" icono="close-circle-outline" onPress={confirmarDesacuerdo} deshabilitado={respuesta.enviando} />
                <Text style={styles.ayuda}>Al validar, confirmas que revisaste las fotos y las diferencias. Si no estás de acuerdo, cuéntanos por qué: un administrador revisará tu caso.</Text>
              </View>
            </>
          ) : null}

          <Boton texto="Actualizar" variante="secundario" icono="refresh" onPress={() => void carga.recargar()} />
        </View>
      )}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centro: { paddingVertical: 32, alignItems: 'center', gap: 12 },
  // Ocupa todo el ancho: los botones no se encogen al texto y no se cortan.
  bloque: { alignSelf: 'stretch', gap: 10 },
  pila: { gap: 14 },
  seccion: { ...tipografia.seccion, color: colores.texto },
  ayuda: { ...tipografia.cuerpo, color: colores.textoSuave },
  resumen: { gap: 4, backgroundColor: colores.blanco, borderRadius: radio.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 14 },
  porcentaje: { ...tipografia.seccion, color: colores.info },
});
