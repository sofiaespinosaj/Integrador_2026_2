import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useAccionesComparativo } from '@/features/reporte-comparativo/application/useAccionesComparativo';
import { useReporteComparativo } from '@/features/reporte-comparativo/application/useReporteComparativo';
import { accionesComparativo, textoPorcentaje } from '@/features/reporte-comparativo/domain/acciones';
import { CLAVE_MASIVA_CONFIRMAR, CLAVE_MASIVA_SIN_DIFERENCIAS, claveAngulo, claveDiferencia } from '@/features/reporte-comparativo/domain/ocupacion';
import { AVISO_IA_CONDUCTOR } from '@/features/reporte-comparativo/domain/textos';
import { FormularioDiferencia } from '@/features/reporte-comparativo/presentation/FormularioDiferencia';
import { TarjetaAngulo } from '@/features/reporte-comparativo/presentation/TarjetaAngulo';

// HU19 · T38 · RH19-28, RH19-35, RH19-36 — Reporte comparativo del CONDUCTOR (antes y después, ángulo por ángulo). Se abre con el vehículo ya de regreso: crea o
// retoma el reporte (idempotente) y, mientras el servidor lo genera, vuelve a preguntar cada 3 s. Después: auditoría (par de fotos ampliable, confirmar / corregir /
// descartar / agregar, «sin diferencias» por ángulo o de una vez) y «Confirmar reporte», que es lo que el cliente verá. Qué botones hay y por qué lo decide el dominio
// (accionesComparativo); el servidor sigue siendo la autoridad. Estados de carga, error, sin conexión y vacío; nunca NaN/undefined/null; sin reloj del teléfono.
export default function ReporteComparativoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { servicioId } = useLocalSearchParams<{ servicioId: string }>();
  const id = String(servicioId);

  const carga = useReporteComparativo(id);
  const acciones = useAccionesComparativo(id, carga.actualizarVista);
  // Ángulo en el que se está agregando una diferencia a mano.
  const [anguloParaAgregar, setAnguloParaAgregar] = useState<string | null>(null);

  const vista = carga.vista;

  // ---- Carga y error
  if (carga.estado === 'cargando' && !vista) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator size="large" color={colores.azul} />
        <Text style={styles.ayuda}>Cargando el reporte comparativo…</Text>
      </View>
    );
  }
  if (carga.estado === 'error' && !vista) {
    return (
      <View style={[styles.centrado, { paddingTop: insets.top + 16 }]}>
        <View style={styles.bloque}>
          <Aviso tipo="error" texto={carga.error ?? 'No pudimos cargar el reporte comparativo.'} />
          <Boton texto="Reintentar" onPress={() => void carga.recargar()} icono="reload" />
          <Boton texto="Volver" variante="secundario" onPress={() => router.back()} />
        </View>
      </View>
    );
  }
  if (!vista) return null;

  const a = accionesComparativo(vista);
  const puedeEditar = !carga.soloLectura;
  const auditable = a.puedeAuditar && puedeEditar;
  const angulo = anguloParaAgregar === null ? null : (vista.angulos.find((x) => x.angulo === anguloParaAgregar) ?? null);

  const confirmarReporte = () => {
    Alert.alert('Confirmar el reporte', 'Después de confirmarlo no podrás cambiar las diferencias y el cliente lo verá. ¿Confirmar el reporte?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Confirmar', onPress: () => void acciones.confirmarReporte() },
    ]);
  };

  const confirmarSinDiferencias = () => {
    Alert.alert('Sin diferencias', `Se marcarán ${a.sinDiferencias.cantidad} ángulos como «sin diferencias». ¿Continuar?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Continuar', onPress: () => void acciones.confirmarSinDiferencias() },
    ]);
  };

  return (
    <FondoLavado titulo="Reporte comparativo" subtitulo="Antes y después del servicio" encabezadoFijo sinTarjeta onVolver={() => router.back()}>
      <View style={styles.pila}>
        {carga.sinConexion ? <Aviso tipo="info" texto="Sin conexión. Seguimos intentando; lo que ves puede no estar al día." /> : null}
        {acciones.error ? <Aviso tipo="error" texto={acciones.error} /> : null}
        {carga.error ? <Aviso tipo="error" texto={carga.error} /> : null}
        {carga.soloLectura ? <Aviso tipo="info" texto="El servicio ya no está en camino de regreso: solo puedes consultar el reporte." /> : null}

        {a.fase === 'generando' ? (
          <View style={styles.generando}>
            <ActivityIndicator size="large" color={colores.azul} />
          </View>
        ) : null}
        {a.mensaje ? <Aviso tipo="info" texto={a.mensaje} /> : null}
        {a.fase !== 'generando' && vista.modo === 'ia' ? <Aviso tipo="info" texto={AVISO_IA_CONDUCTOR} /> : null}
        {vista.advertencias.map((texto) => (
          <Aviso key={texto} tipo="info" texto={texto} />
        ))}

        {a.fase !== 'generando' ? (
          <View style={styles.resumen}>
            <Text style={styles.porcentaje} accessibilityLabel={`Coincidencia: ${textoPorcentaje(vista.porcentaje, vista.porcentajeProvisional)}`}>
              {textoPorcentaje(vista.porcentaje, vista.porcentajeProvisional)}
            </Text>
            {vista.explicacionPorcentaje ? <Text style={styles.ayuda}>{vista.explicacionPorcentaje}</Text> : null}
            {vista.explicacionCobertura ? <Text style={styles.ayuda}>{vista.explicacionCobertura}</Text> : null}
          </View>
        ) : null}

        {a.sinDiferencias.visible && auditable ? (
          <Boton texto={`Confirmar los ${a.sinDiferencias.cantidad} sin diferencias`} variante="secundario" icono="check-all" onPress={confirmarSinDiferencias} deshabilitado={acciones.ocupado} cargando={acciones.enCurso(CLAVE_MASIVA_SIN_DIFERENCIAS)} />
        ) : null}

        {a.fase !== 'generando' && vista.angulos.length === 0 ? <Text style={styles.ayuda}>Este reporte no tiene ángulos para comparar.</Text> : null}

        {a.fase !== 'generando'
          ? vista.angulos.map((ang) => (
              <View key={ang.angulo} style={styles.bloque}>
                <TarjetaAngulo
                  servicioId={id}
                  angulo={ang}
                  auditable={auditable}
                  ocupadoAngulo={acciones.estaOcupado(claveAngulo(ang.angulo))}
                  ocupadoDiferencia={(diferenciaId) => acciones.estaOcupado(claveDiferencia(diferenciaId))}
                  onAuditar={(diferenciaId, entrada) => void acciones.auditar(diferenciaId, entrada)}
                  onMarcar={(marca) => void acciones.marcarAngulo(ang.angulo, marca)}
                  onAgregar={() => {
                    acciones.limpiarError();
                    setAnguloParaAgregar(ang.angulo);
                  }}
                />
                {angulo !== null && angulo.angulo === ang.angulo && a.puedeAgregar && puedeEditar ? (
                  <FormularioDiferencia
                    angulo={angulo}
                    guardando={acciones.estaOcupado(claveAngulo(ang.angulo))}
                    error={acciones.error}
                    onGuardar={(entrada) => {
                      void acciones.agregar(entrada).then((agregada) => {
                        if (agregada) setAnguloParaAgregar(null);
                      });
                    }}
                    onCancelar={() => setAnguloParaAgregar(null)}
                  />
                ) : null}
              </View>
            ))
          : null}

        {a.confirmar.visible && puedeEditar ? (
          <View style={styles.bloque}>
            <Boton texto="Confirmar reporte" icono="send" onPress={confirmarReporte} deshabilitado={!a.confirmar.habilitado || acciones.ocupado} cargando={acciones.enCurso(CLAVE_MASIVA_CONFIRMAR)} />
            {a.confirmar.motivo ? <Text style={styles.ayuda}>{a.confirmar.motivo}</Text> : null}
          </View>
        ) : null}

        {a.fase === 'esperando_cliente' || a.fase === 'sin_respuesta' || a.fase === 'con_desacuerdo' ? (
          <Boton texto="Actualizar" variante="secundario" icono="refresh" onPress={() => void carga.recargar()} />
        ) : null}

        <View style={styles.pie}>
          <Boton texto="Salir" variante="secundario" onPress={() => router.back()} />
        </View>
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centrado: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: colores.fondo },
  // Ocupa todo el ancho: los botones no se encogen al texto y no se cortan.
  bloque: { alignSelf: 'stretch', gap: 8 },
  pila: { gap: 14 },
  generando: { alignItems: 'center', padding: 24 },
  resumen: { gap: 4, backgroundColor: colores.blanco, borderRadius: radio.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 14 },
  porcentaje: { ...tipografia.seccion, color: colores.info },
  pie: { marginTop: 4 },
  ayuda: { ...tipografia.cuerpo, color: colores.textoSuave },
});
