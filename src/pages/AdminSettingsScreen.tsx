import { useState, useEffect } from 'react';
import { useMembershipStore } from '../store/membershipStore';
import { useBranchStore } from '../store/branchStore';
import { Shield, Plus, ScanFace, Copy, Link2, Trash2, CheckCircle, Power } from 'lucide-react';
import { apiClient } from '../api/client';
import { useNavigate } from 'react-router-dom';

export default function AdminSettingsScreen() {
    const { plans, fetchPlans } = useMembershipStore();
    const { branches, fetchBranches } = useBranchStore();
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState<'PLANS' | 'ACCOUNTS' | 'KIOSK'>('PLANS');

    // System Accounts State
    const [accounts, setAccounts] = useState<any[]>([]);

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
    const [newPlanName, setNewPlanName] = useState('');
    const [newPlanDuration, setNewPlanDuration] = useState('');
    const [newPlanPrice, setNewPlanPrice] = useState('');
    const [newPlanDescription, setNewPlanDescription] = useState('');
    const [newPlanIsPromo, setNewPlanIsPromo] = useState(false);

    useEffect(() => {
        fetchPlans();
        fetchAccounts();
        fetchBranches();
        fetchKioskDevices();
    }, [fetchPlans, fetchBranches]);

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
        setLinkedKioskKey(null);
        alert("Esta PC fue desvinculada del modo Kiosco permanente.");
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
        if (!newPlanName || !newPlanDuration || !newPlanPrice) return alert("Nombre, Duración y Precio son obligatorios");
        try {
            await apiClient.post('/memberships/plans', {
                name: newPlanName,
                durationMonths: Number(newPlanDuration),
                priceAmount: Number(newPlanPrice),
                description: newPlanDescription,
                isPromotion: newPlanIsPromo
            });
            alert("Plan creado exitosamente.");
            setNewPlanName('');
            setNewPlanDuration('');
            setNewPlanPrice('');
            setNewPlanDescription('');
            setNewPlanIsPromo(false);
            fetchPlans();
        } catch (e: any) {
            alert("Error al crear el plan: " + (e.response?.data?.message || e.message));
        }
    };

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
            </div>

            {activeTab === 'PLANS' && (
                <div className="grid-cols-2">
                    <div className="card">
                        <h3 style={{marginTop: 0, marginBottom: '16px'}}>Crear Nuevo Plan</h3>
                        <input className="form-input" placeholder="Nombre del Plan (Ej. Mensualidad)" value={newPlanName} onChange={e=>setNewPlanName(e.target.value)} />
                        <input className="form-input" placeholder="Descripción breve" value={newPlanDescription} onChange={e=>setNewPlanDescription(e.target.value)} />
                        <input className="form-input" type="number" placeholder="Duración en Meses (Ej. 1)" value={newPlanDuration} onChange={e=>setNewPlanDuration(e.target.value)} />
                        <input className="form-input" type="number" placeholder="Precio Base (Ej. 35.00)" value={newPlanPrice} onChange={e=>setNewPlanPrice(e.target.value)} />
                        <label style={{display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px'}}>
                            <input type="checkbox" checked={newPlanIsPromo} onChange={e=>setNewPlanIsPromo(e.target.checked)} />
                            ¿Es una promoción?
                        </label>
                        <button className="btn-primary" style={{width: '100%'}} onClick={handleCreatePlan}>
                            <Plus size={16} style={{marginRight: '8px'}} /> Registrar Plan
                        </button>
                    </div>

                    <div className="card">
                        <h3 style={{marginTop: 0, marginBottom: '16px'}}>Membresías Vigentes</h3>
                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Nombre del Plan</th>
                                        <th>Duración / Precio</th>
                                        <th>Acción</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {plans.map(p => (
                                        <tr key={p.id}>
                                            <td>
                                                <div style={{fontWeight: '500', opacity: p.isActive !== false ? 1 : 0.5, textDecoration: p.isActive !== false ? 'none' : 'line-through'}}>{p.name}</div>
                                                <span className={`badge ${p.isPromotion ? 'danger' : 'dark'}`} style={{marginTop: '4px'}}>
                                                    {p.isPromotion ? 'Promoción' : 'Estándar'}
                                                </span>
                                            </td>
                                            <td style={{opacity: p.isActive !== false ? 1 : 0.5}}>
                                                <div>{p.durationMonths} {p.durationMonths === 1 ? 'mes' : 'meses'}</div>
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
                                    ))}
                                </tbody>
                            </table>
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
        </div>
    );
}
