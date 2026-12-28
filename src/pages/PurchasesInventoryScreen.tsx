import { useCallback, useEffect, useState } from 'react';
import {
    Truck,
    Package,
    ClipboardList,
    Users,
    Plus,
    Trash2,
    RefreshCw,
    CheckCircle2,
    AlertTriangle,
    Power,
    SlidersHorizontal,
    X,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useBranchStore } from '../store/branchStore';
import { getLocalTodayIso } from '../utils/dateUtils';
import { normalizeMoneyInput, formatMoneyOnBlur, parseMoneyInput } from '../utils/moneyInput';

interface Supplier {
    id: number;
    name: string;
    rucOrDoc?: string;
    contactName?: string;
    phone?: string;
    email?: string;
    category?: string;
    notes?: string;
    isActive: boolean;
}

interface ProductOption {
    id: number;
    name: string;
    category: string;
    price: number;
    cost?: number;
    trackStock: boolean;
    stock: number;
    isActive: boolean;
}

interface PurchaseLineDraft {
    key: number;
    productId: string;
    quantity: string;
    unitCost: string;
}

interface PurchaseItem {
    id: number;
    productId: number;
    productName: string;
    quantity: number;
    unitCost: number;
    lineTotal: number;
}

interface PurchaseRecord {
    id: number;
    purchaseDate: string;
    supplierId?: number;
    supplierName: string;
    branchName?: string;
    invoiceNumber?: string;
    subtotal: number;
    taxAmount: number;
    totalAmount: number;
    paymentMethod: string;
    paymentStatus: 'PAGADA' | 'CREDITO';
    dueDate?: string;
    paidDate?: string;
    recordedBy?: string;
    notes?: string;
    cancelled: boolean;
    items: PurchaseItem[];
}

interface InventoryRow {
    id: number;
    name: string;
    category: string;
    isActive: boolean;
    trackStock: boolean;
    stock: number;
    lowStock: boolean;
    cost: number;
    price: number;
    unitMargin: number;
    marginPct: number;
    valuationCost: number;
    valuationRetail: number;
}

interface InventorySummary {
    totalProducts: number;
    totalUnitsInStock: number;
    totalInventoryValue: number;
    totalRetailValue: number;
    lowStockCount: number;
    lowStockThreshold: number;
    items: InventoryRow[];
}

interface KardexItem {
    id: number;
    movementDate: string;
    movementDateTime: string;
    productId: number;
    productName: string;
    branchName?: string;
    movementType: string;
    quantityDelta: number;
    stockBefore: number;
    stockAfter: number;
    unitCost?: number;
    recordedBy?: string;
    notes?: string;
}

const fmtMoney = (v?: number) => `$${Number(v || 0).toFixed(2)}`;
const getMonthStartIso = () => `${getLocalTodayIso().slice(0, 7)}-01`;

const getApiError = (err: unknown, fallback: string): string => {
    if (err && typeof err === 'object' && 'response' in err) {
        const resp = (err as { response?: { data?: { message?: string } } }).response;
        if (resp?.data?.message) return resp.data.message;
    }
    return fallback;
};

