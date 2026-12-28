import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, ArrowDownCircle, ArrowUpCircle, ShieldAlert } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getLocalTodayIso } from '../../utils/dateUtils';
import { normalizeMoneyInput, formatMoneyOnBlur, parseMoneyInput } from '../../utils/moneyInput';

interface EquityItem {
    id: number;
    movementType: 'OWNER_DRAW' | 'OWNER_CAPITAL';
    movementDate: string;
    branchId?: number;
    branchName?: string;
    ownerName: string;
    description: string;
    amount: number;
    paymentMethod: string;
    referenceNumber?: string;
    recordedBy?: string;
    notes?: string;
    cancelled: boolean;
}

interface EquitySummary {
    ownerDrawsTotal: number;
    ownerDrawsCash: number;
    ownerDrawsTransfer: number;
    ownerDrawsCount: number;
    ownerCapitalTotal: number;
    ownerCapitalCash: number;
    ownerCapitalTransfer: number;
    ownerCapitalCount: number;
    netEquityFlow: number;
}

interface Props {
    branches: Array<{ id: number; name: string }>;
    fromDate: string;
    toDate: string;
    filterBranchId: string;
    onToast: (msg: string) => void;
}

const fmtMoney = (v?: number) => `$${Number(v || 0).toFixed(2)}`;

const getApiError = (err: unknown, fallback: string): string => {
    if (err && typeof err === 'object' && 'response' in err) {
        const resp = (err as { response?: { data?: { message?: string } } }).response;
        if (resp?.data?.message) return resp.data.message;
    }
    return fallback;
};

