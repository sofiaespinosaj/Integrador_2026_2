import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import type { RolRegistrable } from '@/features/auth/domain/tipos';
import { useAuth } from '@/features/auth/application/AuthContext';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { SelectorRol } from '@/core/ui/SelectorRol';
import { colores } from '@/core/ui/tema';
import { CasillasRegistro } from '@/core/legal/CasillasRegistro';
import type { TipoDocumento } from '@/core/legal/documentos';
import { aceptoTodo } from '@/core/legal/registro';

// Primer ingreso con Google: la cuenta existe pero no tiene rol ni aceptaciones (RF-29, RF-30).
export default function CompletarRegistro() {
  const { user, completarRegistro, logout } = useAuth();

  const [rol, setRolElegido] = useState<RolRegistrable | null>(null);
  // No premarcadas (RF-08). Al cambiar de rol cambian los documentos, así que se desmarcan todas.
  const [marcadas, setMarcadas] = useState<ReadonlySet<TipoDocumento>>(new Set());
  const setRol = (nuevo: RolRegistrable) => {
    if (nuevo === 'lavadero') {
      // HU20: Redirigir inmediatamente al formulario de registro del establecimiento
      router.push('/lavadero/registro' as any);
      return;
    }
    setRolElegido(nuevo);
    setMarcadas(new Set());
  };
  const marcar = (tipo: TipoDocumento, marcada: boolean) =>
    setMarcadas((actuales) => {
      const siguientes = new Set(actuales);
      if (marcada) siguientes.add(tipo);
      else siguientes.delete(tipo);
      return siguientes;
    });
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);

  const valido = aceptoTodo(rol, marcadas);

  const continuar = async () => {
    if (!rol) return;
    setEnviando(true);
    setError(null);
    try {
      await completarRegistro(rol, [...marcadas]);
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  return (
    <FondoLavado titulo="Completa tu registro" subtitulo="Solo falta un paso para empezar">
      <Text style={styles.hola}>
        Hola, <Text style={styles.correo}>{user?.email}</Text>
      </Text>
      {error ? <Aviso texto={error} /> : null}

      <SelectorRol valor={rol} onCambiar={setRol} />

      <CasillasRegistro rol={rol} marcadas={marcadas} onCambiar={marcar} />

      <View style={styles.botones}>
        <Boton texto="Continuar" onPress={continuar} cargando={enviando} deshabilitado={!valido || saliendo} />
        <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} deshabilitado={enviando} />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  hola: { marginTop: -8, marginBottom: 18, fontSize: 15, color: colores.textoSuave },
  correo: { fontWeight: '700', color: colores.texto },
  enlace: { color: colores.azul, fontWeight: '700' },
  botones: { marginTop: 8, gap: 12 },
});
