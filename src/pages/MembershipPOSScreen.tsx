import { useState, useEffect } from 'react';
import { useBranchStore } from '../store/branchStore';
import { useMembershipStore } from '../store/membershipStore';
import { useCustomerStore, Customer } from '../store/customerStore';
import { useSearchParams } from 'react-router-dom';
import { Search, CheckCircle, ShieldCheck, AlertTriangle, Calendar } from 'lucide-react';
import { getLocalTodayIso } from '../utils/dateUtils';
import { formatPlanDuration } from '../utils/planUtils';
import PrivacyPolicyModal from '../components/PrivacyPolicyModal';
import { PRIVACY_POLICY_VERSION } from '../constants/privacyPolicy';

export default function MembershipPOSScreen() {
    const { branches, fetchBranches } = useBranchStore();
    const { plans, fetchPlans, renewMembership, isLoading } = useMembershipStore();
    const { customers, fetchCustomers } = useCustomerStore();
    const [searchParams] = useSearchParams();

    const [searchQuery, setSearchQuery] = useState("");
    const [showDropdown, setShowDropdown] = useState(false);
    
    const [docId, setDocId] = useState("");
    const [branchId, setBranchId] = useState("");
    const [planId, setPlanId] = useState("");
    const [customerName, setCustomerName] = useState("");
    const [paymentMethod, setPaymentMethod] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA'>('EFECTIVO');
    const [transactionDate, setTransactionDate] = useState(() => getLocalTodayIso());
    const [consentGiven, setConsentGiven] = useState(false);
    const [showPrivacyModal, setShowPrivacyModal] = useState(false);

    const todayIso = getLocalTodayIso();

    // Cliente seleccionado (por buscador, URL o cédula escrita manualmente)
    const matchedCustomer: Customer | undefined = docId.trim()
        ? customers.find(c => c.documentId === docId.trim())
        : undefined;

    const isCustomerCurrentlyActive = (() => {
        if (!matchedCustomer || matchedCustomer.membershipStatus !== 'ACTIVE' || !matchedCustomer.currentEndDate) {
            return false;
        }
        const entriesExhausted =
            matchedCustomer.currentMaxEntries != null &&
            (matchedCustomer.currentEntriesUsed ?? 0) >= matchedCustomer.currentMaxEntries;
        return matchedCustomer.currentEndDate > todayIso && !entriesExhausted;
    })();

    const minRenewalDate = isCustomerCurrentlyActive && matchedCustomer?.currentEndDate
        ? matchedCustomer.currentEndDate
        : undefined;

    const isDateBeforeActiveEnd = Boolean(minRenewalDate && transactionDate && transactionDate < minRenewalDate);

    // Calcular fecha de vencimiento estimada para vista previa
    const selectedPlanObj = planId ? plans.find(p => p.id === Number(planId)) : undefined;
    const estimatedEndDate = (() => {
        if (!transactionDate || !selectedPlanObj) return null;
        const parts = transactionDate.split('-').map(Number);
        if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
        const d = new Date(parts[0], parts[1] - 1, parts[2]);
        if (selectedPlanObj.durationUnit === 'DAYS') {
            d.setDate(d.getDate() + (selectedPlanObj.durationDays || 30));
        } else {
            d.setMonth(d.getMonth() + (selectedPlanObj.durationMonths || 1));
        }
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    })();

    useEffect(() => { 
        fetchBranches();
        fetchPlans();
        fetchCustomers();
    }, [fetchBranches, fetchPlans, fetchCustomers]);

    // Pre-fill doc from dashboard shortcut
    useEffect(() => {
        const doc = searchParams.get('doc');
        if (doc) {
            setSearchQuery(doc);
            setDocId(doc);
            const found = customers.find(c => c.documentId === doc);
            if (found) {
                setCustomerName(found.fullName);
                setSearchQuery(`${found.documentId} - ${found.fullName}`);
                if (found.homeBranchId) setBranchId(found.homeBranchId.toString());
                const entriesExhausted =
                    found.currentMaxEntries != null &&
                    (found.currentEntriesUsed ?? 0) >= found.currentMaxEntries;
                if (found.membershipStatus === 'ACTIVE' && found.currentEndDate && found.currentEndDate > todayIso && !entriesExhausted) {
                    setTransactionDate(found.currentEndDate);
                }
            }
        }
    }, [searchParams, customers, todayIso]);

    // Si se selecciona un cliente con membresía vigente y la fecha actual es anterior a su fin, ajustarla automáticamente
    useEffect(() => {
        if (minRenewalDate) {
            setTransactionDate(prev => (!prev || prev < minRenewalDate ? minRenewalDate : prev));
        }
    }, [minRenewalDate]);

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSearchQuery(e.target.value);
        setShowDropdown(true);
        // Reset selected customer and consent if they start typing again
        if (docId) {
            setDocId("");
            setCustomerName("");
            setConsentGiven(false);
            setTransactionDate(getLocalTodayIso());
        }
    };

    const selectCustomer = (c: Customer) => {
        setDocId(c.documentId);
        setCustomerName(c.fullName);
        setSearchQuery(`${c.documentId} - ${c.fullName}`);
        if (c.homeBranchId) setBranchId(c.homeBranchId.toString());
        const entriesExhausted =
            c.currentMaxEntries != null &&
            (c.currentEntriesUsed ?? 0) >= c.currentMaxEntries;
        if (c.membershipStatus === 'ACTIVE' && c.currentEndDate && c.currentEndDate > todayIso && !entriesExhausted) {
            setTransactionDate(c.currentEndDate);
        } else {
            setTransactionDate(getLocalTodayIso());
        }
        setConsentGiven(false);
        setShowDropdown(false);
    };

    const filteredCustomers = searchQuery.length >= 2 && showDropdown
        ? customers.filter(c => 
            c.fullName.toLowerCase().includes(searchQuery.toLowerCase()) || 
            c.documentId.includes(searchQuery)
          ).slice(0, 10) // Limit to 10 results
        : [];

    const handlePayment = async () => {
        if (!customerName || !docId || !branchId || !planId) return alert("Nombre, Cédula, Sucursal y Plan son obligatorios");
        if (!transactionDate) return alert("Selecciona una fecha de inicio válida para la membresía.");
        if (minRenewalDate && transactionDate < minRenewalDate) {
            return alert(
                `Este cliente tiene una membresía activa vigente hasta el ${minRenewalDate}. ` +
                `Para renovar anticipadamente, la fecha de inicio debe ser igual o posterior al ${minRenewalDate}.`
            );
        }
        if (!consentGiven) return alert("Debe aceptar la política de privacidad LOPDP");
        
        const selectedPlan = plans.find(p => p.id === Number(planId));
        
        const payload = {
            documentId: docId || undefined,
            customerFullName: customerName,
            branchId: branchId ? Number(branchId) : undefined,
            planId: Number(planId),
            amountPaid: selectedPlan ? selectedPlan.priceAmount : 0,
            paymentMethod,
            startDate: transactionDate,
            consentGiven,
            privacyPolicyVersion: PRIVACY_POLICY_VERSION
        };

        const success = await renewMembership(payload);
        if (success) {
            alert(
                minRenewalDate
                    ? `Renovación anticipada registrada correctamente (inicia el ${transactionDate}).`
                    : "Membresía Registrada Correctamente."
            );
            setDocId(""); 
            setPlanId(""); 
            setCustomerName(""); 
            setSearchQuery("");
            setBranchId("");
            setPaymentMethod('EFECTIVO');
            setTransactionDate(getLocalTodayIso());
            setConsentGiven(false);
            fetchCustomers();
        } else {
            alert(useMembershipStore.getState().error || "No se pudo registrar la renovación.");
        }
    };

    return (
        <div>
            <h1 className="page-title">Registrar Membresía</h1>
            <p className="page-subtitle">Crea o renueva membresías (Nombre, Cédula, Sucursal y Plan requeridos)</p>

            <div className="grid-cols-2">
                <div>
                    <h3 style={{marginBottom: '10px'}}>Datos del Cliente</h3>
                    
                    <div style={{marginBottom: '16px', position: 'relative'}}>
                        <label style={{display:'block', marginBottom:'8px', fontWeight:'500'}}>Buscar Cliente Existente (Nombre o Cédula)</label>
                        <div style={{position: 'relative'}}>
                            <Search size={18} style={{position:'absolute', left:'12px', top:'14px', color:'var(--text-muted)'}}/>
                            <input 
                                className="form-input" 
                                style={{ paddingLeft: '40px', margin: 0 }}
                                placeholder="Ej. Juan Pérez o 17XXXXXXXX" 
                                value={searchQuery} 
                                onChange={handleSearchChange}
                                onFocus={() => setShowDropdown(true)}
                                onBlur={() => setTimeout(() => setShowDropdown(false), 200)} // delay to allow click
                            />
                            {docId && (
                                <CheckCircle size={18} style={{position:'absolute', right:'12px', top:'14px', color:'var(--success, #22c55e)'}} />
                            )}
                        </div>
                        
                        {showDropdown && filteredCustomers.length > 0 && (
                            <ul style={{
                                position: 'absolute', top: '100%', left: 0, right: 0, 
                                backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)', 
                                borderRadius: '4px', zIndex: 10, maxHeight: '250px', overflowY: 'auto',
                                listStyle: 'none', padding: 0, margin: '4px 0 0 0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.5)'
                            }}>
                                {filteredCustomers.map(c => (
                                    <li 
                                        key={c.id} 
                                        onClick={() => selectCustomer(c)}
                                        style={{padding: '12px 16px', cursor: 'pointer', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between'}}
                                        onMouseOver={e => e.currentTarget.style.backgroundColor = 'var(--bg-secondary)'}
                                        onMouseOut={e => e.currentTarget.style.backgroundColor = 'transparent'}
                                    >
                                        <div>
                                            <div style={{fontWeight: 500}}>{c.fullName}</div>
                                            <div style={{fontSize: '0.85rem', color: 'var(--text-muted)'}}>Cédula: {c.documentId}</div>
                                        </div>
                                        {c.currentPlanName && (
                                            <div style={{fontSize: '0.8rem', color: 'var(--primary)', textAlign: 'right'}}>
                                                {c.currentPlanName}<br/>
                                                <span style={{color: 'var(--text-muted)'}}>{c.membershipStatus}</span>
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {showDropdown && searchQuery.length >= 2 && filteredCustomers.length === 0 && (
                            <div style={{
                                position: 'absolute', top: '100%', left: 0, right: 0, 
                                backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)', 
                                padding: '12px 16px', zIndex: 10, borderRadius: '4px', marginTop: '4px',
                                color: 'var(--warning, #f59e0b)', fontSize: '0.9rem'
                            }}>
                                No se encontraron clientes. Ingresa los datos manualmente abajo para crear uno nuevo.
                            </div>
                        )}
                    </div>
                    
                    {isCustomerCurrentlyActive && matchedCustomer && (
                        <div
                            style={{
                                marginBottom: '16px',
                                padding: '12px 14px',
                                borderRadius: '10px',
                                backgroundColor: '#fffbeb',
                                border: '1px solid #f59e0b',
                                color: '#92400e',
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: '10px',
                                fontSize: '0.86rem',
                                lineHeight: 1.45,
                            }}
                        >
                            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px', color: '#d97706' }} />
                            <div>
                                <div style={{ fontWeight: 700, marginBottom: '3px' }}>
                                    Membresía actualmente activa hasta el {matchedCustomer.currentEndDate}
                                </div>
                                <div>
                                    No se puede renovar en fechas anteriores al vencimiento. Si el cliente desea pagar por adelantado, la fecha de inicio se ajustó automáticamente al{' '}
                                    <strong>{matchedCustomer.currentEndDate}</strong> (cuando finaliza su plan actual: <em>{matchedCustomer.currentPlanName || 'Membresía'}</em>).
                                </div>
                            </div>
                        </div>
                    )}

                    <div style={{display: 'flex', gap: '16px', marginBottom: '16px'}}>
                        <div style={{flex: 1}}>
                            <label style={{display:'block', marginBottom:'8px', fontWeight:'500'}}>Documento *</label>
                            <input 
                                className="form-input" 
                                placeholder="Número de documento" 
                                value={docId} 
                                onChange={e => {
                                    setDocId(e.target.value);
                                    if(searchQuery) setSearchQuery(''); // Clear search if manually editing
                                }} 
                                required
                            />
                        </div>
                        <div style={{flex: 1}}>
                            <label style={{display:'block', marginBottom:'8px', fontWeight:'500'}}>Nombre Completo *</label>
                            <input 
                                className="form-input" 
                                placeholder="Nombre del cliente" 
                                value={customerName} 
                                onChange={e => {
                                    setCustomerName(e.target.value);
                                    if(searchQuery) setSearchQuery(''); // Clear search if manually editing
                                }} 
                                required
                            />
                        </div>
                    </div>
                </div>

                <div>
                    <h3 style={{marginBottom: '10px'}}>Detalles de Registro</h3>
                    <div className="card" style={{minHeight: '200px'}}>
                        <div style={{marginBottom: '1rem'}}>
                            <label style={{display:'block', marginBottom:'8px', fontWeight:'500'}}>
                                {minRenewalDate ? 'Fecha de Inicio (Renovación Anticipada)' : 'Fecha de Inicio de Membresía'}
                            </label>
                            <input 
                                type="date"
                                className="form-input" 
                                style={{
                                    borderColor: isDateBeforeActiveEnd ? '#dc2626' : minRenewalDate ? '#d97706' : undefined,
                                    marginBottom: (isDateBeforeActiveEnd || estimatedEndDate || minRenewalDate) ? '6px' : undefined,
                                }}
                                value={transactionDate} 
                                min={minRenewalDate}
                                onChange={e=>setTransactionDate(e.target.value)}
                            />
                            {isDateBeforeActiveEnd && (
                                <div style={{ fontSize: '0.8rem', color: '#dc2626', fontWeight: 600 }}>
                                    La fecha debe ser igual o posterior al {minRenewalDate} (fin de la membresía activa).
                                </div>
                            )}
                            {!isDateBeforeActiveEnd && estimatedEndDate && (
                                <div style={{ fontSize: '0.8rem', color: '#166534', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                    <Calendar size={13} />
                                    <span>
                                        Nueva vigencia: <strong>{transactionDate}</strong> → <strong>{estimatedEndDate}</strong>
                                    </span>
                                </div>
                            )}
                        </div>
                        
                        <div style={{marginBottom: '1rem'}}>
                            <label style={{display:'block', marginBottom:'8px', fontWeight:'500'}}>Sucursal *</label>
                            <select className="form-input" value={branchId} onChange={e=>setBranchId(e.target.value)} required>
                                <option value="">Seleccione Sucursal</option>
                                {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                        </div>
                        
                        <div style={{marginBottom: '1rem'}}>
                            <label style={{display:'block', marginBottom:'8px', fontWeight:'500'}}>Plan de Membresía *</label>
                            <select className="form-input" value={planId} onChange={e=>setPlanId(e.target.value)}>
                                <option value="">Seleccione un Plan</option>
                                {plans.filter(p => p.isActive !== false).map(p => (
                                    <option key={p.id} value={p.id}>
                                        {p.name} - ${Number(p.priceAmount).toFixed(2)} ({formatPlanDuration(p)}
                                        {p.maxEntries ? ` • ${p.maxEntries} ing.` : ''})
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div style={{marginBottom: '1rem'}}>
                            <label style={{display:'block', marginBottom:'8px', fontWeight:'500'}}>Método de Pago</label>
                            <div style={{display: 'flex', gap: '8px'}}>
                                {(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'] as const).map(method => (
                                    <button
                                        key={method}
                                        type="button"
                                        className={paymentMethod === method ? 'btn-primary' : 'btn-outline'}
                                        style={{flex: 1, padding: '8px 10px', fontSize: '0.85rem'}}
                                        onClick={() => setPaymentMethod(method)}
                                    >
                                        {method === 'EFECTIVO' ? 'Efectivo' : method === 'TRANSFERENCIA' ? 'Transferencia' : 'Tarjeta'}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div style={{display: 'flex', alignItems: 'flex-start', gap: '8px', marginBottom: '16px'}}>
                            <input 
                                type="checkbox" 
                                id="consent-pos" 
                                checked={consentGiven} 
                                onChange={e => setConsentGiven(e.target.checked)} 
                                style={{marginTop: '4px'}}
                            />
                            <div style={{fontSize: '0.82rem', color: 'var(--text-muted)'}}>
                                <label htmlFor="consent-pos" style={{cursor: 'pointer'}}>
                                    El cliente acepta la Política de Privacidad para la gestión de su membresía, control de acceso (fotografía/reconocimiento facial) y facturación (LOPDP Ecuador). *
                                </label>
                                <div style={{marginTop: '5px'}}>
                                    <button
                                        type="button"
                                        className="btn-outline"
                                        style={{padding: '3px 8px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '4px'}}
                                        onClick={() => setShowPrivacyModal(true)}
                                    >
                                        <ShieldCheck size={13} /> Leer Política de Privacidad
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div style={{paddingTop: '16px', borderTop: '1px solid var(--border-color)', display:'flex', justifyContent:'flex-end'}}>
                            <button 
                                className="btn-primary" 
                                onClick={handlePayment} 
                                disabled={isLoading || !customerName || !docId || !branchId || !planId || !consentGiven || !transactionDate || isDateBeforeActiveEnd}
                                style={{ opacity: (!customerName || !docId || !branchId || !planId || !consentGiven || !transactionDate || isDateBeforeActiveEnd) ? 0.6 : 1 }}
                            >
                                {isLoading
                                    ? 'Procesando...'
                                    : minRenewalDate
                                        ? `Registrar Renovación (Inicia ${transactionDate})`
                                        : 'Registrar Membresía'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
            <PrivacyPolicyModal isOpen={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />
        </div>
    );
}
