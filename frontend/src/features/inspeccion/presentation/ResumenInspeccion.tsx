import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { ErrorInspeccionApp } from '../domain/errores';
import { resumenDeAvance } from '../domain/inspeccion';
import type { VistaInspeccion } from '../domain/tipos';
import { inspeccionApi } from '../infrastructure/inspeccionApi';

// HU13 · T48 — Resumen y cierre (RF-25, RF-45): cuántas fotos obligatorias están confirmadas y el botón para cerrar la inspección
// (activo solo cuando están todas; los ángulos que faltan se ven en la lista, que se marca a medida que se confirman). Cerrar documenta el estado inicial del vehículo; NO equivale a que el cliente acepte el reporte ni
// habilita por sí solo llevar el vehículo al lavadero (eso es de otra historia).
interface Props {
  servicioId: string;
  vista: VistaInspeccion;
  onCerrada: () => void;
  // HU15: con la inspección cerrada, abre el reporte de estado inicial (se crea o se retoma).
  onAbrirReporte?: () => void;
}

export function ResumenInspeccion({ servicioId, vista, onCerrada, onAbrirReporte }: Props) {
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // La referencia responde en el mismo instante; el estado tarda un ciclo y dos toques rápidos enviarían dos cierres.
  const enviando = useRef(false);

  const cerrar = async () => {
    if (enviando.current || !vista.puedeCerrar) return;
    enviando.current = true;
    setCerrando(true);
    setError(null);
    try {
      await inspeccionApi.cerrar(servicioId);
      onCerrada();
    } catch (e) {
      if (e instanceof ErrorInspeccionApp) {
        setError(e.message);
      } else {
        setError('No pudimos cerrar la inspección. Intenta de nuevo.');
      }
    } finally {
      enviando.current = false;
      setCerrando(false);
    }
  };

  if (vista.cerrada) {
    return (
      <View style={styles.caja}>
        <Text style={styles.titulo}>Inspección cerrada</Text>
        <Text style={styles.cuerpo}>Las fotos del estado inicial del vehículo quedaron guardadas. Ya no se pueden cambiar.</Text>
        {onAbrirReporte ? <Boton texto="Elaborar reporte de estado inicial" onPress={onAbrirReporte} icono="file-document-edit-outline" /> : null}
      </View>
    );
  }

  return (
    <View style={styles.caja}>
      <Text style={styles.titulo}>{resumenDeAvance(vista)}</Text>

      {error ? <Aviso tipo="error" texto={error} /> : null}

      <Boton texto="Cerrar inspección" onPress={() => void cerrar()} deshabilitado={!vista.puedeCerrar} cargando={cerrando} icono="lock-check" />
      <Text style={styles.nota}>
        Al cerrar, el estado inicial del vehículo queda documentado. El cliente revisará el reporte en la app; cerrar la inspección no
        lo aprueba por él.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { backgroundColor: colores.blanco, borderRadius: radio.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 18, gap: 12 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  cuerpo: { ...tipografia.cuerpo, color: colores.textoSuave },
  nota: { ...tipografia.ayuda, color: colores.textoSuave },
});
