import { lazy, Suspense, type FC } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { RequireAdmin } from './auth/RequireAdmin';
import { AdminLayout } from './components/layout/AdminLayout';

const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const AlertasPage = lazy(() => import('./pages/AlertasPage').then((m) => ({ default: m.AlertasPage })));
const ServiciosPage = lazy(() => import('./pages/ServiciosPage').then((m) => ({ default: m.ServiciosPage })));
const ServicioDetallePage = lazy(() => import('./pages/ServicioDetallePage').then((m) => ({ default: m.ServicioDetallePage })));
const ConductoresPage = lazy(() => import('./pages/ConductoresPage').then((m) => ({ default: m.ConductoresPage })));
const ClientesPage = lazy(() => import('./pages/ClientesPage').then((m) => ({ default: m.ClientesPage })));
const VehiculosPage = lazy(() => import('./pages/VehiculosPage').then((m) => ({ default: m.VehiculosPage })));
const LavaderosPage = lazy(() => import('./pages/LavaderosPage').then((m) => ({ default: m.LavaderosPage })));
const PqrsPage = lazy(() => import('./pages/PqrsPage').then((m) => ({ default: m.PqrsPage })));
const PqrsDetallePage = lazy(() => import('./pages/PqrsDetallePage').then((m) => ({ default: m.PqrsDetallePage })));
const MonitoreoConductoresPage = lazy(() => import('./pages/MonitoreoConductoresPage').then((m) => ({ default: m.MonitoreoConductoresPage })));
const DevolucionesPage = lazy(() => import('./pages/DevolucionesPage').then((m) => ({ default: m.DevolucionesPage })));
const NominaPage = lazy(() => import('./pages/NominaPage').then((m) => ({ default: m.NominaPage })));

const FallbackLoader = () => (
  <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--text-sub)' }}>
    <div
      style={{
        width: '32px',
        height: '32px',
        border: '3px solid var(--primary)',
        borderTopColor: 'transparent',
        borderRadius: '50%',
        margin: '0 auto 12px',
        animation: 'spin 1s linear infinite',
      }}
    />
    <p style={{ fontSize: '13px' }}>Cargando módulo...</p>
  </div>
);

export const AppRouter: FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<FallbackLoader />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route
              path="/"
              element={
                <RequireAdmin>
                  <AdminLayout />
                </RequireAdmin>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="alertas" element={<AlertasPage />} />
              <Route path="servicios" element={<ServiciosPage />} />
              <Route path="servicios/:id" element={<ServicioDetallePage />} />
              <Route path="devoluciones" element={<DevolucionesPage />} />
              <Route path="nomina" element={<NominaPage />} />
              <Route path="monitoreo" element={<MonitoreoConductoresPage />} />
              <Route path="mapa-en-vivo" element={<Navigate to="/monitoreo" replace />} />
              <Route path="conductores" element={<ConductoresPage />} />
              <Route path="clientes" element={<ClientesPage />} />
              <Route path="vehiculos" element={<VehiculosPage />} />
              <Route path="lavaderos" element={<LavaderosPage />} />
              <Route path="pqrs" element={<PqrsPage />} />
              <Route path="pqrs/:id" element={<PqrsDetallePage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
};
