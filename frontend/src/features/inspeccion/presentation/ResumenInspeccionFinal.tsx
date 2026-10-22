import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { ErrorInspeccionApp } from '../domain/errores';
import { conteoExigidos, resumenFinal, textoContadorExcepciones, textoExcepcionesCerrada } from '../domain/inspeccionFinal';
import type { VistaInspeccionFinal } from '../domain/tiposFinal';

// HU18 · T31 — Resumen y cierre de la inspección FINAL. El cierre lo ejecuta el padre (onCerrar), que sabe marcar «sin conexión»; aquí solo
// se evita el doble toque y se muestra el error. Cerrar deja documentado el estado del vehículo al regreso: es lo que habilita la entrega.
interface Props {
  vista: VistaInspeccionFinal;
  sinConexion: boolean;
  onCerrar: () => Promise<unknown>;
}

export function ResumenInspeccionFinal({ vista, sinConexion, onCerrar }: Props) {
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // La referencia responde en el mismo instante; el estado tarda un ciclo y dos toques rápidos enviarían dos cierres.
  const enviando = useRef(false);

  const cerrar = async () => {
    if (enviando.current || !vista.puedeCerrar || sinConexion) return;
    enviando.current = true;
    setCerrando(true);
    setError(null);
    try {
      await onCerrar();
    } catch (e) {
      setError(e instanceof ErrorInspeccionApp ? e.message : 'No pudimos cerrar la inspección final. Intenta de nuevo.');
    } finally {
      enviando.current = false;
      setCerrando(false);
    }
  };

  if (vista.cerrada) {
    return (
      <View style={styles.caja}>
        <Text style={styles.titulo}>Inspección final cerrada</Text>
        <Text style={styles.cuerpo}>Las fotos del estado del vehículo al regreso quedaron guardadas. Ya no se pueden cambiar.</Text>
        <Text style={styles.nota}>{textoExcepcionesCerrada(vista)}</Text>
      </View>
    );
  }

  const { total, cubiertos } = conteoExigidos(vista);
  const faltan = Math.max(0, total - cubiertos);

  return (
    <View style={styles.caja}>
      <Text style={styles.titulo}>{resumenFinal(vista)}</Text>
      {faltan > 0 && (
        <Text style={styles.cuerpo}>{faltan === 1 ? 'Falta 1 ángulo por fotografiar o justificar.' : `Faltan ${faltan} ángulos por fotografiar o justificar.`}</Text>
      )}
      <Text style={styles.nota}>{textoContadorExcepciones(vista)}</Text>

      {sinConexion ? <Aviso tipo="error" texto="Sin conexión. No se puede cerrar la inspección final hasta que vuelva el internet." /> : null}
      {error ? <Aviso tipo="error" texto={error} /> : null}

      <Boton texto="Cerrar inspección final" onPress={() => void cerrar()} deshabilitado={!vista.puedeCerrar || sinConexion} cargando={cerrando} icono="lock-check" />
      <Text style={styles.nota}>Al cerrar, el estado del vehículo al regreso queda documentado y ya se puede confirmar la entrega.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { backgroundColor: colores.blanco, borderRadius: radio.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 18, gap: 12 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  cuerpo: { ...tipografia.cuerpo, color: colores.textoSuave },
  nota: { ...tipografia.ayuda, color: colores.textoSuave },
});
