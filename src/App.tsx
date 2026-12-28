import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import MasterLayout from './components/layout/MasterLayout';
import LoginScreen from './pages/LoginScreen';
import DashboardScreen from './pages/DashboardScreen';
import { useAuthStore } from './store/authStore';
import './App.css';

import ClientRegistryScreen from './pages/ClientRegistryScreen';
import ClientListScreen from './pages/ClientListScreen';
import MembershipPOSScreen from './pages/MembershipPOSScreen';
import AnalyticsScreen from './pages/AnalyticsScreen';
import AdminSettingsScreen from './pages/AdminSettingsScreen';
import FacialKioskScreen from './pages/FacialKioskScreen';
import AttendanceScreen from './pages/AttendanceScreen';
import ProductsCashScreen from './pages/ProductsCashScreen';
import ExpensesScreen from './pages/ExpensesScreen';
import PurchasesInventoryScreen from './pages/PurchasesInventoryScreen';
import PayrollScreen from './pages/PayrollScreen';
import FinancialPnlScreen from './pages/FinancialPnlScreen';

const PrivateRoute = ({ children, roles }: { children: JSX.Element, roles?: string[] }) => {
    const { user, checkAuth } = useAuthStore();
    useEffect(() => { checkAuth(); }, [checkAuth]);

    if (!user) return <Navigate to="/login" replace />;
    if (roles && !roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
    
    return children;
};

const KioskRoute = ({ children }: { children: JSX.Element }) => {
    const { user, checkAuth } = useAuthStore();
    useEffect(() => { checkAuth(); }, [checkAuth]);

    // Allow linking a dedicated reception PC via /kiosk?key=gymk_...
    const params = new URLSearchParams(window.location.search);
    const keyFromUrl = params.get('key');
    if (keyFromUrl && keyFromUrl.trim()) {
        localStorage.setItem('gym_kiosk_key', keyFromUrl.trim());
        window.history.replaceState({}, '', '/kiosk');
    }

    const hasKioskKey = !!localStorage.getItem('gym_kiosk_key');
    const hasJwt = !!localStorage.getItem('gym_jwt');

    if (!user && !hasJwt && !hasKioskKey) {
        return <Navigate to="/login" replace />;
    }

    return children;
};

function App() {
  const { checkAuth } = useAuthStore();
  
  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  return (
    <BrowserRouter>
        <Routes>
            <Route path="/login" element={<LoginScreen />} />

            <Route path="/kiosk" element={
                <KioskRoute>
                    <FacialKioskScreen />
                </KioskRoute>
            } />
            
            <Route path="/" element={
                <PrivateRoute>
                    <MasterLayout />
                </PrivateRoute>
            }>
                <Route index element={<Navigate to="/dashboard" replace />} />
                <Route path="dashboard" element={<DashboardScreen />} />
                <Route path="clients/new" element={<ClientRegistryScreen />} />
                <Route path="clients" element={<ClientListScreen />} />
                <Route path="pos" element={<MembershipPOSScreen />} />
                <Route path="attendance" element={<AttendanceScreen />} />
                <Route path="cash-register" element={<ProductsCashScreen />} />
                <Route path="expenses" element={<ExpensesScreen />} />
                <Route path="purchases" element={
                    <PrivateRoute roles={['ADMIN_TI', 'ADMIN_GYM']}>
                        <PurchasesInventoryScreen />
                    </PrivateRoute>
                } />
                <Route path="payroll" element={
                    <PrivateRoute roles={['ADMIN_TI', 'ADMIN_GYM']}>
                        <PayrollScreen />
                    </PrivateRoute>
                } />
                <Route path="pnl" element={
                    <PrivateRoute roles={['ADMIN_TI', 'ADMIN_GYM']}>
                        <FinancialPnlScreen />
                    </PrivateRoute>
                } />
                <Route path="analytics" element={
                    <PrivateRoute roles={['ADMIN_TI', 'ADMIN_GYM']}>
                        <AnalyticsScreen />
                    </PrivateRoute>
                } />
                <Route path="admin" element={
                    <PrivateRoute roles={['ADMIN_TI', 'ADMIN_GYM']}>
                        <AdminSettingsScreen />
                    </PrivateRoute>
                } />
            </Route>
        </Routes>
    </BrowserRouter>
  );
}

export default App;
