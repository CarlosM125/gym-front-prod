import { useEffect, useState, useCallback } from 'react';
import { Calendar, Search, UserCheck, Users, AlertTriangle, CheckCircle2, RefreshCw, Plus } from 'lucide-react';
import { apiClient } from '../api/client';
import { useBranchStore } from '../store/branchStore';
import { getLocalTodayIso, getLocalYesterdayIso } from '../utils/dateUtils';

interface AttendanceLog {
    id: number;
    customerId?: number;
    customerName: string;
    documentId?: string;
    profileImageUrl?: string;
    branchName?: string;
    accessStatus: string;
    daysRemaining?: number | null;
    maxEntries?: number | null;
    entriesRemaining?: number | null;
    entryCounted?: boolean;
    accessDate?: string;
    planName?: string;
    source?: string;
    checkedAt: string;
}

interface AttendanceSummary {
    totalScans: number;
    countedEntries: number;
    uniqueCustomers: number;
    deniedEntries: number;
}

export default function AttendanceScreen() {
    const { branches, fetchBranches } = useBranchStore();
    const todayIso = getLocalTodayIso();

    const [fromDate, setFromDate] = useState(todayIso);
    const [toDate, setToDate] = useState(todayIso);
    const [branchId, setBranchId] = useState('');
    const [search, setSearch] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const [logs, setLogs] = useState<AttendanceLog[]>([]);
    const [summary, setSummary] = useState<AttendanceSummary>({
        totalScans: 0,
        countedEntries: 0,
        uniqueCustomers: 0,
        deniedEntries: 0,
    });

    // Quick Manual Check-In state
    const [manualQuery, setManualQuery] = useState('');
    const [manualSuggestions, setManualSuggestions] = useState<any[]>([]);
    const [manualFeedback, setManualFeedback] = useState<any | null>(null);
    const [isRegisteringManual, setIsRegisteringManual] = useState(false);

    useEffect(() => {
        fetchBranches();
    }, [fetchBranches]);

    const fetchAttendance = useCallback(async () => {
        setIsLoading(true);
        try {
            const params: any = { fromDate, toDate };
            if (branchId) params.branchId = branchId;
            if (search.trim()) params.search = search.trim();
            const res = await apiClient.get('/access/logs', { params });
            if (res.data.success && res.data.data) {
                setLogs(res.data.data.logs || []);
                setSummary(
                    res.data.data.summary || {
                        totalScans: 0,
                        countedEntries: 0,
                        uniqueCustomers: 0,
                        deniedEntries: 0,
                    }
                );
            }
        } catch (err) {
            console.error('Error loading attendance', err);
        } finally {
            setIsLoading(false);
        }
    }, [fromDate, toDate, branchId, search]);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            if (fromDate <= toDate) {
                fetchAttendance();
            }
        }, 250);
        return () => window.clearTimeout(timer);
    }, [fetchAttendance, fromDate, toDate]);

    // Search clients for manual attendance entry
    useEffect(() => {
        if (manualQuery.trim().length < 2) {
            setManualSuggestions([]);
            return;
        }
        const timer = window.setTimeout(async () => {
            try {
                const res = await apiClient.get('/customers/paged', {
                    params: { page: 0, size: 6, search: manualQuery.trim(), filterStatus: 'ALL' },
                });
                if (res.data.success) {
                    setManualSuggestions(res.data.data?.content || []);
                }
            } catch {
                // ignore
            }
        }, 250);
        return () => window.clearTimeout(timer);
    }, [manualQuery]);

    const handleManualCheckIn = async (customer: any) => {
        setIsRegisteringManual(true);
        setManualFeedback(null);
        try {
            const res = await apiClient.post('/access/check', {
                customerId: customer.id,
                branchId: branchId ? Number(branchId) : undefined,
                source: 'MANUAL',
            });
            if (res.data.success) {
                setManualFeedback(res.data.data);
                setManualQuery('');
                setManualSuggestions([]);
                fetchAttendance();
            }
        } catch (err) {
            console.error(err);
            alert('Error registrando asistencia manual');
        } finally {
            setIsRegisteringManual(false);
        }
    };

    const getStatusBadge = (status: string) => {
        if (status === 'ACTIVE') return { cls: 'success', text: 'Vigente' };
        if (status === 'EXPIRING_SOON') return { cls: 'dark', text: 'Por caducar', bg: '#d97706' };
        if (status === 'NO_ENTRIES') return { cls: 'danger', text: 'Sin cupos' };
        if (status === 'EXPIRED') return { cls: 'danger', text: 'Vencida' };
        return { cls: 'danger', text: 'Sin plan' };
    };

    return (
        <div>
            <div className="flex-between" style={{ marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                    <h1 className="page-title" style={{ marginBottom: '4px' }}>Registro de Asistencias</h1>
                    <p className="page-subtitle" style={{ margin: 0 }}>
                        Control diario de ingresos faciales, manuales y consumo de cupos por cliente
                    </p>
                </div>
                <button className="btn-outline" onClick={fetchAttendance} disabled={isLoading} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <RefreshCw size={16} className={isLoading ? 'spin-icon' : ''} /> Actualizar
                </button>
            </div>

            {/* Quick Manual Check-In Card */}
            <div className="card" style={{ marginBottom: '20px', borderLeft: '4px solid var(--primary-color)' }}>
                <div style={{ fontWeight: 700, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Plus size={18} color="var(--primary-color)" /> Registrar Ingreso Manual (sin cámara)
                </div>
                <div style={{ position: 'relative' }}>
                    <Search size={17} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-muted)' }} />
                    <input
                        className="form-input"
                        style={{ paddingLeft: '38px', marginBottom: 0 }}
                        placeholder="Escribe el nombre o cédula del cliente para marcar su asistencia hoy..."
                        value={manualQuery}
                        onChange={(e) => setManualQuery(e.target.value)}
                        disabled={isRegisteringManual}
                    />
                    {manualSuggestions.length > 0 && (
                        <div
                            style={{
                                position: 'absolute',
                                top: '100%',
                                left: 0,
                                right: 0,
                                backgroundColor: '#fff',
                                border: '1px solid var(--border-color)',
                                borderRadius: '8px',
                                boxShadow: '0 10px 25px rgba(0,0,0,0.12)',
                                zIndex: 30,
                                marginTop: '4px',
                                overflow: 'hidden',
                            }}
                        >
                            {manualSuggestions.map((c) => (
                                <div
                                    key={c.id}
                                    onClick={() => handleManualCheckIn(c)}
                                    style={{
                                        padding: '10px 14px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        cursor: 'pointer',
                                        borderBottom: '1px solid var(--border-color)',
                                    }}
                                >
                                    <div>
                                        <div style={{ fontWeight: 600 }}>{c.fullName}</div>
                                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            CI: {c.documentId} • {c.currentPlanName || 'Sin plan'}
                                            {c.currentMaxEntries != null ? ` (${c.currentEntriesUsed ?? 0}/${c.currentMaxEntries} ing.)` : ''}
                                        </div>
                                    </div>
                                    <span className="btn-primary" style={{ padding: '5px 10px', fontSize: '0.8rem' }}>
                                        Marcar Ingreso
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {manualFeedback && (
                    <div
                        style={{
                            marginTop: '12px',
                            padding: '12px 14px',
                            borderRadius: '8px',
                            backgroundColor:
                                manualFeedback.accessStatus === 'ACTIVE'
                                    ? '#dcfce7'
                                    : manualFeedback.accessStatus === 'EXPIRING_SOON'
                                    ? '#fef3c7'
                                    : '#fee2e2',
                            color:
                                manualFeedback.accessStatus === 'ACTIVE'
                                    ? '#166534'
                                    : manualFeedback.accessStatus === 'EXPIRING_SOON'
                                    ? '#92400e'
                                    : '#991b1b',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '8px',
                        }}
                    >
                        <div>
                            <strong>{manualFeedback.fullName}</strong>: {manualFeedback.message}
                            {manualFeedback.maxEntries != null && (
                                <span>
                                    {' '}
                                    • Cupos: <strong>{manualFeedback.entriesUsed}/{manualFeedback.maxEntries}</strong> ({manualFeedback.entriesRemaining} restantes)
                                </span>
                            )}
                        </div>
                        <button className="btn-outline" style={{ padding: '4px 8px', fontSize: '0.78rem' }} onClick={() => setManualFeedback(null)}>
                            Cerrar
                        </button>
                    </div>
                )}
            </div>

            {/* Filters Bar */}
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
                        <select className="form-input" style={{ margin: 0, width: '180px' }} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                            <option value="">Todas</option>
                            {branches.map((b) => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>
                    </div>
                    <div style={{ flex: 1, minWidth: '200px' }}>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>BUSCAR CLIENTE</label>
                        <input className="form-input" style={{ margin: 0 }} placeholder="Nombre o cédula..." value={search} onChange={(e) => setSearch(e.target.value)} />
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                        <button className="btn-outline" style={{ padding: '10px 12px', fontSize: '0.84rem' }} onClick={() => { setFromDate(todayIso); setToDate(todayIso); }}>
                            Hoy
                        </button>
                        <button className="btn-outline" style={{ padding: '10px 12px', fontSize: '0.84rem' }} onClick={() => { const y = getLocalYesterdayIso(); setFromDate(y); setToDate(y); }}>
                            Ayer
                        </button>
                    </div>
                </div>
            </div>

            {/* KPI Summary */}
            <div className="grid-cols-4" style={{ marginBottom: '20px' }}>
                <div className="card" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <CheckCircle2 size={28} color="#16a34a" />
                    <div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Ingresos Contabilizados</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{summary.countedEntries}</div>
                    </div>
                </div>
                <div className="card" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <Users size={28} color="#2563eb" />
                    <div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Clientes Únicos</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{summary.uniqueCustomers}</div>
                    </div>
                </div>
                <div className="card" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <UserCheck size={28} color="#6b7280" />
                    <div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Total Verificaciones</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{summary.totalScans}</div>
                    </div>
                </div>
                <div className="card" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <AlertTriangle size={28} color="#dc2626" />
                    <div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Vencidos / Sin Cupos</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: summary.deniedEntries > 0 ? '#dc2626' : 'inherit' }}>{summary.deniedEntries}</div>
                    </div>
                </div>
            </div>

            {/* Attendance Table */}
            <div className="table-container">
                <table className="table">
                    <thead>
                        <tr>
                            <th>Fecha / Hora</th>
                            <th>Cliente</th>
                            <th>Plan</th>
                            <th>Cupos / Vigencia</th>
                            <th>Estado</th>
                            <th>Origen</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr>
                                <td colSpan={6} style={{ textAlign: 'center' }} className="text-muted">Cargando asistencias...</td>
                            </tr>
                        ) : logs.length === 0 ? (
                            <tr>
                                <td colSpan={6} style={{ textAlign: 'center', padding: '32px' }} className="text-muted">
                                    <Calendar size={28} style={{ display: 'block', margin: '0 auto 8px', opacity: 0.5 }} />
                                    No hay registros de asistencia en el rango seleccionado.
                                </td>
                            </tr>
                        ) : (
                            logs.map((log) => {
                                const dt = log.checkedAt ? new Date(log.checkedAt) : null;
                                const badge = getStatusBadge(log.accessStatus);
                                return (
                                    <tr key={log.id}>
                                        <td style={{ whiteSpace: 'nowrap' }}>
                                            <div style={{ fontWeight: 600 }}>
                                                {dt ? dt.toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' }) : log.accessDate}
                                            </div>
                                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                {dt ? dt.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }) : ''}
                                            </div>
                                        </td>
                                        <td>
                                            <div style={{ fontWeight: 600 }}>{log.customerName}</div>
                                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                {log.documentId || '—'}{log.branchName ? ` • ${log.branchName}` : ''}
                                            </div>
                                        </td>
                                        <td>
                                            <span className="badge dark">{log.planName || 'Membresía'}</span>
                                        </td>
                                        <td>
                                            {log.maxEntries != null && log.entriesRemaining != null ? (
                                                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                                                    Quedan {log.entriesRemaining} / {log.maxEntries} ing.
                                                </div>
                                            ) : null}
                                            {log.daysRemaining != null && (
                                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                    {log.daysRemaining > 1
                                                        ? `Vence en ${log.daysRemaining} días`
                                                        : log.daysRemaining === 1
                                                        ? 'Vence mañana'
                                                        : log.daysRemaining === 0
                                                        ? 'Último día (hoy)'
                                                        : log.daysRemaining === -1
                                                        ? 'Venció ayer'
                                                        : `Vencida hace ${Math.abs(log.daysRemaining)}d`}
                                                </div>
                                            )}
                                        </td>
                                        <td>
                                            <span className={`badge ${badge.cls}`} style={badge.bg ? { backgroundColor: badge.bg } : undefined}>
                                                {badge.text}
                                            </span>
                                            {log.entryCounted === false && (log.accessStatus === 'ACTIVE' || log.accessStatus === 'EXPIRING_SOON') && (
                                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                                                    Re-ingreso mismo día
                                                </div>
                                            )}
                                        </td>
                                        <td className="text-muted" style={{ fontSize: '0.85rem' }}>
                                            {log.source === 'MANUAL' ? 'Manual' : 'Facial'}
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
