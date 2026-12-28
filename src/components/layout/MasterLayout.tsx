import { useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { Home, RefreshCw, UserPlus, Users, BarChart2, LogOut, Menu, Settings, ScanFace, ClipboardCheck, ShoppingBag, ShieldCheck, Receipt, Truck, Wallet, Scale } from 'lucide-react';
import gymLogo from '../../assets/logo gym.jpeg';
import PrivacyPolicyModal from '../PrivacyPolicyModal';

export default function MasterLayout() {
    const { logout, user } = useAuthStore();
    const navigate = useNavigate();
    const [mobileOpen, setMobileOpen] = useState(false);
    const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const closeMobileMenu = () => setMobileOpen(false);

    return (
        <div className="layout-wrapper">
            {/* Mobile Toggle Button */}
            <button className="mobile-toggle" onClick={() => setMobileOpen(!mobileOpen)}>
                <Menu size={24} />
            </button>

            {/* Sidebar */}
            <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
                <div className="sidebar-header">
                    <img 
                        src={gymLogo} 
                        alt="Friends Fitness Logo" 
                        className="sidebar-logo"
                    />
                    <p className="sidebar-subtitle">Sistema de Membresías</p>
                </div>

                <nav className="nav-menu">
                    <NavLink to="/dashboard" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                        <Home size={20} /> Vencimientos Hoy
                    </NavLink>
                    <NavLink to="/pos" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                        <RefreshCw size={20} /> Renovar Membresía
                    </NavLink>
                    <NavLink to="/clients/new" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                        <UserPlus size={20} /> Nueva Membresía
                    </NavLink>
                    <NavLink to="/clients" end onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                        <Users size={20} /> Todos los Clientes
                    </NavLink>
                    <NavLink to="/attendance" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                        <ClipboardCheck size={20} /> Asistencias
                    </NavLink>
                    <NavLink to="/cash-register" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                        <ShoppingBag size={20} /> Productos y Caja
                    </NavLink>
                    <NavLink to="/expenses" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                        <Receipt size={20} /> Egresos y Gastos
                    </NavLink>
                    <NavLink to="/kiosk" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                        <ScanFace size={20} /> Pantalla Facial
                    </NavLink>
                    
                    {(user?.role === 'ADMIN_TI' || user?.role === 'ADMIN_GYM') && (
                        <>
                            <NavLink to="/purchases" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                                <Truck size={20} /> Compras e Inventario
                            </NavLink>
                            <NavLink to="/payroll" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                                <Wallet size={20} /> Nómina y Personal
                            </NavLink>
                            <NavLink to="/pnl" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                                <Scale size={20} /> Estado de Resultados (P&amp;L)
                            </NavLink>
                            <NavLink to="/analytics" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                                <BarChart2 size={20} /> Análisis Financiero
                            </NavLink>
                            <NavLink to="/admin" onClick={closeMobileMenu} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                                <Settings size={20} /> Ajustes / Admin
                            </NavLink>
                        </>
                    )}
                </nav>

                <div className="sidebar-footer" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <button
                        type="button"
                        onClick={() => {
                            closeMobileMenu();
                            setShowPrivacyPolicy(true);
                        }}
                        className="logout-link"
                        style={{ fontSize: '0.84rem' }}
                    >
                        <ShieldCheck size={17} /> Política de Privacidad
                    </button>
                    <button onClick={handleLogout} className="logout-link">
                        <LogOut size={20} /> Salir
                    </button>
                </div>
            </aside>

            {/* Overlay for mobile */}
            {mobileOpen && (
                <div 
                    style={{position: 'fixed', top:0, left:0, right:0, bottom:0, background: 'rgba(0,0,0,0.5)', zIndex: 900}} 
                    onClick={closeMobileMenu}
                />
            )}

            {/* Content Area */}
            <main className="main-content">
                <Outlet />
            </main>

            <PrivacyPolicyModal isOpen={showPrivacyPolicy} onClose={() => setShowPrivacyPolicy(false)} />
        </div>
    );
}
