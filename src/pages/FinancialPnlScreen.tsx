import { useCallback, useEffect, useState } from 'react';
import {
    TrendingUp,
    TrendingDown,
    Wallet,
    Download,
    RefreshCw,
    FileSpreadsheet,
    Building2,
    Scale,
    ShieldCheck,
    Landmark,
} from 'lucide-react';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
} from 'recharts';
import { apiClient } from '../api/client';
import { useBranchStore } from '../store/branchStore';
import { getLocalTodayIso } from '../utils/dateUtils';

interface PnlResponse {
    fromDate: string;
    toDate: string;
    pnl: {
        membershipRevenue: number;
        membershipCount: number;
        dailyPassRevenue?: number;
        dailyPassCount?: number;
        productRevenue: number;
        productUnits: number;
        totalOperatingRevenue: number;
        productCogs: number;
        internalConsumptionsCost: number;
        totalDirectCost: number;
        grossProfit: number;
        grossMarginPct: number;
        fixedExpenses: number;
        payrollExpenses: number;
        honorariosExpenses: number;
        otherOperatingExpenses: number;
        totalOperatingExpenses: number;
        operatingNetProfit: number;
        operatingMarginPct: number;
    };
    cashAndEquity: {
        inventoryPurchasesPaid: number;
        operatingCashFlow: number;
        ownerCapitalTotal: number;
        ownerCapitalCount: number;
        ownerDrawsTotal: number;
        ownerDrawsCount: number;
        netEquityFlow: number;
        retainedCashFlow: number;
        pendingExpensesTotal: number;
        pendingCreditPurchasesTotal: number;
    };
    taxControl: {
        employeeIessTotal: number;
        employerIessTotal: number;
        payrollIncomeTaxTotal: number;
        honorariosRentaRetentionTotal: number;
        honorariosIvaRetentionTotal: number;
        honorariosIvaPaidTotal: number;
    };
    operatingExpensesByCategory: Array<{
        categoryName: string;
        expenseGroup: string;
        count: number;
        totalAmount: number;
    }>;
    branchBreakdown: Array<{
        branchName: string;
        revenue: number;
        directCost: number;
        operatingExpenses: number;
        operatingNetProfit: number;
        ownerDraws: number;
    }>;
    monthlySeries: Array<{
        month: string;
        revenue: number;
        operatingExpenses: number;
        operatingNetProfit: number;
        ownerDraws: number;
        retainedCashFlow: number;
    }>;
}

const fmtMoney = (v?: number) => `$${Number(v || 0).toFixed(2)}`;
const getMonthStartIso = () => `${getLocalTodayIso().slice(0, 7)}-01`;

