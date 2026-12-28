import { useState } from 'react';
import { Calendar, AlertTriangle, Plus, Stethoscope } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getLocalTodayIso } from '../../utils/dateUtils';
import {
    Employee,
    LeaveRecord,
    PayrollSettings,
    VacationRecord,
    countInclusiveDays,
    getApiError,
} from './payrollTypes';

interface Props {
    settings: PayrollSettings;
    activeEmployees: Employee[];
    vacations: VacationRecord[];
    leaves: LeaveRecord[];
    onRefresh: () => void;
    onToast: (msg: string) => void;
}

const LEAVE_LABELS: Record<LeaveRecord['leaveType'], string> = {
    PERMISO_CON_SUELDO: 'Permiso con Sueldo (100%)',
    PERMISO_SIN_SUELDO: 'Permiso sin Sueldo (Descuenta días)',
    ENFERMEDAD_EMPLEADOR: 'Enfermedad días 1–3 (50% Empleador)',
    ENFERMEDAD_IESS: 'Subsidio Enfermedad IESS (Descuenta días)',
    MATERNIDAD: 'Licencia Maternidad (12 sem)',
    PATERNIDAD: 'Licencia Paternidad (15 días)',
    LACTANCIA: 'Lactancia (Jornada 6h)',
    CALAMIDAD_DOMESTICA: 'Calamidad Doméstica (3 días)',
};

