import type { FC } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  AlertTriangle,
  Car,
  Navigation,
  UserCheck,
  Users,
  Warehouse,
  ShieldCheck,
  Sliders,
  MessageSquareWarning,
  RotateCcw,
  Landmark,
} from 'lucide-react';

export const Sidebar: FC = () => {
  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <div className="sidebar-logo-icon" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <ShieldCheck size={20} color="#ffffff" />
        </div>
        <div>
          <h1 style={{ fontSize: '16px', fontWeight: 700, letterSpacing: '-0.3px', lineHeight: 1.2 }}>
            LavaCarTI
          </h1>
          <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
            Panel de Administración
          </span>
        </div>
      </div>

      <nav className="sidebar-nav">
        <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <BarChart3 size={18} />
          <span>Métricas Globales</span>
        </NavLink>

        <NavLink to="/alertas" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <AlertTriangle size={18} />
          <span>Centro de Alertas</span>
        </NavLink>

        <NavLink to="/monitoreo" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Navigation size={18} />
          <span>Monitoreo en Vivo</span>
        </NavLink>

        <NavLink to="/servicios" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Car size={18} />
          <span>Supervisión Servicios</span>
        </NavLink>

        <NavLink to="/devoluciones" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <RotateCcw size={18} />
          <span>Devoluciones</span>
        </NavLink>

        <NavLink to="/nomina" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Landmark size={18} />
          <span>Nómina y Cuentas</span>
        </NavLink>

        <div style={{ height: '1px', background: 'var(--border-color)', margin: '8px 0' }} />

        <div style={{ padding: '0 12px 6px', fontSize: '11px', fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
          Gestión de Entidades
        </div>

        <NavLink to="/conductores" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <UserCheck size={18} />
          <span>Conductores</span>
        </NavLink>

        <NavLink to="/clientes" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Users size={18} />
          <span>Clientes</span>
        </NavLink>

        <NavLink to="/vehiculos" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Sliders size={18} />
          <span>Vehículos</span>
        </NavLink>

        <NavLink to="/lavaderos" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Warehouse size={18} />
          <span>Lavaderos Aliados</span>
        </NavLink>

        <NavLink to="/pqrs" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <MessageSquareWarning size={18} />
          <span>Gestión de PQRS</span>
        </NavLink>
      </nav>

      <div style={{ padding: '16px', borderTop: '1px solid var(--border-color)', fontSize: '12px', color: 'var(--text-sub)' }}>
        <p>Versión 1.0.0</p>
        <p style={{ marginTop: '2px' }}>Supervisión y Verificación</p>
      </div>
    </aside>
  );
};
