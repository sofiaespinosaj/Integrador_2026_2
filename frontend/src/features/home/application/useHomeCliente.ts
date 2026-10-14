import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { useAuth } from '@/features/auth/application/AuthContext';
import { useSeleccionLavado } from '@/features/servicios/application/SeleccionLavadoContext';
import { useLavaderoAsignado } from '@/features/lavaderos/application/LavaderoAsignadoContext';
import type { ServicioDetalle } from '@/features/servicios/domain/detalle';
import type { TipoLavado } from '@/features/servicios/domain/tipos';
import { getCatalogo, getVehiculosSeleccionables, listarServicios } from '@/features/servicios/infrastructure/servicios.api';
import { useServicioEnVivo } from '@/features/trazabilidad/application/useServicioEnVivo';
import { servicioDestacado } from '../domain/destacado';
import { iniciales, saludo } from '../domain/saludo';
import { elegirServicioActivo } from '../domain/servicioActivo';
import { decidirSolicitud } from '../domain/solicitar';
import { resolverVehiculoSeleccionado } from '../domain/vehiculo';
import { useSeccion } from './useSeccion';

// Funciones de módulo: así los cargadores son estables entre renders.
const cargarServiciosActivos = () => listarServicios('activos');

// Datos de la pantalla de inicio del cliente. Tres secciones independientes (servicios activos, vehículos y
// catálogo), cada una con su estado y su «Reintentar». Se recargan al abrir y al volver a Inicio (sin parpadeo si ya
// había datos) y con el gesto de arrastrar. El vehículo elegido es solo un id en memoria: no se guarda en el
// teléfono y se descarta al cerrar sesión (la pantalla se desmonta).
export function useHomeCliente() {
  const { user } = useAuth();
  const router = useRouter();
  const { guardar } = useSeleccionLavado();
  const { limpiar: limpiarLavadero } = useLavaderoAsignado();
  const servicios = useSeccion<ServicioDetalle[]>(cargarServiciosActivos);
  const vehiculos = useSeccion(getVehiculosSeleccionables);
  const catalogo = useSeccion(getCatalogo);
  const [vehiculoElegidoId, setVehiculoElegidoId] = useState<string | null>(null);
  const [refrescando, setRefrescando] = useState(false);

  const cargarServicios = servicios.cargar;
  const cargarVehiculos = vehiculos.cargar;
  const cargarCatalogo = catalogo.cargar;

  const recargarTodo = useCallback(async () => {
    await Promise.all([cargarServicios(), cargarVehiculos(), cargarCatalogo()]);
  }, [cargarServicios, cargarVehiculos, cargarCatalogo]);

  // Al abrir y al volver a Inicio (por ejemplo, tras registrar un vehículo o crear o cancelar un servicio).
  useFocusEffect(
    useCallback(() => {
      void recargarTodo();
    }, [recargarTodo]),
  );

  // Tiempo real (HU09): se sigue el servicio que muestra la tarjeta. Un cambio suyo relee la sección de servicios, así
  // el estado de la tarjeta se actualiza solo. Sin servicio activo no se abre ningún canal.
  const servicioDeLaTarjeta = elegirServicioActivo(servicios.estado.datos ?? [])?.id ?? null;
  useServicioEnVivo(servicioDeLaTarjeta, cargarServicios);

  const refrescar = useCallback(async () => {
    setRefrescando(true);
    try {
      await recargarTodo();
    } finally {
      setRefrescando(false);
    }
  }, [recargarTodo]);

  const listaVehiculos = useMemo(() => vehiculos.estado.datos ?? [], [vehiculos.estado.datos]);
  const listaTipos = useMemo(() => catalogo.estado.datos ?? [], [catalogo.estado.datos]);
  const seleccionado = resolverVehiculoSeleccionado(listaVehiculos, vehiculoElegidoId);

  // «Solicitar servicio»: hace lo mismo que «Reservar lavado» (decidirSolicitud usa sus mismas reglas). Se guarda
  // la selección con los IDs y se sigue a la dirección de recogida; sin vehículo se avisa y se lleva a registrar uno.
  // No hay otra pre-comprobación: el máximo de servicios activos lo valida el servidor al crear el servicio.
  const solicitar = useCallback(
    (tipo: TipoLavado) => {
      const decision = decidirSolicitud(tipo, seleccionado);
      if (decision.tipo === 'continuar') {
        limpiarLavadero();
        guardar(decision.seleccion);
        router.push('/solicitar/direccion' as Href);
      } else if (decision.tipo === 'sinVehiculo') {
        Alert.alert('Agrega tu vehículo', 'Primero agrega tu vehículo para solicitar un lavado.', [
          { text: 'Continuar', onPress: () => router.push('/escanear-tarjeta' as never) },
        ]);
      }
    },
    [seleccionado, guardar, limpiarLavadero, router],
  );

  return {
    saludo: saludo(user?.names),
    iniciales: iniciales(user?.names, user?.lastNames),
    servicios: {
      estado: servicios.estado,
      reintentar: cargarServicios,
    },
    vehiculos: {
      estado: vehiculos.estado,
      reintentar: cargarVehiculos,
      lista: listaVehiculos,
      seleccionado,
      elegir: setVehiculoElegidoId,
    },
    catalogo: {
      estado: catalogo.estado,
      reintentar: cargarCatalogo,
      tipos: listaTipos,
      destacado: servicioDestacado(listaTipos),
    },
    // Sin saber qué vehículos hay (cargando o con error) no se puede iniciar la solicitud.
    solicitarDeshabilitado: vehiculos.estado.datos === null,
    solicitar,
    refrescando,
    refrescar,
  };
}
