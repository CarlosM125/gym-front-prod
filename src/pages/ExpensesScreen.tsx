import { useCallback, useEffect, useState } from 'react';
import {
    Receipt,
    Plus,
    RefreshCw,
    Trash2,
    CheckCircle2,
    CalendarClock,
    PackageMinus,
    Banknote,
    Clock,
    Building2,
    CreditCard,
    Power,
    Tag,
    Landmark,
} from 'lucide-react';
import OwnerEquityTab from '../components/finance/OwnerEquityTab';
import { apiClient } from '../api/client';
import { useBranchStore } from '../store/branchStore';
import { useAuthStore } from '../store/authStore';
import { getLocalTodayIso } from '../utils/dateUtils';
import { normalizeMoneyInput, formatMoneyOnBlur, parseMoneyInput } from '../utils/moneyInput';

interface ExpenseCategory {
    id: number;
    name: string;
    code: string;
    expenseGroup: string;
    description?: string;
    isActive: boolean;
}

interface ExpenseItem {
    id: number;
    expenseDate: string;
    expenseDateTime: string;
    branchId?: number;
    branchName?: string;
    categoryId?: number;
    categoryName: string;
    description: string;
    vendorName?: string;
    invoiceNumber?: string;
    amount: number;
    paymentMethod: string;
    status: 'PAGADO' | 'PENDIENTE';
    billingPeriod?: string;
    recordedBy?: string;
    notes?: string;
    cancelled: boolean;
}

interface ExpenseSummary {
    paidTotal: number;
    paidCount: number;
    pendingTotal: number;
    pendingCount: number;
    cashPaid: number;
    transferPaid: number;
    cardPaid: number;
    byCategory: Array<{ categoryName: string; count: number; totalAmount: number }>;
}

interface RecurringItem {
    id: number;
    name: string;
    categoryId?: number;
    categoryName?: string;
    branchId?: number;
    branchName?: string;
    vendorName?: string;
    defaultAmount: number;
    paymentMethod: string;
    dayOfMonth: number;
    notes?: string;
    isActive: boolean;
    periodStatus: 'NOT_GENERATED' | 'PENDIENTE' | 'PAGADO';
    generatedExpenseId?: number;
}

interface ProductItem {
    id: number;
    name: string;
    category: string;
    price: number;
    cost?: number;
    trackStock: boolean;
    stock: number;
    isActive: boolean;
}

interface ConsumptionItem {
    id: number;
    consumptionDate: string;
    consumptionDateTime: string;
    productId: number;
    productName: string;
    category?: string;
    quantity: number;
    unitCost: number;
    totalCost: number;
    reason: 'CONSUMO_INTERNO' | 'CORTESIA' | 'MERMA';
    branchName?: string;
    recordedBy?: string;
    notes?: string;
    cancelled: boolean;
}

const fmtMoney = (v?: number) => `$${Number(v || 0).toFixed(2)}`;

const getApiErrorMessage = (err: unknown, fallback: string): string => {
    if (err && typeof err === 'object' && 'response' in err) {
        const resp = (err as { response?: { data?: { message?: string } } }).response;
        if (resp?.data?.message) return resp.data.message;
    }
    return fallback;
};

const getCurrentMonthStartIso = () => {
    const today = getLocalTodayIso();
    return `${today.slice(0, 7)}-01`;
};

const getCurrentPeriod = () => getLocalTodayIso().slice(0, 7);

