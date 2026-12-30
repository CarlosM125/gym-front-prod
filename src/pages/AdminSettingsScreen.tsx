import { useState, useEffect } from 'react';
import { useMembershipStore } from '../store/membershipStore';
import { useBranchStore } from '../store/branchStore';
import { Shield, Plus, ScanFace, Copy, Link2, Trash2, CheckCircle, Power, Package, Edit2, X, ShieldCheck, RefreshCw, AlertTriangle, Database } from 'lucide-react';
import { apiClient } from '../api/client';
import { useNavigate } from 'react-router-dom';
import { clearKioskGalleryCache } from '../utils/kioskCache';
import PrivacyPolicyModal from '../components/PrivacyPolicyModal';
import OperationsBackupTab from '../components/admin/OperationsBackupTab';
import { PRIVACY_POLICY_VERSION } from '../constants/privacyPolicy';
import { normalizeMoneyInput, formatMoneyOnBlur, parseMoneyInput } from '../utils/moneyInput';
import { formatPlanDuration } from '../utils/planUtils';

export default function AdminSettingsScreen() {
    const { plans, fetchPlans } = useMembershipStore();
    const { branches, fetchBranches } = useBranchStore();
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState<'PLANS' | 'PRODUCTS' | 'ACCOUNTS' | 'KIOSK' | 'PRIVACY' | 'OPERATIONS'>('PLANS');

    // LOPDP Privacy & Retention State
    const [retentionMonths, setRetentionMonths] = useState<number>(12);
    const [inactiveSummary, setInactiveSummary] = useState<{
        inactiveMonths: number;
        cutoffDate: string;
        totalWithBiometricsOrPhoto: number;
        eligibleForPurge: number;
    } | null>(null);
    const [isLoadingPrivacy, setIsLoadingPrivacy] = useState(false);
    const [isPurging, setIsPurging] = useState(false);
    const [auditLogs, setAuditLogs] = useState<any[]>([]);
    const [showPrivacyModal, setShowPrivacyModal] = useState(false);

    // System Accounts State
    const [accounts, setAccounts] = useState<any[]>([]);

    // Products State
    const [products, setProducts] = useState<any[]>([]);
    const [newProdName, setNewProdName] = useState('');
    const [newProdCategory, setNewProdCategory] = useState('Bebidas');
    const [newProdPrice, setNewProdPrice] = useState('');
    const [newProdCost, setNewProdCost] = useState('');
    const [newProdTrackStock, setNewProdTrackStock] = useState(false);
    const [newProdStock, setNewProdStock] = useState('0');
    const [editingProduct, setEditingProduct] = useState<any | null>(null);

    // Kiosk Devices State
    const [kioskDevices, setKioskDevices] = useState<any[]>([]);
    const [newKioskName, setNewKioskName] = useState('');
    const [newKioskBranchId, setNewKioskBranchId] = useState('');
    const [copiedId, setCopiedId] = useState<number | null>(null);
    const [linkedKioskKey, setLinkedKioskKey] = useState<string | null>(() => localStorage.getItem('gym_kiosk_key'));
    
    // New Account Form
    const [newAccUsername, setNewAccUsername] = useState('');
    const [newAccPassword, setNewAccPassword] = useState('');
    const [newAccRole, setNewAccRole] = useState('EMPLOYEE');
    const [newAccFirstName, setNewAccFirstName] = useState('');

    // New Plan Form
    const [planStatusFilter, setPlanStatusFilter] = useState<'ACTIVE' | 'INACTIVE' | 'ALL'>('ACTIVE');
    const [newPlanName, setNewPlanName] = useState('');
    const [newPlanDurationUnit, setNewPlanDurationUnit] = useState<'MONTHS' | 'DAYS'>('MONTHS');
    const [newPlanDuration, setNewPlanDuration] = useState('');
    const [newPlanMaxEntries, setNewPlanMaxEntries] = useState('');
    const [newPlanPrice, setNewPlanPrice] = useState('');
    const [newPlanDescription, setNewPlanDescription] = useState('');
    const [newPlanIsPromo, setNewPlanIsPromo] = useState(false);

    useEffect(() => {
        fetchPlans();
        fetchAccounts();
        fetchBranches();
        fetchKioskDevices();
        fetchProducts();
    }, [fetchPlans, fetchBranches]);

    const fetchPrivacyData = async (months = retentionMonths) => {
        setIsLoadingPrivacy(true);
        try {
            const [summaryRes, logsRes] = await Promise.all([
                apiClient.get(`/customers/biometrics/inactive-summary?months=${months}`),
                apiClient.get('/customers/audit-logs'),
            ]);
            if (summaryRes.data?.success) {
                setInactiveSummary(summaryRes.data.data);
            }
            if (logsRes.data?.success) {
                setAuditLogs(logsRes.data.data || []);
            }
        } catch (e) {
            console.error('Error fetching LOPDP privacy data', e);
        } finally {
            setIsLoadingPrivacy(false);
        }
    };

    useEffect(() => {
        if (activeTab === 'PRIVACY') {
            fetchPrivacyData(retentionMonths);
        }
    }, [activeTab]);

    const handlePurgeInactiveBiometrics = async () => {
        if (!inactiveSummary || inactiveSummary.eligibleForPurge === 0) return;
        const confirmed = confirm(
            `¿Purgar los datos biométricos y fotografías de ${inactiveSummary.eligibleForPurge} cliente(s) con membresía vencida antes del ${inactiveSummary.cutoffDate} (>${retentionMonths} meses de inactividad)?\n\n` +
            'Sus fichas básicas e historial contable de pagos (7 años SRI) se conservarán intactos.'
        );
        if (!confirmed) return;

        setIsPurging(true);
        try {
            const res = await apiClient.post(`/customers/biometrics/purge-inactive?months=${retentionMonths}`);
            if (res.data?.success) {
                clearKioskGalleryCache();
                alert(`Purga completada: se eliminaron los datos biométricos/fotos de ${res.data.data?.purgedCount ?? 0} cliente(s) inactivos.`);
                await fetchPrivacyData(retentionMonths);
            }
        } catch (e: any) {
            alert('Error al purgar datos biométricos: ' + (e.response?.data?.message || e.message));
        } finally {
            setIsPurging(false);
        }
    };

    const fetchProducts = async () => {
        try {
            const res = await apiClient.get('/products');
            if (res.data.success) {
                setProducts(res.data.data || []);
            }
        } catch (e) {
            console.error('Error fetching products', e);
        }
    };

    const isDailyPassCategory = (cat?: string) => {
        if (!cat) return false;
        const n = cat.trim().toLowerCase();
        return n === 'pases diarios' || n === 'pase diario' || n === 'diarios' || n === 'diario';
    };

    const handleCreateProduct = async () => {
        const parsedPrice = parseMoneyInput(newProdPrice);
        const parsedCost = newProdCost.trim() ? parseMoneyInput(newProdCost) : null;
        if (!newProdName.trim() || parsedPrice === null) return alert('Nombre y precio válido son obligatorios');
        if (newProdCost.trim() && parsedCost === null) return alert('Ingresa un costo válido (ej. 0.50)');
        try {
            await apiClient.post('/products', {
                name: newProdName.trim(),
                category: newProdCategory,
                price: parsedPrice,
                cost: parsedCost,
                trackStock: newProdTrackStock,
                stock: newProdTrackStock ? Number(newProdStock || 0) : 0,
            });
            alert('Producto registrado exitosamente.');
            setNewProdName('');
            setNewProdPrice('');
            setNewProdCost('');
            setNewProdTrackStock(false);
            setNewProdStock('0');
            fetchProducts();
        } catch (e: any) {
            alert('Error al crear producto: ' + (e.response?.data?.message || e.message));
        }
    };

    const handleSaveEditProduct = async () => {
        if (!editingProduct) return;
        const parsedPrice = parseMoneyInput(editingProduct.price);
        const hasCost = editingProduct.cost !== '' && editingProduct.cost !== null && editingProduct.cost !== undefined;
        const parsedCost = hasCost ? parseMoneyInput(editingProduct.cost) : null;
        if (parsedPrice === null) return alert('Ingresa un precio válido (ej. 1.50)');
        if (hasCost && parsedCost === null) return alert('Ingresa un costo válido');
        try {
            await apiClient.put(`/products/${editingProduct.id}`, {
                name: editingProduct.name,
                category: editingProduct.category,
                price: parsedPrice,
                cost: parsedCost,
                trackStock: !!editingProduct.trackStock,
                stock: Number(editingProduct.stock || 0),
                isActive: editingProduct.isActive,
            });
            setEditingProduct(null);
            fetchProducts();
        } catch (e: any) {
            alert('Error actualizando producto: ' + (e.response?.data?.message || e.message));
        }
    };

    const handleToggleProduct = async (p: any) => {
        try {
            await apiClient.put(`/products/${p.id}`, { isActive: !p.isActive });
            fetchProducts();
        } catch {
            alert('No se pudo actualizar el producto');
        }
    };

    const fetchKioskDevices = async () => {
        try {
            const res = await apiClient.get('/kiosk-devices');
            if (res.data.success) {
                setKioskDevices(res.data.data || []);
            }
        } catch (e) {
            console.error("Error fetching kiosk devices", e);
        }
    };

    const handleCreateKioskDevice = async () => {
        if (!newKioskName.trim()) return alert("Escribe un nombre para la PC o dispositivo (ej. PC Recepción Principal)");
        try {
            const res = await apiClient.post('/kiosk-devices', {
                name: newKioskName.trim(),
                branchId: newKioskBranchId ? Number(newKioskBranchId) : null
            });
            if (res.data.success) {
                setNewKioskName('');
                setNewKioskBranchId('');
                fetchKioskDevices();
                alert("Llave de Kiosco creada. Ya puedes copiar el enlace directo o vincular esta PC.");
            }
        } catch (e: any) {
            alert("Error creando llave de kiosco: " + (e.response?.data?.message || e.message));
        }
    };

    const handleToggleKioskDevice = async (id: number) => {
        try {
            await apiClient.put(`/kiosk-devices/${id}/toggle`);
            fetchKioskDevices();
        } catch {
            alert("No se pudo actualizar el estado del dispositivo.");
        }
    };

    const handleDeleteKioskDevice = async (id: number, apiKey: string) => {
        if (!confirm("¿Eliminar permanentemente esta llave de Kiosco? Las PCs vinculadas con ella dejarán de tener acceso.")) return;
        try {
            await apiClient.delete(`/kiosk-devices/${id}`);
            if (localStorage.getItem('gym_kiosk_key') === apiKey) {
                localStorage.removeItem('gym_kiosk_key');
                clearKioskGalleryCache();
                setLinkedKioskKey(null);
            }
            fetchKioskDevices();
        } catch {
            alert("No se pudo eliminar la llave.");
        }
    };

    const handleCopyKioskLink = async (id: number, apiKey: string) => {
        const link = `${window.location.origin}/kiosk?key=${encodeURIComponent(apiKey)}`;
        try {
            await navigator.clipboard.writeText(link);
            setCopiedId(id);
            setTimeout(() => setCopiedId(null), 2500);
        } catch {
            prompt("Copia este enlace y ábrelo en la PC de recepción:", link);
        }
    };

    const handleLinkThisPc = (apiKey: string) => {
        localStorage.setItem('gym_kiosk_key', apiKey);
        setLinkedKioskKey(apiKey);
        if (confirm("Esta PC quedó vinculada como Kiosco permanente (no pedirá login al abrir /kiosk). ¿Deseas abrir la Pantalla Facial ahora?")) {
            navigate('/kiosk');
        }
    };

    const handleUnlinkThisPc = () => {
        localStorage.removeItem('gym_kiosk_key');
        clearKioskGalleryCache();
        setLinkedKioskKey(null);
        alert("Esta PC fue desvinculada del modo Kiosco permanente y se limpió la caché facial local.");
    };

    const fetchAccounts = async () => {
        try {
            const res = await apiClient.get('/users');
            if (res.data.success) {
                setAccounts(res.data.data);
            }
        } catch (e) {
            console.error("Error fetching accounts", e);
        }
    };

    const handleCreateAccount = async () => {
        if (!newAccUsername || !newAccPassword) return alert("Usuario y contraseña obligatorios");
        try {
            await apiClient.post('/users', {
                username: newAccUsername,
                password: newAccPassword,
                role: newAccRole,
                firstName: newAccFirstName,
                lastName: ''
            });
            alert("Empleado creado.");
            setNewAccUsername('');
            setNewAccPassword('');
            setNewAccFirstName('');
            fetchAccounts();
        } catch (e) {
            alert("Error al crear cuenta.");
        }
    };

    const handleDeleteAccount = async (id: number) => {
        if (confirm("¿Estás seguro de eliminar este acceso al sistema?")) {
            try {
                await apiClient.delete(`/users/${id}`);
                fetchAccounts();
            } catch (e) {
                alert("No se pudo eliminar.");
            }
        }
    };

    const handleCreatePlan = async () => {
        const parsedPrice = parseMoneyInput(newPlanPrice);
        if (!newPlanName || !newPlanDuration || parsedPrice === null) return alert("Nombre, Duración y Precio válido son obligatorios");
        try {
            await apiClient.post('/memberships/plans', {
                name: newPlanName,
                durationUnit: newPlanDurationUnit,
                durationMonths: newPlanDurationUnit === 'MONTHS' ? Number(newPlanDuration) : Math.max(1, Math.round(Number(newPlanDuration) / 30)),
                durationDays: newPlanDurationUnit === 'DAYS' ? Number(newPlanDuration) : Number(newPlanDuration) * 30,
                maxEntries: newPlanMaxEntries ? Number(newPlanMaxEntries) : null,
                priceAmount: parsedPrice,
                description: newPlanDescription,
                isPromotion: newPlanIsPromo
            });
            alert("Plan creado exitosamente.");
            setNewPlanName('');
            setNewPlanDuration('');
            setNewPlanMaxEntries('');
            setNewPlanDurationUnit('MONTHS');
            setNewPlanPrice('');
            setNewPlanDescription('');
            setNewPlanIsPromo(false);
            fetchPlans();
        } catch (e: any) {
            alert("Error al crear el plan: " + (e.response?.data?.message || e.message));
        }
    };

    const activePlansCount = plans.filter(p => p.isActive !== false).length;
    const inactivePlansCount = plans.filter(p => p.isActive === false).length;
    const filteredPlans = plans.filter(p => {
        if (planStatusFilter === 'ACTIVE') return p.isActive !== false;
        if (planStatusFilter === 'INACTIVE') return p.isActive === false;
        return true;
    });

    return (
        <div>
            <div className="flex-between" style={{marginBottom: '24px'}}>
                <div>
                    <h1 className="page-title">Configuración del Sistema</h1>
                    <p className="page-subtitle">Modifica la lógica financiera y personal del ERP</p>
                </div>
            </div>

            <div style={{display: 'flex', gap: '8px', marginBottom: '24px', borderBottom: '1px solid var(--border-color)'}}>
                <button 
                    className={`btn-outline ${activeTab === 'PLANS' ? 'active-tab' : ''}`}
                    style={{borderBottom: activeTab === 'PLANS' ? '2px solid var(--primary-color)' : 'none', borderRadius: 0, border: 'none'}}
                    onClick={() => setActiveTab('PLANS')}
                >
                    Planes de Membresía
                </button>
                <button 
                    className={`btn-outline ${activeTab === 'PRODUCTS' ? 'active-tab' : ''}`}
                    style={{borderBottom: activeTab === 'PRODUCTS' ? '2px solid var(--primary-color)' : 'none', borderRadius: 0, border: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px'}}
                    onClick={() => setActiveTab('PRODUCTS')}
                >
                    <Package size={16} /> Productos
                </button>
                <button 
                    className={`btn-outline ${activeTab === 'ACCOUNTS' ? 'active-tab' : ''}`}
                    style={{borderBottom: activeTab === 'ACCOUNTS' ? '2px solid var(--primary-color)' : 'none', borderRadius: 0, border: 'none'}}
                    onClick={() => setActiveTab('ACCOUNTS')}
                >
                    Cuentas de Empleado
                </button>
                <button 
                    className={`btn-outline ${activeTab === 'KIOSK' ? 'active-tab' : ''}`}
                    style={{borderBottom: activeTab === 'KIOSK' ? '2px solid var(--primary-color)' : 'none', borderRadius: 0, border: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px'}}
                    onClick={() => setActiveTab('KIOSK')}
                >
                    <ScanFace size={16} /> Pantalla Facial / Kiosco
                </button>
                <button 
                    className={`btn-outline ${activeTab === 'PRIVACY' ? 'active-tab' : ''}`}
                    style={{borderBottom: activeTab === 'PRIVACY' ? '2px solid var(--primary-color)' : 'none', borderRadius: 0, border: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px'}}
                    onClick={() => setActiveTab('PRIVACY')}
                >
                    <ShieldCheck size={16} /> Privacidad / LOPDP
                </button>
                <button 
                    className={`btn-outline ${activeTab === 'OPERATIONS' ? 'active-tab' : ''}`}
                    style={{borderBottom: activeTab === 'OPERATIONS' ? '2px solid var(--primary-color)' : 'none', borderRadius: 0, border: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px'}}
                    onClick={() => setActiveTab('OPERATIONS')}
                >
                    <Database size={16} /> Respaldos y Data Warehouse
                </button>
            </div>

            {activeTab === 'PLANS' && (
                <div className="grid-cols-2">
                    <div className="card">
                        <h3 style={{marginTop: 0, marginBottom: '16px'}}>Crear Nuevo Plan</h3>
                        <input className="form-input" placeholder="Nombre del Plan (Ej. 20 Ingresos / 30 Días)" value={newPlanName} onChange={e=>setNewPlanName(e.target.value)} />
                        <input className="form-input" placeholder="Descripción breve" value={newPlanDescription} onChange={e=>setNewPlanDescription(e.target.value)} />
                        <div style={{display: 'flex', gap: '10px', marginBottom: '1rem'}}>
                            <select
                                className="form-input"
                                style={{marginBottom: 0, width: '44%'}}
                                value={newPlanDurationUnit}
                                onChange={e => setNewPlanDurationUnit(e.target.value as 'MONTHS' | 'DAYS')}
                            >
                                <option value="MONTHS">En Meses</option>
                                <option value="DAYS">En Días</option>
                            </select>
                            <input
                                className="form-input"
                                style={{marginBottom: 0, flex: 1}}
                                type="number"
                                min={1}
                                placeholder={newPlanDurationUnit === 'DAYS' ? 'Días (Ej. 30)' : 'Meses (Ej. 1)'}
                                value={newPlanDuration}
                                onChange={e=>setNewPlanDuration(e.target.value)}
                            />
                        </div>
                        <input
                            className="form-input"
                            type="number"
                            min={1}
                            placeholder="Límite de ingresos (Ej. 20 — dejar vacío si es ilimitado)"
                            value={newPlanMaxEntries}
                            onChange={e=>setNewPlanMaxEntries(e.target.value)}
                        />
                        <input
                            className="form-input"
                            type="text"
                            inputMode="decimal"
                            placeholder="Precio Base (Ej. 35.00 — acepta . o ,)"
                            value={newPlanPrice}
                            onChange={e => setNewPlanPrice(normalizeMoneyInput(e.target.value))}
                            onBlur={() => setNewPlanPrice(prev => formatMoneyOnBlur(prev))}
                        />
                        <label style={{display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px'}}>
                            <input type="checkbox" checked={newPlanIsPromo} onChange={e=>setNewPlanIsPromo(e.target.checked)} />
                            ¿Es una promoción?
                        </label>
                        <button className="btn-primary" style={{width: '100%'}} onClick={handleCreatePlan}>
                            <Plus size={16} style={{marginRight: '8px'}} /> Registrar Plan
                        </button>
                    </div>

                    <div className="card">
                        <div className="flex-between" style={{marginBottom: '14px', flexWrap: 'wrap', gap: '10px', alignItems: 'center'}}>
                            <h3 style={{margin: 0}}>Membresías Vigentes</h3>
                            <div style={{display: 'flex', gap: '6px', flexWrap: 'wrap'}}>
                                <button
                                    type="button"
                                    className={planStatusFilter === 'ACTIVE' ? 'btn-primary' : 'btn-outline'}
                                    style={{padding: '5px 10px', fontSize: '0.8rem'}}
                                    onClick={() => setPlanStatusFilter('ACTIVE')}
                                >
                                    Activas ({activePlansCount})
                                </button>
                                <button
                                    type="button"
                                    className={planStatusFilter === 'INACTIVE' ? 'btn-primary' : 'btn-outline'}
                                    style={{padding: '5px 10px', fontSize: '0.8rem'}}
                                    onClick={() => setPlanStatusFilter('INACTIVE')}
                                >
                                    Desactivadas ({inactivePlansCount})
                                </button>
                                <button
                                    type="button"
                                    className={planStatusFilter === 'ALL' ? 'btn-primary' : 'btn-outline'}
                                    style={{padding: '5px 10px', fontSize: '0.8rem'}}
                                    onClick={() => setPlanStatusFilter('ALL')}
                                >
                                    Todas ({plans.length})
                                </button>
                            </div>
                        </div>
                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Nombre del Plan</th>
                                        <th>Duración / Cupo / Precio</th>
                                        <th>Acción</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredPlans.length === 0 ? (
                                        <tr>
                                            <td colSpan={3} style={{textAlign: 'center', padding: '18px'}} className="text-muted">
                                                {planStatusFilter === 'ACTIVE'
                                                    ? 'No hay membresías activas.'
                                                    : planStatusFilter === 'INACTIVE'
                                                        ? 'No hay membresías desactivadas.'
                                                        : 'Aún no hay planes registrados.'}
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredPlans.map(p => (
                                            <tr key={p.id}>
                                                <td>
                                                    <div style={{fontWeight: '500', opacity: p.isActive !== false ? 1 : 0.5, textDecoration: p.isActive !== false ? 'none' : 'line-through'}}>{p.name}</div>
                                                    <div style={{display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '4px'}}>
                                                        <span className={`badge ${p.isPromotion ? 'danger' : 'dark'}`}>
                                                            {p.isPromotion ? 'Promoción' : 'Estándar'}
                                                        </span>
                                                        {p.isActive === false && (
                                                            <span className="badge" style={{backgroundColor: '#64748b', color: '#fff'}}>
                                                                Desactivada
                                                            </span>
                                                        )}
                                                        {p.maxEntries && (
                                                            <span className="badge" style={{backgroundColor: '#2563eb', color: '#fff'}}>
                                                                {p.maxEntries} ingresos
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td style={{opacity: p.isActive !== false ? 1 : 0.5}}>
                                                    <div>
                                                        {formatPlanDuration(p)}
                                                    </div>
                                                    <div style={{fontSize: '0.78rem', color: 'var(--text-muted)'}}>
                                                        {p.maxEntries ? `Máx. ${p.maxEntries} visitas` : 'Ilimitado'}
                                                    </div>
                                                    <div style={{color: 'green', fontWeight: 'bold'}}>${p.priceAmount}</div>
                                                </td>
                                                <td>
                                                    <button 
                                                        className="btn-outline" 
                                                        style={{padding: '4px 8px', fontSize: '0.8rem'}}
                                                        onClick={async () => {
                                                            const success = await useMembershipStore.getState().updatePlan(p.id, {
                                                                name: p.name,
                                                                priceAmount: p.priceAmount,
                                                                durationMonths: p.durationMonths,
                                                                durationDays: p.durationDays,
                                                                durationUnit: p.durationUnit,
                                                                maxEntries: p.maxEntries,
                                                                description: p.description,
                                                                isPromotion: p.isPromotion,
                                                                isActive: p.isActive === false ? true : false
                                                            });
                                                            if (success) fetchPlans();
                                                        }}
                                                    >
                                                        {p.isActive !== false ? 'Desactivar' : 'Activar'}
                                                    </button>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'PRODUCTS' && (
                <div className="grid-cols-2">
                    <div className="card">
                        <h3 style={{marginTop: 0, marginBottom: '12px'}}>Nuevo Producto</h3>
                        <p className="text-muted" style={{fontSize: '0.86rem', marginTop: 0, marginBottom: '14px'}}>
                            Crea productos para vender en recepción (agua, bebidas, suplementos, accesorios) o <strong>Pases Diarios</strong> (sin stock ni datos del cliente) para cuadrar la caja y el P&amp;L por separado.
                        </p>
                        <input className="form-input" placeholder="Nombre (Ej. Botella de Agua 500ml o Pase Diario)" value={newProdName} onChange={e => setNewProdName(e.target.value)} />
                        <select
                            className="form-input"
                            value={newProdCategory}
                            onChange={e => {
                                const val = e.target.value;
                                setNewProdCategory(val);
                                if (isDailyPassCategory(val)) {
                                    setNewProdTrackStock(false);
                                    setNewProdStock('0');
                                }
                            }}
                        >
                            <option value="Pases Diarios">Pases Diarios (Entrada por día)</option>
                            <option value="Bebidas">Bebidas</option>
                            <option value="Suplementos">Suplementos</option>
                            <option value="Snacks">Snacks</option>
                            <option value="Accesorios">Accesorios</option>
                            <option value="Otros">Otros</option>
                        </select>
                        <div style={{display: 'flex', gap: '10px'}}>
                            <input
                                className="form-input"
                                type="text"
                                inputMode="decimal"
                                placeholder="Precio venta ($) *"
                                value={newProdPrice}
                                onChange={e => setNewProdPrice(normalizeMoneyInput(e.target.value))}
                                onBlur={() => setNewProdPrice(prev => formatMoneyOnBlur(prev))}
                            />
                            <input
                                className="form-input"
                                type="text"
                                inputMode="decimal"
                                placeholder="Costo (Opcional)"
                                value={newProdCost}
                                onChange={e => setNewProdCost(normalizeMoneyInput(e.target.value))}
                                onBlur={() => setNewProdCost(prev => formatMoneyOnBlur(prev))}
                            />
                        </div>
                        {isDailyPassCategory(newProdCategory) ? (
                            <p style={{fontSize: '0.8rem', color: '#0369a1', backgroundColor: '#f0f9ff', padding: '8px 10px', borderRadius: '6px', marginBottom: '12px'}}>
                                Los <strong>Pases Diarios</strong> no manejan inventario y aparecen separados en <strong>Productos y Caja</strong>, <strong>Correo de Cierre</strong> y <strong>P&amp;L</strong>.
                            </p>
                        ) : (
                            <>
                                <label style={{display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', cursor: 'pointer'}}>
                                    <input type="checkbox" checked={newProdTrackStock} onChange={e => setNewProdTrackStock(e.target.checked)} />
                                    Controlar stock / inventario disponible
                                </label>
                                {newProdTrackStock && (
                                    <input className="form-input" type="number" min={0} placeholder="Stock inicial (unidades)" value={newProdStock} onChange={e => setNewProdStock(e.target.value)} />
                                )}
                            </>
                        )}
                        <button className="btn-primary" style={{width: '100%'}} onClick={handleCreateProduct}>
                            <Plus size={16} style={{marginRight: '8px'}} /> Registrar Producto
                        </button>
                    </div>

                    <div className="card">
                        <h3 style={{marginTop: 0, marginBottom: '16px'}}>Catálogo de Productos ({products.length})</h3>
                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Producto</th>
                                        <th>Precio / Stock</th>
                                        <th>Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {products.length === 0 ? (
                                        <tr>
                                            <td colSpan={3} style={{textAlign: 'center'}} className="text-muted">Aún no hay productos registrados.</td>
                                        </tr>
                                    ) : (
                                        products.map(p => (
                                            <tr key={p.id}>
                                                <td style={{opacity: p.isActive ? 1 : 0.5}}>
                                                    <div style={{fontWeight: 600, textDecoration: p.isActive ? 'none' : 'line-through'}}>{p.name}</div>
                                                    <span
                                                        className="badge dark"
                                                        style={{
                                                            marginTop: '4px',
                                                            fontSize: '0.72rem',
                                                            backgroundColor: isDailyPassCategory(p.category) ? '#0284c7' : undefined,
                                                            color: isDailyPassCategory(p.category) ? '#fff' : undefined,
                                                        }}
                                                    >
                                                        {p.category}
                                                    </span>
                                                </td>
                                                <td style={{opacity: p.isActive ? 1 : 0.5}}>
                                                    <div style={{color: '#16a34a', fontWeight: 700}}>${Number(p.price).toFixed(2)}</div>
                                                    <div style={{fontSize: '0.78rem', color: 'var(--text-muted)'}}>
                                                        {p.trackStock ? `Stock: ${p.stock} unid.` : 'Sin control de stock'}
                                                    </div>
                                                </td>
                                                <td>
                                                    <div style={{display: 'flex', gap: '6px'}}>
                                                        <button
                                                            className="btn-outline"
                                                            style={{padding: '4px 8px', fontSize: '0.78rem'}}
                                                            onClick={() => setEditingProduct({
                                                                ...p,
                                                                price: formatMoneyOnBlur(p.price),
                                                                cost: p.cost !== null && p.cost !== undefined ? formatMoneyOnBlur(p.cost) : '',
                                                            })}
                                                            title="Editar precio o stock"
                                                        >
                                                            <Edit2 size={14} />
                                                        </button>
                                                        <button
                                                            className="btn-outline"
                                                            style={{padding: '4px 8px', fontSize: '0.78rem'}}
                                                            onClick={() => handleToggleProduct(p)}
                                                        >
                                                            {p.isActive ? 'Desactivar' : 'Activar'}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {editingProduct && (
                <div style={{position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px'}}>
                    <div className="card" style={{width: '100%', maxWidth: '420px', margin: 0}}>
                        <div className="flex-between" style={{marginBottom: '12px'}}>
                            <h3 style={{margin: 0}}>Editar Producto</h3>
                            <button className="btn-outline" style={{border: 'none', padding: '4px'}} onClick={() => setEditingProduct(null)}><X size={18} /></button>
                        </div>
                        <label style={{display: 'block', fontSize: '0.85rem', marginBottom: '4px'}}>Nombre</label>
                        <input className="form-input" value={editingProduct.name} onChange={e => setEditingProduct({ ...editingProduct, name: e.target.value })} />
                        <label style={{display: 'block', fontSize: '0.85rem', marginBottom: '4px'}}>Categoría</label>
                        <select
                            className="form-input"
                            value={editingProduct.category}
                            onChange={e => {
                                const val = e.target.value;
                                setEditingProduct({
                                    ...editingProduct,
                                    category: val,
                                    trackStock: isDailyPassCategory(val) ? false : editingProduct.trackStock,
                                    stock: isDailyPassCategory(val) ? 0 : editingProduct.stock,
                                });
                            }}
                        >
                            <option value="Pases Diarios">Pases Diarios (Entrada por día)</option>
                            <option value="Bebidas">Bebidas</option>
                            <option value="Suplementos">Suplementos</option>
                            <option value="Snacks">Snacks</option>
                            <option value="Accesorios">Accesorios</option>
                            <option value="Otros">Otros</option>
                        </select>
                        <div style={{display: 'flex', gap: '10px'}}>
                            <div style={{flex: 1}}>
                                <label style={{display: 'block', fontSize: '0.85rem', marginBottom: '4px'}}>Precio ($)</label>
                                <input
                                    className="form-input"
                                    type="text"
                                    inputMode="decimal"
                                    value={editingProduct.price}
                                    onChange={e => setEditingProduct({ ...editingProduct, price: normalizeMoneyInput(e.target.value) })}
                                    onBlur={() => setEditingProduct((prev: any) => prev ? { ...prev, price: formatMoneyOnBlur(prev.price) } : null)}
                                />
                            </div>
                            <div style={{flex: 1}}>
                                <label style={{display: 'block', fontSize: '0.85rem', marginBottom: '4px'}}>Costo ($)</label>
                                <input
                                    className="form-input"
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="Opcional"
                                    value={editingProduct.cost ?? ''}
                                    onChange={e => setEditingProduct({ ...editingProduct, cost: normalizeMoneyInput(e.target.value) })}
                                    onBlur={() => setEditingProduct((prev: any) => prev ? { ...prev, cost: formatMoneyOnBlur(prev.cost) } : null)}
                                />
                            </div>
                        </div>
                        {isDailyPassCategory(editingProduct.category) ? (
                            <p style={{fontSize: '0.8rem', color: '#0369a1', backgroundColor: '#f0f9ff', padding: '8px 10px', borderRadius: '6px', marginBottom: '10px'}}>
                                Los Pases Diarios no manejan stock y se contabilizan por separado de Productos.
                            </p>
                        ) : (
                            <>
                                <label style={{display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px'}}>
                                    <input type="checkbox" checked={!!editingProduct.trackStock} onChange={e => setEditingProduct({ ...editingProduct, trackStock: e.target.checked })} />
                                    Controlar stock
                                </label>
                                {editingProduct.trackStock && (
                                    <>
                                        <label style={{display: 'block', fontSize: '0.85rem', marginBottom: '4px'}}>Stock actual (unidades)</label>
                                        <input className="form-input" type="number" min={0} value={editingProduct.stock ?? 0} onChange={e => setEditingProduct({ ...editingProduct, stock: e.target.value })} />
                                    </>
                                )}
                            </>
                        )}
                        <div style={{display: 'flex', justifyContent: 'flex-end', gap: '8px'}}>
                            <button className="btn-outline" onClick={() => setEditingProduct(null)}>Cancelar</button>
                            <button className="btn-primary" onClick={handleSaveEditProduct}>Guardar</button>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'ACCOUNTS' && (
                <div className="grid-cols-2">
                    <div className="card">
                        <h3 style={{marginTop: 0, marginBottom: '16px'}}>Crear Nuevo Acceso</h3>
                        <input className="form-input" placeholder="Nombre Real del Empleado" value={newAccFirstName} onChange={e=>setNewAccFirstName(e.target.value)} />
                        <input className="form-input" placeholder="Nombre de Usuario (Login)" value={newAccUsername} onChange={e=>setNewAccUsername(e.target.value)} />
                        <input className="form-input" type="password" placeholder="Contraseña Temporal" value={newAccPassword} onChange={e=>setNewAccPassword(e.target.value)} />
                        <select className="form-input" value={newAccRole} onChange={e=>setNewAccRole(e.target.value)}>
                            <option value="EMPLOYEE">Recepcionista Estándar</option>
                            <option value="ADMIN_GYM">Gerente Administrativo</option>
                        </select>
                        <button className="btn-primary" style={{width: '100%'}} onClick={handleCreateAccount}>
                            Registrar Credenciales <Shield size={16} style={{marginLeft: '8px'}}/>
                        </button>
                    </div>

                    <div className="card">
                        <h3 style={{marginTop: 0, marginBottom: '16px'}}>Accesos Existentes</h3>
                        <div style={{display: 'flex', flexDirection: 'column', gap: '12px'}}>
                            {accounts.map(acc => (
                                <div key={acc.id} className="flex-between" style={{padding: '12px', border: '1px solid var(--border-color)', borderRadius: '4px'}}>
                                    <div>
                                        <h4 style={{margin: '0 0 4px 0'}}>{acc.username}</h4>
                                        <span className="text-muted" style={{fontSize: '0.85rem'}}>{acc.role} - {acc.firstName}</span>
                                    </div>
                                    {acc.role !== 'ADMIN_TI' && (
                                        <button className="btn-outline" style={{borderColor: 'red', color: 'red'}} onClick={() => handleDeleteAccount(acc.id)}>
                                            Revocar
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
            {activeTab === 'KIOSK' && (
                <div className="grid-cols-2">
                    <div className="card">
                        <h3 style={{marginTop: 0, marginBottom: '8px'}}>Nueva Llave de Kiosco</h3>
                        <p className="text-muted" style={{fontSize: '0.88rem', marginTop: 0, marginBottom: '16px'}}>
                            Genera una llave sin caducidad para dejar la Pantalla Facial abierta en la PC de recepción sin volver a iniciar sesión. Solo da acceso al escáner facial (nunca a finanzas ni borrado de datos) y también servirá para futuros terminales biométricos.
                        </p>

                        <input
                            className="form-input"
                            placeholder="Nombre del equipo (Ej. PC Entrada Principal)"
                            value={newKioskName}
                            onChange={(e) => setNewKioskName(e.target.value)}
                        />
                        <select
                            className="form-input"
                            value={newKioskBranchId}
                            onChange={(e) => setNewKioskBranchId(e.target.value)}
                        >
                            <option value="">Sucursal (Opcional)</option>
                            {branches.map((b) => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>
                        <button className="btn-primary" style={{width: '100%'}} onClick={handleCreateKioskDevice}>
                            <Plus size={16} style={{marginRight: '8px'}} /> Generar Llave Permanente
                        </button>

                        {linkedKioskKey && (
                            <div style={{marginTop: '16px', padding: '12px', borderRadius: '8px', backgroundColor: '#dcfce7', border: '1px solid #86efac', fontSize: '0.85rem', color: '#166534'}}>
                                <div className="flex-between" style={{gap: '8px'}}>
                                    <span style={{display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600}}>
                                        <CheckCircle size={15} /> Esta PC está vinculada como Kiosco permanente
                                    </span>
                                    <button
                                        className="btn-outline"
                                        style={{padding: '4px 8px', fontSize: '0.78rem', borderColor: '#166534', color: '#166534'}}
                                        onClick={handleUnlinkThisPc}
                                    >
                                        Desvincular
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="card">
                        <h3 style={{marginTop: 0, marginBottom: '16px'}}>Dispositivos / Llaves Activas</h3>
                        {kioskDevices.length === 0 ? (
                            <p className="text-muted" style={{fontSize: '0.9rem'}}>
                                Aún no has creado ninguna llave de Kiosco. Crea una para vincular tu PC de recepción.
                            </p>
                        ) : (
                            <div style={{display: 'flex', flexDirection: 'column', gap: '12px'}}>
                                {kioskDevices.map((dev) => {
                                    const isLinkedHere = linkedKioskKey === dev.apiKey;
                                    return (
                                        <div key={dev.id} style={{padding: '14px', border: '1px solid var(--border-color)', borderRadius: '8px', opacity: dev.isActive ? 1 : 0.6}}>
                                            <div className="flex-between" style={{marginBottom: '6px', gap: '8px'}}>
                                                <div>
                                                    <div style={{fontWeight: 700, fontSize: '0.98rem'}}>{dev.name}</div>
                                                    <div className="text-muted" style={{fontSize: '0.8rem'}}>
                                                        {dev.branchName ? `Sucursal: ${dev.branchName} • ` : ''}
                                                        {dev.lastUsedAt ? `Último uso: ${new Date(dev.lastUsedAt).toLocaleString('es-EC')}` : 'Sin uso aún'}
                                                    </div>
                                                </div>
                                                <span className={`badge ${dev.isActive ? 'success' : 'danger'}`}>
                                                    {dev.isActive ? 'Activa' : 'Revocada'}
                                                </span>
                                            </div>

                                            <div style={{fontSize: '0.76rem', fontFamily: 'monospace', backgroundColor: '#f3f4f6', padding: '6px 8px', borderRadius: '6px', marginBottom: '10px', overflowX: 'auto', color: '#374151'}}>
                                                {dev.apiKey}
                                            </div>

                                            <div style={{display: 'flex', gap: '8px', flexWrap: 'wrap'}}>
                                                <button
                                                    className="btn-primary"
                                                    style={{padding: '6px 10px', fontSize: '0.8rem', gap: '5px'}}
                                                    disabled={!dev.isActive}
                                                    onClick={() => handleCopyKioskLink(dev.id, dev.apiKey)}
                                                >
                                                    <Copy size={14} /> {copiedId === dev.id ? '¡Enlace copiado!' : 'Copiar enlace directo'}
                                                </button>
                                                <button
                                                    className="btn-outline"
                                                    style={{padding: '6px 10px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '5px'}}
                                                    disabled={!dev.isActive || isLinkedHere}
                                                    onClick={() => handleLinkThisPc(dev.apiKey)}
                                                >
                                                    <Link2 size={14} /> {isLinkedHere ? 'Vinculada aquí' : 'Vincular esta PC'}
                                                </button>
                                                <button
                                                    className="btn-outline"
                                                    style={{padding: '6px 10px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '5px'}}
                                                    onClick={() => handleToggleKioskDevice(dev.id)}
                                                >
                                                    <Power size={14} /> {dev.isActive ? 'Revocar' : 'Reactivar'}
                                                </button>
                                                <button
                                                    className="btn-outline"
                                                    style={{padding: '6px 10px', fontSize: '0.8rem', borderColor: 'red', color: 'red', display: 'inline-flex', alignItems: 'center', gap: '5px'}}
                                                    onClick={() => handleDeleteKioskDevice(dev.id, dev.apiKey)}
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}
            {activeTab === 'PRIVACY' && (
                <div style={{display: 'flex', flexDirection: 'column', gap: '20px'}}>
                    <div className="grid-cols-2">
                        <div className="card" style={{margin: 0}}>
                            <div className="flex-between" style={{marginBottom: '10px'}}>
                                <h3 style={{margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px'}}>
                                    <ShieldCheck size={20} color="var(--primary-color)" /> Retención Biométrica (Art. 10 LOPDP)
                                </h3>
                                <button
                                    type="button"
                                    className="btn-outline"
                                    style={{padding: '6px 10px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '5px'}}
                                    onClick={() => fetchPrivacyData(retentionMonths)}
                                    disabled={isLoadingPrivacy}
                                >
                                    <RefreshCw size={14} className={isLoadingPrivacy ? 'spin-icon' : ''} /> Recalcular
                                </button>
                            </div>
                            <p className="text-muted" style={{fontSize: '0.86rem', marginTop: 0}}>
                                Los pagos contables se conservan 7 años (SRI), pero los vectores faciales y fotografías de clientes inactivos no deben guardarse indefinidamente.
                            </p>

                            <label style={{display: 'block', fontSize: '0.86rem', fontWeight: 600, marginBottom: '6px'}}>
                                Plazo de inactividad para depuración biométrica:
                            </label>
                            <div style={{display: 'flex', gap: '10px', marginBottom: '14px'}}>
                                <select
                                    className="form-input"
                                    style={{marginBottom: 0, flex: 1}}
                                    value={retentionMonths}
                                    onChange={(e) => {
                                        const m = Number(e.target.value);
                                        setRetentionMonths(m);
                                        fetchPrivacyData(m);
                                    }}
                                >
                                    <option value={6}>Más de 6 meses sin membresía vigente</option>
                                    <option value={12}>Más de 12 meses sin membresía vigente (Recomendado)</option>
                                    <option value={18}>Más de 18 meses sin membresía vigente</option>
                                    <option value={24}>Más de 24 meses sin membresía vigente</option>
                                </select>
                            </div>

                            {inactiveSummary && (
                                <div style={{padding: '12px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '14px', fontSize: '0.86rem'}}>
                                    <div>Fecha de corte: <strong>{inactiveSummary.cutoffDate}</strong></div>
                                    <div>Clientes con foto o plantilla facial: <strong>{inactiveSummary.totalWithBiometricsOrPhoto}</strong></div>
                                    <div style={{marginTop: '4px', color: inactiveSummary.eligibleForPurge > 0 ? '#b45309' : '#166534', fontWeight: 700}}>
                                        Elegibles para purga biométrica: {inactiveSummary.eligibleForPurge}
                                    </div>
                                </div>
                            )}

                            <button
                                type="button"
                                className="btn-primary"
                                style={{width: '100%', gap: '8px', opacity: (!inactiveSummary || inactiveSummary.eligibleForPurge === 0 || isPurging) ? 0.6 : 1}}
                                disabled={!inactiveSummary || inactiveSummary.eligibleForPurge === 0 || isPurging}
                                onClick={handlePurgeInactiveBiometrics}
                            >
                                <AlertTriangle size={16} />
                                {isPurging ? 'Purgando...' : `Purgar biometría de ${inactiveSummary?.eligibleForPurge ?? 0} inactivos`}
                            </button>
                        </div>

                        <div className="card" style={{margin: 0}}>
                            <h3 style={{marginTop: 0, marginBottom: '10px'}}>Política de Privacidad y Controles LOPDP</h3>
                            <p className="text-muted" style={{fontSize: '0.86rem', marginTop: 0}}>
                                Versión activa de la política: <strong>v{PRIVACY_POLICY_VERSION}</strong>.
                            </p>
                            <ul style={{fontSize: '0.85rem', color: 'var(--text-muted)', paddingLeft: '18px', lineHeight: 1.6, marginBottom: '16px'}}>
                                <li>Consentimiento unificado de datos personales e imagen/reconocimiento facial registrado con fecha y versión (con opción de revocación biométrica individual).</li>
                                <li>Validación obligatoria de representante legal para menores de 18 años (Art. 21 LOPDP).</li>
                                <li>Exportación de datos personales (JSON / PDF) y revocación biométrica individual en <em>Todos los Clientes</em>.</li>
                                <li>Eliminación LOPDP (Art. 15) anonimiza ficha, fecha de nacimiento e historial de accesos.</li>
                                <li>Métricas enviadas a IA de marketing 100% agregadas y anónimas.</li>
                            </ul>
                            <button
                                type="button"
                                className="btn-outline"
                                style={{display: 'inline-flex', alignItems: 'center', gap: '6px'}}
                                onClick={() => setShowPrivacyModal(true)}
                            >
                                <ShieldCheck size={16} /> Ver Política de Privacidad Completa
                            </button>
                        </div>
                    </div>

                    <div className="card" style={{margin: 0}}>
                        <div className="flex-between" style={{marginBottom: '12px'}}>
                            <h3 style={{margin: 0}}>Registro de Auditoría LOPDP (Últimos {auditLogs.length} eventos)</h3>
                            <button
                                type="button"
                                className="btn-outline"
                                style={{padding: '5px 10px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '5px'}}
                                onClick={() => fetchPrivacyData(retentionMonths)}
                                disabled={isLoadingPrivacy}
                            >
                                <RefreshCw size={14} className={isLoadingPrivacy ? 'spin-icon' : ''} /> Actualizar
                            </button>
                        </div>

                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Fecha y Hora</th>
                                        <th>Acción</th>
                                        <th>Tabla / ID</th>
                                        <th>Usuario</th>
                                        <th>Detalle (sin PII)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {auditLogs.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} style={{textAlign: 'center'}} className="text-muted">
                                                Aún no hay eventos de auditoría registrados.
                                            </td>
                                        </tr>
                                    ) : (
                                        auditLogs.map((log) => (
                                            <tr key={log.id}>
                                                <td style={{fontSize: '0.82rem', whiteSpace: 'nowrap'}}>
                                                    {log.performedAt ? new Date(log.performedAt).toLocaleString('es-EC') : '—'}
                                                </td>
                                                <td>
                                                    <span className={`badge ${log.action === 'LOPDP_DELETE' || log.action === 'BIOMETRIC_REVOKE' || log.action === 'BIOMETRIC_PURGE' ? 'danger' : log.action === 'LOPDP_EXPORT' ? 'success' : 'dark'}`}>
                                                        {log.action}
                                                    </span>
                                                </td>
                                                <td style={{fontSize: '0.82rem'}}>
                                                    {log.tableName} #{log.recordId}
                                                </td>
                                                <td style={{fontSize: '0.82rem', fontWeight: 500}}>
                                                    {log.performedByLabel || `#${log.performedBy}`}
                                                </td>
                                                <td style={{fontSize: '0.76rem', fontFamily: 'monospace', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}} title={log.newData || ''}>
                                                    {log.newData || '—'}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}
            {activeTab === 'OPERATIONS' && (
                <OperationsBackupTab />
            )}
            <PrivacyPolicyModal isOpen={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />
        </div>
    );
}