export default function PurchasesInventoryScreen() {
    const { branches, fetchBranches } = useBranchStore();
    const todayIso = getLocalTodayIso();

    const [activeTab, setActiveTab] = useState<'PURCHASES' | 'INVENTORY' | 'KARDEX' | 'SUPPLIERS'>('PURCHASES');
    const [toast, setToast] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    // Master lists
    const [suppliers, setSuppliers] = useState<Supplier[]>([]);
    const [products, setProducts] = useState<ProductOption[]>([]);

    // Purchases filters & list
    const [fromDate, setFromDate] = useState(getMonthStartIso);
    const [toDate, setToDate] = useState(todayIso);
    const [filterStatus, setFilterStatus] = useState<'ALL' | 'PAGADA' | 'CREDITO'>('ALL');
    const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);

    // New Purchase form
    const [pSupplierId, setPSupplierId] = useState('');
    const [pSupplierName, setPSupplierName] = useState('');
    const [pDate, setPDate] = useState(todayIso);
    const [pBranchId, setPBranchId] = useState('');
    const [pInvoice, setPInvoice] = useState('');
    const [pMethod, setPMethod] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA'>('TRANSFERENCIA');
    const [pStatus, setPStatus] = useState<'PAGADA' | 'CREDITO'>('PAGADA');
    const [pDueDate, setPDueDate] = useState('');
    const [pTax, setPTax] = useState('');
    const [pNotes, setPNotes] = useState('');
    const [lines, setLines] = useState<PurchaseLineDraft[]>([{ key: 1, productId: '', quantity: '1', unitCost: '' }]);
    const [isSavingPurchase, setIsSavingPurchase] = useState(false);

    // Inventory & Margins
    const [invSummary, setInvSummary] = useState<InventorySummary | null>(null);
    const [adjustModalRow, setAdjustModalRow] = useState<InventoryRow | null>(null);
    const [adjType, setAdjType] = useState<'ENTRADA' | 'SALIDA'>('ENTRADA');
    const [adjQty, setAdjQty] = useState('1');
    const [adjCost, setAdjCost] = useState('');
    const [adjNotes, setAdjNotes] = useState('');

    // Kardex
    const [kardex, setKardex] = useState<KardexItem[]>([]);
    const [kardexProductId, setKardexProductId] = useState('');
    const [kardexType, setKardexType] = useState('ALL');

    // New Supplier form
    const [supName, setSupName] = useState('');
    const [supRuc, setSupRuc] = useState('');
    const [supContact, setSupContact] = useState('');
    const [supPhone, setSupPhone] = useState('');
    const [supEmail, setSupEmail] = useState('');
    const [supCategory, setSupCategory] = useState('Bebidas');
    const [supNotes, setSupNotes] = useState('');

    useEffect(() => {
        fetchBranches();
    }, [fetchBranches]);

    useEffect(() => {
        if (!pBranchId && branches.length > 0) {
            setPBranchId(branches[0].id.toString());
        }
    }, [branches, pBranchId]);

    const fetchMasterData = useCallback(async () => {
        try {
            const [supRes, prodRes, invRes] = await Promise.all([
                apiClient.get('/purchases/suppliers', { params: { includeInactive: true } }),
                apiClient.get('/products'),
                apiClient.get('/purchases/inventory-summary'),
            ]);
            if (supRes.data?.success) setSuppliers(supRes.data.data || []);
            if (prodRes.data?.success) setProducts((prodRes.data.data || []).filter((p: ProductOption) => p.isActive));
            if (invRes.data?.success) setInvSummary(invRes.data.data || null);
        } catch (err) {
            console.error('Error loading master purchase data', err);
        }
    }, []);

    const fetchPurchases = useCallback(async () => {
        if (fromDate > toDate) return;
        setIsLoading(true);
        try {
            const params: Record<string, string> = { fromDate, toDate };
            if (filterStatus !== 'ALL') params.paymentStatus = filterStatus;
            const res = await apiClient.get('/purchases', { params });
            if (res.data?.success) setPurchases(res.data.data || []);
        } catch (err) {
            console.error('Error loading purchases', err);
        } finally {
            setIsLoading(false);
        }
    }, [fromDate, toDate, filterStatus]);

    const fetchKardex = useCallback(async () => {
        if (fromDate > toDate) return;
        try {
            const params: Record<string, string> = { fromDate, toDate };
            if (kardexProductId) params.productId = kardexProductId;
            if (kardexType !== 'ALL') params.movementType = kardexType;
            const res = await apiClient.get('/purchases/kardex', { params });
            if (res.data?.success) setKardex(res.data.data || []);
        } catch (err) {
            console.error('Error loading kardex', err);
        }
    }, [fromDate, toDate, kardexProductId, kardexType]);

    useEffect(() => {
        fetchMasterData();
    }, [fetchMasterData]);

    useEffect(() => {
        fetchPurchases();
        fetchKardex();
    }, [fetchPurchases, fetchKardex]);

    const updateLine = (key: number, patch: Partial<PurchaseLineDraft>) => {
        setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    };

    const addLine = () => {
        setLines((prev) => [...prev, { key: Date.now(), productId: '', quantity: '1', unitCost: '' }]);
    };

    const removeLine = (key: number) => {
        setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
    };

    const computedSubtotal = lines.reduce((acc, l) => {
        const q = Number(l.quantity) || 0;
        const c = parseMoneyInput(l.unitCost) ?? 0;
        return acc + q * c;
    }, 0);
    const computedTax = parseMoneyInput(pTax) ?? 0;
    const computedTotal = Math.round((computedSubtotal + computedTax) * 100) / 100;

    const handleRegisterPurchase = async () => {
        const validItems = lines
            .filter((l) => l.productId)
            .map((l) => ({
                productId: Number(l.productId),
                quantity: Number(l.quantity),
                unitCost: parseMoneyInput(l.unitCost),
            }));

        if (validItems.length === 0) {
            return alert('Agrega al menos un producto a la compra.');
        }
        for (const item of validItems) {
            if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
                return alert('Todas las cantidades deben ser enteros mayores a 0.');
            }
            if (item.unitCost === null || item.unitCost < 0) {
                return alert('Ingresa un costo unitario válido en cada línea.');
            }
        }
        if (!pSupplierId && !pSupplierName.trim()) {
            return alert('Selecciona un proveedor o escribe su nombre.');
        }

        setIsSavingPurchase(true);
        setToast(null);
        try {
            const res = await apiClient.post('/purchases', {
                purchaseDate: pDate,
                supplierId: pSupplierId ? Number(pSupplierId) : null,
                supplierName: pSupplierId ? null : pSupplierName.trim(),
                branchId: pBranchId ? Number(pBranchId) : null,
                invoiceNumber: pInvoice.trim() || null,
                taxAmount: computedTax,
                paymentMethod: pMethod,
                paymentStatus: pStatus,
                dueDate: pStatus === 'CREDITO' && pDueDate ? pDueDate : null,
                notes: pNotes.trim() || null,
                items: validItems,
            });
            if (res.data?.success) {
                const created: PurchaseRecord = res.data.data;
                setToast(`✓ Compra registrada (${created.supplierName} • ${fmtMoney(created.totalAmount)}). Stock, costo promedio y egreso actualizados.`);
                setPInvoice('');
                setPTax('');
                setPNotes('');
                setPDueDate('');
                setLines([{ key: Date.now(), productId: '', quantity: '1', unitCost: '' }]);
                fetchMasterData();
                fetchPurchases();
                fetchKardex();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'Error al registrar la compra'));
        } finally {
            setIsSavingPurchase(false);
        }
    };

    const handlePayCredit = async (p: PurchaseRecord) => {
        if (!confirm(`¿Marcar la compra a ${p.supplierName} (${fmtMoney(p.totalAmount)}) como PAGADA hoy? Entrará al flujo neto de caja de hoy.`)) return;
        try {
            const res = await apiClient.put(`/purchases/${p.id}/pay`, {
                paymentMethod: p.paymentMethod,
                paidDate: getLocalTodayIso(),
            });
            if (res.data?.success) {
                setToast(`✓ Compra #${p.id} pagada (${fmtMoney(p.totalAmount)}).`);
                fetchPurchases();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo marcar como pagada'));
        }
    };

    const handleCancelPurchase = async (p: PurchaseRecord) => {
        if (!confirm(`¿Anular la compra #${p.id} (${p.supplierName} • ${fmtMoney(p.totalAmount)})? Se revertirá el stock y el egreso vinculado.`)) return;
        try {
            const res = await apiClient.put(`/purchases/${p.id}/cancel`);
            if (res.data?.success) {
                setToast(`Compra #${p.id} anulada y stock revertido.`);
                fetchMasterData();
                fetchPurchases();
                fetchKardex();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo anular la compra'));
        }
    };

    const handleSaveAdjustment = async () => {
        if (!adjustModalRow) return;
        const qty = Number(adjQty);
        if (!Number.isInteger(qty) || qty <= 0) return alert('Ingresa una cantidad entera mayor a 0.');
        try {
            const res = await apiClient.post('/purchases/kardex/adjust', {
                productId: adjustModalRow.id,
                branchId: pBranchId ? Number(pBranchId) : null,
                adjustmentType: adjType,
                quantity: qty,
                unitCost: adjCost.trim() ? parseMoneyInput(adjCost) : null,
                notes: adjNotes.trim() || 'Ajuste de conteo físico',
            });
            if (res.data?.success) {
                setToast(`✓ Stock ajustado para ${adjustModalRow.name} (${adjType === 'ENTRADA' ? '+' : '-'}${qty}).`);
                setAdjustModalRow(null);
                setAdjQty('1');
                setAdjCost('');
                setAdjNotes('');
                fetchMasterData();
                fetchKardex();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo aplicar el ajuste'));
        }
    };

    const handleCreateSupplier = async () => {
        if (!supName.trim()) return alert('El nombre o razón social del proveedor es obligatorio.');
        try {
            const res = await apiClient.post('/purchases/suppliers', {
                name: supName.trim(),
                rucOrDoc: supRuc.trim() || null,
                contactName: supContact.trim() || null,
                phone: supPhone.trim() || null,
                email: supEmail.trim() || null,
                category: supCategory,
                notes: supNotes.trim() || null,
            });
            if (res.data?.success) {
                setToast(`✓ Proveedor "${supName.trim()}" creado.`);
                setSupName('');
                setSupRuc('');
                setSupContact('');
                setSupPhone('');
                setSupEmail('');
                setSupNotes('');
                fetchMasterData();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo crear el proveedor'));
        }
    };

    const handleToggleSupplier = async (s: Supplier) => {
        try {
            await apiClient.put(`/purchases/suppliers/${s.id}`, { isActive: !s.isActive });
            fetchMasterData();
        } catch {
            alert('No se pudo actualizar el proveedor');
        }
    };

    const activePurchases = purchases.filter((p) => !p.cancelled);
    const totalPurchased = activePurchases.reduce((acc, p) => acc + (p.totalAmount || 0), 0);
    const totalCreditPending = activePurchases
        .filter((p) => p.paymentStatus === 'CREDITO')
        .reduce((acc, p) => acc + (p.totalAmount || 0), 0);

    const movementBadge = (type: string) => {
        if (type === 'COMPRA' || type === 'AJUSTE_ENTRADA' || type === 'ANULACION_VENTA' || type === 'ANULACION_CONSUMO') {
            return { bg: '#16a34a', label: type.replace('_', ' ') };
        }
        if (type === 'VENTA') return { bg: '#2563eb', label: 'VENTA' };
        if (type === 'MERMA' || type === 'ANULACION_COMPRA' || type === 'AJUSTE_SALIDA') {
            return { bg: '#dc2626', label: type.replace('_', ' ') };
        }
        return { bg: '#d97706', label: type.replace('_', ' ') };
    };

    return (
        <div>
            <div className="flex-between" style={{ marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                    <h1 className="page-title" style={{ marginBottom: '4px' }}>Compras, Proveedores e Inventario</h1>
                    <p className="page-subtitle" style={{ margin: 0 }}>
                        Registra compras con actualización automática de stock, costo promedio ponderado, cuentas por pagar y Kardex completo
                    </p>
                </div>
                <button
                    className="btn-outline"
                    onClick={() => {
                        fetchMasterData();
                        fetchPurchases();
                        fetchKardex();
                    }}
                    disabled={isLoading}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                    <RefreshCw size={16} className={isLoading ? 'spin-icon' : ''} /> Actualizar
                </button>
            </div>

            {toast && (
                <div style={{ marginBottom: '16px', padding: '12px 16px', borderRadius: '8px', backgroundColor: '#dcfce7', border: '1px solid #86efac', color: '#166534', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <CheckCircle2 size={18} /> {toast}
                    </span>
                    <button className="btn-outline" style={{ padding: '4px 8px', fontSize: '0.78rem' }} onClick={() => setToast(null)}>OK</button>
                </div>
            )}

            {/* Top KPI Strip */}
            <div className="grid-cols-4" style={{ marginBottom: '20px' }}>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #2563eb' }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Compras del Período ({activePurchases.length})</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#1d4ed8', marginTop: '4px' }}>{fmtMoney(totalPurchased)}</div>
                </div>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #d97706' }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Cuentas por Pagar (Crédito)</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#b45309', marginTop: '4px' }}>{fmtMoney(totalCreditPending)}</div>
                </div>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #16a34a' }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Valor Inventario (Costo)</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#16a34a', marginTop: '4px' }}>{fmtMoney(invSummary?.totalInventoryValue)}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{invSummary?.totalUnitsInStock || 0} unidades en stock</div>
                </div>
                <div className="card" style={{ margin: 0, borderLeft: `4px solid ${(invSummary?.lowStockCount || 0) > 0 ? '#dc2626' : '#16a34a'}` }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Alertas Stock Bajo (≤ {invSummary?.lowStockThreshold ?? 5})</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: (invSummary?.lowStockCount || 0) > 0 ? '#dc2626' : '#16a34a', marginTop: '4px' }}>
                        {invSummary?.lowStockCount || 0} producto(s)
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', borderBottom: '1px solid var(--border-color)', overflowX: 'auto' }}>
                {[
                    { id: 'PURCHASES' as const, label: 'Compras', icon: <Truck size={16} /> },
                    { id: 'INVENTORY' as const, label: `Inventario y Márgenes (${invSummary?.lowStockCount ? `${invSummary.lowStockCount} bajos` : invSummary?.totalProducts || 0})`, icon: <Package size={16} /> },
                    { id: 'KARDEX' as const, label: `Kardex (${kardex.length})`, icon: <ClipboardList size={16} /> },
                    { id: 'SUPPLIERS' as const, label: `Proveedores (${suppliers.filter((s) => s.isActive).length})`, icon: <Users size={16} /> },
                ].map((t) => (
                    <button
                        key={t.id}
                        className="btn-outline"
                        style={{
                            border: 'none',
                            borderRadius: 0,
                            borderBottom: activeTab === t.id ? '3px solid var(--primary-color)' : '3px solid transparent',
                            color: activeTab === t.id ? 'var(--primary-color)' : 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            whiteSpace: 'nowrap',
                        }}
                        onClick={() => setActiveTab(t.id)}
                    >
                        {t.icon} {t.label}
                    </button>
                ))}
            </div>

            {/* TAB 1: PURCHASES */}
            {activeTab === 'PURCHASES' && (
                <div>
                    <div className="card" style={{ marginBottom: '20px' }}>
                        <h3 style={{ marginTop: 0, marginBottom: '14px' }}>Nueva Compra de Mercadería</h3>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px', marginBottom: '10px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Proveedor</label>
                                <select className="form-input" style={{ margin: 0 }} value={pSupplierId} onChange={(e) => setPSupplierId(e.target.value)}>
                                    <option value="">Escribir nombre manual...</option>
                                    {suppliers.filter((s) => s.isActive).map((s) => (
                                        <option key={s.id} value={s.id}>{s.name}{s.rucOrDoc ? ` (${s.rucOrDoc})` : ''}</option>
                                    ))}
                                </select>
                            </div>
                            {!pSupplierId && (
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Nombre del Proveedor *</label>
                                    <input className="form-input" style={{ margin: 0 }} placeholder="Ej. Distribuidora Tesalia" value={pSupplierName} onChange={(e) => setPSupplierName(e.target.value)} />
                                </div>
                            )}
                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Fecha Compra</label>
                                <input type="date" className="form-input" style={{ margin: 0 }} value={pDate} onChange={(e) => setPDate(e.target.value)} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>N° Factura / Nota</label>
                                <input className="form-input" style={{ margin: 0 }} placeholder="001-001-0001234" value={pInvoice} onChange={(e) => setPInvoice(e.target.value)} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Sucursal</label>
                                <select className="form-input" style={{ margin: 0 }} value={pBranchId} onChange={(e) => setPBranchId(e.target.value)}>
                                    <option value="">General</option>
                                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                                </select>
                            </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px', marginBottom: '16px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Condición de Pago</label>
                                <select className="form-input" style={{ margin: 0 }} value={pStatus} onChange={(e) => setPStatus(e.target.value as 'PAGADA' | 'CREDITO')}>
                                    <option value="PAGADA">Pagada de contado (sale de caja)</option>
                                    <option value="CREDITO">A Crédito (Cuenta por pagar)</option>
                                </select>
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Método de Pago</label>
                                <select className="form-input" style={{ margin: 0 }} value={pMethod} onChange={(e) => setPMethod(e.target.value as 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA')}>
                                    <option value="TRANSFERENCIA">Transferencia</option>
                                    <option value="EFECTIVO">Efectivo</option>
                                    <option value="TARJETA">Tarjeta</option>
                                </select>
                            </div>
                            {pStatus === 'CREDITO' && (
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Fecha Vencimiento Pago</label>
                                    <input type="date" className="form-input" style={{ margin: 0 }} value={pDueDate} onChange={(e) => setPDueDate(e.target.value)} />
                                </div>
                            )}
                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>IVA / Impuesto ($ opc.)</label>
                                <input
                                    className="form-input"
                                    style={{ margin: 0 }}
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="0.00"
                                    value={pTax}
                                    onChange={(e) => setPTax(normalizeMoneyInput(e.target.value))}
                                    onBlur={() => setPTax((prev) => formatMoneyOnBlur(prev))}
                                />
                            </div>
                        </div>

                        {/* Product lines */}
                        <div style={{ padding: '12px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '14px' }}>
                            <div className="flex-between" style={{ marginBottom: '10px' }}>
                                <strong style={{ fontSize: '0.9rem' }}>Productos Comprados</strong>
                                <button type="button" className="btn-outline" style={{ padding: '5px 10px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }} onClick={addLine}>
                                    <Plus size={14} /> Agregar Producto
                                </button>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                {lines.map((line) => {
                                    const lineSub = (Number(line.quantity) || 0) * (parseMoneyInput(line.unitCost) ?? 0);
                                    return (
                                        <div key={line.key} style={{ display: 'grid', gridTemplateColumns: '2fr 90px 130px 100px 38px', gap: '8px', alignItems: 'center' }}>
                                            <select
                                                className="form-input"
                                                style={{ margin: 0 }}
                                                value={line.productId}
                                                onChange={(e) => {
                                                    const prod = products.find((pr) => pr.id === Number(e.target.value));
                                                    updateLine(line.key, {
                                                        productId: e.target.value,
                                                        unitCost: prod?.cost != null ? formatMoneyOnBlur(prod.cost) : line.unitCost,
                                                    });
                                                }}
                                            >
                                                <option value="">Selecciona producto...</option>
                                                {products.map((pr) => (
                                                    <option key={pr.id} value={pr.id}>
                                                        {pr.name} (Stock actual: {pr.stock})
                                                    </option>
                                                ))}
                                            </select>
                                            <input
                                                className="form-input"
                                                style={{ margin: 0 }}
                                                type="number"
                                                min={1}
                                                placeholder="Cant."
                                                value={line.quantity}
                                                onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                                            />
                                            <input
                                                className="form-input"
                                                style={{ margin: 0 }}
                                                type="text"
                                                inputMode="decimal"
                                                placeholder="Costo unit. $"
                                                value={line.unitCost}
                                                onChange={(e) => updateLine(line.key, { unitCost: normalizeMoneyInput(e.target.value) })}
                                                onBlur={() => updateLine(line.key, { unitCost: formatMoneyOnBlur(line.unitCost) })}
                                            />
                                            <div style={{ fontWeight: 700, textAlign: 'right', fontSize: '0.92rem' }}>{fmtMoney(lineSub)}</div>
                                            <button
                                                type="button"
                                                className="btn-outline"
                                                style={{ padding: '8px', borderColor: '#dc2626', color: '#dc2626' }}
                                                onClick={() => removeLine(line.key)}
                                                disabled={lines.length === 1}
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="flex-between" style={{ flexWrap: 'wrap', gap: '12px' }}>
                            <input
                                className="form-input"
                                style={{ margin: 0, flex: 1, minWidth: '220px' }}
                                placeholder="Notas de compra (ej. 2 pacas de agua x 24 u...)"
                                value={pNotes}
                                onChange={(e) => setPNotes(e.target.value)}
                            />
                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                <div style={{ textAlign: 'right' }}>
                                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Subtotal {fmtMoney(computedSubtotal)} + IVA {fmtMoney(computedTax)}</div>
                                    <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#1d4ed8' }}>Total: {fmtMoney(computedTotal)}</div>
                                </div>
                                <button className="btn-primary" style={{ padding: '12px 20px', gap: '6px' }} onClick={handleRegisterPurchase} disabled={isSavingPurchase}>
                                    <Plus size={16} /> {isSavingPurchase ? 'Guardando...' : 'Registrar Compra'}
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Filters + Purchases History Table */}
                    <div className="card">
                        <div className="flex-between" style={{ marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                            <h3 style={{ margin: 0 }}>Historial de Compras ({purchases.length})</h3>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                <input type="date" className="form-input" style={{ margin: 0, width: '150px' }} value={fromDate} max={toDate} onChange={(e) => setFromDate(e.target.value)} />
                                <input type="date" className="form-input" style={{ margin: 0, width: '150px' }} value={toDate} min={fromDate} onChange={(e) => setToDate(e.target.value)} />
                                <select className="form-input" style={{ margin: 0, width: '155px' }} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as 'ALL' | 'PAGADA' | 'CREDITO')}>
                                    <option value="ALL">Todas</option>
                                    <option value="PAGADA">Pagadas</option>
                                    <option value="CREDITO">Crédito / Pend.</option>
                                </select>
                            </div>
                        </div>

                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Fecha</th>
                                        <th>Proveedor / Factura</th>
                                        <th>Detalle</th>
                                        <th>Estado</th>
                                        <th>Total</th>
                                        <th>Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {purchases.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} style={{ textAlign: 'center' }} className="text-muted">No hay compras registradas en este rango.</td>
                                        </tr>
                                    ) : (
                                        purchases.map((p) => (
                                            <tr key={p.id} style={{ opacity: p.cancelled ? 0.45 : 1 }}>
                                                <td className="text-muted" style={{ whiteSpace: 'nowrap', fontSize: '0.84rem' }}>{p.purchaseDate}</td>
                                                <td>
                                                    <div style={{ fontWeight: 600, textDecoration: p.cancelled ? 'line-through' : 'none' }}>{p.supplierName}</div>
                                                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                        {p.invoiceNumber ? `Fac: ${p.invoiceNumber} • ` : ''}{p.paymentMethod}
                                                        {p.paymentStatus === 'CREDITO' && p.dueDate ? ` • Vence: ${p.dueDate}` : ''}
                                                    </div>
                                                </td>
                                                <td style={{ fontSize: '0.82rem' }}>
                                                    {p.items.map((it) => (
                                                        <div key={it.id}>
                                                            <strong>{it.quantity} ×</strong> {it.productName} <span className="text-muted">({fmtMoney(it.unitCost)} c/u)</span>
                                                        </div>
                                                    ))}
                                                </td>
                                                <td>
                                                    {p.cancelled ? (
                                                        <span className="badge danger" style={{ fontSize: '0.72rem' }}>Anulada</span>
                                                    ) : p.paymentStatus === 'CREDITO' ? (
                                                        <span className="badge" style={{ backgroundColor: '#f59e0b', color: '#fff', fontSize: '0.72rem' }}>Crédito</span>
                                                    ) : (
                                                        <span className="badge success" style={{ fontSize: '0.72rem' }}>Pagada</span>
                                                    )}
                                                </td>
                                                <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{fmtMoney(p.totalAmount)}</td>
                                                <td>
                                                    {!p.cancelled && (
                                                        <div style={{ display: 'flex', gap: '6px' }}>
                                                            {p.paymentStatus === 'CREDITO' && (
                                                                <button className="btn-primary" style={{ padding: '4px 9px', fontSize: '0.76rem', backgroundColor: '#16a34a' }} onClick={() => handlePayCredit(p)}>
                                                                    Pagar
                                                                </button>
                                                            )}
                                                            <button className="btn-outline" style={{ padding: '4px 8px', borderColor: '#dc2626', color: '#dc2626' }} onClick={() => handleCancelPurchase(p)} title="Anular compra y revertir stock">
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </div>
                                                    )}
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

            {/* TAB 2: INVENTORY & MARGINS */}
            {activeTab === 'INVENTORY' && (
                <div className="card">
                    <div className="flex-between" style={{ marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                        <div>
                            <h3 style={{ margin: 0 }}>Inventario Actual y Márgenes de Ganancia</h3>
                            <p className="text-muted" style={{ margin: '2px 0 0 0', fontSize: '0.84rem' }}>
                                Valor venta estimado: <strong>{fmtMoney(invSummary?.totalRetailValue)}</strong> • Costo promedio actualizado automáticamente en cada compra
                            </p>
                        </div>
                    </div>
                    <div className="table-container">
                        <table className="table">
                            <thead>
                                <tr>
                                    <th>Producto</th>
                                    <th>Stock</th>
                                    <th>Costo Prom.</th>
                                    <th>Precio Venta</th>
                                    <th>Margen</th>
                                    <th>Valor Stock</th>
                                    <th>Ajuste</th>
                                </tr>
                            </thead>
                            <tbody>
                                {!invSummary || invSummary.items.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} style={{ textAlign: 'center' }} className="text-muted">No hay productos registrados.</td>
                                    </tr>
                                ) : (
                                    invSummary.items.map((item) => (
                                        <tr key={item.id} style={{ opacity: item.isActive ? 1 : 0.45 }}>
                                            <td>
                                                <div style={{ fontWeight: 600 }}>{item.name}</div>
                                                <span className="badge dark" style={{ fontSize: '0.7rem', marginTop: '2px' }}>{item.category}</span>
                                            </td>
                                            <td>
                                                {item.trackStock ? (
                                                    <span
                                                        className={`badge ${item.lowStock ? 'danger' : 'success'}`}
                                                        style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                                    >
                                                        {item.lowStock && <AlertTriangle size={12} />}
                                                        {item.stock} unid.
                                                    </span>
                                                ) : (
                                                    <span className="text-muted" style={{ fontSize: '0.8rem' }}>Sin control</span>
                                                )}
                                            </td>
                                            <td>{fmtMoney(item.cost)}</td>
                                            <td style={{ fontWeight: 700 }}>{fmtMoney(item.price)}</td>
                                            <td style={{ fontWeight: 700, color: item.unitMargin >= 0 ? '#16a34a' : '#dc2626' }}>
                                                {fmtMoney(item.unitMargin)} ({item.marginPct}%)
                                            </td>
                                            <td style={{ fontWeight: 600 }}>{fmtMoney(item.valuationCost)}</td>
                                            <td>
                                                <button
                                                    className="btn-outline"
                                                    style={{ padding: '5px 9px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                                    onClick={() => {
                                                        setAdjustModalRow(item);
                                                        setAdjType('ENTRADA');
                                                        setAdjQty('1');
                                                        setAdjCost(item.cost > 0 ? formatMoneyOnBlur(item.cost) : '');
                                                        setAdjNotes('');
                                                    }}
                                                >
                                                    <SlidersHorizontal size={13} /> Ajustar
                                                </button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* TAB 3: KARDEX */}
            {activeTab === 'KARDEX' && (
                <div className="card">
                    <div className="flex-between" style={{ marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                        <h3 style={{ margin: 0 }}>Kardex de Movimientos de Inventario</h3>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <input type="date" className="form-input" style={{ margin: 0, width: '145px' }} value={fromDate} max={toDate} onChange={(e) => setFromDate(e.target.value)} />
                            <input type="date" className="form-input" style={{ margin: 0, width: '145px' }} value={toDate} min={fromDate} onChange={(e) => setToDate(e.target.value)} />
                            <select className="form-input" style={{ margin: 0, width: '190px' }} value={kardexProductId} onChange={(e) => setKardexProductId(e.target.value)}>
                                <option value="">Todos los productos</option>
                                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                            <select className="form-input" style={{ margin: 0, width: '165px' }} value={kardexType} onChange={(e) => setKardexType(e.target.value)}>
                                <option value="ALL">Todos los tipos</option>
                                <option value="COMPRA">Compras</option>
                                <option value="VENTA">Ventas</option>
                                <option value="CONSUMO_INTERNO">Consumo Interno</option>
                                <option value="MERMA">Mermas</option>
                                <option value="AJUSTE_ENTRADA">Ajuste Entrada</option>
                                <option value="AJUSTE_SALIDA">Ajuste Salida</option>
                            </select>
                        </div>
                    </div>

                    <div className="table-container">
                        <table className="table">
                            <thead>
                                <tr>
                                    <th>Fecha</th>
                                    <th>Producto</th>
                                    <th>Tipo</th>
                                    <th>Cant.</th>
                                    <th>Saldo (Antes → Después)</th>
                                    <th>Costo Unit.</th>
                                    <th>Responsable / Nota</th>
                                </tr>
                            </thead>
                            <tbody>
                                {kardex.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} style={{ textAlign: 'center' }} className="text-muted">Sin movimientos de inventario en este período.</td>
                                    </tr>
                                ) : (
                                    kardex.map((m) => {
                                        const b = movementBadge(m.movementType);
                                        return (
                                            <tr key={m.id}>
                                                <td className="text-muted" style={{ whiteSpace: 'nowrap', fontSize: '0.82rem' }}>{m.movementDate}</td>
                                                <td style={{ fontWeight: 600 }}>{m.productName}</td>
                                                <td>
                                                    <span className="badge" style={{ backgroundColor: b.bg, color: '#fff', fontSize: '0.72rem' }}>{b.label}</span>
                                                </td>
                                                <td style={{ fontWeight: 800, color: m.quantityDelta >= 0 ? '#16a34a' : '#dc2626' }}>
                                                    {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                                                </td>
                                                <td style={{ fontSize: '0.86rem' }}>
                                                    {m.stockBefore} → <strong>{m.stockAfter}</strong>
                                                </td>
                                                <td>{m.unitCost != null ? fmtMoney(m.unitCost) : '—'}</td>
                                                <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                    {m.recordedBy || 'sistema'}{m.notes ? ` • ${m.notes}` : ''}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* TAB 4: SUPPLIERS */}
            {activeTab === 'SUPPLIERS' && (
                <div className="grid-cols-2" style={{ alignItems: 'start' }}>
                    <div className="card" style={{ margin: 0 }}>
                        <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Registrar Proveedor</h3>
                        <input className="form-input" placeholder="Nombre / Razón Social *" value={supName} onChange={(e) => setSupName(e.target.value)} />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <input className="form-input" placeholder="RUC / Cédula (opc.)" value={supRuc} onChange={(e) => setSupRuc(e.target.value)} />
                            <select className="form-input" value={supCategory} onChange={(e) => setSupCategory(e.target.value)}>
                                <option value="Bebidas">Bebidas</option>
                                <option value="Suplementos">Suplementos</option>
                                <option value="Limpieza / Insumos">Limpieza / Insumos</option>
                                <option value="Equipos / Mantenimiento">Equipos / Mantenimiento</option>
                                <option value="Otros">Otros</option>
                            </select>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <input className="form-input" placeholder="Persona de contacto" value={supContact} onChange={(e) => setSupContact(e.target.value)} />
                            <input className="form-input" placeholder="Teléfono / WhatsApp" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} />
                        </div>
                        <input className="form-input" placeholder="Email (opcional)" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} />
                        <input className="form-input" placeholder="Notas (días de entrega, crédito, cuenta...)" value={supNotes} onChange={(e) => setSupNotes(e.target.value)} />
                        <button className="btn-primary" style={{ width: '100%', gap: '6px' }} onClick={handleCreateSupplier}>
                            <Plus size={16} /> Guardar Proveedor
                        </button>
                    </div>

                    <div className="card" style={{ margin: 0 }}>
                        <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Directorio de Proveedores ({suppliers.length})</h3>
                        {suppliers.length === 0 ? (
                            <p className="text-muted">Aún no hay proveedores registrados.</p>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                {suppliers.map((s) => (
                                    <div key={s.id} style={{ padding: '12px', borderRadius: '8px', border: '1px solid var(--border-color)', opacity: s.isActive ? 1 : 0.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                                        <div>
                                            <div style={{ fontWeight: 700 }}>{s.name}</div>
                                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                {s.category}{s.rucOrDoc ? ` • RUC: ${s.rucOrDoc}` : ''}{s.phone ? ` • ${s.phone}` : ''}
                                            </div>
                                            {s.contactName && <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Contacto: {s.contactName}</div>}
                                        </div>
                                        <button className="btn-outline" style={{ padding: '5px 9px', fontSize: '0.78rem' }} onClick={() => handleToggleSupplier(s)}>
                                            <Power size={13} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Modal: Manual Stock Adjustment */}
            {adjustModalRow && (
                <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
                    <div className="card" style={{ width: '100%', maxWidth: '420px', margin: 0 }}>
                        <div className="flex-between" style={{ marginBottom: '12px' }}>
                            <h3 style={{ margin: 0 }}>Ajuste de Inventario</h3>
                            <button className="btn-outline" style={{ border: 'none', padding: '4px' }} onClick={() => setAdjustModalRow(null)}><X size={18} /></button>
                        </div>
                        <p style={{ marginTop: 0, fontSize: '0.88rem' }}>
                            Producto: <strong>{adjustModalRow.name}</strong> (Stock actual: <strong>{adjustModalRow.stock}</strong>)
                        </p>
                        <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Tipo de Ajuste</label>
                        <select className="form-input" value={adjType} onChange={(e) => setAdjType(e.target.value as 'ENTRADA' | 'SALIDA')}>
                            <option value="ENTRADA">Entrada (+ sumar stock)</option>
                            <option value="SALIDA">Salida (- restar stock)</option>
                        </select>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Cantidad *</label>
                                <input className="form-input" type="number" min={1} value={adjQty} onChange={(e) => setAdjQty(e.target.value)} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Costo Unit. ($)</label>
                                <input
                                    className="form-input"
                                    type="text"
                                    inputMode="decimal"
                                    value={adjCost}
                                    onChange={(e) => setAdjCost(normalizeMoneyInput(e.target.value))}
                                    onBlur={() => setAdjCost((prev) => formatMoneyOnBlur(prev))}
                                />
                            </div>
                        </div>
                        <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Motivo / Nota</label>
                        <input className="form-input" placeholder="Ej. Inventario inicial / Conteo físico" value={adjNotes} onChange={(e) => setAdjNotes(e.target.value)} />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                            <button className="btn-outline" onClick={() => setAdjustModalRow(null)}>Cancelar</button>
                            <button className="btn-primary" onClick={handleSaveAdjustment}>Aplicar Ajuste</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
