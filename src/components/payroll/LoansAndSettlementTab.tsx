import { useState } from 'react';
import { Plus, Trash2, Calculator, FileWarning, Landmark } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getLocalTodayIso } from '../../utils/dateUtils';
import { normalizeMoneyInput, formatMoneyOnBlur, parseMoneyInput } from '../../utils/moneyInput';
import {
    Employee,
    EmployeeLoan,
    SettlementPreview,
    fmtMoney,
    getApiError,
} from './payrollTypes';

interface Props {
    activeEmployees: Employee[];
    loans: EmployeeLoan[];
    onRefresh: () => void;
    onToast: (msg: string) => void;
}

const LOAN_LABELS: Record<EmployeeLoan['loanType'], string> = {
    PRESTAMO_EMPRESA: 'Préstamo Empresa (cuotas)',
    QUIROGRAFARIO_IESS: 'Préstamo Quirografario IESS',
    HIPOTECARIO_IESS: 'Préstamo Hipotecario IESS',
    RETENCION_JUDICIAL: 'Retención Judicial / Alimentos',
};

export default function LoansAndSettlementTab({ activeEmployees, loans, onRefresh, onToast }: Props) {
    const todayIso = getLocalTodayIso();

    // Loans form
    const [loanEmpId, setLoanEmpId] = useState('');
    const [loanType, setLoanType] = useState<EmployeeLoan['loanType']>('PRESTAMO_EMPRESA');
    const [loanDate, setLoanDate] = useState(todayIso);
    const [loanTotal, setLoanTotal] = useState('');
    const [loanInstallments, setLoanInstallments] = useState('3');
    const [loanMethod, setLoanMethod] = useState<'TRANSFERENCIA' | 'EFECTIVO' | 'TARJETA'>('TRANSFERENCIA');
    const [loanRef, setLoanRef] = useState('');
    const [loanNotes, setLoanNotes] = useState('');
    const [isSavingLoan, setIsSavingLoan] = useState(false);

    // Finiquito / Settlement form
    const [setEmpId, setSetEmpId] = useState('');
    const [setDate, setSetDate] = useState(todayIso);
    const [setCausal, setSetCausal] = useState('RENUNCIA_VOLUNTARIA');
    const [setMethod, setSetMethod] = useState<'TRANSFERENCIA' | 'EFECTIVO'>('TRANSFERENCIA');
    const [setNotes, setSetNotes] = useState('');
    const [settlementPreview, setSettlementPreview] = useState<SettlementPreview | null>(null);
    const [isLoadingSet, setIsLoadingSet] = useState(false);
    const [isExecutingSet, setIsExecutingSet] = useState(false);

    const parsedTotal = parseMoneyInput(loanTotal) ?? 0;
    const parsedInst = Math.max(1, Number(loanInstallments) || 1);
    const estimatedQuota = parsedTotal > 0 ? parsedTotal / parsedInst : 0;

    const handleRegisterLoan = async () => {
        if (!loanEmpId) return alert('Selecciona un colaborador.');
        if (parsedTotal <= 0) return alert('Ingresa un monto total mayor a 0.');
        setIsSavingLoan(true);
        try {
            const res = await apiClient.post('/payroll/loans', {
                employeeId: Number(loanEmpId),
                loanType,
                startDate: loanDate,
                totalAmount: parsedTotal,
                installmentsTotal: parsedInst,
                paymentMethod: loanMethod,
                referenceDocument: loanRef.trim() || null,
                notes: loanNotes.trim() || null,
            });
            if (res.data?.success) {
                const l: EmployeeLoan = res.data.data;
                onToast(`✓ ${LOAN_LABELS[l.loanType]} registrado para ${l.employeeName} (${l.installmentsTotal} cuotas de ${fmtMoney(l.installmentAmount)}).`);
                setLoanTotal('');
                setLoanRef('');
                setLoanNotes('');
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo registrar el préstamo'));
        } finally {
            setIsSavingLoan(false);
        }
    };

    const handleCancelLoan = async (l: EmployeeLoan) => {
        if (!confirm(`¿Anular ${LOAN_LABELS[l.loanType]} de ${l.employeeName} (${fmtMoney(l.totalAmount)})?`)) return;
        try {
            const res = await apiClient.put(`/payroll/loans/${l.id}/cancel`);
            if (res.data?.success) {
                onToast(`Préstamo #${l.id} anulado.`);
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo anular el préstamo'));
        }
    };

    const handlePreviewSettlement = async () => {
        if (!setEmpId) return alert('Selecciona un colaborador para simular la liquidación.');
        setIsLoadingSet(true);
        try {
            const res = await apiClient.get('/payroll/settlements/preview', {
                params: { employeeId: Number(setEmpId), terminationDate: setDate, causal: setCausal },
            });
            if (res.data?.success) setSettlementPreview(res.data.data);
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo calcular el finiquito'));
        } finally {
            setIsLoadingSet(false);
        }
    };

    const handleExecuteSettlement = async () => {
        if (!settlementPreview) return;
        if (!confirm(`¿Confirmar liquidación / finiquito de ${settlementPreview.employeeName} por ${fmtMoney(settlementPreview.netSettlement)}?\n\nEsto registrará el egreso, liquidará adelantos/préstamos pendientes y marcará al colaborador como inactivo desde ${settlementPreview.terminationDate}.`)) return;
        setIsExecutingSet(true);
        try {
            const res = await apiClient.post('/payroll/settlements', {
                employeeId: settlementPreview.employeeId,
                terminationDate: settlementPreview.terminationDate,
                causal: settlementPreview.causal,
                paymentMethod: setMethod,
                notes: setNotes.trim() || null,
            });
            if (res.data?.success) {
                onToast(`✓ Finiquito ejecutado para ${settlementPreview.employeeName} — Neto liquidado: ${fmtMoney(settlementPreview.netSettlement)}.`);
                setSettlementPreview(null);
                setSetEmpId('');
                setSetNotes('');
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo ejecutar la liquidación'));
        } finally {
            setIsExecutingSet(false);
        }
    };

    return (
        <div>
            {/* Section 1: Loans, IESS Loans & Judicial Retentions */}
            <div className="grid-cols-2" style={{ alignItems: 'start', marginBottom: '20px' }}>
                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Landmark size={18} /> Préstamos en Cuotas, IESS y Retenciones Judiciales
                    </h3>
                    <p className="text-muted" style={{ fontSize: '0.82rem', marginTop: 0, marginBottom: '12px' }}>
                        Los préstamos entregados por el gimnasio salen de caja hoy (sin doble conteo). Los quirografarios/hipotecarios IESS y pensiones alimenticias se descuentan automáticamente en cada rol.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <select className="form-input" value={loanEmpId} onChange={(e) => setLoanEmpId(e.target.value)}>
                            <option value="">Colaborador *</option>
                            {activeEmployees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
                        </select>
                        <select className="form-input" value={loanType} onChange={(e) => setLoanType(e.target.value as EmployeeLoan['loanType'])}>
                            {Object.entries(LOAN_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                        <input className="form-input" type="text" inputMode="decimal" placeholder="Monto Total ($) *" value={loanTotal} onChange={(e) => setLoanTotal(normalizeMoneyInput(e.target.value))} onBlur={() => setLoanTotal((p) => formatMoneyOnBlur(p))} />
                        <input className="form-input" type="number" min={1} max={120} placeholder="Cuotas" value={loanInstallments} onChange={(e) => setLoanInstallments(e.target.value)} />
                        <input type="date" className="form-input" value={loanDate} onChange={(e) => setLoanDate(e.target.value)} />
                    </div>
                    {estimatedQuota > 0 && (
                        <div style={{ padding: '8px 12px', borderRadius: '6px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontSize: '0.82rem', marginBottom: '10px' }}>
                            Cuota mensual automática: <strong>{fmtMoney(estimatedQuota)}</strong> × {parsedInst} cuota(s)
                        </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <select className="form-input" value={loanMethod} onChange={(e) => setLoanMethod(e.target.value as 'TRANSFERENCIA' | 'EFECTIVO' | 'TARJETA')}>
                            <option value="TRANSFERENCIA">Transferencia</option>
                            <option value="EFECTIVO">Efectivo</option>
                            <option value="TARJETA">Tarjeta</option>
                        </select>
                        <input className="form-input" placeholder="N.° Oficio / Planilla IESS / Autorización" value={loanRef} onChange={(e) => setLoanRef(e.target.value)} />
                    </div>
                    <input className="form-input" placeholder="Notas adicionales..." value={loanNotes} onChange={(e) => setLoanNotes(e.target.value)} />
                    <button className="btn-primary" style={{ width: '100%', gap: '6px' }} onClick={handleRegisterLoan} disabled={isSavingLoan}>
                        <Plus size={16} /> {isSavingLoan ? 'Guardando...' : 'Registrar Préstamo / Descuento'}
                    </button>
                </div>

                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Préstamos y Retenciones ({loans.length})</h3>
                    <div className="table-container">
                        <table className="table">
                            <thead>
                                <tr><th>Colaborador / Tipo</th><th>Cuotas</th><th>Saldo</th><th>Estado</th><th></th></tr>
                            </thead>
                            <tbody>
                                {loans.length === 0 ? (
                                    <tr><td colSpan={5} style={{ textAlign: 'center' }} className="text-muted">Sin préstamos ni retenciones registrados.</td></tr>
                                ) : (
                                    loans.map((l) => (
                                        <tr key={l.id} style={{ opacity: l.status === 'ANULADO' ? 0.45 : 1 }}>
                                            <td>
                                                <div style={{ fontWeight: 600 }}>{l.employeeName}</div>
                                                <div className="text-muted" style={{ fontSize: '0.74rem' }}>{LOAN_LABELS[l.loanType]} • Cuota {fmtMoney(l.installmentAmount)}</div>
                                            </td>
                                            <td style={{ fontSize: '0.82rem' }}>{l.installmentsPaid}/{l.installmentsTotal}</td>
                                            <td style={{ fontWeight: 700, color: l.remainingBalance > 0 ? '#b45309' : '#16a34a' }}>{fmtMoney(l.remainingBalance)}</td>
                                            <td>
                                                <span className={`badge ${l.status === 'PAGADO' ? 'success' : l.status === 'ANULADO' ? 'danger' : 'dark'}`} style={{ fontSize: '0.68rem' }}>
                                                    {l.status}
                                                </span>
                                            </td>
                                            <td>
                                                {l.status === 'ACTIVO' && l.installmentsPaid === 0 && (
                                                    <button className="btn-outline" style={{ padding: '4px 7px', borderColor: '#dc2626', color: '#dc2626' }} onClick={() => handleCancelLoan(l)} title="Anular">
                                                        <Trash2 size={13} />
                                                    </button>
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

            {/* Section 2: Finiquito / Settlement Calculator (Sec. 6.11) */}
            <div className="card">
                <h3 style={{ marginTop: 0, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <FileWarning size={18} /> Calculadora y Ejecución de Liquidación / Finiquito (Sec. 6.11)
                </h3>
                <p className="text-muted" style={{ fontSize: '0.83rem', marginTop: 0, marginBottom: '14px' }}>
                    Simula proporcionales (sueldo pendiente, 13°, 14°, vacaciones no gozadas), bonificación por desahucio (Art. 185: 25 %/año) e indemnización por despido intempestivo (Art. 188). Al ejecutar, bloquea roles posteriores a la fecha de salida.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '10px', marginBottom: '12px', alignItems: 'end' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Colaborador *</label>
                        <select className="form-input" style={{ margin: 0 }} value={setEmpId} onChange={(e) => { setSetEmpId(e.target.value); setSettlementPreview(null); }}>
                            <option value="">Selecciona empleado...</option>
                            {activeEmployees.map((e) => <option key={e.id} value={e.id}>{e.fullName} — {e.position}</option>)}
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Fecha de Salida *</label>
                        <input type="date" className="form-input" style={{ margin: 0 }} value={setDate} onChange={(e) => { setSetDate(e.target.value); setSettlementPreview(null); }} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Causal de Terminación *</label>
                        <select className="form-input" style={{ margin: 0 }} value={setCausal} onChange={(e) => { setSetCausal(e.target.value); setSettlementPreview(null); }}>
                            <option value="RENUNCIA_VOLUNTARIA">Renuncia Voluntaria (Desahucio 25%/año)</option>
                            <option value="DESAHUCIO">Desahucio (Art. 185)</option>
                            <option value="ACUERDO_MUTUO">Acuerdo Mutuo</option>
                            <option value="PERIODO_PRUEBA">Período de Prueba (≤90 días)</option>
                            <option value="DESPIDO_INTEMPESTIVO">Despido Intempestivo (Art. 185 + 188)</option>
                            <option value="VISTO_BUENO_EMPLEADOR">Visto Bueno Empleador</option>
                            <option value="VISTO_BUENO_TRABAJADOR">Visto Bueno Trabajador</option>
                        </select>
                    </div>
                    <button className="btn-outline" style={{ padding: '10px 16px', gap: '6px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }} onClick={handlePreviewSettlement} disabled={isLoadingSet || !setEmpId}>
                        <Calculator size={16} /> {isLoadingSet ? 'Calculando...' : 'Simular Finiquito'}
                    </button>
                </div>

                {settlementPreview && (
                    <div style={{ padding: '14px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1' }}>
                        <div className="flex-between" style={{ marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                            <div>
                                <strong>{settlementPreview.employeeName}</strong> ({settlementPreview.position}) • Ingreso: {settlementPreview.hireDate} → Salida: {settlementPreview.terminationDate} ({settlementPreview.tenureLabel})
                                <div className="text-muted" style={{ fontSize: '0.8rem', marginTop: '2px' }}>{settlementPreview.legalSummary}</div>
                            </div>
                            <span className="badge dark">{settlementPreview.causal}</span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '8px', fontSize: '0.84rem', marginBottom: '12px' }}>
                            <div style={{ padding: '8px', background: '#fff', borderRadius: '6px', border: '1px solid #e2e8f0' }}>Sueldo pendiente ({settlementPreview.pendingMonthDays}d): <strong>{fmtMoney(settlementPreview.pendingSalaryAmount)}</strong></div>
                            <div style={{ padding: '8px', background: '#fff', borderRadius: '6px', border: '1px solid #e2e8f0' }}>Prop. Décimo 13°: <strong>{fmtMoney(settlementPreview.proportionalDecimo13)}</strong></div>
                            <div style={{ padding: '8px', background: '#fff', borderRadius: '6px', border: '1px solid #e2e8f0' }}>Prop. Décimo 14°: <strong>{fmtMoney(settlementPreview.proportionalDecimo14)}</strong></div>
                            <div style={{ padding: '8px', background: '#fff', borderRadius: '6px', border: '1px solid #e2e8f0' }}>Vacaciones ({settlementPreview.unusedVacationDays}d): <strong>{fmtMoney(settlementPreview.unusedVacationAmount)}</strong></div>
                            <div style={{ padding: '8px', background: '#fff', borderRadius: '6px', border: '1px solid #e2e8f0' }}>Desahucio (25%/año): <strong>{fmtMoney(settlementPreview.desahucioIndemnity)}</strong></div>
                            <div style={{ padding: '8px', background: '#fff', borderRadius: '6px', border: '1px solid #e2e8f0' }}>Despido (Art. 188): <strong>{fmtMoney(settlementPreview.despidoIndemnity)}</strong></div>
                            <div style={{ padding: '8px', background: '#fffbeb', borderRadius: '6px', border: '1px solid #fde68a', color: '#92400e' }}>− Adelantos/Préstamos: <strong>-{fmtMoney(settlementPreview.pendingAdvancesDeduction + settlementPreview.activeLoansDeduction)}</strong></div>
                        </div>

                        <div className="flex-between" style={{ flexWrap: 'wrap', gap: '10px', paddingTop: '10px', borderTop: '1px solid #cbd5e1' }}>
                            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                                <select className="form-input" style={{ margin: 0, width: '160px' }} value={setMethod} onChange={(e) => setSetMethod(e.target.value as 'TRANSFERENCIA' | 'EFECTIVO')}>
                                    <option value="TRANSFERENCIA">Transferencia</option>
                                    <option value="EFECTIVO">Efectivo</option>
                                </select>
                                <input className="form-input" style={{ margin: 0, width: '250px' }} placeholder="N.° Acta SUT / Observaciones" value={setNotes} onChange={(e) => setSetNotes(e.target.value)} />
                            </div>
                            <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                                <div style={{ textAlign: 'right' }}>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>NETO FINIQUITO</div>
                                    <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#dc2626' }}>{fmtMoney(settlementPreview.netSettlement)}</div>
                                </div>
                                <button className="btn-primary" style={{ backgroundColor: '#dc2626', padding: '10px 18px' }} onClick={handleExecuteSettlement} disabled={isExecutingSet}>
                                    {isExecutingSet ? 'Liquidando...' : 'Ejecutar Finiquito y Dar de Baja'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
