import { useEffect, useState } from 'react';
import { Save, PlusCircle, History } from 'lucide-react';
import { apiClient } from '../../api/client';
import { normalizeMoneyInput, formatMoneyOnBlur, parseMoneyInput } from '../../utils/moneyInput';
import { PayrollSettings, fmtMoney, getApiError } from './payrollTypes';

interface Props {
    settings: PayrollSettings;
    versions: PayrollSettings[];
    onRefresh: () => void;
    onToast: (msg: string) => void;
}

export default function LegalSettingsTab({ settings, versions, onRefresh, onToast }: Props) {
    const [mode, setMode] = useState<'UPDATE' | 'NEW_VERSION'>('UPDATE');
    const [setSbu, setSetSbu] = useState('482.00');
    const [setIessPersonal, setSetIessPersonal] = useState('9.45');
    const [setIessEmployer, setSetIessEmployer] = useState('11.15');
    const [setIece, setSetIece] = useState('0.50');
    const [setSecap, setSetSecap] = useState('0.50');
    const [setReserveFund, setSetReserveFund] = useState('8.33');
    const [setProfitSharing, setSetProfitSharing] = useState('15.00');
    const [setRegion14, setSetRegion14] = useState<'SIERRA_ORIENTE' | 'COSTA_GALAPAGOS'>('SIERRA_ORIENTE');
    const [setVacDays, setSetVacDays] = useState('15');
    const [setAportaDecimos, setSetAportaDecimos] = useState(false);
    const [setAportaDate, setSetAportaDate] = useState('2027-01-01');
    const [setIvaRate, setSetIvaRate] = useState('15.00');
    const [setSriStatus, setSetSriStatus] = useState<PayrollSettings['companySriStatus']>('AGENTE_RETENCION');
    const [setBasicBasket, setSetBasicBasket] = useState('800.00');
    const [setEffectiveFrom, setSetEffectiveFrom] = useState('2026-01-01');
    const [setLegalRef, setSetLegalRef] = useState('');
    const [setNotes, setSetNotes] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (mode === 'UPDATE' && settings) {
            setSetSbu(formatMoneyOnBlur(settings.sbuAmount));
            setSetIessPersonal(formatMoneyOnBlur(settings.iessPersonalRate));
            setSetIessEmployer(formatMoneyOnBlur(settings.iessEmployerRate));
            setSetIece(formatMoneyOnBlur(settings.ieceRate ?? 0.5));
            setSetSecap(formatMoneyOnBlur(settings.secapRate ?? 0.5));
            setSetReserveFund(formatMoneyOnBlur(settings.reserveFundRate));
            setSetProfitSharing(formatMoneyOnBlur(settings.profitSharingRate));
            setSetRegion14(settings.decimo14Region || 'SIERRA_ORIENTE');
            setSetVacDays(String(settings.annualVacationDays ?? 15));
            setSetAportaDecimos(Boolean(settings.aportaDecimos));
            setSetAportaDate(settings.aportaDecimosEffectiveDate || '2027-01-01');
            setSetIvaRate(formatMoneyOnBlur(settings.defaultIvaRate ?? 15));
            setSetSriStatus(settings.companySriStatus || 'AGENTE_RETENCION');
            setSetBasicBasket(formatMoneyOnBlur(settings.basicFamilyBasket ?? 800));
            setSetEffectiveFrom(settings.effectiveFrom || `${settings.effectiveYear || 2026}-01-01`);
            setSetLegalRef(settings.legalReference || '');
            setSetNotes(settings.notes || '');
        }
    }, [settings, mode]);

    const handlePrepare2027Preset = () => {
        setMode('NEW_VERSION');
        setSetEffectiveFrom('2027-01-01');
        setSetSbu('500.00');
        setSetIessPersonal('9.45');
        setSetIessEmployer('11.15');
        setSetIece('0.50');
        setSetSecap('0.50');
        setSetReserveFund('8.33');
        setSetProfitSharing('15.00');
        setSetIvaRate('15.00');
        setSetLegalRef('Decreto Ejecutivo 538 (SBU 2027 USD 500) / Res. NAC-DGERCGC26-00000045');
        setSetNotes('Vigencia 2027 — sin afectar roles 2026');
    };

    const handleSave = async () => {
        const sbu = parseMoneyInput(setSbu);
        const pRate = parseMoneyInput(setIessPersonal);
        const eRate = parseMoneyInput(setIessEmployer);
        const iece = parseMoneyInput(setIece) ?? 0.5;
        const secap = parseMoneyInput(setSecap) ?? 0.5;
        const rfRate = parseMoneyInput(setReserveFund);
        const psRate = parseMoneyInput(setProfitSharing);
        const iva = parseMoneyInput(setIvaRate) ?? 15;
        const basket = parseMoneyInput(setBasicBasket) ?? 800;
        const vacDays = Number(setVacDays);

        if (sbu === null || sbu <= 0 || pRate === null || eRate === null || rfRate === null || psRate === null || vacDays <= 0) {
            return alert('Ingresa valores válidos en todos los parámetros.');
        }

        setIsSaving(true);
        try {
            const payload = {
                id: mode === 'UPDATE' ? settings.id : null,
                sbuAmount: sbu,
                iessPersonalRate: pRate,
                iessEmployerRate: eRate,
                ieceRate: iece,
                secapRate: secap,
                reserveFundRate: rfRate,
                profitSharingRate: psRate,
                decimo14Region: setRegion14,
                annualVacationDays: vacDays,
                aportaDecimos: setAportaDecimos,
                aportaDecimosEffectiveDate: setAportaDate || '2027-01-01',
                defaultIvaRate: iva,
                companySriStatus: setSriStatus,
                basicFamilyBasket: basket,
                effectiveFrom: setEffectiveFrom || '2026-01-01',
                effectiveYear: Number((setEffectiveFrom || '2026').slice(0, 4)),
                legalReference: setLegalRef.trim() || null,
                notes: setNotes.trim() || null,
            };
            const res = mode === 'NEW_VERSION'
                ? await apiClient.post('/payroll/settings/versions', payload)
                : await apiClient.put('/payroll/settings', payload);
            if (res.data?.success) {
                onToast(`✓ ${mode === 'NEW_VERSION' ? 'Nueva vigencia legal creada' : 'Parámetros actualizados'} (Desde ${setEffectiveFrom} • SBU ${fmtMoney(sbu)} • Patronal total ${(eRate + iece + secap).toFixed(2)}%).`);
                setMode('UPDATE');
                onRefresh();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudieron guardar los parámetros legales'));
        } finally {
            setIsSaving(false);
        }
    };

    const totalPatronalPreview = (parseMoneyInput(setIessEmployer) ?? 11.15) + (parseMoneyInput(setIece) ?? 0.5) + (parseMoneyInput(setSecap) ?? 0.5);

    return (
        <div className="grid-cols-2" style={{ alignItems: 'start' }}>
            <div className="card" style={{ margin: 0 }}>
                <div className="flex-between" style={{ marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                    <h3 style={{ margin: 0 }}>
                        {mode === 'NEW_VERSION' ? 'Crear Nueva Vigencia Legal' : 'Parámetros Legales Activos (Ecuador)'}
                    </h3>
                    <div style={{ display: 'flex', gap: '6px' }}>
                        <button type="button" className="btn-outline" style={{ padding: '5px 10px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }} onClick={handlePrepare2027Preset}>
                            <PlusCircle size={14} /> Plantilla 2027 (SBU $500)
                        </button>
                        {mode === 'NEW_VERSION' && (
                            <button type="button" className="btn-outline" style={{ padding: '5px 10px', fontSize: '0.78rem' }} onClick={() => setMode('UPDATE')}>
                                Cancelar
                            </button>
                        )}
                    </div>
                </div>
                <p className="text-muted" style={{ fontSize: '0.82rem', marginTop: 0, marginBottom: '14px' }}>
                    Principio 4.1: cada versión guarda fecha de inicio/fin y norma de respaldo. Los roles anteriores nunca se ven alterados al crear una nueva vigencia.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Vigente Desde *</label>
                        <input type="date" className="form-input" value={setEffectiveFrom} onChange={(e) => setSetEffectiveFrom(e.target.value)} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>SBU ($) *</label>
                        <input className="form-input" type="text" inputMode="decimal" value={setSbu} onChange={(e) => setSetSbu(normalizeMoneyInput(e.target.value))} onBlur={() => setSetSbu((p) => formatMoneyOnBlur(p))} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Aporte Personal IESS (%)</label>
                        <input className="form-input" type="text" inputMode="decimal" value={setIessPersonal} onChange={(e) => setSetIessPersonal(normalizeMoneyInput(e.target.value))} onBlur={() => setSetIessPersonal((p) => formatMoneyOnBlur(p))} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Aporte Patronal IESS (%)</label>
                        <input className="form-input" type="text" inputMode="decimal" value={setIessEmployer} onChange={(e) => setSetIessEmployer(normalizeMoneyInput(e.target.value))} onBlur={() => setSetIessEmployer((p) => formatMoneyOnBlur(p))} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>IECE Empleador (%)</label>
                        <input className="form-input" type="text" inputMode="decimal" value={setIece} onChange={(e) => setSetIece(normalizeMoneyInput(e.target.value))} onBlur={() => setSetIece((p) => formatMoneyOnBlur(p))} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>SECAP Empleador (%)</label>
                        <input className="form-input" type="text" inputMode="decimal" value={setSecap} onChange={(e) => setSetSecap(normalizeMoneyInput(e.target.value))} onBlur={() => setSetSecap((p) => formatMoneyOnBlur(p))} />
                    </div>
                </div>

                <div style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontSize: '0.8rem', marginBottom: '12px' }}>
                    Costo patronal efectivo sobre base: <strong>{totalPatronalPreview.toFixed(2)}%</strong> (Patronal + IECE + SECAP)
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Fondos de Reserva (%)</label>
                        <input className="form-input" type="text" inputMode="decimal" value={setReserveFund} onChange={(e) => setSetReserveFund(normalizeMoneyInput(e.target.value))} onBlur={() => setSetReserveFund((p) => formatMoneyOnBlur(p))} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Utilidades (%)</label>
                        <input className="form-input" type="text" inputMode="decimal" value={setProfitSharing} onChange={(e) => setSetProfitSharing(normalizeMoneyInput(e.target.value))} onBlur={() => setSetProfitSharing((p) => formatMoneyOnBlur(p))} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Región Décimo 14°</label>
                        <select className="form-input" value={setRegion14} onChange={(e) => setSetRegion14(e.target.value as 'SIERRA_ORIENTE' | 'COSTA_GALAPAGOS')}>
                            <option value="SIERRA_ORIENTE">Sierra / Oriente (1 Ago → 31 Jul)</option>
                            <option value="COSTA_GALAPAGOS">Costa / Galápagos (1 Mar → 28 Feb)</option>
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Días Base Vacaciones / Año</label>
                        <input className="form-input" type="number" min={1} max={60} value={setVacDays} onChange={(e) => setSetVacDays(e.target.value)} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Calificación SRI (Honorarios)</label>
                        <select className="form-input" value={setSriStatus} onChange={(e) => setSetSriStatus(e.target.value as PayrollSettings['companySriStatus'])}>
                            <option value="AGENTE_RETENCION">Agente de Retención</option>
                            <option value="CONTRIBUYENTE_ESPECIAL">Contribuyente Especial</option>
                            <option value="NO_AGENTE_RETENCION">No Agente de Retención (0%)</option>
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>IVA Defecto (%) / Canasta IR ($)</label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                            <input className="form-input" type="text" inputMode="decimal" value={setIvaRate} onChange={(e) => setSetIvaRate(normalizeMoneyInput(e.target.value))} title="IVA %" />
                            <input className="form-input" type="text" inputMode="decimal" value={setBasicBasket} onChange={(e) => setSetBasicBasket(normalizeMoneyInput(e.target.value))} title="Canasta Básica Familiar IR" />
                        </div>
                    </div>
                </div>

                {/* Sec. 5.1 APORTA_DECIMOS configurable switch */}
                <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: setAportaDecimos ? '#fffbeb' : '#f8fafc', border: `1px solid ${setAportaDecimos ? '#f59e0b' : '#e2e8f0'}`, marginBottom: '12px' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 700 }}>
                        <input type="checkbox" checked={setAportaDecimos} onChange={(e) => setSetAportaDecimos(e.target.checked)} />
                        Activar APORTA_DECIMOS (Ley de Alivio Financiero — Sec. 5.1)
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px', fontSize: '0.78rem', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                        <span>Aplica solo a valores devengados desde:</span>
                        <input type="date" className="form-input" style={{ margin: 0, width: '150px', padding: '4px 8px' }} value={setAportaDate} onChange={(e) => setSetAportaDate(e.target.value)} />
                    </div>
                </div>

                <input className="form-input" placeholder="Norma / Decreto de respaldo (ej. Decreto 538)" value={setLegalRef} onChange={(e) => setSetLegalRef(e.target.value)} />
                <input className="form-input" placeholder="Notas adicionales..." value={setNotes} onChange={(e) => setSetNotes(e.target.value)} />

                <button className="btn-primary" style={{ width: '100%', gap: '6px', padding: '11px' }} onClick={handleSave} disabled={isSaving}>
                    <Save size={16} /> {isSaving ? 'Guardando...' : mode === 'NEW_VERSION' ? 'Publicar Nueva Vigencia Legal' : 'Guardar Cambios'}
                </button>
            </div>

            {/* Historical Versions Audit Table */}
            <div className="card" style={{ margin: 0 }}>
                <h3 style={{ marginTop: 0, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <History size={18} /> Historial de Vigencias Legales ({versions.length})
                </h3>
                <p className="text-muted" style={{ fontSize: '0.82rem', marginTop: 0, marginBottom: '12px' }}>
                    Cada rol selecciona automáticamente la versión vigente para su fecha de pago (ej. Dic 2026 usa SBU $482; Ene 2027 usa SBU $500).
                </p>
                <div className="table-container">
                    <table className="table">
                        <thead>
                            <tr><th>Vigencia</th><th>SBU</th><th>IESS (Pers / Patr+IECE+SECAP)</th><th>Aporta Décimos</th></tr>
                        </thead>
                        <tbody>
                            {versions.map((v) => (
                                <tr key={v.id}>
                                    <td style={{ fontSize: '0.8rem' }}>
                                        <strong>{v.effectiveFrom || `${v.effectiveYear}-01-01`}</strong> → {v.effectiveTo || 'Vigente'}
                                        {v.legalReference && <div className="text-muted" style={{ fontSize: '0.72rem' }}>{v.legalReference}</div>}
                                    </td>
                                    <td style={{ fontWeight: 700 }}>{fmtMoney(v.sbuAmount)}</td>
                                    <td style={{ fontSize: '0.8rem' }}>
                                        {v.iessPersonalRate}% / {(v.iessEmployerRate + (v.ieceRate ?? 0.5) + (v.secapRate ?? 0.5)).toFixed(2)}%
                                    </td>
                                    <td>
                                        <span className={`badge ${v.aportaDecimos ? 'danger' : 'dark'}`} style={{ fontSize: '0.68rem' }}>
                                            {v.aportaDecimos ? `SÍ (${v.aportaDecimosEffectiveDate})` : 'NO'}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