export default function ExpensesScreen() {
    const { branches, fetchBranches } = useBranchStore();
    const { user } = useAuthStore();
    const isAdmin = user?.role === 'ADMIN_TI' || user?.role === 'ADMIN_GYM';
    const todayIso = getLocalTodayIso();

    const [activeTab, setActiveTab] = useState<'EXPENSES' | 'RECURRING' | 'CONSUMPTIONS' | 'EQUITY'>('EXPENSES');
    const [toast, setToast] = useState<string | null>(null);

    // Shared data
    const [categories, setCategories] = useState<ExpenseCategory[]>([]);
    const [products, setProducts] = useState<ProductItem[]>([]);

    // Tab 1: Expenses filter & list
    const [fromDate, setFromDate] = useState(getCurrentMonthStartIso);
    const [toDate, setToDate] = useState(todayIso);
    const [filterBranchId, setFilterBranchId] = useState('');
    const [filterCategoryId, setFilterCategoryId] = useState('');
    const [filterStatus, setFilterStatus] = useState<'ALL' | 'PAGADO' | 'PENDIENTE'>('ALL');
    const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
    const [summary, setSummary] = useState<ExpenseSummary | null>(null);
    const [isLoadingExpenses, setIsLoadingExpenses] = useState(false);

    // Tab 1: New Expense form
    const [expDate, setExpDate] = useState(todayIso);
    const [expCategoryId, setExpCategoryId] = useState('');
    const [expBranchId, setExpBranchId] = useState('');
    const [expDescription, setExpDescription] = useState('');
    const [expVendor, setExpVendor] = useState('');
    const [expInvoice, setExpInvoice] = useState('');
    const [expAmount, setExpAmount] = useState('');
    const [expMethod, setExpMethod] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA'>('EFECTIVO');
    const [expStatus, setExpStatus] = useState<'PAGADO' | 'PENDIENTE'>('PAGADO');
    const [expNotes, setExpNotes] = useState('');
    const [isSavingExpense, setIsSavingExpense] = useState(false);

    // Optional quick category creator (Admin)
    const [showNewCat, setShowNewCat] = useState(false);
    const [newCatName, setNewCatName] = useState('');
    const [newCatGroup, setNewCatGroup] = useState<'FIXED' | 'OPERATING' | 'CONSUMPTION'>('OPERATING');

    // Tab 2: Recurring Fixed Expenses
    const [billingPeriod, setBillingPeriod] = useState(getCurrentPeriod);
    const [recurringList, setRecurringList] = useState<RecurringItem[]>([]);
    const [recName, setRecName] = useState('');
    const [recCategoryId, setRecCategoryId] = useState('');
    const [recBranchId, setRecBranchId] = useState('');
    const [recVendor, setRecVendor] = useState('');
    const [recAmount, setRecAmount] = useState('');
    const [recMethod, setRecMethod] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA'>('TRANSFERENCIA');
    const [recDay, setRecDay] = useState('1');
    const [recNotes, setRecNotes] = useState('');
    const [isGeneratingRec, setIsGeneratingRec] = useState(false);

    // Tab 3: Internal Product Consumptions / Spoilage
    const [consumptions, setConsumptions] = useState<ConsumptionItem[]>([]);
    const [consProductId, setConsProductId] = useState('');
    const [consQty, setConsQty] = useState('1');
    const [consReason, setConsReason] = useState<'CONSUMO_INTERNO' | 'CORTESIA' | 'MERMA'>('CONSUMO_INTERNO');
    const [consUnitCost, setConsUnitCost] = useState('');
    const [consDate, setConsDate] = useState(todayIso);
    const [consBranchId, setConsBranchId] = useState('');
    const [consNotes, setConsNotes] = useState('');
    const [isSavingCons, setIsSavingCons] = useState(false);

    useEffect(() => {
        fetchBranches();
    }, [fetchBranches]);

    useEffect(() => {
        if (branches.length > 0) {
            const firstId = branches[0].id.toString();
            if (!expBranchId) setExpBranchId(firstId);
            if (!recBranchId) setRecBranchId(firstId);
            if (!consBranchId) setConsBranchId(firstId);
        }
    }, [branches, expBranchId, recBranchId, consBranchId]);

    const fetchCategories = useCallback(async () => {
        try {
            const res = await apiClient.get('/finance/categories');
            if (res.data?.success) {
                const list: ExpenseCategory[] = res.data.data || [];
                setCategories(list);
                if (list.length > 0) {
                    setExpCategoryId((prev) => prev || list[0].id.toString());
                    const rentCat = list.find((c) => c.code === 'RENT') || list[0];
                    setRecCategoryId((prev) => prev || rentCat.id.toString());
                }
            }
        } catch (err) {
            console.error('Error loading expense categories', err);
        }
    }, []);

    const fetchProducts = useCallback(async () => {
        try {
            const res = await apiClient.get('/products');
            if (res.data?.success) {
                const list: ProductItem[] = (res.data.data || []).filter((p: ProductItem) => p.isActive);
                setProducts(list);
                if (list.length > 0) {
                    setConsProductId((prev) => prev || list[0].id.toString());
                }
            }
        } catch (err) {
            console.error('Error loading products', err);
        }
    }, []);

    const fetchExpenses = useCallback(async () => {
        if (fromDate > toDate) return;
        setIsLoadingExpenses(true);
        try {
            const params: Record<string, string> = { fromDate, toDate };
            if (filterBranchId) params.branchId = filterBranchId;
            if (filterCategoryId) params.categoryId = filterCategoryId;
            if (filterStatus !== 'ALL') params.status = filterStatus;

            const summaryParams: Record<string, string> = { fromDate, toDate };
            if (filterBranchId) summaryParams.branchId = filterBranchId;

            const [listRes, sumRes] = await Promise.all([
                apiClient.get('/finance/expenses', { params }),
                apiClient.get('/finance/expenses/summary', { params: summaryParams }),
            ]);
            if (listRes.data?.success) setExpenses(listRes.data.data || []);
            if (sumRes.data?.success) setSummary(sumRes.data.data || null);
        } catch (err) {
            console.error('Error loading expenses', err);
        } finally {
            setIsLoadingExpenses(false);
        }
    }, [fromDate, toDate, filterBranchId, filterCategoryId, filterStatus]);

    const fetchRecurring = useCallback(async () => {
        try {
            const res = await apiClient.get('/finance/recurring', { params: { period: billingPeriod } });
            if (res.data?.success) setRecurringList(res.data.data || []);
        } catch (err) {
            console.error('Error loading recurring expenses', err);
        }
    }, [billingPeriod]);

    const fetchConsumptions = useCallback(async () => {
        if (fromDate > toDate) return;
        try {
            const params: Record<string, string> = { fromDate, toDate };
            if (filterBranchId) params.branchId = filterBranchId;
            const res = await apiClient.get('/finance/consumptions', { params });
            if (res.data?.success) setConsumptions(res.data.data || []);
        } catch (err) {
            console.error('Error loading consumptions', err);
        }
    }, [fromDate, toDate, filterBranchId]);

    useEffect(() => {
        fetchCategories();
        fetchProducts();
    }, [fetchCategories, fetchProducts]);

    useEffect(() => {
        fetchExpenses();
        fetchConsumptions();
    }, [fetchExpenses, fetchConsumptions]);

    useEffect(() => {
        fetchRecurring();
    }, [fetchRecurring]);

    useEffect(() => {
        const selected = products.find((p) => p.id === Number(consProductId));
        if (selected) {
            setConsUnitCost(selected.cost != null ? formatMoneyOnBlur(selected.cost) : '');
        }
    }, [consProductId, products]);

    const handleRegisterExpense = async () => {
        const parsedAmt = parseMoneyInput(expAmount);
        if (!expDescription.trim() || parsedAmt === null || parsedAmt <= 0) {
            return alert('Ingresa una descripción y un monto válido mayor a 0.');
        }
        setIsSavingExpense(true);
        setToast(null);
        try {
            const res = await apiClient.post('/finance/expenses', {
                expenseDate: expDate,
                categoryId: expCategoryId ? Number(expCategoryId) : null,
                branchId: expBranchId ? Number(expBranchId) : null,
                description: expDescription.trim(),
                vendorName: expVendor.trim() || null,
                invoiceNumber: expInvoice.trim() || null,
                amount: parsedAmt,
                paymentMethod: expMethod,
                status: expStatus,
                notes: expNotes.trim() || null,
            });
            if (res.data?.success) {
                setToast(`✓ Egreso registrado: ${expDescription.trim()} (${fmtMoney(parsedAmt)} • ${expStatus})`);
                setExpDescription('');
                setExpVendor('');
                setExpInvoice('');
                setExpAmount('');
                setExpNotes('');
                fetchExpenses();
                fetchRecurring();
            }
        } catch (err: unknown) {
            alert(getApiErrorMessage(err, 'Error al registrar egreso'));
        } finally {
            setIsSavingExpense(false);
        }
    };

    const handleCreateCategory = async () => {
        if (!newCatName.trim()) return alert('Escribe el nombre de la categoría');
        try {
            const res = await apiClient.post('/finance/categories', {
                name: newCatName.trim(),
                expenseGroup: newCatGroup,
            });
            if (res.data?.success) {
                setNewCatName('');
                setShowNewCat(false);
                await fetchCategories();
                setExpCategoryId(res.data.data.id.toString());
            }
        } catch (err: unknown) {
            alert(getApiErrorMessage(err, 'No se pudo crear la categoría'));
        }
    };

    const handleMarkPaid = async (item: ExpenseItem) => {
        if (!confirm(`¿Marcar "${item.description}" (${fmtMoney(item.amount)}) como PAGADO con fecha de hoy?`)) return;
        try {
            const res = await apiClient.put(`/finance/expenses/${item.id}/pay`, {
                paymentMethod: item.paymentMethod,
                paidDate: getLocalTodayIso(),
            });
            if (res.data?.success) {
                setToast(`✓ Pagado: ${item.description} (${fmtMoney(item.amount)})`);
                fetchExpenses();
                fetchRecurring();
            }
        } catch (err: unknown) {
            alert(getApiErrorMessage(err, 'No se pudo actualizar el pago'));
        }
    };

    const handleCancelExpense = async (item: ExpenseItem) => {
        if (!confirm(`¿Anular el egreso "${item.description}" (${fmtMoney(item.amount)})?`)) return;
        try {
            const res = await apiClient.put(`/finance/expenses/${item.id}/cancel`);
            if (res.data?.success) {
                fetchExpenses();
                fetchRecurring();
            }
        } catch (err: unknown) {
            alert(getApiErrorMessage(err, 'No se pudo anular el egreso'));
        }
    };

    const handleCreateRecurring = async () => {
        const parsedAmt = parseMoneyInput(recAmount);
        if (!recName.trim() || parsedAmt === null || parsedAmt <= 0) {
            return alert('Nombre y monto mensual válido son obligatorios.');
        }
        try {
            const res = await apiClient.post('/finance/recurring', {
                name: recName.trim(),
                categoryId: recCategoryId ? Number(recCategoryId) : null,
                branchId: recBranchId ? Number(recBranchId) : null,
                vendorName: recVendor.trim() || null,
                defaultAmount: parsedAmt,
                paymentMethod: recMethod,
                dayOfMonth: Number(recDay) || 1,
                notes: recNotes.trim() || null,
            });
            if (res.data?.success) {
                setToast(`✓ Gasto fijo creado: ${recName.trim()} (${fmtMoney(parsedAmt)}/mes)`);
                setRecName('');
                setRecVendor('');
                setRecAmount('');
                setRecNotes('');
                fetchRecurring();
            }
        } catch (err: unknown) {
            alert(getApiErrorMessage(err, 'No se pudo crear el gasto fijo'));
        }
    };

    const handleToggleRecurring = async (item: RecurringItem) => {
        try {
            await apiClient.put(`/finance/recurring/${item.id}`, { isActive: !item.isActive });
            fetchRecurring();
        } catch {
            alert('No se pudo actualizar la plantilla');
        }
    };

    const handleGenerateRecurring = async () => {
        setIsGeneratingRec(true);
        try {
            const res = await apiClient.post('/finance/recurring/generate', null, {
                params: { period: billingPeriod },
            });
            if (res.data?.success) {
                const { generatedCount, skippedCount } = res.data.data;
                setToast(`✓ Período ${billingPeriod}: ${generatedCount} gasto(s) generado(s) como PENDIENTE (${skippedCount} ya existían).`);
                fetchRecurring();
                fetchExpenses();
            }
        } catch (err: unknown) {
            alert(getApiErrorMessage(err, 'Error al generar gastos fijos'));
        } finally {
            setIsGeneratingRec(false);
        }
    };

    const handleRegisterConsumption = async () => {
        if (!consProductId) return alert('Selecciona un producto.');
        const qty = Number(consQty);
        if (!Number.isInteger(qty) || qty <= 0) return alert('Ingresa una cantidad válida.');
        const parsedCost = consUnitCost.trim() ? parseMoneyInput(consUnitCost) : null;

        setIsSavingCons(true);
        setToast(null);
        try {
            const res = await apiClient.post('/finance/consumptions', {
                productId: Number(consProductId),
                quantity: qty,
                reason: consReason,
                unitCost: parsedCost,
                consumptionDate: consDate,
                branchId: consBranchId ? Number(consBranchId) : null,
                notes: consNotes.trim() || null,
            });
            if (res.data?.success) {
                const c = res.data.data;
                setToast(`✓ Consumo registrado: ${c.quantity} × ${c.productName} (${c.reason})`);
                setConsQty('1');
                setConsNotes('');
                fetchConsumptions();
                fetchProducts();
            }
        } catch (err: unknown) {
            alert(getApiErrorMessage(err, 'Error al registrar consumo interno'));
        } finally {
            setIsSavingCons(false);
        }
    };

    const handleCancelConsumption = async (item: ConsumptionItem) => {
        if (!confirm(`¿Anular este consumo (${item.quantity} × ${item.productName})? Si controla stock, se devolverán las unidades.`)) return;
        try {
            const res = await apiClient.put(`/finance/consumptions/${item.id}/cancel`);
            if (res.data?.success) {
                fetchConsumptions();
                fetchProducts();
            }
        } catch {
            alert('No se pudo anular el consumo');
        }
    };

    const reasonLabel = (r: string) => {
        if (r === 'CORTESIA') return { text: 'Cortesía', bg: '#2563eb' };
        if (r === 'MERMA') return { text: 'Merma / Daño', bg: '#dc2626' };
        return { text: 'Consumo Interno', bg: '#d97706' };
    };

    const methodLabel = (m: string) => {
        if (m === 'EFECTIVO') return 'Efectivo';
        if (m === 'TRANSFERENCIA') return 'Transferencia';
        if (m === 'TARJETA') return 'Tarjeta';
        return m;
    };

    const selectedConsProduct = products.find((p) => p.id === Number(consProductId));
    const totalConsumptionCost = consumptions
        .filter((c) => !c.cancelled)
        .reduce((acc, c) => acc + (c.totalCost || 0), 0);
    const totalConsumptionUnits = consumptions
        .filter((c) => !c.cancelled)
        .reduce((acc, c) => acc + (c.quantity || 0), 0);

    return (
        <div>
            <div className="flex-between" style={{ marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                    <h1 className="page-title" style={{ marginBottom: '4px' }}>Egresos, Renta y Consumos</h1>
                    <p className="page-subtitle" style={{ margin: 0 }}>
                        Controla gastos operativos, arriendo/servicios fijos mensuales y consumos internos para cuadrar tu caja neta real
                    </p>
                </div>
                <button
                    className="btn-outline"
                    onClick={() => {
                        fetchExpenses();
                        fetchRecurring();
                        fetchConsumptions();
                        fetchProducts();
                    }}
                    disabled={isLoadingExpenses}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                    <RefreshCw size={16} className={isLoadingExpenses ? 'spin-icon' : ''} /> Actualizar
                </button>
            </div>

            {toast && (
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
                        gap: '10px',
                    }}
                >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <CheckCircle2 size={18} /> {toast}
                    </span>
                    <button className="btn-outline" style={{ padding: '4px 8px', fontSize: '0.78rem' }} onClick={() => setToast(null)}>
                        OK
                    </button>
                </div>
            )}

            {/* Tabs */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', borderBottom: '1px solid var(--border-color)', overflowX: 'auto' }}>
                <button
                    className="btn-outline"
                    style={{
                        border: 'none',
                        borderRadius: 0,
                        borderBottom: activeTab === 'EXPENSES' ? '3px solid var(--primary-color)' : '3px solid transparent',
                        color: activeTab === 'EXPENSES' ? 'var(--primary-color)' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        whiteSpace: 'nowrap',
                    }}
                    onClick={() => setActiveTab('EXPENSES')}
                >
                    <Receipt size={17} /> Egresos y Gastos ({fmtMoney(summary?.paidTotal)})
                </button>
                <button
                    className="btn-outline"
                    style={{
                        border: 'none',
                        borderRadius: 0,
                        borderBottom: activeTab === 'RECURRING' ? '3px solid var(--primary-color)' : '3px solid transparent',
                        color: activeTab === 'RECURRING' ? 'var(--primary-color)' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        whiteSpace: 'nowrap',
                    }}
                    onClick={() => setActiveTab('RECURRING')}
                >
                    <CalendarClock size={17} /> Gastos Fijos / Renta ({recurringList.filter((r) => r.isActive).length})
                </button>
                <button
                    className="btn-outline"
                    style={{
                        border: 'none',
                        borderRadius: 0,
                        borderBottom: activeTab === 'CONSUMPTIONS' ? '3px solid var(--primary-color)' : '3px solid transparent',
                        color: activeTab === 'CONSUMPTIONS' ? 'var(--primary-color)' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        whiteSpace: 'nowrap',
                    }}
                    onClick={() => setActiveTab('CONSUMPTIONS')}
                >
                    <PackageMinus size={17} /> Consumos Internos / Mermas ({totalConsumptionUnits})
                </button>
                {isAdmin && (
                    <button
                        className="btn-outline"
                        style={{
                            border: 'none',
                            borderRadius: 0,
                            borderBottom: activeTab === 'EQUITY' ? '3px solid #7c3aed' : '3px solid transparent',
                            color: activeTab === 'EQUITY' ? '#7c3aed' : 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            whiteSpace: 'nowrap',
                        }}
                        onClick={() => setActiveTab('EQUITY')}
                    >
                        <Landmark size={17} /> Retiros Propietario (Patrimonial)
                    </button>
                )}
            </div>

            {/* TAB 1: EXPENSES */}
            {activeTab === 'EXPENSES' && (
                <div>
                    {/* KPI Summary */}
                    <div className="grid-cols-4" style={{ marginBottom: '20px' }}>
                        <div className="card" style={{ margin: 0, borderLeft: '4px solid #dc2626', display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <Receipt size={26} color="#dc2626" />
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Egresos Pagados ({summary?.paidCount || 0})</div>
                                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#dc2626' }}>{fmtMoney(summary?.paidTotal)}</div>
                            </div>
                        </div>
                        <div className="card" style={{ margin: 0, borderLeft: '4px solid #d97706', display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <Clock size={26} color="#d97706" />
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Pendientes por Pagar ({summary?.pendingCount || 0})</div>
                                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#b45309' }}>{fmtMoney(summary?.pendingTotal)}</div>
                            </div>
                        </div>
                        <div className="card" style={{ margin: 0, borderLeft: '4px solid #16a34a', display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <Banknote size={26} color="#16a34a" />
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Salidas en Efectivo</div>
                                <div style={{ fontSize: '1.4rem', fontWeight: 800 }}>{fmtMoney(summary?.cashPaid)}</div>
                            </div>
                        </div>
                        <div className="card" style={{ margin: 0, borderLeft: '4px solid #2563eb', display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <Building2 size={26} color="#2563eb" />
                            <div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Transferencia / Tarjeta</div>
                                <div style={{ fontSize: '1.4rem', fontWeight: 800 }}>
                                    {fmtMoney((summary?.transferPaid || 0) + (summary?.cardPaid || 0))}
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="grid-cols-2" style={{ alignItems: 'start', marginBottom: '20px' }}>
                        {/* Left: Register Expense Form */}
                        <div className="card" style={{ margin: 0 }}>
                            <div className="flex-between" style={{ marginBottom: '12px' }}>
                                <h3 style={{ margin: 0 }}>Registrar Egreso / Gasto</h3>
                                {isAdmin && (
                                    <button
                                        type="button"
                                        className="btn-outline"
                                        style={{ padding: '4px 10px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                        onClick={() => setShowNewCat((v) => !v)}
                                    >
                                        <Tag size={13} /> {showNewCat ? 'Cerrar' : '+ Categoría'}
                                    </button>
                                )}
                            </div>

                            {showNewCat && isAdmin && (
                                <div style={{ padding: '10px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '14px' }}>
                                    <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '8px' }}>Nueva Categoría de Gasto</div>
                                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                        <input
                                            className="form-input"
                                            style={{ margin: 0, flex: 1, minWidth: '150px' }}
                                            placeholder="Ej. Seguridad / Alarmas"
                                            value={newCatName}
                                            onChange={(e) => setNewCatName(e.target.value)}
                                        />
                                        <select
                                            className="form-input"
                                            style={{ margin: 0, width: '145px' }}
                                            value={newCatGroup}
                                            onChange={(e) => setNewCatGroup(e.target.value as 'FIXED' | 'OPERATING' | 'CONSUMPTION')}
                                        >
                                            <option value="OPERATING">Operativo</option>
                                            <option value="FIXED">Gasto Fijo</option>
                                            <option value="CONSUMPTION">Consumo</option>
                                        </select>
                                        <button type="button" className="btn-primary" style={{ padding: '8px 12px' }} onClick={handleCreateCategory}>
                                            Guardar
                                        </button>
                                    </div>
                                </div>
                            )}

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Categoría *</label>
                                    <select className="form-input" value={expCategoryId} onChange={(e) => setExpCategoryId(e.target.value)}>
                                        {categories.map((c) => (
                                            <option key={c.id} value={c.id}>{c.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Fecha *</label>
                                    <input type="date" className="form-input" value={expDate} onChange={(e) => setExpDate(e.target.value)} />
                                </div>
                            </div>

                            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Descripción / Concepto *</label>
                            <input
                                className="form-input"
                                placeholder="Ej. Pago arriendo mes diciembre / Botellones agua / Arreglo caminadora"
                                value={expDescription}
                                onChange={(e) => setExpDescription(e.target.value)}
                            />

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Monto ($) *</label>
                                    <input
                                        className="form-input"
                                        type="text"
                                        inputMode="decimal"
                                        placeholder="Ej. 25.50 (acepta . o ,)"
                                        value={expAmount}
                                        onChange={(e) => setExpAmount(normalizeMoneyInput(e.target.value))}
                                        onBlur={() => setExpAmount((prev) => formatMoneyOnBlur(prev))}
                                    />
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Estado</label>
                                    <select className="form-input" value={expStatus} onChange={(e) => setExpStatus(e.target.value as 'PAGADO' | 'PENDIENTE')}>
                                        <option value="PAGADO">Pagado ahora (sale de caja)</option>
                                        <option value="PENDIENTE">Pendiente por pagar</option>
                                    </select>
                                </div>
                            </div>

                            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '6px' }}>Método de Pago</label>
                            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                                {(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'] as const).map((m) => (
                                    <button
                                        key={m}
                                        type="button"
                                        className={expMethod === m ? 'btn-primary' : 'btn-outline'}
                                        style={{ flex: 1, padding: '8px 6px', fontSize: '0.84rem' }}
                                        onClick={() => setExpMethod(m)}
                                    >
                                        {methodLabel(m)}
                                    </button>
                                ))}
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                <input
                                    className="form-input"
                                    placeholder="Proveedor / Beneficiario (opc.)"
                                    value={expVendor}
                                    onChange={(e) => setExpVendor(e.target.value)}
                                />
                                <input
                                    className="form-input"
                                    placeholder="N° Factura / Recibo (opc.)"
                                    value={expInvoice}
                                    onChange={(e) => setExpInvoice(e.target.value)}
                                />
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                <select className="form-input" value={expBranchId} onChange={(e) => setExpBranchId(e.target.value)}>
                                    <option value="">Todas / General</option>
                                    {branches.map((b) => (
                                        <option key={b.id} value={b.id}>{b.name}</option>
                                    ))}
                                </select>
                                <input
                                    className="form-input"
                                    placeholder="Nota adicional (opc.)"
                                    value={expNotes}
                                    onChange={(e) => setExpNotes(e.target.value)}
                                />
                            </div>

                            <button
                                className="btn-primary"
                                style={{ width: '100%', padding: '12px', gap: '6px' }}
                                onClick={handleRegisterExpense}
                                disabled={isSavingExpense}
                            >
                                <Plus size={16} /> {isSavingExpense ? 'Guardando...' : 'Registrar Egreso'}
                            </button>
                        </div>

                        {/* Right: Filters + Category Breakdown */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            <div className="card" style={{ margin: 0 }}>
                                <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Filtrar Período</h3>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>DESDE</label>
                                        <input type="date" className="form-input" value={fromDate} max={toDate} onChange={(e) => setFromDate(e.target.value)} />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>HASTA</label>
                                        <input type="date" className="form-input" value={toDate} min={fromDate} onChange={(e) => setToDate(e.target.value)} />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>CATEGORÍA</label>
                                        <select className="form-input" value={filterCategoryId} onChange={(e) => setFilterCategoryId(e.target.value)}>
                                            <option value="">Todas</option>
                                            {categories.map((c) => (
                                                <option key={c.id} value={c.id}>{c.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>ESTADO</label>
                                        <select className="form-input" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as 'ALL' | 'PAGADO' | 'PENDIENTE')}>
                                            <option value="ALL">Todos</option>
                                            <option value="PAGADO">Pagados</option>
                                            <option value="PENDIENTE">Pendientes</option>
                                        </select>
                                    </div>
                                </div>
                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                    <select className="form-input" style={{ margin: 0, flex: 1, minWidth: '150px' }} value={filterBranchId} onChange={(e) => setFilterBranchId(e.target.value)}>
                                        <option value="">Todas las sucursales</option>
                                        {branches.map((b) => (
                                            <option key={b.id} value={b.id}>{b.name}</option>
                                        ))}
                                    </select>
                                    <button className="btn-outline" style={{ padding: '9px 12px', fontSize: '0.82rem' }} onClick={() => { setFromDate(todayIso); setToDate(todayIso); }}>
                                        Hoy
                                    </button>
                                    <button className="btn-outline" style={{ padding: '9px 12px', fontSize: '0.82rem' }} onClick={() => { setFromDate(getCurrentMonthStartIso()); setToDate(todayIso); }}>
                                        Este Mes
                                    </button>
                                </div>
                            </div>

                            <div className="card" style={{ margin: 0 }}>
                                <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Resumen Pagado por Categoría</h3>
                                {!summary || summary.byCategory.length === 0 ? (
                                    <p className="text-muted" style={{ margin: 0, fontSize: '0.88rem' }}>Sin egresos pagados en este rango.</p>
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        {summary.byCategory.map((cat) => {
                                            const pct = summary.paidTotal > 0 ? Math.round((cat.totalAmount / summary.paidTotal) * 100) : 0;
                                            return (
                                                <div key={cat.categoryName} style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                                                    <div className="flex-between" style={{ fontSize: '0.88rem', marginBottom: '4px' }}>
                                                        <span style={{ fontWeight: 600 }}>{cat.categoryName} ({cat.count})</span>
                                                        <span style={{ fontWeight: 700, color: '#dc2626' }}>{fmtMoney(cat.totalAmount)} ({pct}%)</span>
                                                    </div>
                                                    <div style={{ height: '6px', backgroundColor: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                                                        <div style={{ width: `${pct}%`, height: '100%', backgroundColor: 'var(--primary-color)' }} />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Expenses Table */}
                    <div className="card">
                        <div className="flex-between" style={{ marginBottom: '12px' }}>
                            <h3 style={{ margin: 0 }}>Listado de Egresos ({expenses.length})</h3>
                            <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                                {fromDate} → {toDate}
                            </span>
                        </div>
                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Fecha</th>
                                        <th>Concepto / Categoría</th>
                                        <th>Pago</th>
                                        <th>Estado</th>
                                        <th>Monto</th>
                                        <th>Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {expenses.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} style={{ textAlign: 'center' }} className="text-muted">
                                                No hay egresos registrados en este período.
                                            </td>
                                        </tr>
                                    ) : (
                                        expenses.map((e) => (
                                            <tr key={e.id} style={{ opacity: e.cancelled ? 0.45 : 1 }}>
                                                <td className="text-muted" style={{ whiteSpace: 'nowrap', fontSize: '0.85rem' }}>{e.expenseDate}</td>
                                                <td>
                                                    <div style={{ fontWeight: 600, textDecoration: e.cancelled ? 'line-through' : 'none' }}>{e.description}</div>
                                                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                        <span className="badge dark" style={{ fontSize: '0.7rem', marginRight: '6px' }}>{e.categoryName}</span>
                                                        {e.vendorName ? `${e.vendorName} • ` : ''}
                                                        {e.invoiceNumber ? `Doc: ${e.invoiceNumber} • ` : ''}
                                                        {e.recordedBy ? `Por: ${e.recordedBy}` : ''}
                                                    </div>
                                                </td>
                                                <td style={{ fontSize: '0.85rem' }}>{methodLabel(e.paymentMethod)}</td>
                                                <td>
                                                    {e.cancelled ? (
                                                        <span className="badge danger" style={{ fontSize: '0.74rem' }}>Anulado</span>
                                                    ) : e.status === 'PENDIENTE' ? (
                                                        <span className="badge" style={{ backgroundColor: '#f59e0b', color: '#fff', fontSize: '0.74rem' }}>Pendiente</span>
                                                    ) : (
                                                        <span className="badge success" style={{ fontSize: '0.74rem' }}>Pagado</span>
                                                    )}
                                                </td>
                                                <td style={{ fontWeight: 700, color: e.cancelled ? '#999' : '#dc2626', whiteSpace: 'nowrap' }}>
                                                    -{fmtMoney(e.amount)}
                                                </td>
                                                <td>
                                                    {!e.cancelled && (
                                                        <div style={{ display: 'flex', gap: '6px' }}>
                                                            {e.status === 'PENDIENTE' && (
                                                                <button
                                                                    className="btn-primary"
                                                                    style={{ padding: '4px 9px', fontSize: '0.76rem', backgroundColor: '#16a34a' }}
                                                                    onClick={() => handleMarkPaid(e)}
                                                                    title="Marcar como pagado hoy"
                                                                >
                                                                    Pagar
                                                                </button>
                                                            )}
                                                            <button
                                                                className="btn-outline"
                                                                style={{ padding: '4px 8px', fontSize: '0.76rem', borderColor: '#dc2626', color: '#dc2626' }}
                                                                onClick={() => handleCancelExpense(e)}
                                                                title="Anular egreso"
                                                            >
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

            {/* TAB 2: RECURRING FIXED EXPENSES (RENT / UTILITIES) */}
            {activeTab === 'RECURRING' && (
                <div>
                    <div className="card" style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                        <div>
                            <h3 style={{ margin: '0 0 4px 0' }}>Control Mensual de Gastos Fijos y Renta</h3>
                            <p className="text-muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                                Configura una vez tus pagos fijos (arriendo, internet, luz, agua) y genéralos cada mes con 1 clic como pendientes por pagar.
                            </p>
                        </div>
                        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <input
                                type="month"
                                className="form-input"
                                style={{ margin: 0, width: '165px' }}
                                value={billingPeriod}
                                onChange={(e) => setBillingPeriod(e.target.value)}
                            />
                            {isAdmin && (
                                <button
                                    className="btn-primary"
                                    onClick={handleGenerateRecurring}
                                    disabled={isGeneratingRec}
                                    style={{ gap: '6px' }}
                                >
                                    <CalendarClock size={16} />
                                    {isGeneratingRec ? 'Generando...' : `Generar Mes ${billingPeriod}`}
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="grid-cols-2" style={{ alignItems: 'start' }}>
                        {isAdmin && (
                            <div className="card" style={{ margin: 0 }}>
                                <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Nueva Plantilla de Gasto Fijo</h3>
                                <input
                                    className="form-input"
                                    placeholder="Nombre (Ej. Arriendo Local Principal / Internet Fibra)"
                                    value={recName}
                                    onChange={(e) => setRecName(e.target.value)}
                                />
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                    <select className="form-input" value={recCategoryId} onChange={(e) => setRecCategoryId(e.target.value)}>
                                        {categories.map((c) => (
                                            <option key={c.id} value={c.id}>{c.name}</option>
                                        ))}
                                    </select>
                                    <input
                                        className="form-input"
                                        type="text"
                                        inputMode="decimal"
                                        placeholder="Monto mensual ($) *"
                                        value={recAmount}
                                        onChange={(e) => setRecAmount(normalizeMoneyInput(e.target.value))}
                                        onBlur={() => setRecAmount((prev) => formatMoneyOnBlur(prev))}
                                    />
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>Día del mes (1-28)</label>
                                        <input
                                            className="form-input"
                                            type="number"
                                            min={1}
                                            max={28}
                                            value={recDay}
                                            onChange={(e) => setRecDay(e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>Método habitual</label>
                                        <select className="form-input" value={recMethod} onChange={(e) => setRecMethod(e.target.value as 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA')}>
                                            <option value="TRANSFERENCIA">Transferencia</option>
                                            <option value="EFECTIVO">Efectivo</option>
                                            <option value="TARJETA">Tarjeta</option>
                                        </select>
                                    </div>
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                    <input
                                        className="form-input"
                                        placeholder="Arrendador / Proveedor (opc.)"
                                        value={recVendor}
                                        onChange={(e) => setRecVendor(e.target.value)}
                                    />
                                    <select className="form-input" value={recBranchId} onChange={(e) => setRecBranchId(e.target.value)}>
                                        <option value="">General</option>
                                        {branches.map((b) => (
                                            <option key={b.id} value={b.id}>{b.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <input
                                    className="form-input"
                                    placeholder="Notas (Ej. Cuenta bancaria, contrato...)"
                                    value={recNotes}
                                    onChange={(e) => setRecNotes(e.target.value)}
                                />
                                <button className="btn-primary" style={{ width: '100%', gap: '6px' }} onClick={handleCreateRecurring}>
                                    <Plus size={16} /> Guardar Gasto Fijo
                                </button>
                            </div>
                        )}

                        <div className="card" style={{ margin: 0, gridColumn: isAdmin ? undefined : '1 / -1' }}>
                            <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Gastos Fijos Configurados ({billingPeriod})</h3>
                            {recurringList.length === 0 ? (
                                <p className="text-muted">Aún no has registrado gastos fijos mensuales (ej. arriendo, luz, agua, internet).</p>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    {recurringList.map((r) => (
                                        <div
                                            key={r.id}
                                            style={{
                                                padding: '12px 14px',
                                                borderRadius: '8px',
                                                border: '1px solid var(--border-color)',
                                                opacity: r.isActive ? 1 : 0.5,
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: '10px',
                                                flexWrap: 'wrap',
                                            }}
                                        >
                                            <div>
                                                <div style={{ fontWeight: 700 }}>{r.name}</div>
                                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                    {r.categoryName || 'Gasto Fijo'} • Día {r.dayOfMonth} • {methodLabel(r.paymentMethod)}
                                                    {r.vendorName ? ` • ${r.vendorName}` : ''}
                                                </div>
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                <strong style={{ color: '#dc2626', fontSize: '1.05rem' }}>{fmtMoney(r.defaultAmount)}</strong>
                                                {r.periodStatus === 'PAGADO' ? (
                                                    <span className="badge success" style={{ fontSize: '0.72rem' }}>Pagado</span>
                                                ) : r.periodStatus === 'PENDIENTE' ? (
                                                    <span className="badge" style={{ backgroundColor: '#f59e0b', color: '#fff', fontSize: '0.72rem' }}>Pendiente</span>
                                                ) : (
                                                    <span className="badge dark" style={{ fontSize: '0.72rem' }}>Sin generar</span>
                                                )}
                                                {isAdmin && (
                                                    <button
                                                        className="btn-outline"
                                                        style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                                                        onClick={() => handleToggleRecurring(r)}
                                                        title={r.isActive ? 'Desactivar plantilla' : 'Reactivar plantilla'}
                                                    >
                                                        <Power size={13} />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 3: INTERNAL PRODUCT CONSUMPTIONS / SPOILAGE */}
            {activeTab === 'CONSUMPTIONS' && (
                <div className="grid-cols-2" style={{ alignItems: 'start' }}>
                    <div className="card" style={{ margin: 0 }}>
                        <h3 style={{ marginTop: 0, marginBottom: '6px' }}>Registrar Consumo Interno / Cortesía / Merma</h3>
                        <p className="text-muted" style={{ fontSize: '0.84rem', marginTop: 0, marginBottom: '14px' }}>
                            Descuenta productos del inventario sin sumarlos como ventas de caja (ideal para consumo del equipo, cortesías o productos caducados/dañados).
                        </p>

                        <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Producto *</label>
                        <select className="form-input" value={consProductId} onChange={(e) => setConsProductId(e.target.value)}>
                            <option value="">Selecciona un producto</option>
                            {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name} {p.trackStock ? `(Stock: ${p.stock})` : ''}
                                </option>
                            ))}
                        </select>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Motivo *</label>
                                <select className="form-input" value={consReason} onChange={(e) => setConsReason(e.target.value as 'CONSUMO_INTERNO' | 'CORTESIA' | 'MERMA')}>
                                    <option value="CONSUMO_INTERNO">Consumo Interno (Staff)</option>
                                    <option value="CORTESIA">Cortesía / Promo</option>
                                    <option value="MERMA">Merma / Daño / Caducado</option>
                                </select>
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Cantidad *</label>
                                <input
                                    className="form-input"
                                    type="number"
                                    min={1}
                                    max={selectedConsProduct?.trackStock ? selectedConsProduct.stock : undefined}
                                    value={consQty}
                                    onChange={(e) => setConsQty(e.target.value)}
                                />
                            </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Costo unitario ($)</label>
                                <input
                                    className="form-input"
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="0.00 (opcional)"
                                    value={consUnitCost}
                                    onChange={(e) => setConsUnitCost(normalizeMoneyInput(e.target.value))}
                                    onBlur={() => setConsUnitCost((prev) => formatMoneyOnBlur(prev))}
                                />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>Fecha</label>
                                <input type="date" className="form-input" value={consDate} onChange={(e) => setConsDate(e.target.value)} />
                            </div>
                        </div>

                        <select className="form-input" value={consBranchId} onChange={(e) => setConsBranchId(e.target.value)}>
                            <option value="">Sucursal (opcional)</option>
                            {branches.map((b) => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>

                        <input
                            className="form-input"
                            placeholder="Detalle / quién consumió o motivo (opc.)"
                            value={consNotes}
                            onChange={(e) => setConsNotes(e.target.value)}
                        />

                        <button
                            className="btn-primary"
                            style={{ width: '100%', padding: '12px', gap: '6px' }}
                            onClick={handleRegisterConsumption}
                            disabled={isSavingCons || !consProductId}
                        >
                            <CreditCard size={16} /> {isSavingCons ? 'Registrando...' : 'Registrar Consumo / Merma'}
                        </button>
                    </div>

                    <div className="card" style={{ margin: 0 }}>
                        <div className="flex-between" style={{ marginBottom: '12px' }}>
                            <h3 style={{ margin: 0 }}>Consumos del Período ({fromDate} → {toDate})</h3>
                            <strong style={{ color: '#d97706' }}>{totalConsumptionUnits} unid. • {fmtMoney(totalConsumptionCost)}</strong>
                        </div>
                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Fecha</th>
                                        <th>Producto</th>
                                        <th>Motivo</th>
                                        <th>Costo</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {consumptions.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} style={{ textAlign: 'center' }} className="text-muted">
                                                Sin consumos internos ni mermas en estas fechas.
                                            </td>
                                        </tr>
                                    ) : (
                                        consumptions.map((c) => {
                                            const badge = reasonLabel(c.reason);
                                            return (
                                                <tr key={c.id} style={{ opacity: c.cancelled ? 0.45 : 1 }}>
                                                    <td className="text-muted" style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>{c.consumptionDate}</td>
                                                    <td>
                                                        <div style={{ fontWeight: 600, textDecoration: c.cancelled ? 'line-through' : 'none' }}>
                                                            {c.quantity} × {c.productName}
                                                        </div>
                                                        {c.notes && <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{c.notes}</div>}
                                                    </td>
                                                    <td>
                                                        <span className="badge" style={{ backgroundColor: c.cancelled ? '#999' : badge.bg, color: '#fff', fontSize: '0.72rem' }}>
                                                            {c.cancelled ? 'Anulado' : badge.text}
                                                        </span>
                                                    </td>
                                                    <td style={{ fontWeight: 700 }}>{fmtMoney(c.totalCost)}</td>
                                                    <td>
                                                        {!c.cancelled && (
                                                            <button
                                                                className="btn-outline"
                                                                style={{ padding: '4px 7px', borderColor: '#dc2626', color: '#dc2626' }}
                                                                onClick={() => handleCancelConsumption(c)}
                                                                title="Anular y devolver stock"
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
            )}

            {/* TAB 4: OWNER EQUITY (ADMIN ONLY — Retiros personales & Aportes de capital) */}
            {activeTab === 'EQUITY' && isAdmin && (
                <OwnerEquityTab
                    branches={branches}
                    fromDate={fromDate}
                    toDate={toDate}
                    filterBranchId={filterBranchId}
                    onToast={(msg) => setToast(msg)}
                />
            )}
        </div>
    );
}