export default function OwnerEquityTab({ branches, fromDate, toDate, filterBranchId, onToast }: Props) {
    const todayIso = getLocalTodayIso();
    const [items, setItems] = useState<EquityItem[]>([]);
    const [summary, setSummary] = useState<EquitySummary | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    // Form state
    const [movementType, setMovementType] = useState<'OWNER_DRAW' | 'OWNER_CAPITAL'>('OWNER_DRAW');
    const [ownerName, setOwnerName] = useState('Propietario');
    const [moveDate, setMoveDate] = useState(todayIso);
    const [amount, setAmount] = useState('');
    const [paymentMethod, setPaymentMethod] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA'>('EFECTIVO');
    const [branchId, setBranchId] = useState(branches[0]?.id?.toString() || '');
    const [description, setDescription] = useState('');
    const [referenceNumber, setReferenceNumber] = useState('');
    const [notes, setNotes] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const fetchEquity = useCallback(async () => {
        if (fromDate > toDate) return;
        setIsLoading(true);
        try {
            const params: Record<string, string> = { fromDate, toDate };
            if (filterBranchId) params.branchId = filterBranchId;
            const [listRes, sumRes] = await Promise.all([
                apiClient.get('/finance/equity', { params }),
                apiClient.get('/finance/equity/summary', { params }),
            ]);
            if (listRes.data?.success) setItems(listRes.data.data || []);
            if (sumRes.data?.success) setSummary(sumRes.data.data || null);
        } catch (err) {
            console.error('Error loading owner equity movements', err);
        } finally {
            setIsLoading(false);
        }
    }, [fromDate, toDate, filterBranchId]);

    useEffect(() => {
        fetchEquity();
    }, [fetchEquity]);

    const handleRegister = async () => {
        const amt = parseMoneyInput(amount);
        if (amt === null || amt <= 0) return alert('Ingresa un monto mayor a 0.');
        if (!description.trim()) return alert('Ingresa el motivo o descripción del movimiento patrimonial.');

        setIsSaving(true);
        try {
            const res = await apiClient.post('/finance/equity', {
                movementType,
                ownerName: ownerName.trim() || 'Propietario',
                movementDate: moveDate,
                amount: amt,
                paymentMethod,
                branchId: branchId ? Number(branchId) : null,
                description: description.trim(),
                referenceNumber: referenceNumber.trim() || null,
                notes: notes.trim() || null,
            });
            if (res.data?.success) {
                onToast(
                    movementType === 'OWNER_DRAW'
                        ? `✓ Retiro personal del propietario (${fmtMoney(amt)}) registrado — descontado de caja real sin afectar gastos operativos.`
                        : `✓ Aporte de capital del propietario (${fmtMoney(amt)}) registrado — sumado a caja real sin afectar ventas.`
                );
                setAmount('');
                setDescription('');
                setReferenceNumber('');
                setNotes('');
                fetchEquity();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo registrar el movimiento patrimonial'));
        } finally {
            setIsSaving(false);
        }
    };

    const handleCancel = async (item: EquityItem) => {
        if (!confirm(`¿Anular este movimiento patrimonial (${fmtMoney(item.amount)} — ${item.description})?`)) return;
        try {
            const res = await apiClient.put(`/finance/equity/${item.id}/cancel`);
            if (res.data?.success) {
                onToast('Movimiento patrimonial anulado.');
                fetchEquity();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo anular el movimiento'));
        }
    };

    return (
        <div>
            {/* Accounting Separation Notice */}
            <div style={{ padding: '11px 14px', borderRadius: '8px', backgroundColor: '#f5f3ff', border: '1px solid #c4b5fd', color: '#4c1d95', fontSize: '0.84rem', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                <ShieldAlert size={18} />
                <div>
                    <strong>Cuenta Patrimonial (EQUITY — Solo Administradores):</strong>{' '}
                    Los <strong>Retiros del Propietario</strong> rebajan el efectivo/banco real para que el cuadre de caja sea exacto, pero{' '}
                    <strong>NO se mezclan con los gastos del negocio ni distorsionan la Utilidad Real en el Estado de Resultados (P&amp;L)</strong>.
                </div>
            </div>

            {/* KPIs */}
            <div className="grid-cols-3" style={{ marginBottom: '18px' }}>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #7c3aed' }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Retiros del Propietario ({summary?.ownerDrawsCount || 0})</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#7c3aed', marginTop: '3px' }}>-{fmtMoney(summary?.ownerDrawsTotal)}</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Efectivo: {fmtMoney(summary?.ownerDrawsCash)} • Transf: {fmtMoney(summary?.ownerDrawsTransfer)}</div>
                </div>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #16a34a' }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Aportes de Capital ({summary?.ownerCapitalCount || 0})</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#16a34a', marginTop: '3px' }}>+{fmtMoney(summary?.ownerCapitalTotal)}</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Efectivo: {fmtMoney(summary?.ownerCapitalCash)} • Transf: {fmtMoney(summary?.ownerCapitalTransfer)}</div>
                </div>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #0f172a' }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Flujo Patrimonial Neto ({fromDate} → {toDate})</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: (summary?.netEquityFlow ?? 0) < 0 ? '#7c3aed' : '#16a34a', marginTop: '3px' }}>
                        {fmtMoney(summary?.netEquityFlow)}
                    </div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Aportes − Retiros en el período</div>
                </div>
            </div>

            <div className="grid-cols-2" style={{ alignItems: 'start' }}>
                {/* Form */}
                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Registrar Movimiento Patrimonial</h3>

                    <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                        <button
                            type="button"
                            className={movementType === 'OWNER_DRAW' ? 'btn-primary' : 'btn-outline'}
                            style={movementType === 'OWNER_DRAW' ? { flex: 1, backgroundColor: '#7c3aed', gap: '6px' } : { flex: 1, gap: '6px' }}
                            onClick={() => setMovementType('OWNER_DRAW')}
                        >
                            <ArrowUpCircle size={15} /> Retiro Personal (−)
                        </button>
                        <button
                            type="button"
                            className={movementType === 'OWNER_CAPITAL' ? 'btn-primary' : 'btn-outline'}
                            style={movementType === 'OWNER_CAPITAL' ? { flex: 1, backgroundColor: '#16a34a', gap: '6px' } : { flex: 1, gap: '6px' }}
                            onClick={() => setMovementType('OWNER_CAPITAL')}
                        >
                            <ArrowDownCircle size={15} /> Aporte Capital (+)
                        </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '3px' }}>Propietario / Socio</label>
                            <input className="form-input" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Nombre del propietario" />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '3px' }}>Fecha *</label>
                            <input type="date" className="form-input" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} />
                        </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '3px' }}>Monto ($) *</label>
                            <input
                                className="form-input"
                                style={{ fontWeight: 800, fontSize: '1.05rem' }}
                                type="text"
                                inputMode="decimal"
                                placeholder="0.00"
                                value={amount}
                                onChange={(e) => setAmount(normalizeMoneyInput(e.target.value))}
                                onBlur={() => setAmount((p) => formatMoneyOnBlur(p))}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '3px' }}>Medio</label>
                            <select className="form-input" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA')}>
                                <option value="EFECTIVO">Efectivo (Gaveta)</option>
                                <option value="TRANSFERENCIA">Transferencia Bancaria</option>
                                <option value="TARJETA">Tarjeta</option>
                            </select>
                        </div>
                    </div>

                    <input
                        className="form-input"
                        placeholder={movementType === 'OWNER_DRAW' ? 'Motivo del retiro personal (ej. Gastos personales / alimentación)... *' : 'Motivo del aporte (ej. Inyección para capital de trabajo)... *'}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                    />

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <select className="form-input" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                            <option value="">Sucursal General</option>
                            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                        <input className="form-input" placeholder="N.° Comprobante / Ref. (opc.)" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} />
                    </div>

                    <input className="form-input" placeholder="Observaciones internas (opc.)" value={notes} onChange={(e) => setNotes(e.target.value)} />

                    <button
                        className="btn-primary"
                        style={{ width: '100%', gap: '6px', backgroundColor: movementType === 'OWNER_DRAW' ? '#7c3aed' : '#16a34a' }}
                        onClick={handleRegister}
                        disabled={isSaving}
                    >
                        <Plus size={16} /> {isSaving ? 'Guardando...' : movementType === 'OWNER_DRAW' ? 'Registrar Retiro del Propietario' : 'Registrar Aporte de Capital'}
                    </button>
                </div>

                {/* History Ledger */}
                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Historial Patrimonial ({items.length})</h3>
                    {isLoading ? (
                        <p className="text-muted">Cargando movimientos...</p>
                    ) : (
                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr><th>Fecha / Tipo</th><th>Propietario / Detalle</th><th>Medio</th><th>Monto</th><th></th></tr>
                                </thead>
                                <tbody>
                                    {items.length === 0 ? (
                                        <tr><td colSpan={5} style={{ textAlign: 'center' }} className="text-muted">Sin movimientos patrimoniales en estas fechas.</td></tr>
                                    ) : (
                                        items.map((m) => {
                                            const isCap = m.movementType === 'OWNER_CAPITAL';
                                            return (
                                                <tr key={m.id} style={{ opacity: m.cancelled ? 0.45 : 1 }}>
                                                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                                                        <span className="badge" style={{ backgroundColor: isCap ? '#16a34a' : '#7c3aed', color: '#fff', fontSize: '0.68rem' }}>
                                                            {isCap ? 'Aporte Capital' : 'Retiro Personal'}
                                                        </span>
                                                        <div className="text-muted" style={{ fontSize: '0.73rem', marginTop: '2px' }}>{m.movementDate}</div>
                                                    </td>
                                                    <td>
                                                        <div style={{ fontWeight: 600, textDecoration: m.cancelled ? 'line-through' : 'none' }}>{m.description}</div>
                                                        <div className="text-muted" style={{ fontSize: '0.74rem' }}>{m.ownerName}{m.referenceNumber ? ` • Ref: ${m.referenceNumber}` : ''}</div>
                                                    </td>
                                                    <td style={{ fontSize: '0.8rem' }}>{m.paymentMethod}</td>
                                                    <td style={{ fontWeight: 800, color: m.cancelled ? '#999' : (isCap ? '#16a34a' : '#7c3aed'), whiteSpace: 'nowrap' }}>
                                                        {isCap ? '+' : '-'}{fmtMoney(m.amount)}
                                                    </td>
                                                    <td>
                                                        {!m.cancelled && (
                                                            <button className="btn-outline" style={{ padding: '4px 7px', borderColor: '#dc2626', color: '#dc2626' }} onClick={() => handleCancel(m)} title="Anular">
                                                                <Trash2 size={13} />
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
                    )}
                </div>
            </div>
        </div>
    );
}