export default function VacationsLeavesTab({ settings, activeEmployees, vacations, leaves, onRefresh, onToast }: Props) {
    const todayIso = getLocalTodayIso();

    // Vacations form
    const [vacEmployeeId, setVacEmployeeId] = useState('');
    const [vacStartDate, setVacStartDate] = useState(todayIso);
    const [vacEndDate, setVacEndDate] = useState(todayIso);
    const [vacStatus, setVacStatus] = useState<'PROGRAMADA' | 'APROBADA' | 'TOMADA'>('APROBADA');
    const [vacNotes, setVacNotes] = useState('');
    const [isSavingVac, setIsSavingVac] = useState(false);

    // Leaves form
    const [leaveEmployeeId, setLeaveEmployeeId] = useState('');
    const [leaveType, setLeaveType] = useState<LeaveRecord['leaveType']>('PERMISO_SIN_SUELDO');
    const [leaveStart, setLeaveStart] = useState(todayIso);
    const [leaveEnd, setLeaveEnd] = useState(todayIso);
    const [leaveDoc, setLeaveDoc] = useState('');
    const [leaveNotes, setLeaveNotes] = useState('');
    const [isSavingLeave, setIsSavingLeave] = useState(false);

    const selectedVacEmp = activeEmployees.find((e) => e.id === Number(vacEmployeeId)) || null;
    const vacCalculatedDays = countInclusiveDays(vacStartDate, vacEndDate);
    const leaveDays = countInclusiveDays(leaveStart, leaveEnd);

    const handleRegisterVacation = async () => {
        if (!vacEmployeeId) return alert('Selecciona un colaborador.');
        if (vacCalculatedDays <= 0) return alert('La fecha fin debe ser igual o posterior a la fecha inicio.');
        setIsSavingVac(true);
        try {
            const res = await apiClient.post('/payroll/vacations', {
                employeeId: Number(vacEmployeeId),
                startDate: vacStartDate,
                endDate: vacEndDate,
                status: vacStatus,
                notes: vacNotes.trim() || null,
            });
            if (res.data?.success) {
                const v: VacationRecord = res.data.data;
                onToast(`✓ Vacaciones registradas para ${v.employeeName}: ${v.daysCount} día(s).`);
                setVacNotes('');
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudieron registrar las vacaciones'));
        } finally {
            setIsSavingVac(false);
        }
    };

    const handleUpdateVacationStatus = async (v: VacationRecord, status: VacationRecord['status']) => {
        try {
            const res = await apiClient.put(`/payroll/vacations/${v.id}/status`, { status });
            if (res.data?.success) onRefresh();
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo actualizar el estado'));
        }
    };

    const handleRegisterLeave = async () => {
        if (!leaveEmployeeId) return alert('Selecciona un colaborador.');
        if (leaveDays <= 0) return alert('Rango de fechas inválido.');
        setIsSavingLeave(true);
        try {
            const res = await apiClient.post('/payroll/leaves', {
                employeeId: Number(leaveEmployeeId),
                leaveType,
                startDate: leaveStart,
                endDate: leaveEnd,
                status: 'APROBADA',
                supportDocument: leaveDoc.trim() || null,
                notes: leaveNotes.trim() || null,
            });
            if (res.data?.success) {
                const lv: LeaveRecord = res.data.data;
                onToast(`✓ ${LEAVE_LABELS[lv.leaveType]} registrado para ${lv.employeeName} (${lv.daysCount} día(s)).`);
                setLeaveDoc('');
                setLeaveNotes('');
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo registrar el permiso o licencia'));
        } finally {
            setIsSavingLeave(false);
        }
    };

    const handleUpdateLeaveStatus = async (lv: LeaveRecord, status: LeaveRecord['status']) => {
        try {
            const res = await apiClient.put(`/payroll/leaves/${lv.id}/status`, { status });
            if (res.data?.success) onRefresh();
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo actualizar el estado del permiso'));
        }
    };

    return (
        <div>
            {/* Vacations Section */}
            <div className="grid-cols-2" style={{ alignItems: 'start', marginBottom: '20px' }}>
                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '6px' }}>Registrar Vacaciones (Art. 69 Código del Trabajo)</h3>
                    <p className="text-muted" style={{ fontSize: '0.83rem', marginTop: 0, marginBottom: '12px' }}>
                        {settings.annualVacationDays} días/año + 1 día adicional desde el 6.° año (máx. 30 días/año). Gestión independiente de pagos.
                    </p>

                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Colaborador *</label>
                    <select className="form-input" value={vacEmployeeId} onChange={(e) => setVacEmployeeId(e.target.value)}>
                        <option value="">Selecciona empleado...</option>
                        {activeEmployees.map((e) => (
                            <option key={e.id} value={e.id}>
                                {e.fullName} — Disponibles: {Number(e.vacationAvailableDays ?? 0).toFixed(1)} días
                            </option>
                        ))}
                    </select>

                    {selectedVacEmp && (
                        <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '10px', fontSize: '0.82rem' }}>
                            <div><strong>Ingreso:</strong> {selectedVacEmp.hireDate || '—'} ({selectedVacEmp.tenureLabel})</div>
                            <div style={{ display: 'flex', gap: '14px', marginTop: '5px', flexWrap: 'wrap' }}>
                                <span>Ganados: <strong>{Number(selectedVacEmp.vacationEarnedDays ?? 0).toFixed(1)} d</strong></span>
                                <span>Tomados: <strong>{selectedVacEmp.vacationTakenDays ?? 0} d</strong></span>
                                <span style={{ color: (selectedVacEmp.vacationAvailableDays ?? 0) >= vacCalculatedDays ? '#166534' : '#b45309', fontWeight: 700 }}>
                                    Disponibles: {Number(selectedVacEmp.vacationAvailableDays ?? 0).toFixed(1)} d
                                </span>
                            </div>
                        </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Fecha Inicio *</label>
                            <input type="date" className="form-input" value={vacStartDate} onChange={(e) => setVacStartDate(e.target.value)} />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Fecha Fin *</label>
                            <input type="date" className="form-input" value={vacEndDate} min={vacStartDate} onChange={(e) => setVacEndDate(e.target.value)} />
                        </div>
                    </div>

                    <div style={{ padding: '9px 12px', borderRadius: '8px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', marginBottom: '10px', fontSize: '0.84rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}><Calendar size={15} color="#1d4ed8" /> Días calendario:</span>
                        <strong style={{ fontSize: '1.05rem', color: '#1d4ed8' }}>{vacCalculatedDays} día(s)</strong>
                    </div>

                    {selectedVacEmp && vacCalculatedDays > (selectedVacEmp.vacationAvailableDays ?? 0) && (
                        <div style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#fffbeb', border: '1px solid #f59e0b', color: '#92400e', fontSize: '0.78rem', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <AlertTriangle size={14} /> Supera el saldo actual ({Number(selectedVacEmp.vacationAvailableDays ?? 0).toFixed(1)} d) — quedará como adelanto de vacaciones.
                        </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '10px' }}>
                        <select className="form-input" value={vacStatus} onChange={(e) => setVacStatus(e.target.value as 'PROGRAMADA' | 'APROBADA' | 'TOMADA')}>
                            <option value="APROBADA">Aprobada</option>
                            <option value="PROGRAMADA">Programada</option>
                            <option value="TOMADA">Tomada</option>
                        </select>
                        <input className="form-input" placeholder="Observación / reemplazo..." value={vacNotes} onChange={(e) => setVacNotes(e.target.value)} />
                    </div>

                    <button className="btn-primary" style={{ width: '100%', gap: '6px' }} onClick={handleRegisterVacation} disabled={isSavingVac || !vacEmployeeId || vacCalculatedDays <= 0}>
                        <Plus size={16} /> {isSavingVac ? 'Guardando...' : `Registrar ${vacCalculatedDays} Día(s) de Vacaciones`}
                    </button>
                </div>

                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Saldos de Vacaciones por Empleado</h3>
                    <div className="table-container">
                        <table className="table">
                            <thead>
                                <tr><th>Colaborador</th><th>Antigüedad</th><th>Ganados</th><th>Tomados</th><th>Disp.</th></tr>
                            </thead>
                            <tbody>
                                {activeEmployees.length === 0 ? (
                                    <tr><td colSpan={5} style={{ textAlign: 'center' }} className="text-muted">Sin empleados activos.</td></tr>
                                ) : (
                                    activeEmployees.map((e) => (
                                        <tr key={e.id}>
                                            <td><div style={{ fontWeight: 600 }}>{e.fullName}</div><div className="text-muted" style={{ fontSize: '0.73rem' }}>{e.position}</div></td>
                                            <td style={{ fontSize: '0.8rem' }}>{e.tenureLabel}</td>
                                            <td>{Number(e.vacationEarnedDays ?? 0).toFixed(1)} d</td>
                                            <td>{e.vacationTakenDays ?? 0} d</td>
                                            <td><span className={`badge ${(e.vacationAvailableDays ?? 0) >= 0 ? 'success' : 'danger'}`}>{Number(e.vacationAvailableDays ?? 0).toFixed(1)} d</span></td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* Leaves & Permissions Section (Sec. 6.5 PER-02/03/04/05) */}
            <div className="grid-cols-2" style={{ alignItems: 'start', marginBottom: '20px' }}>
                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Stethoscope size={18} /> Registrar Permiso o Licencia (Sec. 6.5)
                    </h3>
                    <p className="text-muted" style={{ fontSize: '0.82rem', marginTop: 0, marginBottom: '12px' }}>
                        Los permisos sin sueldo y subsidios IESS aprobados ajustan automáticamente los <strong>días trabajados</strong> del rol de pago de ese mes.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <select className="form-input" value={leaveEmployeeId} onChange={(e) => setLeaveEmployeeId(e.target.value)}>
                            <option value="">Colaborador *</option>
                            {activeEmployees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
                        </select>
                        <select className="form-input" value={leaveType} onChange={(e) => setLeaveType(e.target.value as LeaveRecord['leaveType'])}>
                            {Object.entries(LEAVE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <input type="date" className="form-input" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} />
                        <input type="date" className="form-input" value={leaveEnd} min={leaveStart} onChange={(e) => setLeaveEnd(e.target.value)} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <input className="form-input" placeholder="Respaldo / Certificado médico (opc.)" value={leaveDoc} onChange={(e) => setLeaveDoc(e.target.value)} />
                        <input className="form-input" placeholder="Observaciones..." value={leaveNotes} onChange={(e) => setLeaveNotes(e.target.value)} />
                    </div>
                    <button className="btn-primary" style={{ width: '100%', gap: '6px' }} onClick={handleRegisterLeave} disabled={isSavingLeave || !leaveEmployeeId || leaveDays <= 0}>
                        <Plus size={16} /> {isSavingLeave ? 'Guardando...' : `Registrar Licencia / Permiso (${leaveDays} día(s))`}
                    </button>
                </div>

                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Permisos y Licencias Registrados ({leaves.length})</h3>
                    <div className="table-container">
                        <table className="table">
                            <thead>
                                <tr><th>Colaborador / Tipo</th><th>Fechas</th><th>Impacto Rol</th><th>Acciones</th></tr>
                            </thead>
                            <tbody>
                                {leaves.length === 0 ? (
                                    <tr><td colSpan={4} style={{ textAlign: 'center' }} className="text-muted">Sin permisos ni licencias registrados.</td></tr>
                                ) : (
                                    leaves.map((lv) => (
                                        <tr key={lv.id} style={{ opacity: lv.status === 'CANCELADA' ? 0.45 : 1 }}>
                                            <td>
                                                <div style={{ fontWeight: 600 }}>{lv.employeeName}</div>
                                                <div className="text-muted" style={{ fontSize: '0.75rem' }}>{LEAVE_LABELS[lv.leaveType] || lv.leaveType}</div>
                                            </td>
                                            <td style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{lv.startDate} → {lv.endDate} ({lv.daysCount} d)</td>
                                            <td>
                                                <span className={`badge ${lv.affectsPay ? 'danger' : 'success'}`} style={{ fontSize: '0.68rem' }}>
                                                    {lv.affectsPay ? `Descuenta días (${lv.employerPayPercentage}%)` : `Con sueldo (${lv.employerPayPercentage}%)`}
                                                </span>
                                            </td>
                                            <td>
                                                {lv.status !== 'CANCELADA' ? (
                                                    <button className="btn-outline" style={{ padding: '4px 8px', fontSize: '0.73rem', borderColor: '#dc2626', color: '#dc2626' }} onClick={() => handleUpdateLeaveStatus(lv, 'CANCELADA')}>
                                                        Cancelar
                                                    </button>
                                                ) : (
                                                    <span className="badge danger" style={{ fontSize: '0.68rem' }}>Cancelada</span>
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

            {/* Vacations History Table */}
            <div className="card">
                <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Historial de Vacaciones ({vacations.length})</h3>
                <div className="table-container">
                    <table className="table">
                        <thead>
                            <tr><th>Colaborador</th><th>Período</th><th>Días</th><th>Estado</th><th>Nota</th><th>Acciones</th></tr>
                        </thead>
                        <tbody>
                            {vacations.length === 0 ? (
                                <tr><td colSpan={6} style={{ textAlign: 'center' }} className="text-muted">Sin vacaciones registradas.</td></tr>
                            ) : (
                                vacations.map((v) => (
                                    <tr key={v.id} style={{ opacity: v.status === 'CANCELADA' ? 0.45 : 1 }}>
                                        <td style={{ fontWeight: 600 }}>{v.employeeName}</td>
                                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem' }}>{v.startDate} → {v.endDate}</td>
                                        <td style={{ fontWeight: 700 }}>{v.daysCount} d</td>
                                        <td>
                                            <span className={`badge ${v.status === 'CANCELADA' ? 'danger' : v.status === 'TOMADA' ? 'success' : 'dark'}`} style={v.status === 'APROBADA' ? { backgroundColor: '#2563eb', color: '#fff' } : undefined}>
                                                {v.status}
                                            </span>
                                        </td>
                                        <td className="text-muted" style={{ fontSize: '0.82rem' }}>{v.notes || '—'}</td>
                                        <td>
                                            {v.status !== 'CANCELADA' && (
                                                <div style={{ display: 'flex', gap: '6px' }}>
                                                    {v.status !== 'TOMADA' && (
                                                        <button className="btn-outline" style={{ padding: '4px 8px', fontSize: '0.74rem', borderColor: '#16a34a', color: '#16a34a' }} onClick={() => handleUpdateVacationStatus(v, 'TOMADA')}>
                                                            Marcar Tomada
                                                        </button>
                                                    )}
                                                    <button className="btn-outline" style={{ padding: '4px 8px', fontSize: '0.74rem', borderColor: '#dc2626', color: '#dc2626' }} onClick={() => handleUpdateVacationStatus(v, 'CANCELADA')}>
                                                        Cancelar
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
    );
}
