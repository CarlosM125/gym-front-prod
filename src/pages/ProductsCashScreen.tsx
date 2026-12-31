import { useEffect, useState, useCallback } from 'react';
import {
    ShoppingBag,
    Plus,
    Minus,
    RefreshCw,
    Trash2,
    CreditCard,
    Banknote,
    Building2,
    Package,
    CheckCircle2,
    Calculator,
    Mail,
    Eye,
    Send,
    X,
    Receipt,
    Ticket,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import { useBranchStore } from '../store/branchStore';
import { useAuthStore } from '../store/authStore';
import { getLocalTodayIso, getLocalYesterdayIso } from '../utils/dateUtils';

interface ProductItem {
    id: number;
    name: string;
    category: string;
    price: number;
    trackStock: boolean;
    stock: number;
    isActive: boolean;
}

interface CashCloseReportItem {
    id: number;
    reportDate: string;
    branchName?: string;
    recipientEmails?: string;
    status: string;
    triggerSource?: string;
    triggeredBy?: string;
    errorMessage?: string;
    grandTotal: number;
    expenseTotal?: number;
    netTotal?: number;
    sentAt: string;
}

const getCashApiError = (err: unknown, fallback: string): string => {
    if (err && typeof err === 'object' && 'response' in err) {
        const resp = (err as { response?: { data?: { message?: string } } }).response;
        if (resp?.data?.message) return resp.data.message;
    }
    if (err instanceof Error && err.message) return err.message;
    return fallback;
};

interface CashSummaryData {
    fromDate: string;
    toDate: string;
    totals: {
        membershipTotal: number;
        membershipCount: number;
        cancelledMembershipCount?: number;
        dailyPassTotal?: number;
        dailyPassCount?: number;
        dailyPassSalesCount?: number;
        cancelledDailyPassSalesCount?: number;
        productTotal: number;
        productUnits: number;
        productSalesCount: number;
        grandTotal: number;
        totalVisitorsCount?: number;
        cashTotal: number;
        transferTotal: number;
        cardTotal: number;
        otherTotal: number;
        expenseTotal?: number;
        expenseCount?: number;
        pendingExpenseTotal?: number;
        pendingExpenseCount?: number;
        expenseCashTotal?: number;
        expenseTransferTotal?: number;
        expenseCardTotal?: number;
        ownerDrawsTotal?: number;
        ownerDrawsCount?: number;
        ownerDrawsCash?: number;
        ownerDrawsTransfer?: number;
        ownerCapitalTotal?: number;
        ownerCapitalCount?: number;
        ownerCapitalCash?: number;
        ownerCapitalTransfer?: number;
        netOperatingTotal?: number;
        netTotal?: number;
        netCashInDrawer?: number;
        netTransferTotal?: number;
        netCardTotal?: number;
        consumptionCostTotal?: number;
        consumptionUnits?: number;
        consumptionCount?: number;
    };
    expenseBreakdown?: Array<{
        categoryName: string;
        count: number;
        totalAmount: number;
    }>;
    expenseItems?: Array<{
        id: number;
        expenseDate: string;
        dateTime: string;
        categoryName: string;
        description: string;
        vendorName?: string;
        amount: number;
        paymentMethod: string;
        status: string;
        recordedBy?: string;
        cancelled: boolean;
    }>;
    consumptionItems?: Array<{
        id: number;
        dateTime: string;
        productName: string;
        quantity: number;
        totalCost: number;
        reason: string;
        notes?: string;
        cancelled: boolean;
    }>;
    equityItems?: Array<{
        id: number;
        movementDate: string;
        movementType: 'OWNER_DRAW' | 'OWNER_CAPITAL';
        ownerName: string;
        description: string;
        amount: number;
        paymentMethod: string;
        cancelled: boolean;
    }>;
    dailyPassBreakdown?: Array<{
        productName: string;
        category: string;
        unitsSold: number;
        totalAmount: number;
    }>;
    productBreakdown: Array<{
        productName: string;
        category: string;
        unitsSold: number;
        totalAmount: number;
    }>;
    membershipItems: Array<{
        id: number;
        dateTime: string;
        membershipStartDate?: string;
        startDateDiffers?: boolean;
        customerName: string;
        documentId?: string;
        planName: string;
        amountPaid: number;
        paymentMethod: string;
        branchName?: string;
        recordedBy?: string;
        cancelled?: boolean;
        cancelReason?: string;
        cancelledBy?: string;
    }>;
    dailyPassSaleItems?: Array<{
        id: number;
        dateTime: string;
        productName: string;
        category?: string;
        quantity: number;
        unitPrice: number;
        totalAmount: number;
        paymentMethod: string;
        branchName?: string;
        customerName?: string;
        soldBy?: string;
        notes?: string;
        cancelled: boolean;
    }>;
    productSaleItems: Array<{
        id: number;
        dateTime: string;
        productName: string;
        category?: string;
        quantity: number;
        unitPrice: number;
        totalAmount: number;
        paymentMethod: string;
        branchName?: string;
        customerName?: string;
        soldBy?: string;
        notes?: string;
        cancelled: boolean;
    }>;
}

const fmtMoney = (v?: number) => `$${Number(v || 0).toFixed(2)}`;

const isDailyPassCategory = (category?: string) => {
    if (!category) return false;
    const normalized = category
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ');
    return (
        normalized === 'pases diarios' ||
        normalized === 'pase diario' ||
        normalized === 'diarios' ||
        normalized === 'diario' ||
        normalized === 'entradas diarias' ||
        normalized === 'entrada diaria'
    );
};

export default function ProductsCashScreen() {
    const { branches, fetchBranches } = useBranchStore();
    const { user } = useAuthStore();
    const isAdmin = user?.role === 'ADMIN_TI' || user?.role === 'ADMIN_GYM';
    const todayIso = getLocalTodayIso();

    const [activeTab, setActiveTab] = useState<'POS' | 'CASH'>('POS');

    // Products POS State
    const [products, setProducts] = useState<ProductItem[]>([]);
    const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);
    const [quantity, setQuantity] = useState(1);
    const [paymentMethod, setPaymentMethod] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA'>('EFECTIVO');
    const [saleBranchId, setSaleBranchId] = useState('');
    const [saleNotes, setSaleNotes] = useState('');
    const [isSubmittingSale, setIsSubmittingSale] = useState(false);
    const [saleToast, setSaleToast] = useState<string | null>(null);

    // Cash Register Summary State
    const [fromDate, setFromDate] = useState(todayIso);
    const [toDate, setToDate] = useState(todayIso);
    const [filterBranchId, setFilterBranchId] = useState('');
    const [isLoadingSummary, setIsLoadingSummary] = useState(false);
    const [summary, setSummary] = useState<CashSummaryData | null>(null);

    // Email Daily Report State (Admin)
    const [recentReports, setRecentReports] = useState<CashCloseReportItem[]>([]);
    const [showEmailModal, setShowEmailModal] = useState(false);
    const [previewHtml, setPreviewHtml] = useState<string>('');
    const [emailConfigured, setEmailConfigured] = useState(false);
    const [recipientInput, setRecipientInput] = useState('');
    const [isLoadingPreview, setIsLoadingPreview] = useState(false);
    const [isSendingEmail, setIsSendingEmail] = useState(false);
    const [emailFeedback, setEmailFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    useEffect(() => {
        fetchBranches();
    }, [fetchBranches]);

    useEffect(() => {
        if (!saleBranchId && branches.length > 0) {
            setSaleBranchId(branches[0].id.toString());
        }
    }, [branches, saleBranchId]);

    const fetchProducts = useCallback(async () => {
        try {
            const res = await apiClient.get('/products');
            if (res.data.success) {
                const list: ProductItem[] = (res.data.data || []).filter((p: ProductItem) => p.isActive);
                setProducts(list);
                setSelectedProduct((prev) => {
                    if (!prev) return list[0] || null;
                    return list.find((p) => p.id === prev.id) || list[0] || null;
                });
            }
        } catch (err) {
            console.error('Error loading products', err);
        }
    }, []);

    const fetchCashSummary = useCallback(async () => {
        if (fromDate > toDate) return;
        setIsLoadingSummary(true);
        try {
            const params: Record<string, string> = { fromDate, toDate };
            if (filterBranchId) params.branchId = filterBranchId;
            const res = await apiClient.get('/cash-register/summary', { params });
            if (res.data.success) {
                setSummary(res.data.data);
            }
        } catch (err) {
            console.error('Error loading cash summary', err);
        } finally {
            setIsLoadingSummary(false);
        }
    }, [fromDate, toDate, filterBranchId]);

    const fetchRecentReports = useCallback(async () => {
        if (!isAdmin) return;
        try {
            const res = await apiClient.get('/cash-register/reports');
            if (res.data.success) {
                setRecentReports(res.data.data || []);
            }
        } catch {
            // ignore if unauthorized
        }
    }, [isAdmin]);

    useEffect(() => {
        fetchProducts();
        fetchRecentReports();
    }, [fetchProducts, fetchRecentReports]);

    const handleOpenEmailModal = async () => {
        setShowEmailModal(true);
        setEmailFeedback(null);
        setIsLoadingPreview(true);
        try {
            const params: Record<string, string> = { date: fromDate };
            if (filterBranchId) params.branchId = filterBranchId;
            const res = await apiClient.get('/cash-register/daily-report/preview', { params });
            if (res.data.success && res.data.data) {
                setPreviewHtml(res.data.data.html || '');
                setEmailConfigured(!!res.data.data.emailConfigured);
                const defaults: string[] = res.data.data.defaultRecipients || [];
                if (!recipientInput && defaults.length > 0) {
                    setRecipientInput(defaults.join(', '));
                }
            }
        } catch (err: unknown) {
            setEmailFeedback({ type: 'err', text: getCashApiError(err, 'Error generando vista previa del correo') });
        } finally {
            setIsLoadingPreview(false);
        }
    };

    const handleSendDailyReport = async () => {
        setIsSendingEmail(true);
        setEmailFeedback(null);
        try {
            const res = await apiClient.post('/cash-register/send-daily-report', {
                date: fromDate,
                branchId: filterBranchId ? Number(filterBranchId) : null,
                recipients: recipientInput.trim() || null,
                force: true,
            });
            if (res.data.success) {
                setEmailFeedback({ type: 'ok', text: res.data.message || 'Correo enviado correctamente.' });
                fetchRecentReports();
            } else {
                setEmailFeedback({ type: 'err', text: res.data.message || 'No se pudo enviar el correo.' });
            }
        } catch (err: unknown) {
            setEmailFeedback({
                type: 'err',
                text: getCashApiError(err, 'Error enviando correo (verifica RESEND_API_KEY)'),
            });
            fetchRecentReports();
        } finally {
            setIsSendingEmail(false);
        }
    };

    useEffect(() => {
        fetchCashSummary();
    }, [fetchCashSummary]);

    const handleRegisterSale = async () => {
        if (!selectedProduct) return alert('Selecciona un producto primero');
        setIsSubmittingSale(true);
        setSaleToast(null);
        try {
            const res = await apiClient.post('/products/sales', {
                productId: selectedProduct.id,
                quantity,
                paymentMethod,
                branchId: saleBranchId ? Number(saleBranchId) : null,
                notes: saleNotes.trim() || null,
                saleDate: getLocalTodayIso(),
            });
            if (res.data.success) {
                const sold = res.data.data;
                setSaleToast(
                    `✓ Vendido: ${sold.quantity} × ${sold.productName} (${fmtMoney(sold.totalAmount)} • ${sold.paymentMethod})`
                );
                setQuantity(1);
                setSaleNotes('');
                fetchProducts();
                fetchCashSummary();
            } else {
                alert(res.data.message || 'No se pudo registrar la venta');
            }
        } catch (err: unknown) {
            alert(getCashApiError(err, 'Error al registrar venta'));
        } finally {
            setIsSubmittingSale(false);
        }
    };

    const handleQuickDailyPass = async (passProduct: ProductItem, method: 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA') => {
        setIsSubmittingSale(true);
        setSaleToast(null);
        try {
            const res = await apiClient.post('/products/sales', {
                productId: passProduct.id,
                quantity: 1,
                paymentMethod: method,
                branchId: saleBranchId ? Number(saleBranchId) : null,
                notes: null,
                saleDate: getLocalTodayIso(),
            });
            if (res.data.success) {
                const sold = res.data.data;
                setSaleToast(
                    `✓ Pase Diario registrado: ${sold.productName} (${fmtMoney(sold.totalAmount)} • ${sold.paymentMethod})`
                );
                fetchCashSummary();
            } else {
                alert(res.data.message || 'No se pudo registrar el pase diario');
            }
        } catch (err: unknown) {
            alert(getCashApiError(err, 'Error al registrar pase diario'));
        } finally {
            setIsSubmittingSale(false);
        }
    };

    const handleCancelSale = async (saleId: number) => {
        if (!confirm('¿Anular esta venta de producto? (Si controla stock, se devolverán las unidades)')) return;
        try {
            const res = await apiClient.put(`/products/sales/${saleId}/cancel`);
            if (res.data.success) {
                fetchProducts();
                fetchCashSummary();
            }
        } catch {
            alert('No se pudo anular la venta');
        }
    };

    const handleCancelMembershipTx = async (txId: number, customerName: string, amount: number) => {
        const reason = prompt(
            `¿Anular el cobro de membresía de ${customerName} por ${fmtMoney(amount)}?\n\n` +
            'Esto lo restará de Caja, P&L y reportes (la membresía actual del cliente NO se borra).\n' +
            'Escribe el motivo obligatorio de la anulación:'
        );
        if (reason === null) return;
        if (!reason.trim()) {
            return alert('Debes escribir un motivo para anular el cobro.');
        }
        try {
            const res = await apiClient.put(`/memberships/transactions/${txId}/cancel`, { reason: reason.trim() });
            if (res.data.success) {
                fetchCashSummary();
            } else {
                alert(res.data.message || 'No se pudo anular el cobro');
            }
        } catch (err: unknown) {
            alert(getCashApiError(err, 'No se pudo anular el cobro de membresía'));
        }
    };

    const formatDateTime = (iso?: string) => {
        if (!iso) return '—';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return iso;
        return d.toLocaleString('es-EC', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    };

    const methodBadge = (method: string) => {
        if (method === 'EFECTIVO') return { label: 'Efectivo', bg: '#16a34a' };
        if (method === 'TRANSFERENCIA') return { label: 'Transferencia', bg: '#2563eb' };
        if (method === 'TARJETA') return { label: 'Tarjeta', bg: '#7c3aed' };
        return { label: method, bg: '#4b5563' };
    };

    const totals = summary?.totals;
    const dailyPassProducts = products.filter((p) => isDailyPassCategory(p.category));
    const regularProducts = products.filter((p) => !isDailyPassCategory(p.category));
    const dailyPassSaleItems = summary?.dailyPassSaleItems || [];

    return (
        <div>
            <div className="flex-between" style={{ marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                    <h1 className="page-title" style={{ marginBottom: '4px' }}>Pases Diarios, Productos y Caja</h1>
                    <p className="page-subtitle" style={{ margin: 0 }}>
                        Registra pases diarios en 1 clic sin datos del cliente, vende productos y cuadra la caja diaria
                    </p>
                </div>
                <button
                    className="btn-outline"
                    onClick={() => {
                        fetchProducts();
                        fetchCashSummary();
                    }}
                    disabled={isLoadingSummary}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                    <RefreshCw size={16} className={isLoadingSummary ? 'spin-icon' : ''} /> Actualizar
                </button>
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', borderBottom: '1px solid var(--border-color)' }}>
                <button
                    className="btn-outline"
                    style={{
                        border: 'none',
                        borderRadius: 0,
                        borderBottom: activeTab === 'POS' ? '3px solid var(--primary-color)' : '3px solid transparent',
                        color: activeTab === 'POS' ? 'var(--primary-color)' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                    }}
                    onClick={() => setActiveTab('POS')}
                >
                    <ShoppingBag size={17} /> Venta Rápida de Productos
                </button>
                <button
                    className="btn-outline"
                    style={{
                        border: 'none',
                        borderRadius: 0,
                        borderBottom: activeTab === 'CASH' ? '3px solid var(--primary-color)' : '3px solid transparent',
                        color: activeTab === 'CASH' ? 'var(--primary-color)' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                    }}
                    onClick={() => setActiveTab('CASH')}
                >
                    <Calculator size={17} /> Cuadre de Caja (Neto: {fmtMoney(totals?.netTotal ?? totals?.grandTotal)})
                </button>
            </div>

            {/* TAB 1: FAST PRODUCT POS */}
            {activeTab === 'POS' && (
                <div>
                    {saleToast && (
                        <div
                            style={{
                                marginBottom: '16px',
                                padding: '12px 16px',
                                borderRadius: '8px',
                                backgroundColor: '#dcfce7',
                                border: '1px solid #86efac',
                                color: '#166534',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                            }}
                        >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                                <CheckCircle2 size={18} /> {saleToast}
                            </span>
                            <button className="btn-outline" style={{ padding: '4px 8px', fontSize: '0.78rem' }} onClick={() => setSaleToast(null)}>
                                OK
                            </button>
                        </div>
                    )}

                    {/* Quick Daily Pass Bar (1-click, no client data required) */}
                    <div
                        className="card"
                        style={{
                            marginBottom: '16px',
                            borderLeft: '4px solid #0284c7',
                            backgroundColor: '#f0f9ff',
                        }}
                    >
                        <div className="flex-between" style={{ marginBottom: dailyPassProducts.length > 0 ? '12px' : 0, flexWrap: 'wrap', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <Ticket size={20} color="#0284c7" />
                                <div>
                                    <h3 style={{ margin: 0, fontSize: '1.02rem', color: '#0c4a6e' }}>
                                        Cobro Rápido de Pases Diarios (Sin datos del cliente)
                                    </h3>
                                    <div style={{ fontSize: '0.8rem', color: '#0369a1' }}>
                                        Hoy: <strong>{totals?.dailyPassCount || 0} pase(s)</strong> •{' '}
                                        <strong>{fmtMoney(totals?.dailyPassTotal)}</strong> — separado de productos y membresías
                                    </div>
                                </div>
                            </div>
                            {branches.length > 1 && (
                                <select
                                    className="form-input"
                                    style={{ margin: 0, width: '180px', fontSize: '0.82rem' }}
                                    value={saleBranchId}
                                    onChange={(e) => setSaleBranchId(e.target.value)}
                                >
                                    {branches.map((b) => (
                                        <option key={b.id} value={b.id}>{b.name}</option>
                                    ))}
                                </select>
                            )}
                        </div>

                        {dailyPassProducts.length === 0 ? (
                            <div style={{ fontSize: '0.84rem', color: '#0369a1', marginTop: '6px' }}>
                                Crea un ítem en <strong>Ajustes / Admin → Productos</strong> con categoría{' '}
                                <strong>Pases Diarios</strong> (ej. <em>Pase Diario — $3.00</em>) para cobrarlo aquí en 1 clic.
                            </div>
                        ) : (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '10px' }}>
                                {dailyPassProducts.map((dp) => (
                                    <div
                                        key={dp.id}
                                        style={{
                                            backgroundColor: '#ffffff',
                                            border: selectedProduct?.id === dp.id ? '2px solid #0284c7' : '1px solid #bae6fd',
                                            borderRadius: '10px',
                                            padding: '12px',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: '10px',
                                        }}
                                    >
                                        <div
                                            className="flex-between"
                                            style={{ cursor: 'pointer' }}
                                            onClick={() => {
                                                setSelectedProduct(dp);
                                                setQuantity(1);
                                            }}
                                            title="Clic para abrir en Cobro Rápido (varios pases o agregar nota)"
                                        >
                                            <div>
                                                <div style={{ fontWeight: 700, fontSize: '0.96rem', color: '#0f172a' }}>{dp.name}</div>
                                                <div style={{ fontSize: '0.73rem', color: '#0369a1' }}>Clic para cobrar varios / nota</div>
                                            </div>
                                            <span style={{ fontWeight: 900, fontSize: '1.15rem', color: '#0284c7' }}>
                                                {fmtMoney(dp.price)}
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', gap: '6px' }}>
                                            <button
                                                type="button"
                                                className="btn-primary"
                                                disabled={isSubmittingSale}
                                                style={{ flex: 1, padding: '7px 6px', fontSize: '0.78rem', backgroundColor: '#16a34a', borderColor: '#16a34a' }}
                                                onClick={() => handleQuickDailyPass(dp, 'EFECTIVO')}
                                            >
                                                +1 Efectivo
                                            </button>
                                            <button
                                                type="button"
                                                className="btn-outline"
                                                disabled={isSubmittingSale}
                                                style={{ flex: 1, padding: '7px 6px', fontSize: '0.78rem', borderColor: '#2563eb', color: '#2563eb' }}
                                                onClick={() => handleQuickDailyPass(dp, 'TRANSFERENCIA')}
                                            >
                                                +1 Transf.
                                            </button>
                                            <button
                                                type="button"
                                                className="btn-outline"
                                                disabled={isSubmittingSale}
                                                style={{ padding: '7px 8px', fontSize: '0.78rem', borderColor: '#7c3aed', color: '#7c3aed' }}
                                                onClick={() => handleQuickDailyPass(dp, 'TARJETA')}
                                            >
                                                +1 Tarj.
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="grid-cols-2" style={{ alignItems: 'start' }}>
                        {/* Left: Product Picker Grid */}
                        <div className="card">
                            <h3 style={{ marginTop: 0, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <Package size={18} color="var(--primary-color)" /> Selecciona un Producto
                            </h3>
                            {regularProducts.length === 0 ? (
                                <p className="text-muted">
                                    No hay productos activos todavía. Un administrador puede crearlos en{' '}
                                    <strong>Ajustes / Admin → Productos</strong> (ej. Botella de Agua, Gatorade, Proteína).
                                </p>
                            ) : (
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '10px' }}>
                                    {regularProducts.map((p) => {
                                        const isSelected = selectedProduct?.id === p.id;
                                        const outOfStock = p.trackStock && p.stock <= 0;
                                        return (
                                            <div
                                                key={p.id}
                                                onClick={() => {
                                                    if (!outOfStock) {
                                                        setSelectedProduct(p);
                                                        setQuantity(1);
                                                    }
                                                }}
                                                style={{
                                                    padding: '14px 12px',
                                                    borderRadius: '10px',
                                                    border: isSelected ? '2px solid var(--primary-color)' : '1px solid var(--border-color)',
                                                    backgroundColor: isSelected ? '#fef2f2' : '#fff',
                                                    cursor: outOfStock ? 'not-allowed' : 'pointer',
                                                    opacity: outOfStock ? 0.5 : 1,
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    justifyContent: 'space-between',
                                                    gap: '6px',
                                                }}
                                            >
                                                <div>
                                                    <div style={{ fontWeight: 700, fontSize: '0.95rem', lineHeight: 1.2 }}>{p.name}</div>
                                                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '3px' }}>{p.category}</div>
                                                </div>
                                                <div className="flex-between" style={{ marginTop: '6px' }}>
                                                    <span style={{ fontWeight: 800, color: '#16a34a', fontSize: '1.08rem' }}>{fmtMoney(p.price)}</span>
                                                    {p.trackStock && (
                                                        <span style={{ fontSize: '0.72rem', fontWeight: 600, color: p.stock <= 3 ? '#dc2626' : 'var(--text-muted)' }}>
                                                            Stock: {p.stock}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Right: Quick Checkout Panel */}
                        <div className="card">
                            <h3 style={{ marginTop: 0, marginBottom: '14px' }}>Cobro Rápido</h3>
                            {!selectedProduct ? (
                                <p className="text-muted">Selecciona un producto de la izquierda para cobrar.</p>
                            ) : (
                                <>
                                    <div style={{ padding: '12px 14px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '16px' }}>
                                        <div className="flex-between">
                                            <div>
                                                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{selectedProduct.name}</div>
                                                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                                                    Precio unitario: {fmtMoney(selectedProduct.price)}
                                                </div>
                                            </div>
                                            <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#16a34a' }}>
                                                {fmtMoney(selectedProduct.price * quantity)}
                                            </div>
                                        </div>
                                    </div>

                                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.88rem', marginBottom: '6px' }}>Cantidad</label>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                                        <button
                                            type="button"
                                            className="btn-outline"
                                            style={{ padding: '8px 14px' }}
                                            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                                        >
                                            <Minus size={16} />
                                        </button>
                                        <span style={{ fontSize: '1.35rem', fontWeight: 800, minWidth: '36px', textAlign: 'center' }}>{quantity}</span>
                                        <button
                                            type="button"
                                            className="btn-outline"
                                            style={{ padding: '8px 14px' }}
                                            onClick={() => setQuantity((q) => (selectedProduct.trackStock ? Math.min(selectedProduct.stock, q + 1) : q + 1))}
                                        >
                                            <Plus size={16} />
                                        </button>
                                    </div>

                                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.88rem', marginBottom: '6px' }}>Método de Pago</label>
                                    <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                                        {(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'] as const).map((m) => (
                                            <button
                                                key={m}
                                                type="button"
                                                className={paymentMethod === m ? 'btn-primary' : 'btn-outline'}
                                                style={{ flex: 1, padding: '10px 8px', fontSize: '0.85rem' }}
                                                onClick={() => setPaymentMethod(m)}
                                            >
                                                {m === 'EFECTIVO' ? 'Efectivo' : m === 'TRANSFERENCIA' ? 'Transferencia' : 'Tarjeta'}
                                            </button>
                                        ))}
                                    </div>

                                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.88rem', marginBottom: '6px' }}>Sucursal</label>
                                    <select className="form-input" value={saleBranchId} onChange={(e) => setSaleBranchId(e.target.value)}>
                                        <option value="">Sin especificar</option>
                                        {branches.map((b) => (
                                            <option key={b.id} value={b.id}>{b.name}</option>
                                        ))}
                                    </select>

                                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.88rem', marginBottom: '6px' }}>Nota (Opcional)</label>
                                    <input
                                        className="form-input"
                                        placeholder="Ej. Compró Juan Pérez / promo..."
                                        value={saleNotes}
                                        onChange={(e) => setSaleNotes(e.target.value)}
                                    />

                                    <button
                                        className="btn-primary"
                                        style={{ width: '100%', padding: '13px', fontSize: '1rem' }}
                                        onClick={handleRegisterSale}
                                        disabled={isSubmittingSale}
                                    >
                                        {isSubmittingSale
                                            ? 'Registrando...'
                                            : `Registrar Venta • ${fmtMoney(selectedProduct.price * quantity)}`}
                                    </button>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Today's Daily Passes & Product Sales previews */}
                    <div className="grid-cols-2" style={{ marginTop: '16px', alignItems: 'start' }}>
                        <div className="card" style={{ margin: 0, borderTop: '3px solid #0284c7' }}>
                            <div className="flex-between" style={{ marginBottom: '12px', flexWrap: 'wrap', gap: '6px' }}>
                                <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                    <Ticket size={17} color="#0284c7" /> Pases Diarios ({fromDate === todayIso && toDate === todayIso ? 'Hoy' : `${fromDate} → ${toDate}`})
                                </h3>
                                <span style={{ fontWeight: 700, color: '#0284c7' }}>
                                    {fmtMoney(totals?.dailyPassTotal)} ({totals?.dailyPassCount || 0} pases)
                                </span>
                            </div>
                            <div className="table-container">
                                <table className="table">
                                    <thead>
                                        <tr>
                                            <th>Hora</th>
                                            <th>Pase</th>
                                            <th>Cant.</th>
                                            <th>Pago</th>
                                            <th>Total</th>
                                            <th>Acción</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {dailyPassSaleItems.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} style={{ textAlign: 'center' }} className="text-muted">
                                                    Sin pases diarios registrados en esta fecha.
                                                </td>
                                            </tr>
                                        ) : (
                                            dailyPassSaleItems.map((s) => {
                                                const mb = methodBadge(s.paymentMethod);
                                                return (
                                                    <tr key={s.id} style={{ opacity: s.cancelled ? 0.45 : 1 }}>
                                                        <td className="text-muted" style={{ whiteSpace: 'nowrap' }}>{formatDateTime(s.dateTime)}</td>
                                                        <td>
                                                            <div style={{ fontWeight: 600, textDecoration: s.cancelled ? 'line-through' : 'none' }}>{s.productName}</div>
                                                            {s.notes && <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{s.notes}</div>}
                                                        </td>
                                                        <td>{s.quantity}</td>
                                                        <td>
                                                            <span className="badge" style={{ backgroundColor: mb.bg, color: '#fff', fontSize: '0.75rem' }}>
                                                                {mb.label}
                                                            </span>
                                                        </td>
                                                        <td style={{ fontWeight: 700, color: s.cancelled ? '#999' : '#0284c7' }}>{fmtMoney(s.totalAmount)}</td>
                                                        <td>
                                                            {s.cancelled ? (
                                                                <span className="badge danger" style={{ fontSize: '0.72rem' }}>Anulada</span>
                                                            ) : (
                                                                <button
                                                                    className="btn-outline"
                                                                    style={{ padding: '4px 8px', fontSize: '0.78rem', borderColor: '#dc2626', color: '#dc2626' }}
                                                                    onClick={() => handleCancelSale(s.id)}
                                                                    title="Anular pase diario"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="card" style={{ margin: 0 }}>
                            <div className="flex-between" style={{ marginBottom: '12px', flexWrap: 'wrap', gap: '6px' }}>
                                <h3 style={{ margin: 0 }}>Ventas de Productos ({fromDate === todayIso && toDate === todayIso ? 'Hoy' : `${fromDate} → ${toDate}`})</h3>
                                <span style={{ fontWeight: 700, color: '#16a34a' }}>
                                    {fmtMoney(totals?.productTotal)} ({totals?.productUnits || 0} unid.)
                                </span>
                            </div>
                            <div className="table-container">
                                <table className="table">
                                    <thead>
                                        <tr>
                                            <th>Hora</th>
                                            <th>Producto</th>
                                            <th>Cant.</th>
                                            <th>Pago</th>
                                            <th>Total</th>
                                            <th>Acción</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {!summary || summary.productSaleItems.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} style={{ textAlign: 'center' }} className="text-muted">
                                                    Sin ventas de productos en esta fecha.
                                                </td>
                                            </tr>
                                        ) : (
                                            summary.productSaleItems.map((s) => {
                                                const mb = methodBadge(s.paymentMethod);
                                                return (
                                                    <tr key={s.id} style={{ opacity: s.cancelled ? 0.45 : 1 }}>
                                                        <td className="text-muted" style={{ whiteSpace: 'nowrap' }}>{formatDateTime(s.dateTime)}</td>
                                                        <td>
                                                            <div style={{ fontWeight: 600, textDecoration: s.cancelled ? 'line-through' : 'none' }}>{s.productName}</div>
                                                            {s.notes && <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{s.notes}</div>}
                                                        </td>
                                                        <td>{s.quantity}</td>
                                                        <td>
                                                            <span className="badge" style={{ backgroundColor: mb.bg, color: '#fff', fontSize: '0.75rem' }}>
                                                                {mb.label}
                                                            </span>
                                                        </td>
                                                        <td style={{ fontWeight: 700, color: s.cancelled ? '#999' : '#16a34a' }}>{fmtMoney(s.totalAmount)}</td>
                                                        <td>
                                                            {s.cancelled ? (
                                                                <span className="badge danger" style={{ fontSize: '0.72rem' }}>Anulada</span>
                                                            ) : (
                                                                <button
                                                                    className="btn-outline"
                                                                    style={{ padding: '4px 8px', fontSize: '0.78rem', borderColor: '#dc2626', color: '#dc2626' }}
                                                                    onClick={() => handleCancelSale(s.id)}
                                                                    title="Anular venta"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 2: UNIFIED CASH REGISTER SUMMARY */}
            {activeTab === 'CASH' && (
                <div>
                    {/* Date & Branch Filter Bar */}
                    <div className="card" style={{ marginBottom: '20px' }}>
                        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>DESDE</label>
                                <input type="date" className="form-input" style={{ margin: 0, width: '160px' }} value={fromDate} max={toDate} onChange={(e) => setFromDate(e.target.value)} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>HASTA</label>
                                <input type="date" className="form-input" style={{ margin: 0, width: '160px' }} value={toDate} min={fromDate} onChange={(e) => setToDate(e.target.value)} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>SUCURSAL</label>
                                <select className="form-input" style={{ margin: 0, width: '190px' }} value={filterBranchId} onChange={(e) => setFilterBranchId(e.target.value)}>
                                    <option value="">Todas las sucursales</option>
                                    {branches.map((b) => (
                                        <option key={b.id} value={b.id}>{b.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                <button className="btn-outline" style={{ padding: '10px 12px', fontSize: '0.84rem' }} onClick={() => { setFromDate(todayIso); setToDate(todayIso); }}>
                                    Hoy
                                </button>
                                <button className="btn-outline" style={{ padding: '10px 12px', fontSize: '0.84rem' }} onClick={() => { const y = getLocalYesterdayIso(); setFromDate(y); setToDate(y); }}>
                                    Ayer
                                </button>
                                {isAdmin && (
                                    <button
                                        className="btn-primary"
                                        style={{ padding: '10px 14px', fontSize: '0.84rem', gap: '6px' }}
                                        onClick={handleOpenEmailModal}
                                        title="Previsualizar y enviar el cierre de la fecha 'Desde' por correo"
                                    >
                                        <Mail size={15} /> Cierre por Correo
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Grand Total & Net Cash Flow Highlight Banner */}
                    <div
                        className="card"
                        style={{
                            background: (totals?.netTotal ?? 0) < 0
                                ? 'linear-gradient(135deg, #2b0707 0%, #5c1010 100%)'
                                : 'linear-gradient(135deg, #0a0a0a 0%, #260505 100%)',
                            color: '#fff',
                            border: 'none',
                            padding: '22px 24px',
                            marginBottom: '20px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '16px',
                        }}
                    >
                        <div>
                            <div style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.65)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                Flujo Neto de Caja ({fromDate === toDate ? fromDate : `${fromDate} → ${toDate}`})
                            </div>
                            <div style={{ fontSize: '2.35rem', fontWeight: 900, marginTop: '4px' }}>
                                {fmtMoney(totals?.netTotal ?? totals?.grandTotal)}
                            </div>
                            <div style={{ fontSize: '0.82rem', color: 'rgba(255,255,255,0.72)', marginTop: '4px' }}>
                                Ingresos Brutos: <strong style={{ color: '#86efac' }}>{fmtMoney(totals?.grandTotal)}</strong> &nbsp;−&nbsp; Egresos Negocio:{' '}
                                <strong style={{ color: '#fca5a5' }}>{fmtMoney(totals?.expenseTotal)}</strong>
                                {((totals?.ownerDrawsTotal || 0) > 0 || (totals?.ownerCapitalTotal || 0) > 0) && (
                                    <>
                                        {' '}&nbsp;|&nbsp; Patrimonial Propietario:{' '}
                                        <strong style={{ color: '#ddd6fe' }}>
                                            {(totals?.ownerDrawsTotal || 0) > 0 ? `-${fmtMoney(totals?.ownerDrawsTotal)} retiros` : ''}
                                            {(totals?.ownerCapitalTotal || 0) > 0 ? ` +${fmtMoney(totals?.ownerCapitalTotal)} aportes` : ''}
                                        </strong>
                                    </>
                                )}
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.65)' }}>Membresías ({totals?.membershipCount || 0})</div>
                                <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#86efac' }}>{fmtMoney(totals?.membershipTotal)}</div>
                            </div>
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.65)' }}>Pases Diarios ({totals?.dailyPassCount || 0})</div>
                                <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#38bdf8' }}>{fmtMoney(totals?.dailyPassTotal)}</div>
                            </div>
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.65)' }}>Productos ({totals?.productUnits || 0} unid.)</div>
                                <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#93c5fd' }}>{fmtMoney(totals?.productTotal)}</div>
                            </div>
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.65)' }}>Egresos ({totals?.expenseCount || 0})</div>
                                <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#fca5a5' }}>-{fmtMoney(totals?.expenseTotal)}</div>
                            </div>
                        </div>
                    </div>

                    {/* Payment Method Breakdown KPIs (Net Cash in Drawer) */}
                    <div className="grid-cols-4" style={{ marginBottom: '20px' }}>
                        <div className="card" style={{ margin: 0, borderLeft: '4px solid #16a34a', display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <Banknote size={28} color="#16a34a" />
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Efectivo Real en Gaveta</div>
                                <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#16a34a' }}>
                                    {fmtMoney(totals?.netCashInDrawer ?? totals?.cashTotal)}
                                </div>
                                {(totals?.expenseCashTotal || 0) > 0 && (
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                        +{fmtMoney(totals?.cashTotal)} / -{fmtMoney(totals?.expenseCashTotal)}
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="card" style={{ margin: 0, borderLeft: '4px solid #2563eb', display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <Building2 size={28} color="#2563eb" />
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Transferencias (Neto)</div>
                                <div style={{ fontSize: '1.45rem', fontWeight: 800 }}>
                                    {fmtMoney(totals?.netTransferTotal ?? totals?.transferTotal)}
                                </div>
                                {(totals?.expenseTransferTotal || 0) > 0 && (
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                        +{fmtMoney(totals?.transferTotal)} / -{fmtMoney(totals?.expenseTransferTotal)}
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="card" style={{ margin: 0, borderLeft: '4px solid #7c3aed', display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <CreditCard size={28} color="#7c3aed" />
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Tarjeta (Neto)</div>
                                <div style={{ fontSize: '1.45rem', fontWeight: 800 }}>
                                    {fmtMoney(totals?.netCardTotal ?? totals?.cardTotal)}
                                </div>
                            </div>
                        </div>
                        <div className="card" style={{ margin: 0, borderLeft: '4px solid #dc2626', display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <Receipt size={28} color="#dc2626" />
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Egresos Pagados</div>
                                <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#dc2626' }}>
                                    -{fmtMoney(totals?.expenseTotal)}
                                </div>
                                {(totals?.pendingExpenseCount || 0) > 0 && (
                                    <div style={{ fontSize: '0.72rem', color: '#b45309', fontWeight: 600 }}>
                                        Pendientes: {fmtMoney(totals?.pendingExpenseTotal)}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Product Breakdown Summary */}
                    {summary && summary.productBreakdown.length > 0 && (
                        <div className="card" style={{ marginBottom: '20px' }}>
                            <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Resumen de Productos Vendidos</h3>
                            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                {summary.productBreakdown.map((b) => (
                                    <div
                                        key={b.productName}
                                        style={{
                                            padding: '10px 14px',
                                            borderRadius: '8px',
                                            border: '1px solid var(--border-color)',
                                            backgroundColor: '#f8fafc',
                                        }}
                                    >
                                        <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{b.productName}</div>
                                        <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                                            <strong>{b.unitsSold}</strong> unid. • <strong style={{ color: '#16a34a' }}>{fmtMoney(b.totalAmount)}</strong>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Daily Passes Table (separated from Products & Memberships) */}
                    <div className="card" style={{ marginBottom: '16px', borderLeft: '4px solid #0284c7' }}>
                        <div className="flex-between" style={{ marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                            <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                                <Ticket size={18} color="#0284c7" /> Pases Diarios ({totals?.dailyPassCount || 0} pases)
                            </h3>
                            <strong style={{ color: '#0284c7' }}>{fmtMoney(totals?.dailyPassTotal)}</strong>
                        </div>
                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Fecha</th>
                                        <th>Pase</th>
                                        <th>Pago</th>
                                        <th>Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {dailyPassSaleItems.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} style={{ textAlign: 'center' }} className="text-muted">Sin pases diarios en este período.</td>
                                        </tr>
                                    ) : (
                                        dailyPassSaleItems.map((s) => {
                                            const mb = methodBadge(s.paymentMethod);
                                            return (
                                                <tr key={s.id} style={{ opacity: s.cancelled ? 0.45 : 1 }}>
                                                    <td className="text-muted" style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{formatDateTime(s.dateTime)}</td>
                                                    <td>
                                                        <div style={{ fontWeight: 600, fontSize: '0.88rem', textDecoration: s.cancelled ? 'line-through' : 'none' }}>
                                                            {s.quantity} × {s.productName}
                                                        </div>
                                                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                                            {s.soldBy ? `Por: ${s.soldBy}` : ''}{s.notes ? ` • ${s.notes}` : ''}
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <span className="badge" style={{ backgroundColor: s.cancelled ? '#991b1b' : mb.bg, color: '#fff', fontSize: '0.72rem' }}>
                                                            {s.cancelled ? 'Anulada' : mb.label}
                                                        </span>
                                                    </td>
                                                    <td style={{ fontWeight: 700, color: s.cancelled ? '#999' : '#0284c7' }}>{fmtMoney(s.totalAmount)}</td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Detailed Tables */}
                    <div className="grid-cols-2" style={{ alignItems: 'start' }}>
                        {/* Memberships Table */}
                        <div className="card">
                            <div className="flex-between" style={{ marginBottom: '12px' }}>
                                <h3 style={{ margin: 0 }}>Cobros de Membresías ({totals?.membershipCount || 0})</h3>
                                <strong style={{ color: '#16a34a' }}>{fmtMoney(totals?.membershipTotal)}</strong>
                            </div>
                            <div className="table-container">
                                <table className="table">
                                    <thead>
                                        <tr>
                                            <th>Fecha</th>
                                            <th>Cliente / Plan</th>
                                            <th>Pago</th>
                                            <th>Monto</th>
                                            {isAdmin && <th>Acción</th>}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {!summary || summary.membershipItems.length === 0 ? (
                                            <tr>
                                                <td colSpan={isAdmin ? 5 : 4} style={{ textAlign: 'center' }} className="text-muted">Sin cobros de membresías.</td>
                                            </tr>
                                        ) : (
                                            summary.membershipItems.map((m) => {
                                                const mb = methodBadge(m.paymentMethod);
                                                return (
                                                    <tr key={m.id} style={{ opacity: m.cancelled ? 0.5 : 1 }}>
                                                        <td className="text-muted" style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{formatDateTime(m.dateTime)}</td>
                                                        <td>
                                                            <div style={{ fontWeight: 600, fontSize: '0.88rem', textDecoration: m.cancelled ? 'line-through' : 'none' }}>
                                                                {m.customerName}
                                                            </div>
                                                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                                {m.planName}
                                                                {m.startDateDiffers && m.membershipStartDate && (
                                                                    <span style={{ color: '#d97706', fontWeight: 600 }}> • Inicio: {m.membershipStartDate}</span>
                                                                )}
                                                            </div>
                                                            {m.cancelled && m.cancelReason && (
                                                                <div style={{ fontSize: '0.73rem', color: '#991b1b', fontStyle: 'italic' }}>
                                                                    Motivo: {m.cancelReason}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td>
                                                            <span className="badge" style={{ backgroundColor: m.cancelled ? '#991b1b' : mb.bg, color: '#fff', fontSize: '0.72rem' }}>
                                                                {m.cancelled ? 'Anulada' : mb.label}
                                                            </span>
                                                        </td>
                                                        <td style={{ fontWeight: 700, color: m.cancelled ? '#999' : '#16a34a', textDecoration: m.cancelled ? 'line-through' : 'none' }}>
                                                            {fmtMoney(m.amountPaid)}
                                                        </td>
                                                        {isAdmin && (
                                                            <td>
                                                                {!m.cancelled && (
                                                                    <button
                                                                        type="button"
                                                                        className="btn-outline"
                                                                        style={{ padding: '4px 8px', fontSize: '0.76rem', borderColor: '#dc2626', color: '#dc2626' }}
                                                                        onClick={() => handleCancelMembershipTx(m.id, m.customerName, m.amountPaid)}
                                                                        title="Anular cobro erróneo de membresía (solo Admin)"
                                                                    >
                                                                        <Trash2 size={14} />
                                                                    </button>
                                                                )}
                                                            </td>
                                                        )}
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Product Sales Table */}
                        <div className="card">
                            <div className="flex-between" style={{ marginBottom: '12px' }}>
                                <h3 style={{ margin: 0 }}>Ventas de Productos ({totals?.productSalesCount || 0})</h3>
                                <strong style={{ color: '#16a34a' }}>{fmtMoney(totals?.productTotal)}</strong>
                            </div>
                            <div className="table-container">
                                <table className="table">
                                    <thead>
                                        <tr>
                                            <th>Fecha</th>
                                            <th>Producto</th>
                                            <th>Pago</th>
                                            <th>Total</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {!summary || summary.productSaleItems.length === 0 ? (
                                            <tr>
                                                <td colSpan={4} style={{ textAlign: 'center' }} className="text-muted">Sin ventas de productos.</td>
                                            </tr>
                                        ) : (
                                            summary.productSaleItems.map((s) => {
                                                const mb = methodBadge(s.paymentMethod);
                                                return (
                                                    <tr key={s.id} style={{ opacity: s.cancelled ? 0.45 : 1 }}>
                                                        <td className="text-muted" style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{formatDateTime(s.dateTime)}</td>
                                                        <td>
                                                            <div style={{ fontWeight: 600, fontSize: '0.88rem', textDecoration: s.cancelled ? 'line-through' : 'none' }}>
                                                                {s.quantity} × {s.productName}
                                                            </div>
                                                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                                                {s.soldBy ? `Por: ${s.soldBy}` : ''}{s.notes ? ` • ${s.notes}` : ''}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <span className="badge" style={{ backgroundColor: s.cancelled ? '#991b1b' : mb.bg, color: '#fff', fontSize: '0.72rem' }}>
                                                                {s.cancelled ? 'Anulada' : mb.label}
                                                            </span>
                                                        </td>
                                                        <td style={{ fontWeight: 700, color: s.cancelled ? '#999' : '#16a34a' }}>{fmtMoney(s.totalAmount)}</td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                    {/* Expenses & Internal Consumptions Detail */}
                    <div className="card" style={{ marginTop: '16px' }}>
                        <div className="flex-between" style={{ marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                            <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                                <Receipt size={18} color="#dc2626" /> Egresos y Gastos del Período ({totals?.expenseCount || 0} pagados)
                            </h3>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <strong style={{ color: '#dc2626' }}>-{fmtMoney(totals?.expenseTotal)}</strong>
                                <Link to="/expenses" className="btn-outline" style={{ padding: '5px 10px', fontSize: '0.8rem' }}>
                                    + Gestionar Egresos
                                </Link>
                            </div>
                        </div>
                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Fecha</th>
                                        <th>Categoría / Concepto</th>
                                        <th>Pago / Estado</th>
                                        <th>Monto</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {!summary?.expenseItems || summary.expenseItems.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} style={{ textAlign: 'center' }} className="text-muted">Sin egresos en estas fechas.</td>
                                        </tr>
                                    ) : (
                                        summary.expenseItems.map((ex) => {
                                            const mb = methodBadge(ex.paymentMethod);
                                            const isPending = ex.status === 'PENDIENTE';
                                            return (
                                                <tr key={ex.id} style={{ opacity: ex.cancelled ? 0.45 : 1 }}>
                                                    <td className="text-muted" style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{ex.expenseDate}</td>
                                                    <td>
                                                        <div style={{ fontWeight: 600, fontSize: '0.88rem', textDecoration: ex.cancelled ? 'line-through' : 'none' }}>
                                                            {ex.description}
                                                        </div>
                                                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                                            {ex.categoryName}{ex.vendorName ? ` • ${ex.vendorName}` : ''}{ex.recordedBy ? ` • Por: ${ex.recordedBy}` : ''}
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <span
                                                            className="badge"
                                                            style={{
                                                                backgroundColor: ex.cancelled ? '#991b1b' : isPending ? '#f59e0b' : mb.bg,
                                                                color: '#fff',
                                                                fontSize: '0.72rem',
                                                            }}
                                                        >
                                                            {ex.cancelled ? 'Anulado' : isPending ? 'Pendiente' : mb.label}
                                                        </span>
                                                    </td>
                                                    <td style={{ fontWeight: 700, color: ex.cancelled || isPending ? '#999' : '#dc2626' }}>
                                                        -{fmtMoney(ex.amount)}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {summary?.consumptionItems && summary.consumptionItems.length > 0 && (
                            <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
                                <div className="flex-between" style={{ marginBottom: '8px' }}>
                                    <strong style={{ fontSize: '0.9rem' }}>
                                        Consumos Internos / Mermas de Inventario ({totals?.consumptionUnits || 0} unid.)
                                    </strong>
                                    <span style={{ fontSize: '0.84rem', color: '#b45309', fontWeight: 600 }}>
                                        Costo est.: {fmtMoney(totals?.consumptionCostTotal)} (no suma a ventas)
                                    </span>
                                </div>
                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                    {summary.consumptionItems.filter((c) => !c.cancelled).map((c) => (
                                        <div key={c.id} style={{ padding: '6px 10px', borderRadius: '6px', backgroundColor: '#fffbeb', border: '1px solid #fde68a', fontSize: '0.8rem' }}>
                                            <strong>{c.quantity} × {c.productName}</strong> ({c.reason}) — {fmtMoney(c.totalCost)}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Admin: Recent Daily Close Email Reports */}
                    {isAdmin && (
                        <div className="card" style={{ marginTop: '16px' }}>
                            <div className="flex-between" style={{ marginBottom: '12px' }}>
                                <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                                    <Mail size={18} color="var(--primary-color)" /> Historial de Cierres Enviados por Correo
                                </h3>
                                <button className="btn-outline" style={{ padding: '5px 10px', fontSize: '0.8rem' }} onClick={fetchRecentReports}>
                                    Actualizar
                                </button>
                            </div>
                            <div className="table-container">
                                <table className="table">
                                    <thead>
                                        <tr>
                                            <th>Fecha Cierre</th>
                                            <th>Enviado</th>
                                            <th>Origen</th>
                                            <th>Destinatarios</th>
                                            <th>Total</th>
                                            <th>Estado</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentReports.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} style={{ textAlign: 'center' }} className="text-muted">
                                                    Aún no se han enviado cierres por correo.
                                                </td>
                                            </tr>
                                        ) : (
                                            recentReports.map((r) => (
                                                <tr key={r.id}>
                                                    <td style={{ fontWeight: 600 }}>{r.reportDate}</td>
                                                    <td className="text-muted" style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>{formatDateTime(r.sentAt)}</td>
                                                    <td>
                                                        <span className="badge dark" style={{ fontSize: '0.72rem' }}>
                                                            {r.triggerSource === 'CRON' ? 'Automático 10PM' : `Manual (${r.triggeredBy || 'admin'})`}
                                                        </span>
                                                    </td>
                                                    <td style={{ fontSize: '0.82rem' }}>{r.recipientEmails || '—'}</td>
                                                    <td style={{ fontWeight: 700, color: '#16a34a' }}>{fmtMoney(r.grandTotal)}</td>
                                                    <td>
                                                        <span className={`badge ${r.status === 'SENT' ? 'success' : 'danger'}`} style={{ fontSize: '0.74rem' }} title={r.errorMessage || ''}>
                                                            {r.status === 'SENT' ? 'Enviado' : 'Error'}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* Owner Equity Movements (if any in selected range) */}
                    {summary?.equityItems && summary.equityItems.length > 0 && (
                        <div className="card" style={{ marginTop: '20px', borderLeft: '4px solid #7c3aed' }}>
                            <h3 style={{ marginTop: 0, marginBottom: '10px', color: '#5b21b6' }}>
                                Movimientos Patrimoniales del Propietario (No afectan ventas ni gastos del negocio)
                            </h3>
                            <div className="table-container">
                                <table className="table">
                                    <thead>
                                        <tr><th>Fecha / Tipo</th><th>Propietario / Detalle</th><th>Medio</th><th>Monto</th></tr>
                                    </thead>
                                    <tbody>
                                        {summary.equityItems.map((eq) => {
                                            const isCap = eq.movementType === 'OWNER_CAPITAL';
                                            return (
                                                <tr key={eq.id} style={{ opacity: eq.cancelled ? 0.45 : 1 }}>
                                                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem' }}>
                                                        <span className="badge" style={{ backgroundColor: isCap ? '#16a34a' : '#7c3aed', color: '#fff', fontSize: '0.7rem' }}>
                                                            {isCap ? 'Aporte Capital' : 'Retiro Personal'}
                                                        </span>
                                                        <span className="text-muted" style={{ marginLeft: '6px' }}>{eq.movementDate}</span>
                                                    </td>
                                                    <td>
                                                        <strong style={{ textDecoration: eq.cancelled ? 'line-through' : 'none' }}>{eq.description}</strong>
                                                        <div className="text-muted" style={{ fontSize: '0.76rem' }}>{eq.ownerName}</div>
                                                    </td>
                                                    <td>{eq.paymentMethod}</td>
                                                    <td style={{ fontWeight: 800, color: isCap ? '#16a34a' : '#7c3aed' }}>
                                                        {isCap ? '+' : '-'}{fmtMoney(eq.amount)}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Modal: Email Daily Report Preview & Send */}
            {showEmailModal && (
                <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.65)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
                    <div className="card" style={{ width: '100%', maxWidth: '760px', maxHeight: '92vh', margin: 0, display: 'flex', flexDirection: 'column', borderRadius: '12px' }}>
                        <div className="flex-between" style={{ marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid var(--border-color)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <Eye size={19} color="var(--primary-color)" />
                                <h3 style={{ margin: 0 }}>Cierre Diario por Correo ({fromDate})</h3>
                            </div>
                            <button className="btn-outline" style={{ border: 'none', padding: '4px' }} onClick={() => setShowEmailModal(false)}>
                                <X size={20} />
                            </button>
                        </div>

                        {!emailConfigured && (
                            <div style={{ marginBottom: '10px', padding: '10px 12px', borderRadius: '8px', backgroundColor: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: '0.84rem' }}>
                                <strong>Aviso:</strong> <code>RESEND_API_KEY</code> aún no está configurada en este entorno. Puedes revisar la vista previa exacta del correo abajo; para enviarlo realmente, configura <code>RESEND_API_KEY</code> y <code>CASH_REPORT_RECIPIENTS</code>.
                            </div>
                        )}

                        <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', marginBottom: '12px', flexWrap: 'wrap' }}>
                            <div style={{ flex: 1, minWidth: '240px' }}>
                                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>
                                    Correo(s) destinatario(s) — separados por coma
                                </label>
                                <input
                                    className="form-input"
                                    style={{ margin: 0 }}
                                    placeholder="dueno@gmail.com"
                                    value={recipientInput}
                                    onChange={(e) => setRecipientInput(e.target.value)}
                                />
                            </div>
                            <button
                                className="btn-primary"
                                onClick={handleSendDailyReport}
                                disabled={isSendingEmail || isLoadingPreview}
                                style={{ padding: '12px 16px', gap: '6px' }}
                            >
                                <Send size={15} /> {isSendingEmail ? 'Enviando...' : 'Enviar Cierre Ahora'}
                            </button>
                        </div>

                        {emailFeedback && (
                            <div
                                style={{
                                    marginBottom: '10px',
                                    padding: '10px 12px',
                                    borderRadius: '8px',
                                    fontSize: '0.86rem',
                                    fontWeight: 500,
                                    backgroundColor: emailFeedback.type === 'ok' ? '#dcfce7' : '#fee2e2',
                                    color: emailFeedback.type === 'ok' ? '#166534' : '#991b1b',
                                }}
                            >
                                {emailFeedback.text}
                            </div>
                        )}

                        <div style={{ flex: 1, minHeight: '380px', border: '1px solid var(--border-color)', borderRadius: '8px', overflow: 'hidden', backgroundColor: '#f4f4f5' }}>
                            {isLoadingPreview ? (
                                <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>Generando vista previa del correo...</div>
                            ) : (
                                <iframe
                                    title="Vista previa cierre de caja"
                                    srcDoc={previewHtml}
                                    sandbox=""
                                    style={{ width: '100%', height: '100%', minHeight: '420px', border: 'none' }}
                                />
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
