import type { FC } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { RequireAdmin } from './auth/RequireAdmin';
import { AdminLayout } from './components/layout/AdminLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { AlertasPage } from './pages/AlertasPage';
import { ServiciosPage } from './pages/ServiciosPage';
import { ServicioDetallePage } from './pages/ServicioDetallePage';
import { ConductoresPage } from './pages/ConductoresPage';
import { ClientesPage } from './pages/ClientesPage';
import { VehiculosPage } from './pages/VehiculosPage';
import { LavaderosPage } from './pages/LavaderosPage';

export const AppRouter: FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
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
            <Route path="conductores" element={<ConductoresPage />} />
            <Route path="clientes" element={<ClientesPage />} />
            <Route path="vehiculos" element={<VehiculosPage />} />
            <Route path="lavaderos" element={<LavaderosPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
};
