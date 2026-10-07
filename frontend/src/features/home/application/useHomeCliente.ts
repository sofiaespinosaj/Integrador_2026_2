import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useAuth } from '@/features/auth/application/AuthContext';
import type { ServicioDetalle } from '@/features/servicios/domain/detalle';
import { getCatalogo, getVehiculosSeleccionables, listarServicios } from '@/features/servicios/infrastructure/servicios.api';
import { servicioDestacado } from '../domain/destacado';
import { iniciales, saludo } from '../domain/saludo';
import { activos, elegirServicioActivo } from '../domain/servicioActivo';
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
  const serviciosActivos = useMemo(() => activos(servicios.estado.datos ?? []), [servicios.estado.datos]);

  return {
    saludo: saludo(user?.names),
    iniciales: iniciales(user?.names, user?.lastNames),
    servicios: {
      estado: servicios.estado,
      reintentar: cargarServicios,
      activos: serviciosActivos,
      elegido: elegirServicioActivo(serviciosActivos),
    },
    vehiculos: {
      estado: vehiculos.estado,
      reintentar: cargarVehiculos,
      lista: listaVehiculos,
      seleccionado: resolverVehiculoSeleccionado(listaVehiculos, vehiculoElegidoId),
      elegir: setVehiculoElegidoId,
    },
    catalogo: {
      estado: catalogo.estado,
      reintentar: cargarCatalogo,
      tipos: listaTipos,
      destacado: servicioDestacado(listaTipos),
    },
    refrescando,
    refrescar,
  };
}
