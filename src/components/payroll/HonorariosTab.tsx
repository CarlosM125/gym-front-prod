import { useEffect, useState } from 'react';
import {
    Plus,
    CheckCircle2,
    AlertTriangle,
    FileCheck2,
    Banknote,
    Trash2,
    Receipt,
    ShieldAlert,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getLocalTodayIso } from '../../utils/dateUtils';
import { normalizeMoneyInput, formatMoneyOnBlur, parseMoneyInput } from '../../utils/moneyInput';
import {
    PayrollSettings,
    ProfessionalInvoice,
    ProfessionalProvider,
    fmtMoney,
    getApiError,
} from './payrollTypes';

interface Props {
    settings: PayrollSettings;
    branches: Array<{ id: number; name: string }>;
    providers: ProfessionalProvider[];
    invoices: ProfessionalInvoice[];
    onRefresh: () => void;
    onToast: (msg: string) => void;
}

export default function HonorariosTab({ settings, branches, providers, invoices, onRefresh, onToast }: Props) {
    const todayIso = getLocalTodayIso();
    const activeProviders = providers.filter((p) => p.isActive);

    // Invoice form
    const [invProviderId, setInvProviderId] = useState('');
    const [invNumber, setInvNumber] = useState('');
    const [invAccessKey, setInvAccessKey] = useState('');
    const [invDate, setInvDate] = useState(todayIso);
    const [invConcept, setInvConcept] = useState('ENTRENADOR_DEPORTISTA');
    const [invDescription, setInvDescription] = useState('');
    const [invSessions, setInvSessions] = useState('');
    const [invSubtotal, setInvSubtotal] = useState('');
    const [invIvaRate, setInvIvaRate] = useState(String(settings.defaultIvaRate ?? 15));
    const [invConformity, setInvConformity] = useState(false);
    const [invMethod, setInvMethod] = useState<'TRANSFERENCIA' | 'EFECTIVO' | 'TARJETA'>('TRANSFERENCIA');
    const [invNotes, setInvNotes] = useState('');
    const [invPreview, setInvPreview] = useState<ProfessionalInvoice | null>(null);
    const [isSavingInv, setIsSavingInv] = useState(false);

    // New provider form
    const [provName, setProvName] = useState('');
    const [provRuc, setProvRuc] = useState('');
    const [provType, setProvType] = useState<'PERSONA_NATURAL' | 'SOCIEDAD'>('PERSONA_NATURAL');
    const [provRegime, setProvRegime] = useState<'GENERAL' | 'RIMPE_EMPRENDEDOR' | 'RIMPE_NEGOCIO_POPULAR'>('GENERAL');
    const [provConcept, setProvConcept] = useState<ProfessionalProvider['defaultServiceConcept']>('ENTRENADOR_DEPORTISTA');
    const [provDegree, setProvDegree] = useState(true);
    const [provSpecialty, setProvSpecialty] = useState('Instructor Externo');
    const [provRateType, setProvRateType] = useState<'POR_CLASE' | 'POR_HORA' | 'VALOR_FIJO' | 'POR_CLIENTE'>('POR_CLASE');
    const [provRateAmt, setProvRateAmt] = useState('');
    const [provBranchId, setProvBranchId] = useState('');
    const [provBank, setProvBank] = useState('');
    const [provFixedSchedule, setProvFixedSchedule] = useState(false);
    const [provExclusivity, setProvExclusivity] = useState(false);
    const [provIdenticalPay, setProvIdenticalPay] = useState(false);
    const [provPermanentRole, setProvPermanentRole] = useState(false);
    const [isSavingProv, setIsSavingProv] = useState(false);

    const selectedProvider = activeProviders.find((p) => p.id === Number(invProviderId)) || null;

    useEffect(() => {
        if (selectedProvider) {
            setInvConcept(selectedProvider.defaultServiceConcept);
            if (selectedProvider.taxRegime === 'RIMPE_NEGOCIO_POPULAR') {
                setInvIvaRate('0');
            } else {
                setInvIvaRate(String(settings.defaultIvaRate ?? 15));
            }
        }
    }, [selectedProvider, settings.defaultIvaRate]);

    // Live authoritative SRI retention preview
    useEffect(() => {
        const sub = parseMoneyInput(invSubtotal);
        if (!invProviderId || sub === null || sub <= 0) {
            setInvPreview(null);
            return;
        }
        const timer = setTimeout(async () => {
            try {
                const res = await apiClient.post('/payroll/contractors/invoices/preview', {
                    providerId: Number(invProviderId),
                    invoiceDate: invDate,
                    serviceConcept: invConcept,
                    subtotal: sub,
                    ivaRate: parseMoneyInput(invIvaRate) ?? 15,
                });
                if (res.data?.success) setInvPreview(res.data.data);
            } catch {
                setInvPreview(null);
            }
        }, 200);
        return () => clearTimeout(timer);
    }, [invProviderId, invDate, invConcept, invSubtotal, invIvaRate]);

    const handleRegisterInvoice = async () => {
        const sub = parseMoneyInput(invSubtotal);
        if (!invProviderId) return alert('Selecciona un prestador de servicios.');
        if (!invNumber.trim()) return alert('Ingresa el número de factura.');
        if (sub === null || sub <= 0) return alert('Ingresa un subtotal mayor a 0.');

        setIsSavingInv(true);
        try {
            const res = await apiClient.post('/payroll/contractors/invoices', {
                providerId: Number(invProviderId),
                invoiceNumber: invNumber.trim(),
                sriAccessKey: invAccessKey.trim() || null,
                invoiceDate: invDate,
                serviceConcept: invConcept,
                serviceDescription: invDescription.trim() || null,
                sessionsOrHours: invSessions.trim() ? parseMoneyInput(invSessions) : null,
                subtotal: sub,
                ivaRate: parseMoneyInput(invIvaRate) ?? 15,
                serviceConformityApproved: invConformity,
                paymentMethod: invMethod,
                notes: invNotes.trim() || null,
            });
            if (res.data?.success) {
                const created: ProfessionalInvoice = res.data.data;
                onToast(`✓ Factura #${created.invoiceNumber} registrada — Ret. IR ${fmtMoney(created.rentaRetentionAmount)} / IVA ${fmtMoney(created.ivaRetentionAmount)} — Neto a pagar: ${fmtMoney(created.netToPay)}.`);
                setInvNumber('');
                setInvAccessKey('');
                setInvDescription('');
                setInvSessions('');
                setInvSubtotal('');
                setInvConformity(false);
                setInvNotes('');
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo registrar la factura de honorarios'));
        } finally {
            setIsSavingInv(false);
        }
    };

    const handleApproveConformity = async (inv: ProfessionalInvoice) => {
        try {
            const res = await apiClient.put(`/payroll/contractors/invoices/${inv.id}/conformity`);
            if (res.data?.success) {
                onToast(`✓ Conformidad aprobada para factura #${inv.invoiceNumber} (${inv.providerName}). Ya está habilitada para pago.`);
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'Error aprobando conformidad'));
        }
    };

    const handleMarkRetention = async (inv: ProfessionalInvoice) => {
        const num = prompt(`Ingresa el número de comprobante de retención SRI para la factura #${inv.invoiceNumber}:`, inv.retentionNumber || '001-001-');
        if (!num || !num.trim()) return;
        try {
            const res = await apiClient.put(`/payroll/contractors/invoices/${inv.id}/retention`, {
                retentionNumber: num.trim(),
                issuedDate: todayIso,
            });
            if (res.data?.success) {
                onToast(`✓ Retención SRI #${num.trim()} registrada en factura #${inv.invoiceNumber}.`);
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo registrar la retención'));
        }
    };

    const handlePayInvoice = async (inv: ProfessionalInvoice) => {
        if (!inv.serviceConformityApproved) {
            return alert('Bloqueo PRO-08: primero debes aprobar la conformidad del servicio antes de pagar esta factura.');
        }
        if (!confirm(`¿Confirmar pago de ${fmtMoney(inv.netToPay)} a ${inv.providerName} por factura #${inv.invoiceNumber}? Se registrará en egresos (HONORARIOS).`)) return;
        try {
            const res = await apiClient.put(`/payroll/contractors/invoices/${inv.id}/pay`, {
                paymentMethod: inv.paymentMethod || 'TRANSFERENCIA',
                paymentDate: todayIso,
            });
            if (res.data?.success) {
                onToast(`✓ Factura #${inv.invoiceNumber} pagada (${fmtMoney(inv.netToPay)}) y contabilizada en Honorarios.`);
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo pagar la factura'));
        }
    };

    const handleCancelInvoice = async (inv: ProfessionalInvoice) => {
        if (!confirm(`¿Anular factura #${inv.invoiceNumber} de ${inv.providerName}?`)) return;
        try {
            const res = await apiClient.put(`/payroll/contractors/invoices/${inv.id}/cancel`);
            if (res.data?.success) {
                onToast(`Factura #${inv.invoiceNumber} anulada.`);
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo anular la factura'));
        }
    };

    const handleCreateProvider = async () => {
        if (!provName.trim() || !provRuc.trim()) return alert('Nombre y RUC/Cédula son obligatorios.');
        setIsSavingProv(true);
        try {
            const res = await apiClient.post('/payroll/contractors', {
                fullName: provName.trim(),
                documentOrRuc: provRuc.trim(),
                providerType: provType,
                taxRegime: provRegime,
                defaultServiceConcept: provConcept,
                hasUniversityDegree: provDegree,
                specialty: provSpecialty.trim() || 'Instructor Externo',
                contractRateType: provRateType,
                contractRateAmount: provRateAmt.trim() ? parseMoneyInput(provRateAmt) : null,
                branchId: provBranchId ? Number(provBranchId) : null,
                bankAccountInfo: provBank.trim() || null,
                hasFixedSchedule: provFixedSchedule,
                hasExclusivity: provExclusivity,
                identicalMonthlyPay: provIdenticalPay,
                permanentRole: provPermanentRole,
            });
            if (res.data?.success) {
                onToast(`✓ Prestador "${provName.trim()}" registrado en módulo de Honorarios.`);
                setProvName('');
                setProvRuc('');
                setProvRateAmt('');
                setProvBank('');
                setProvFixedSchedule(false);
                setProvExclusivity(false);
                setProvIdenticalPay(false);
                setProvPermanentRole(false);
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo registrar el prestador'));
        } finally {
            setIsSavingProv(false);
        }
    };

    return (
        <div>
            {/* Top: Register Honorarios Invoice + Live SRI Retention Calculator */}
            <div className="card" style={{ marginBottom: '20px' }}>
                <div className="flex-between" style={{ marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                        <h3 style={{ margin: 0 }}>Registrar Factura de Servicios Profesionales / Honorarios (Sec. 6.15 y 7.4)</h3>
                        <p className="text-muted" style={{ fontSize: '0.83rem', margin: '3px 0 0 0' }}>
                            Fuera del rol de dependencia: calcula automáticamente Retención IR e IVA según régimen SRI ({settings.companySriStatus}), bloquea facturas duplicadas y exige conformidad previa al pago.
                        </p>
                    </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '10px', marginBottom: '10px' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Prestador *</label>
                        <select className="form-input" style={{ margin: 0 }} value={invProviderId} onChange={(e) => setInvProviderId(e.target.value)}>
                            <option value="">Selecciona prestador externo...</option>
                            {activeProviders.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.fullName} — {p.specialty} ({p.taxRegime})
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>N.° Factura *</label>
                        <input className="form-input" style={{ margin: 0 }} placeholder="001-001-0000123" value={invNumber} onChange={(e) => setInvNumber(e.target.value)} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Fecha Factura *</label>
                        <input type="date" className="form-input" style={{ margin: 0 }} value={invDate} onChange={(e) => setInvDate(e.target.value)} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Concepto Retención SRI</label>
                        <select className="form-input" style={{ margin: 0 }} value={invConcept} onChange={(e) => setInvConcept(e.target.value)}>
                            <option value="ENTRENADOR_DEPORTISTA">Entrenador / Deportista (10%)</option>
                            <option value="PN_INTELECTO">PN Predomina Intelecto / Salud (10%)</option>
                            <option value="DOCENCIA_PN">Docencia Persona Natural (10%)</option>
                            <option value="SOCIEDAD_SERVICIOS">Servicios Sociedad (5%)</option>
                            <option value="PN_MANO_OBRA">PN Mano de Obra (3%)</option>
                            <option value="OTRO_SERVICIO">Otro Servicio (3%)</option>
                        </select>
                    </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginBottom: '10px' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Subtotal sin IVA ($) *</label>
                        <input
                            className="form-input"
                            style={{ margin: 0, fontWeight: 700 }}
                            type="text"
                            inputMode="decimal"
                            placeholder="500.00"
                            value={invSubtotal}
                            onChange={(e) => setInvSubtotal(normalizeMoneyInput(e.target.value))}
                            onBlur={() => setInvSubtotal((p) => formatMoneyOnBlur(p))}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Tarifa IVA (%)</label>
                        <select className="form-input" style={{ margin: 0 }} value={invIvaRate} onChange={(e) => setInvIvaRate(e.target.value)}>
                            <option value={String(settings.defaultIvaRate ?? 15)}>IVA {settings.defaultIvaRate ?? 15}%</option>
                            <option value="0">IVA 0% (Salud / Exento / RIMPE Pop.)</option>
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Clases / Horas (opc.)</label>
                        <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" placeholder="Ej. 20" value={invSessions} onChange={(e) => setInvSessions(normalizeMoneyInput(e.target.value))} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Clave Acceso SRI (opc.)</label>
                        <input className="form-input" style={{ margin: 0 }} placeholder="49 dígitos (control duplicado)" value={invAccessKey} onChange={(e) => setInvAccessKey(e.target.value)} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Método de Pago</label>
                        <select className="form-input" style={{ margin: 0 }} value={invMethod} onChange={(e) => setInvMethod(e.target.value as 'TRANSFERENCIA' | 'EFECTIVO' | 'TARJETA')}>
                            <option value="TRANSFERENCIA">Transferencia</option>
                            <option value="EFECTIVO">Efectivo</option>
                            <option value="TARJETA">Tarjeta</option>
                        </select>
                    </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px', marginBottom: '12px' }}>
                    <input className="form-input" style={{ margin: 0 }} placeholder="Descripción del servicio prestado (ej. 20 clases grupales de yoga enero 2027)" value={invDescription} onChange={(e) => setInvDescription(e.target.value)} />
                    <input className="form-input" style={{ margin: 0 }} placeholder="Notas adicionales..." value={invNotes} onChange={(e) => setInvNotes(e.target.value)} />
                </div>

                {selectedProvider?.dualRoleAlert && (
                    <div style={{ padding: '8px 12px', borderRadius: '6px', backgroundColor: '#fef2f2', border: '1px solid #ef4444', color: '#991b1b', fontSize: '0.82rem', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <ShieldAlert size={16} /> <strong>Alerta PRO-13:</strong> {selectedProvider.fullName} también figura como empleado activo en nómina. Validar con contador/abogado laboral.
                    </div>
                )}

                {invPreview && (
                    <div style={{ padding: '12px 14px', borderRadius: '8px', backgroundColor: '#f0fdf4', border: '1px solid #86efac', marginBottom: '12px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', fontSize: '0.85rem' }}>
                        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                            <span>Subtotal: <strong>{fmtMoney(invPreview.subtotal)}</strong></span>
                            <span>+ IVA ({invPreview.ivaRate}%): <strong>{fmtMoney(invPreview.ivaAmount)}</strong></span>
                            <span style={{ color: '#b45309' }}>− Ret. Renta ({invPreview.rentaRetentionRate}%): <strong>{fmtMoney(invPreview.rentaRetentionAmount)}</strong></span>
                            <span style={{ color: '#1d4ed8' }}>− Ret. IVA ({invPreview.ivaRetentionRate}%): <strong>{fmtMoney(invPreview.ivaRetentionAmount)}</strong></span>
                            {invPreview.retentionDueDate && (
                                <span className="text-muted">Plazo retención (5d): <strong>{invPreview.retentionDueDate}</strong></span>
                            )}
                        </div>
                        <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#166534' }}>
                            Neto a Pagar: {fmtMoney(invPreview.netToPay)}
                        </div>
                    </div>
                )}

                <div className="flex-between" style={{ flexWrap: 'wrap', gap: '10px' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', fontWeight: 600, cursor: 'pointer' }}>
                        <input type="checkbox" checked={invConformity} onChange={(e) => setInvConformity(e.target.checked)} />
                        Aprobar conformidad del servicio al registrar (requisito PRO-08 para poder pagar)
                    </label>
                    <button className="btn-primary" style={{ gap: '6px', padding: '10px 18px' }} onClick={handleRegisterInvoice} disabled={isSavingInv}>
                        <Plus size={16} /> {isSavingInv ? 'Registrando...' : 'Registrar Factura de Honorarios'}
                    </button>
                </div>
            </div>

            {/* Invoices Table */}
            <div className="card" style={{ marginBottom: '20px' }}>
                <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Facturas de Honorarios y Retenciones SRI ({invoices.length})</h3>
                <div className="table-container">
                    <table className="table">
                        <thead>
                            <tr>
                                <th>Factura / Fecha</th>
                                <th>Prestador</th>
                                <th>Subtotal / IVA</th>
                                <th>Retenciones SRI</th>
                                <th>Neto</th>
                                <th>Estado / Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {invoices.length === 0 ? (
                                <tr><td colSpan={6} style={{ textAlign: 'center' }} className="text-muted">Sin facturas de honorarios en este rango.</td></tr>
                            ) : (
                                invoices.map((inv) => (
                                    <tr key={inv.id} style={{ opacity: inv.paymentStatus === 'ANULADA' ? 0.45 : 1 }}>
                                        <td style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                                            <div style={{ fontWeight: 700 }}>{inv.invoiceNumber}</div>
                                            <div className="text-muted" style={{ fontSize: '0.74rem' }}>{inv.invoiceDate}</div>
                                        </td>
                                        <td>
                                            <div style={{ fontWeight: 600 }}>{inv.providerName}</div>
                                            <div className="text-muted" style={{ fontSize: '0.75rem' }}>{inv.providerRuc} • {inv.serviceDescription}</div>
                                        </td>
                                        <td style={{ fontSize: '0.82rem' }}>
                                            <div>Sub: {fmtMoney(inv.subtotal)}</div>
                                            <div className="text-muted">IVA ({inv.ivaRate}%): {fmtMoney(inv.ivaAmount)}</div>
                                        </td>
                                        <td style={{ fontSize: '0.8rem' }}>
                                            <div>IR ({inv.rentaRetentionRate}%): <strong>{fmtMoney(inv.rentaRetentionAmount)}</strong></div>
                                            <div>IVA ({inv.ivaRetentionRate}%): <strong>{fmtMoney(inv.ivaRetentionAmount)}</strong></div>
                                            <div style={{ marginTop: '3px' }}>
                                                {inv.retentionStatus === 'EMITIDA' ? (
                                                    <span className="badge success" style={{ fontSize: '0.68rem' }}>Ret. #{inv.retentionNumber}</span>
                                                ) : inv.retentionStatus === 'PENDIENTE' ? (
                                                    <span className={`badge ${inv.retentionOverdue ? 'danger' : ''}`} style={!inv.retentionOverdue ? { backgroundColor: '#f59e0b', color: '#fff', fontSize: '0.68rem' } : { fontSize: '0.68rem' }}>
                                                        {inv.retentionOverdue ? 'VENCIDA' : `Emitir hasta ${inv.retentionDueDate}`}
                                                    </span>
                                                ) : (
                                                    <span className="badge dark" style={{ fontSize: '0.68rem' }}>{inv.retentionStatus}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td style={{ fontWeight: 800, color: '#16a34a' }}>{fmtMoney(inv.netToPay)}</td>
                                        <td>
                                            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', alignItems: 'center' }}>
                                                <span className={`badge ${inv.paymentStatus === 'PAGADA' ? 'success' : inv.paymentStatus === 'ANULADA' ? 'danger' : 'dark'}`} style={{ fontSize: '0.68rem' }}>
                                                    {inv.paymentStatus}
                                                </span>
                                                {inv.paymentStatus !== 'ANULADA' && (
                                                    <>
                                                        {!inv.serviceConformityApproved && (
                                                            <button className="btn-outline" style={{ padding: '4px 7px', fontSize: '0.73rem', borderColor: '#2563eb', color: '#2563eb', display: 'inline-flex', alignItems: 'center', gap: '3px' }} onClick={() => handleApproveConformity(inv)}>
                                                                <FileCheck2 size={13} /> Conformidad
                                                            </button>
                                                        )}
                                                        {inv.retentionStatus === 'PENDIENTE' && (
                                                            <button className="btn-outline" style={{ padding: '4px 7px', fontSize: '0.73rem', borderColor: '#d97706', color: '#b45309', display: 'inline-flex', alignItems: 'center', gap: '3px' }} onClick={() => handleMarkRetention(inv)}>
                                                                <Receipt size={13} /> Ret. SRI
                                                            </button>
                                                        )}
                                                        {inv.paymentStatus !== 'PAGADA' && (
                                                            <button className="btn-outline" style={{ padding: '4px 7px', fontSize: '0.73rem', borderColor: '#16a34a', color: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: '3px' }} onClick={() => handlePayInvoice(inv)}>
                                                                <Banknote size={13} /> Pagar
                                                            </button>
                                                        )}
                                                        <button className="btn-outline" style={{ padding: '4px 7px', borderColor: '#dc2626', color: '#dc2626' }} onClick={() => handleCancelInvoice(inv)} title="Anular">
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Providers Directory + PRO-12 / PRO-13 Risk Control */}
            <div className="grid-cols-2" style={{ alignItems: 'start' }}>
                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Nuevo Prestador de Servicios (con Factura)</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <input className="form-input" placeholder="Nombre / Razón social *" value={provName} onChange={(e) => setProvName(e.target.value)} />
                        <input className="form-input" placeholder="RUC o Cédula *" value={provRuc} onChange={(e) => setProvRuc(e.target.value)} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <select className="form-input" value={provType} onChange={(e) => setProvType(e.target.value as 'PERSONA_NATURAL' | 'SOCIEDAD')}>
                            <option value="PERSONA_NATURAL">Persona Natural</option>
                            <option value="SOCIEDAD">Sociedad / Compañía</option>
                        </select>
                        <select className="form-input" value={provRegime} onChange={(e) => setProvRegime(e.target.value as ProfessionalProvider['taxRegime'])}>
                            <option value="GENERAL">Régimen General</option>
                            <option value="RIMPE_EMPRENDEDOR">RIMPE Emprendedor (1% IR)</option>
                            <option value="RIMPE_NEGOCIO_POPULAR">RIMPE Negocio Popular (0%)</option>
                        </select>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <select className="form-input" value={provConcept} onChange={(e) => setProvConcept(e.target.value as ProfessionalProvider['defaultServiceConcept'])}>
                            <option value="ENTRENADOR_DEPORTISTA">Entrenador / Deportista (10%)</option>
                            <option value="PN_INTELECTO">Intelecto / Nutricionista / Fisio (10%)</option>
                            <option value="DOCENCIA_PN">Docencia (10%)</option>
                            <option value="SOCIEDAD_SERVICIOS">Servicios Sociedad (5%)</option>
                            <option value="PN_MANO_OBRA">Mano de Obra (3%)</option>
                            <option value="OTRO_SERVICIO">Otro Servicio (3%)</option>
                        </select>
                        <input className="form-input" placeholder="Especialidad (Yoga, Nutrición...)" value={provSpecialty} onChange={(e) => setProvSpecialty(e.target.value)} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                        <select className="form-input" value={provRateType} onChange={(e) => setProvRateType(e.target.value as NonNullable<ProfessionalProvider['contractRateType']>)}>
                            <option value="POR_CLASE">Por Clase</option>
                            <option value="POR_HORA">Por Hora</option>
                            <option value="VALOR_FIJO">Valor Fijo</option>
                            <option value="POR_CLIENTE">Por Cliente</option>
                        </select>
                        <input className="form-input" type="text" inputMode="decimal" placeholder="Tarifa ($ opc.)" value={provRateAmt} onChange={(e) => setProvRateAmt(normalizeMoneyInput(e.target.value))} onBlur={() => setProvRateAmt((p) => formatMoneyOnBlur(p))} />
                        <select className="form-input" value={provBranchId} onChange={(e) => setProvBranchId(e.target.value)}>
                            <option value="">Sucursal General</option>
                            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                    </div>
                    <input className="form-input" placeholder="Banco / Cuenta bancaria (opc.)" value={provBank} onChange={(e) => setProvBank(e.target.value)} />

                    <div style={{ padding: '10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '12px', fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                            <input type="checkbox" checked={provDegree} onChange={(e) => setProvDegree(e.target.checked)} />
                            <span><strong>Tiene título profesional superior</strong> (Retención IVA 100% vs 70% — Sec. 7.4)</span>
                        </label>
                        <div style={{ fontWeight: 700, color: '#92400e', marginTop: '4px' }}>Control de riesgo de relación de dependencia (PRO-12):</div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}><input type="checkbox" checked={provFixedSchedule} onChange={(e) => setProvFixedSchedule(e.target.checked)} /> Horario fijo impuesto</label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}><input type="checkbox" checked={provExclusivity} onChange={(e) => setProvExclusivity(e.target.checked)} /> Exclusividad</label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}><input type="checkbox" checked={provIdenticalPay} onChange={(e) => setProvIdenticalPay(e.target.checked)} /> Pago mensual idéntico</label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}><input type="checkbox" checked={provPermanentRole} onChange={(e) => setProvPermanentRole(e.target.checked)} /> Función permanente</label>
                        </div>
                    </div>

                    <button className="btn-primary" style={{ width: '100%', gap: '6px' }} onClick={handleCreateProvider} disabled={isSavingProv}>
                        <Plus size={16} /> {isSavingProv ? 'Guardando...' : 'Registrar Prestador'}
                    </button>
                </div>

                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Prestadores Externos ({providers.length})</h3>
                    {providers.length === 0 ? (
                        <p className="text-muted">Aún no hay instructores externos o profesionales independientes registrados.</p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            {providers.map((p) => (
                                <div key={p.id} style={{ padding: '12px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                                    <div className="flex-between" style={{ gap: '8px', flexWrap: 'wrap' }}>
                                        <div>
                                            <div style={{ fontWeight: 700 }}>{p.fullName} <span className="badge dark" style={{ fontSize: '0.68rem' }}>{p.specialty}</span></div>
                                            <div className="text-muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>
                                                RUC/CI: {p.documentOrRuc} • {p.taxRegime} • {p.hasUniversityDegree ? 'Con Título (IVA 100%)' : 'Sin Título (IVA 70%)'}
                                            </div>
                                        </div>
                                        <span className={`badge ${p.dependencyRiskLevel === 'ALTO' ? 'danger' : p.dependencyRiskLevel === 'MEDIO' ? '' : 'success'}`} style={p.dependencyRiskLevel === 'MEDIO' ? { backgroundColor: '#f59e0b', color: '#fff', fontSize: '0.68rem' } : { fontSize: '0.68rem' }}>
                                            Riesgo Laboral: {p.dependencyRiskLevel}
                                        </span>
                                    </div>
                                    {p.dualRoleAlert && (
                                        <div style={{ marginTop: '6px', fontSize: '0.76rem', color: '#dc2626', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                                            <AlertTriangle size={14} /> PRO-13: También figura en nómina de dependencia.
                                        </div>
                                    )}
                                    {!p.dualRoleAlert && p.dependencyRiskLevel === 'BAJO' && (
                                        <div style={{ marginTop: '4px', fontSize: '0.74rem', color: '#166534', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                            <CheckCircle2 size={13} /> Sin alertas de subordinación o doble rol.
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