export default function FinancialPnlScreen() {
    const { branches, fetchBranches } = useBranchStore();
    const todayIso = getLocalTodayIso();

    const [fromDate, setFromDate] = useState(getMonthStartIso);
    const [toDate, setToDate] = useState(todayIso);
    const [branchId, setBranchId] = useState('');
    const [data, setData] = useState<PnlResponse | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [downloadingType, setDownloadingType] = useState<string | null>(null);

    useEffect(() => {
        fetchBranches();
    }, [fetchBranches]);

    const fetchPnl = useCallback(async () => {
        if (fromDate > toDate) return;
        setIsLoading(true);
        try {
            const params: Record<string, string> = { fromDate, toDate };
            if (branchId) params.branchId = branchId;
            const res = await apiClient.get('/finance/pnl', { params });
            if (res.data?.success) setData(res.data.data);
        } catch (err) {
            console.error('Error loading P&L', err);
        } finally {
            setIsLoading(false);
        }
    }, [fromDate, toDate, branchId]);

    useEffect(() => {
        fetchPnl();
    }, [fetchPnl]);

    const setPreset = (preset: 'THIS_MONTH' | 'PREV_MONTH' | 'LAST_3M' | 'YTD') => {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        if (preset === 'THIS_MONTH') {
            setFromDate(getMonthStartIso());
            setToDate(todayIso);
        } else if (preset === 'PREV_MONTH') {
            const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            const lastPrev = new Date(now.getFullYear(), now.getMonth(), 0);
            setFromDate(fmt(firstPrev));
            setToDate(fmt(lastPrev));
        } else if (preset === 'LAST_3M') {
            const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
            setFromDate(fmt(start));
            setToDate(todayIso);
        } else {
            setFromDate(`${now.getFullYear()}-01-01`);
            setToDate(todayIso);
        }
    };

    const handleDownloadCsv = async (type: string, label: string) => {
        setDownloadingType(type);
        try {
            const params: Record<string, string> = { type, fromDate, toDate };
            if (branchId) params.branchId = branchId;
            const res = await apiClient.get('/finance/exports/sri-csv', {
                params,
                responseType: 'blob',
            });
            const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `friends_fitness_${type.toLowerCase()}_${fromDate}_a_${toDate}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
        } catch {
            alert(`No se pudo descargar el reporte "${label}".`);
        } finally {
            setDownloadingType(null);
        }
    };

    const pnl = data?.pnl;
    const ce = data?.cashAndEquity;
    const tax = data?.taxControl;

    return (
        <div>
            {/* Header */}
            <div className="flex-between" style={{ marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                    <h1 className="page-title" style={{ marginBottom: '4px' }}>Estado de Resultados (P&amp;L) y Exportación SRI</h1>
                    <p className="page-subtitle" style={{ margin: 0 }}>
                        Rentabilidad operativa real del gimnasio, separación patrimonial (Retiros del Propietario) y libros contables CSV para el contador
                    </p>
                </div>
                <button className="btn-outline" onClick={fetchPnl} disabled={isLoading} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <RefreshCw size={15} className={isLoading ? 'spin-icon' : ''} /> Actualizar
                </button>
            </div>

            {/* Filters Bar */}
            <div className="card" style={{ marginBottom: '18px' }}>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>DESDE</label>
                            <input type="date" className="form-input" style={{ margin: 0, width: '150px' }} value={fromDate} max={toDate} onChange={(e) => setFromDate(e.target.value)} />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>HASTA</label>
                            <input type="date" className="form-input" style={{ margin: 0, width: '150px' }} value={toDate} min={fromDate} onChange={(e) => setToDate(e.target.value)} />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>SUCURSAL</label>
                            <select className="form-input" style={{ margin: 0, width: '180px' }} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                                <option value="">Todas las sucursales</option>
                                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button className="btn-outline" style={{ padding: '7px 11px', fontSize: '0.8rem' }} onClick={() => setPreset('THIS_MONTH')}>Este Mes</button>
                        <button className="btn-outline" style={{ padding: '7px 11px', fontSize: '0.8rem' }} onClick={() => setPreset('PREV_MONTH')}>Mes Anterior</button>
                        <button className="btn-outline" style={{ padding: '7px 11px', fontSize: '0.8rem' }} onClick={() => setPreset('LAST_3M')}>Últimos 3 Meses</button>
                        <button className="btn-outline" style={{ padding: '7px 11px', fontSize: '0.8rem' }} onClick={() => setPreset('YTD')}>Año Actual</button>
                    </div>
                </div>
            </div>

            {/* 4 Executive KPI Cards */}
            <div className="grid-cols-4" style={{ marginBottom: '20px' }}>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #2563eb' }}>
                    <div className="flex-between" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span>Ingresos Operativos</span>
                        <TrendingUp size={16} color="#2563eb" />
                    </div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#1d4ed8', marginTop: '4px' }}>
                        {fmtMoney(pnl?.totalOperatingRevenue)}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Memb: {fmtMoney(pnl?.membershipRevenue)} • Diarios: {fmtMoney(pnl?.dailyPassRevenue)} • Prod: {fmtMoney(pnl?.productRevenue)}
                    </div>
                </div>

                <div className="card" style={{ margin: 0, borderLeft: `4px solid ${(pnl?.operatingNetProfit ?? 0) >= 0 ? '#16a34a' : '#dc2626'}` }}>
                    <div className="flex-between" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span>Utilidad Real del Gimnasio</span>
                        {(pnl?.operatingNetProfit ?? 0) >= 0 ? <Scale size={16} color="#16a34a" /> : <TrendingDown size={16} color="#dc2626" />}
                    </div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 900, color: (pnl?.operatingNetProfit ?? 0) >= 0 ? '#16a34a' : '#dc2626', marginTop: '4px' }}>
                        {fmtMoney(pnl?.operatingNetProfit)}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Margen neto: <strong>{Number(pnl?.operatingMarginPct || 0).toFixed(1)}%</strong> (libre de retiros)
                    </div>
                </div>

                <div className="card" style={{ margin: 0, borderLeft: '4px solid #7c3aed' }}>
                    <div className="flex-between" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span>Retiros Propietario (Patrimonial)</span>
                        <Landmark size={16} color="#7c3aed" />
                    </div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#7c3aed', marginTop: '4px' }}>
                        -{fmtMoney(ce?.ownerDrawsTotal)}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {ce?.ownerDrawsCount || 0} retiro(s) • Aportes: +{fmtMoney(ce?.ownerCapitalTotal)}
                    </div>
                </div>

                <div className="card" style={{ margin: 0, borderLeft: '4px solid #0f172a' }}>
                    <div className="flex-between" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span>Liquidez Retenida en Caja/Banco</span>
                        <Wallet size={16} color="#0f172a" />
                    </div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 900, color: (ce?.retainedCashFlow ?? 0) >= 0 ? '#0f172a' : '#dc2626', marginTop: '4px' }}>
                        {fmtMoney(ce?.retainedCashFlow)}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        CxP pendientes: {fmtMoney((ce?.pendingExpensesTotal || 0) + (ce?.pendingCreditPurchasesTotal || 0))}
                    </div>
                </div>
            </div>

            {/* P&L Waterfall + Cash/Equity Reconciliation */}
            <div className="grid-cols-2" style={{ alignItems: 'start', marginBottom: '20px' }}>
                {/* Left: Official Accounting P&L */}
                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Scale size={18} color="var(--primary-color)" /> Estado de Resultados Operativo (P&amp;L)
                    </h3>
                    <div className="table-container">
                        <table className="table">
                            <tbody>
                                <tr><td>(+) Ingresos por Membresías ({pnl?.membershipCount || 0})</td><td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtMoney(pnl?.membershipRevenue)}</td></tr>
                                <tr><td>(+) Ingresos por Pases Diarios ({pnl?.dailyPassCount || 0} pases)</td><td style={{ textAlign: 'right', fontWeight: 600, color: '#0369a1' }}>{fmtMoney(pnl?.dailyPassRevenue)}</td></tr>
                                <tr><td>(+) Ventas de Productos ({pnl?.productUnits || 0} unid.)</td><td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtMoney(pnl?.productRevenue)}</td></tr>
                                <tr style={{ backgroundColor: '#eff6ff', fontWeight: 800 }}>
                                    <td>(=) TOTAL INGRESOS OPERATIVOS</td>
                                    <td style={{ textAlign: 'right', color: '#1d4ed8' }}>{fmtMoney(pnl?.totalOperatingRevenue)}</td>
                                </tr>
                                <tr><td>(−) Costo de Productos Vendidos (COGS)</td><td style={{ textAlign: 'right', color: '#b45309' }}>-{fmtMoney(pnl?.productCogs)}</td></tr>
                                <tr><td>(−) Consumos Internos y Mermas</td><td style={{ textAlign: 'right', color: '#b45309' }}>-{fmtMoney(pnl?.internalConsumptionsCost)}</td></tr>
                                <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                                    <td>(=) UTILIDAD BRUTA (Margen {Number(pnl?.grossMarginPct || 0).toFixed(1)}%)</td>
                                    <td style={{ textAlign: 'right' }}>{fmtMoney(pnl?.grossProfit)}</td>
                                </tr>
                                <tr><td>(−) Gastos Fijos (Arriendo, Servicios, Impuestos)</td><td style={{ textAlign: 'right', color: '#dc2626' }}>-{fmtMoney(pnl?.fixedExpenses)}</td></tr>
                                <tr><td>(−) Nómina Dependencia Pagada</td><td style={{ textAlign: 'right', color: '#dc2626' }}>-{fmtMoney(pnl?.payrollExpenses)}</td></tr>
                                <tr><td>(−) Honorarios / Servicios Profesionales</td><td style={{ textAlign: 'right', color: '#dc2626' }}>-{fmtMoney(pnl?.honorariosExpenses)}</td></tr>
                                <tr><td>(−) Otros Gastos Operativos (Limpieza, Mant., Mkt)</td><td style={{ textAlign: 'right', color: '#dc2626' }}>-{fmtMoney(pnl?.otherOperatingExpenses)}</td></tr>
                                <tr style={{ backgroundColor: (pnl?.operatingNetProfit ?? 0) >= 0 ? '#dcfce7' : '#fee2e2', fontWeight: 900, fontSize: '0.98rem' }}>
                                    <td>(=) UTILIDAD NETA OPERATIVA DEL GIMNASIO</td>
                                    <td style={{ textAlign: 'right', color: (pnl?.operatingNetProfit ?? 0) >= 0 ? '#166534' : '#991b1b' }}>
                                        {fmtMoney(pnl?.operatingNetProfit)}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Right: Cash Flow, Equity & Tax Control */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div className="card" style={{ margin: 0 }}>
                        <h3 style={{ marginTop: 0, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Landmark size={18} color="#7c3aed" /> Conciliación de Caja y Patrimonio del Propietario
                        </h3>
                        <div className="table-container">
                            <table className="table">
                                <tbody>
                                    <tr><td>Ingresos Cobrados Operativos</td><td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtMoney(pnl?.totalOperatingRevenue)}</td></tr>
                                    <tr><td>(−) Gastos Operativos Pagados</td><td style={{ textAlign: 'right', color: '#dc2626' }}>-{fmtMoney(pnl?.totalOperatingExpenses)}</td></tr>
                                    <tr><td>(−) Compras de Inventario Pagadas (Stock)</td><td style={{ textAlign: 'right', color: '#b45309' }}>-{fmtMoney(ce?.inventoryPurchasesPaid)}</td></tr>
                                    <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                                        <td>(=) Flujo de Caja Operativo Real</td>
                                        <td style={{ textAlign: 'right' }}>{fmtMoney(ce?.operatingCashFlow)}</td>
                                    </tr>
                                    <tr><td style={{ color: '#166534' }}>(+) Aportes de Capital del Propietario (Patrimonial)</td><td style={{ textAlign: 'right', color: '#166534', fontWeight: 700 }}>+{fmtMoney(ce?.ownerCapitalTotal)}</td></tr>
                                    <tr><td style={{ color: '#7c3aed' }}>(−) Retiros Personales del Propietario (Patrimonial)</td><td style={{ textAlign: 'right', color: '#7c3aed', fontWeight: 700 }}>-{fmtMoney(ce?.ownerDrawsTotal)}</td></tr>
                                    <tr style={{ backgroundColor: '#f1f5f9', fontWeight: 900 }}>
                                        <td>(=) LIQUIDEZ NETA RETENIDA EN EL NEGOCIO</td>
                                        <td style={{ textAlign: 'right' }}>{fmtMoney(ce?.retainedCashFlow)}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="card" style={{ margin: 0 }}>
                        <h3 style={{ marginTop: 0, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <ShieldCheck size={18} color="#2563eb" /> Resumen Tributario y Laboral (IESS / SRI)
                        </h3>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.83rem' }}>
                            <div style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                                IESS Personal + Patronal/IECE/SECAP:<br />
                                <strong style={{ color: '#1d4ed8' }}>{fmtMoney((tax?.employeeIessTotal || 0) + (tax?.employerIessTotal || 0))}</strong>
                                <span className="text-muted" style={{ fontSize: '0.73rem', display: 'block' }}>Pers: {fmtMoney(tax?.employeeIessTotal)} • Patr: {fmtMoney(tax?.employerIessTotal)}</span>
                            </div>
                            <div style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                                Retenciones Honorarios (Form. 103/104):<br />
                                <strong style={{ color: '#b45309' }}>{fmtMoney((tax?.honorariosRentaRetentionTotal || 0) + (tax?.honorariosIvaRetentionTotal || 0))}</strong>
                                <span className="text-muted" style={{ fontSize: '0.73rem', display: 'block' }}>IR: {fmtMoney(tax?.honorariosRentaRetentionTotal)} • IVA: {fmtMoney(tax?.honorariosIvaRetentionTotal)}</span>
                            </div>
                            <div style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                                Retención IR Nómina (RDEP / 107):<br />
                                <strong>{fmtMoney(tax?.payrollIncomeTaxTotal)}</strong>
                            </div>
                            <div style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#fffbeb', border: '1px solid #fde68a' }}>
                                Cuentas por Pagar Pendientes:<br />
                                <strong style={{ color: '#92400e' }}>{fmtMoney((ce?.pendingExpensesTotal || 0) + (ce?.pendingCreditPurchasesTotal || 0))}</strong>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* 6-Month Comparative Chart */}
            <div className="card" style={{ marginBottom: '20px' }}>
                <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Evolución Mensual: Ingresos vs Gastos Operativos vs Utilidad Real vs Retiros Propietario</h3>
                <div style={{ width: '100%', height: '290px' }}>
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data?.monthlySeries || []} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                            <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                            <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `$${v}`} />
                            <Tooltip formatter={(val: unknown) => fmtMoney(Number(val))} />
                            <Legend />
                            <Bar dataKey="revenue" name="Ingresos" fill="#2563eb" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="operatingExpenses" name="Gastos Operativos" fill="#dc2626" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="operatingNetProfit" name="Utilidad Real" fill="#16a34a" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="ownerDraws" name="Retiros Propietario" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Branch Breakdown + SRI Accounting Export Panel */}
            <div className="grid-cols-2" style={{ alignItems: 'start' }}>
                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Building2 size={18} /> Rentabilidad por Sucursal
                    </h3>
                    <div className="table-container">
                        <table className="table">
                            <thead>
                                <tr><th>Sucursal</th><th>Ingresos</th><th>Gastos Op.</th><th>Utilidad Real</th><th>Retiros</th></tr>
                            </thead>
                            <tbody>
                                {!data || data.branchBreakdown.length === 0 ? (
                                    <tr><td colSpan={5} style={{ textAlign: 'center' }} className="text-muted">Sin movimientos en este rango.</td></tr>
                                ) : (
                                    data.branchBreakdown.map((b) => (
                                        <tr key={b.branchName}>
                                            <td style={{ fontWeight: 700 }}>{b.branchName}</td>
                                            <td style={{ color: '#1d4ed8', fontWeight: 600 }}>{fmtMoney(b.revenue)}</td>
                                            <td style={{ color: '#dc2626' }}>-{fmtMoney(b.operatingExpenses + b.directCost)}</td>
                                            <td style={{ fontWeight: 800, color: b.operatingNetProfit >= 0 ? '#16a34a' : '#dc2626' }}>{fmtMoney(b.operatingNetProfit)}</td>
                                            <td style={{ color: '#7c3aed' }}>{b.ownerDraws > 0 ? `-${fmtMoney(b.ownerDraws)}` : '—'}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* SRI CSV Export Center */}
                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <FileSpreadsheet size={18} color="#16a34a" /> Exportación Contable SRI / Excel (CSV)
                    </h3>
                    <p className="text-muted" style={{ fontSize: '0.82rem', marginTop: 0, marginBottom: '12px' }}>
                        Descarga archivos listos para Excel y tu contador ({fromDate} → {toDate}) con codificación UTF-8:
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {[
                            { type: 'PNL_SUMMARY', label: 'Resumen Ejecutivo P&L y Conciliación Patrimonial', desc: 'Estado de Resultados completo + Retiros del Propietario' },
                            { type: 'SALES', label: 'Libro de Ventas e Ingresos (Form. 104 / ATS)', desc: 'Membresías, pases diarios y ventas de productos con cliente y cédula' },
                            { type: 'PURCHASES_EXPENSES', label: 'Libro de Compras y Gastos Operativos', desc: 'Egresos con proveedor, factura, categoría y grupo contable' },
                            { type: 'PAYROLL_HONORARIOS', label: 'Nómina, IESS, IR y Honorarios (Form. 103 / 107 / RDEP)', desc: 'Roles con IECE/SECAP/IR y facturas de honorarios con retenciones' },
                            { type: 'OWNER_EQUITY', label: 'Libro Patrimonial (Retiros y Aportes del Propietario)', desc: 'Cuenta corriente del propietario separada para cierre contable' },
                        ].map((exp) => (
                            <button
                                key={exp.type}
                                className="btn-outline"
                                style={{ justifyContent: 'space-between', padding: '10px 12px', textAlign: 'left', display: 'flex', alignItems: 'center', gap: '10px' }}
                                disabled={downloadingType === exp.type}
                                onClick={() => handleDownloadCsv(exp.type, exp.label)}
                            >
                                <div>
                                    <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-main)' }}>{exp.label}</div>
                                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{exp.desc}</div>
                                </div>
                                <Download size={16} />
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
