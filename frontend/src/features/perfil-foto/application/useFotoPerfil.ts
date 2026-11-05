import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { ESTADO_INICIAL, imagenAMostrar, puedeCambiar, puedeQuitar, reducirFoto } from '../domain/estadoFoto';
import { notificarCambioFoto } from './fotoPerfilAviso';
import { mensajeFotoPerfil, obtenerMiFoto, quitarMiFoto, subirMiFoto } from '../infrastructure/fotoPerfilApi';
import { prepararFotoPerfil } from '../infrastructure/prepararFotoPerfil';
import { elegirDeGaleria, recuperarResultadoPendiente, tomarFoto, type OrigenFoto, type ResultadoSeleccion } from '../infrastructure/seleccionarFoto';

// HU44 · T-10 — Hook de la foto de perfil PROPIA (RF-01, RF-02, RF-13). Orquesta: elegir (cámara o galería) → preparar → subir, y quitar.
//  · descarta respuestas fuera de orden (contador) y no actualiza el estado si la pantalla ya se cerró;
//  · si falla la subida, conserva la foto ya preparada para «Reintentar» mientras la pantalla siga abierta (RF-02.6);
//  · un permiso negado no es un error de subida: se expone aparte para mostrar «Abrir ajustes» (B4–B6).
export interface PermisoNegado {
  origen: OrigenFoto;
  bloqueado: boolean;
}

type FotoElegida = Extract<ResultadoSeleccion, { tipo: 'foto' }>;

export function useFotoPerfil() {
  const [estado, despachar] = useReducer(reducirFoto, ESTADO_INICIAL);
  const [permiso, setPermiso] = useState<PermisoNegado | null>(null);
  const [hayReintento, setHayReintento] = useState(false);
  const vivo = useRef(true);
  const cargaN = useRef(0);
  const reintento = useRef<(() => Promise<void>) | null>(null);
  const ocupado = useRef(false);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const cargar = useCallback(async () => {
    const n = ++cargaN.current;
    despachar({ tipo: 'cargar_inicio' });
    try {
      const foto = await obtenerMiFoto();
      if (vivo.current && n === cargaN.current) despachar({ tipo: 'cargar_ok', foto });
    } catch {
      if (vivo.current && n === cargaN.current) despachar({ tipo: 'cargar_error' });
    }
  }, []);

  const subir = useCallback(async (elegida: FotoElegida) => {
    if (ocupado.current) return; // RF-02.8: nada de dobles envíos
    ocupado.current = true;
    despachar({ tipo: 'subir_inicio', previa: elegida.uri });
    setHayReintento(false);
    reintento.current = null;
    let preparada: { uri: string } | null = null;
    const intentar = async () => {
      try {
        if (!preparada) preparada = await prepararFotoPerfil({ uri: elegida.uri, ancho: elegida.ancho, alto: elegida.alto });
        const foto = await subirMiFoto(preparada.uri);
        if (vivo.current) despachar({ tipo: 'subir_ok', foto });
        notificarCambioFoto(); // los encabezados de Inicio vuelven a pedir la foto (aunque esta pantalla ya se haya cerrado)
        reintento.current = null;
        if (vivo.current) setHayReintento(false);
      } catch (error) {
        if (!vivo.current) return;
        despachar({ tipo: 'subir_error', mensaje: mensajeFotoPerfil(error) });
        reintento.current = async () => {
          despachar({ tipo: 'subir_inicio', previa: elegida.uri });
          setHayReintento(false);
          await intentar();
        };
        setHayReintento(true);
      }
    };
    try {
      await intentar();
    } finally {
      ocupado.current = false;
    }
  }, []);

  const alElegir = useCallback(
    async (resultado: ResultadoSeleccion) => {
      if (resultado.tipo === 'foto') {
        setPermiso(null);
        await subir(resultado);
      } else if (resultado.tipo === 'permiso_denegado') {
        setPermiso({ origen: resultado.origen, bloqueado: resultado.bloqueado });
      } else if (resultado.tipo === 'error') {
        despachar({ tipo: 'subir_error', mensaje: 'No pudimos abrir la cámara o la galería. Inténtalo de nuevo.' });
      }
      // 'cancelado': no cambia nada ni se muestra error (RF-02.7)
    },
    [subir],
  );

  const tomar = useCallback(async () => {
    if (!puedeCambiar(estado) || ocupado.current) return;
    await alElegir(await tomarFoto());
  }, [alElegir, estado]);

  const elegir = useCallback(async () => {
    if (!puedeCambiar(estado) || ocupado.current) return;
    await alElegir(await elegirDeGaleria());
  }, [alElegir, estado]);

  const quitar = useCallback(async () => {
    if (!puedeQuitar(estado) || ocupado.current) return;
    ocupado.current = true;
    despachar({ tipo: 'quitar_inicio' });
    try {
      await quitarMiFoto();
      notificarCambioFoto();
      if (vivo.current) despachar({ tipo: 'quitar_ok' });
    } catch (error) {
      if (vivo.current) despachar({ tipo: 'quitar_error', mensaje: mensajeFotoPerfil(error) });
    } finally {
      ocupado.current = false;
    }
  }, [estado]);

  const reintentar = useCallback(async () => {
    const accion = reintento.current;
    if (!accion || ocupado.current) return;
    ocupado.current = true;
    try {
      await accion();
    } finally {
      ocupado.current = false;
    }
  }, []);

  // Al abrir la pantalla: carga la foto y recupera una foto pendiente si Android destruyó la actividad con la cámara abierta (B13).
  useEffect(() => {
    void cargar();
    void (async () => {
      const pendiente = await recuperarResultadoPendiente();
      if (pendiente && vivo.current) await alElegir(pendiente);
    })();
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    estado,
    imagen: imagenAMostrar(estado),
    puedeCambiar: puedeCambiar(estado),
    puedeQuitar: puedeQuitar(estado),
    permiso,
    hayReintento,
    tomar,
    elegir,
    quitar,
    reintentar,
    recargar: cargar,
    descartarError: () => despachar({ tipo: 'descartar_error' }),
    cerrarPermiso: () => setPermiso(null),
  };
}
