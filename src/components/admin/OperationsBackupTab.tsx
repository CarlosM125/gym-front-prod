import { useCallback, useEffect, useState } from 'react';
import {
    Database,
    CloudUpload,
    HardDrive,
    RefreshCw,
    Download,
    Trash2,
    ShieldCheck,
    CheckCircle2,
    AlertTriangle,
    Archive,
} from 'lucide-react';
import { apiClient } from '../../api/client';

interface DbHealth {
    checkedAt: string;
    totalDbSizeMb: number;
    supabaseFreeLimitMb: number;
    supabaseFreeUsagePct: number;
    totalCustomers: number;
    totalAccessLogs: number;
    oldAccessLogsEligible: number;
    totalAuditLogs: number;
    oldAuditLogsEligible: number;
    retentionMonths: number;
    retentionCutoffDate: string;
    dwSnapshotsCount: number;
    estimatedDwSizeKb: number;
    lastBackupAt?: string;
    lastBackupFile?: string;
    lastBackupEncrypted?: boolean;
    topTables: Array<{
        tableName: string;
        sizeKb: number;
        sizeMb: number;
        estimatedRows: number;
    }>;
}

interface DwSnapshot {
    id: number;
    yearMonth: string;
    branchKey: string;
    branchName: string;
    totalOperatingRevenue: number;
    totalOperatingExpenses: number;
    operatingNetProfit: number;
    operatingMarginPct: number;
    ownerDrawsTotal: number;
    retainedCashFlow: number;
    attendanceCount: number;
    activeMembersSnapshot: number;
}

interface BackupRun {
    id: number;
    runDateTime: string;
    runType: string;
    status: string;
    fileName?: string;
    fileSizeBytes?: number;
    sha256Checksum?: string;
    encrypted: boolean;
    cloudUploaded: boolean;
    targetInfo?: string;
    details?: string;
    performedBy?: string;
}

const fmtMoney = (v?: number) => `$${Number(v || 0).toFixed(2)}`;
const fmtSize = (bytes?: number) => {
    if (!bytes || bytes <= 0) return '—';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / 1024).toFixed(1)} KB`;
};

const getApiError = (err: unknown, fallback: string): string => {
    if (err && typeof err === 'object' && 'response' in err) {
        const resp = (err as { response?: { data?: { message?: string } } }).response;
        if (resp?.data?.message) return resp.data.message;
    }
    return fallback;
};

export default function OperationsBackupTab() {
    const [retentionMonths, setRetentionMonths] = useState(24);
    const [health, setHealth] = useState<DbHealth | null>(null);
    const [snapshots, setSnapshots] = useState<DwSnapshot[]>([]);
    const [runs, setRuns] = useState<BackupRun[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isRefreshingDw, setIsRefreshingDw] = useState(false);
    const [isExportingSql, setIsExportingSql] = useState(false);
    const [isPurging, setIsPurging] = useState(false);
    const [toast, setToast] = useState<string | null>(null);

    const fetchAll = useCallback(async (months = retentionMonths) => {
        setIsLoading(true);
        try {
            const [hRes, sRes, rRes] = await Promise.all([
                apiClient.get('/operations/db-health', { params: { retentionMonths: months } }),
                apiClient.get('/operations/dw/snapshots'),
                apiClient.get('/operations/runs'),
            ]);
            if (hRes.data?.success) setHealth(hRes.data.data);
            if (sRes.data?.success) setSnapshots(sRes.data.data || []);
            if (rRes.data?.success) setRuns(rRes.data.data || []);
        } catch (err) {
            console.error('Error loading operations health', err);
        } finally {
            setIsLoading(false);
        }
    }, [retentionMonths]);

    useEffect(() => {
        fetchAll(retentionMonths);
    }, [fetchAll, retentionMonths]);

    const handleRefreshDw = async () => {
        setIsRefreshingDw(true);
        setToast(null);
        try {
            const res = await apiClient.post('/operations/dw/refresh', null, { params: { monthsBack: 12 } });
            if (res.data?.success) {
                setToast(`✓ Data Warehouse actualizado: ${res.data.data?.snapshotsUpserted ?? 0} snapshots mensuales recalculados (0% PII).`);
                fetchAll(retentionMonths);
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo actualizar el Data Warehouse'));
        } finally {
            setIsRefreshingDw(false);
        }
    };

    const handleDownloadDwSql = async () => {
        setIsExportingSql(true);
        try {
            const res = await apiClient.get('/operations/dw/export-sql', { responseType: 'blob' });
            const blob = new Blob([res.data], { type: 'text/plain;charset=utf-8;' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'friends_fitness_dw_sync.sql';
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
        } catch {
            alert('No se pudo exportar el script SQL del Data Warehouse.');
        } finally {
            setIsExportingSql(false);
        }
    };

    const handlePurgeOldLogs = async (dryRun: boolean) => {
        if (!dryRun) {
            const ok = confirm(
                `¿Depurar access_logs y system_audit_logs anteriores a ${health?.retentionCutoffDate || ''} (>${retentionMonths} meses)?\n\n` +
                'Tus datos contables/tributarios SRI (ventas, membresías, compras, gastos, nómina y patrimonio) NO se tocan y se conservan 7+ años.'
            );
            if (!ok) return;
        }
        setIsPurging(true);
        try {
            const res = await apiClient.post('/operations/archive/purge-logs', null, {
                params: { retentionMonths, dryRun },
            });
            if (res.data?.success && res.data.data) {
                const d = res.data.data;
                setToast(
                    dryRun
                        ? `Simulación (>${retentionMonths} meses, corte ${d.cutoffDate}): ${d.eligibleAccessLogs} asistencias y ${d.eligibleAuditLogs} auditorías elegibles.`
                        : `✓ Depuración completada: ${d.deletedAccessLogs} asistencias y ${d.deletedAuditLogs} auditorías archivadas/purgadas.`
                );
                if (!dryRun) fetchAll(retentionMonths);
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo ejecutar la depuración de logs'));
        } finally {
            setIsPurging(false);
        }
    };

    const globalSnapshots = snapshots.filter((s) => s.branchKey === 'ALL');
    const usagePct = Math.min(100, Number(health?.supabaseFreeUsagePct || 0));

    return (
        <div>
            {toast && (
                <div style={{ marginBottom: '14px', padding: '11px 14px', borderRadius: '8px', backgroundColor: '#dcfce7', border: '1px solid #86efac', color: '#166534', fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}><CheckCircle2 size={17} /> {toast}</span>
                    <button className="btn-outline" style={{ padding: '4px 8px', fontSize: '0.76rem' }} onClick={() => setToast(null)}>OK</button>
                </div>
            )}

            {/* Header bar */}
            <div className="flex-between" style={{ marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                    <h3 style={{ margin: 0 }}>Arquitectura Local-First, Respaldos 3-2-1 y Data Warehouse Nube</h3>
                    <p className="text-muted" style={{ fontSize: '0.83rem', margin: '3px 0 0 0' }}>
                        Monitorea el peso real de PostgreSQL, genera agregados sin PII (&lt; 15 MB para 10 años en la nube) y controla la retención histórica.
                    </p>
                </div>
                <button className="btn-outline" onClick={() => fetchAll(retentionMonths)} disabled={isLoading} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <RefreshCw size={15} className={isLoading ? 'spin-icon' : ''} /> Actualizar Diagnóstico
                </button>
            </div>

            {/* 4 Infrastructure KPIs */}
            <div className="grid-cols-4" style={{ marginBottom: '18px' }}>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #2563eb' }}>
                    <div className="flex-between" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span>Tamaño BD Operativa</span>
                        <Database size={16} color="#2563eb" />
                    </div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 900, marginTop: '4px' }}>
                        {Number(health?.totalDbSizeMb || 0).toFixed(2)} MB
                    </div>
                    <div style={{ marginTop: '6px', height: '6px', backgroundColor: '#e2e8f0', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${usagePct}%`, height: '100%', backgroundColor: usagePct > 80 ? '#dc2626' : '#2563eb' }} />
                    </div>
                    <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                        {usagePct.toFixed(1)}% vs ref. Supabase Free (500 MB)
                    </div>
                </div>

                <div className="card" style={{ margin: 0, borderLeft: '4px solid #16a34a' }}>
                    <div className="flex-between" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span>Data Warehouse (0% PII)</span>
                        <CloudUpload size={16} color="#16a34a" />
                    </div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#16a34a', marginTop: '4px' }}>
                        {health?.dwSnapshotsCount ?? 0} filas
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Peso estimado nube: <strong>{Number(health?.estimatedDwSizeKb || 0).toFixed(1)} KB</strong>
                    </div>
                </div>

                <div className="card" style={{ margin: 0, borderLeft: '4px solid #7c3aed' }}>
                    <div className="flex-between" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span>Último Respaldo 3-2-1</span>
                        <HardDrive size={16} color="#7c3aed" />
                    </div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 800, marginTop: '6px', color: health?.lastBackupAt ? '#166534' : '#b45309' }}>
                        {health?.lastBackupAt ? new Date(health.lastBackupAt).toLocaleString('es-EC') : 'Sin ejecución reportada'}
                    </div>
                    <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                        {health?.lastBackupEncrypted ? 'Cifrado AES-256 + SHA-256' : 'Script en F:\\Gym\\ops\\local_backup_321.ps1'}
                    </div>
                </div>

                <div className="card" style={{ margin: 0, borderLeft: '4px solid #d97706' }}>
                    <div className="flex-between" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span>Logs No Tributarios (&gt;{retentionMonths}m)</span>
                        <Archive size={16} color="#d97706" />
                    </div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#b45309', marginTop: '4px' }}>
                        {(health?.oldAccessLogsEligible || 0) + (health?.oldAuditLogsEligible || 0)}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Total logs: {health?.totalAccessLogs || 0} accesos • {health?.totalAuditLogs || 0} auditorías
                    </div>
                </div>
            </div>

            {/* Data Warehouse Card */}
            <div className="card" style={{ marginBottom: '18px' }}>
                <div className="flex-between" style={{ marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                    <div>
                        <h3 style={{ margin: 0 }}>Data Warehouse Mensual (Agregados Sin PII para Nube)</h3>
                        <p className="text-muted" style={{ fontSize: '0.8rem', margin: '2px 0 0 0' }}>
                            Almacena únicamente totales mensuales de P&amp;L, Patrimonio y Asistencias (cero nombres, cédulas ni biometría).
                        </p>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button className="btn-primary" style={{ padding: '8px 14px', fontSize: '0.82rem', gap: '6px' }} onClick={handleRefreshDw} disabled={isRefreshingDw}>
                            <RefreshCw size={14} className={isRefreshingDw ? 'spin-icon' : ''} /> {isRefreshingDw ? 'Recalculando...' : 'Actualizar DW (12 meses)'}
                        </button>
                        <button className="btn-outline" style={{ padding: '8px 14px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }} onClick={handleDownloadDwSql} disabled={isExportingSql || snapshots.length === 0}>
                            <Download size={14} /> Descargar SQL Sync Nube
                        </button>
                    </div>
                </div>

                <div className="table-container">
                    <table className="table">
                        <thead>
                            <tr><th>Mes</th><th>Ingresos Op.</th><th>Gastos Op.</th><th>Utilidad Real</th><th>Retiros Prop.</th><th>Liquidez Ret.</th><th>Asistencias</th></tr>
                        </thead>
                        <tbody>
                            {globalSnapshots.length === 0 ? (
                                <tr><td colSpan={7} style={{ textAlign: 'center' }} className="text-muted">Haz clic en "Actualizar DW (12 meses)" para generar los snapshots mensuales.</td></tr>
                            ) : (
                                globalSnapshots.slice(0, 12).map((s) => (
                                    <tr key={s.id}>
                                        <td style={{ fontWeight: 700 }}>{s.yearMonth}</td>
                                        <td style={{ color: '#1d4ed8', fontWeight: 600 }}>{fmtMoney(s.totalOperatingRevenue)}</td>
                                        <td style={{ color: '#dc2626' }}>-{fmtMoney(s.totalOperatingExpenses)}</td>
                                        <td style={{ fontWeight: 800, color: s.operatingNetProfit >= 0 ? '#16a34a' : '#dc2626' }}>
                                            {fmtMoney(s.operatingNetProfit)} <span className="text-muted" style={{ fontSize: '0.73rem', fontWeight: 400 }}>({Number(s.operatingMarginPct).toFixed(0)}%)</span>
                                        </td>
                                        <td style={{ color: '#7c3aed' }}>{s.ownerDrawsTotal > 0 ? `-${fmtMoney(s.ownerDrawsTotal)}` : '—'}</td>
                                        <td style={{ fontWeight: 700 }}>{fmtMoney(s.retainedCashFlow)}</td>
                                        <td>{s.attendanceCount}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Top Tables + Safe Retention Policy */}
            <div className="grid-cols-2" style={{ alignItems: 'start', marginBottom: '18px' }}>
                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Tablas Más Pesadas en PostgreSQL</h3>
                    <div className="table-container">
                        <table className="table">
                            <thead><tr><th>Tabla</th><th>Filas Est.</th><th>Tamaño</th></tr></thead>
                            <tbody>
                                {!health || health.topTables.length === 0 ? (
                                    <tr><td colSpan={3} style={{ textAlign: 'center' }} className="text-muted">Sin métricas de catálogo disponibles.</td></tr>
                                ) : (
                                    health.topTables.map((t) => (
                                        <tr key={t.tableName}>
                                            <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{t.tableName}</td>
                                            <td>{t.estimatedRows.toLocaleString('es-EC')}</td>
                                            <td style={{ fontWeight: 700 }}>{t.sizeMb >= 1 ? `${t.sizeMb.toFixed(2)} MB` : `${t.sizeKb.toFixed(1)} KB`}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="card" style={{ margin: 0 }}>
                    <h3 style={{ marginTop: 0, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <ShieldCheck size={18} color="#16a34a" /> Retención y Depuración Segura (SRI 7 Años)
                    </h3>
                    <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: '#f0fdf4', border: '1px solid #86efac', color: '#166534', fontSize: '0.81rem', marginBottom: '12px' }}>
                        <strong>Protección Tributaria Garantizada:</strong> esta herramienta únicamente depura registros operativos de alto volumen (<code>access_logs</code> y <code>system_audit_logs</code>) antiguos. <strong>Nunca</strong> elimina ventas, membresías, compras, gastos, nómina ni patrimonio (conservación obligatoria SRI 7 años).
                    </div>

                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Conservar logs operativos de los últimos (meses):</label>
                    <select className="form-input" value={retentionMonths} onChange={(e) => setRetentionMonths(Number(e.target.value))}>
                        <option value={12}>12 meses (mínimo permitido)</option>
                        <option value={24}>24 meses (recomendado — año actual + anterior)</option>
                        <option value={36}>36 meses (3 años)</option>
                    </select>

                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '12px' }}>
                        Fecha de corte actual: <strong>{health?.retentionCutoffDate || '—'}</strong> • Elegibles: <strong>{health?.oldAccessLogsEligible ?? 0}</strong> asistencias y <strong>{health?.oldAuditLogsEligible ?? 0}</strong> auditorías.
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button className="btn-outline" style={{ flex: 1 }} onClick={() => handlePurgeOldLogs(true)} disabled={isPurging}>
                            Simular (Dry-Run)
                        </button>
                        <button
                            className="btn-primary"
                            style={{ flex: 1, backgroundColor: '#dc2626', gap: '6px' }}
                            onClick={() => handlePurgeOldLogs(false)}
                            disabled={isPurging || ((health?.oldAccessLogsEligible || 0) + (health?.oldAuditLogsEligible || 0) === 0)}
                        >
                            <Trash2 size={15} /> Purgar Logs Antiguos
                        </button>
                    </div>

                    <div style={{ marginTop: '14px', padding: '10px 12px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.78rem', color: '#475569' }}>
                        <strong>Scripts Local-First listos en <code>F:\Gym\ops\</code>:</strong><br />
                        • <code>local_backup_321.ps1</code> (Backup diario 22:05 AES-256 + SHA-256)<br />
                        • <code>dw_cloud_etl.ps1</code> (ETL nocturno 22:15 hacia Supabase/Neon)<br />
                        • <code>restore_verify.ps1</code> (Prueba trimestral de restauración)<br />
                        • <code>annual_archive.ps1</code> (Archivo fiscal anual cifrado SRI)<br />
                        • <code>Caddyfile.lan</code> (HTTPS en red Wi-Fi para cámara facial)
                    </div>
                </div>
            </div>

            {/* Backup & ETL Runs History */}
            <div className="card" style={{ margin: 0 }}>
                <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Bitácora de Respaldos 3-2-1, ETL y Mantenimiento ({runs.length})</h3>
                <div className="table-container">
                    <table className="table">
                        <thead>
                            <tr><th>Fecha</th><th>Tipo</th><th>Estado</th><th>Archivo / Tamaño</th><th>Seguridad</th><th>Detalle</th></tr>
                        </thead>
                        <tbody>
                            {runs.length === 0 ? (
                                <tr><td colSpan={6} style={{ textAlign: 'center' }} className="text-muted">Aún no se registran ejecuciones. Haz clic en "Actualizar DW" o ejecuta <code>local_backup_321.ps1</code>.</td></tr>
                            ) : (
                                runs.map((r) => (
                                    <tr key={r.id}>
                                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>{new Date(r.runDateTime).toLocaleString('es-EC')}</td>
                                        <td><span className="badge dark" style={{ fontSize: '0.68rem' }}>{r.runType}</span></td>
                                        <td>
                                            <span className={`badge ${r.status === 'SUCCESS' ? 'success' : r.status === 'FAILED' ? 'danger' : ''}`} style={r.status === 'WARNING' ? { backgroundColor: '#f59e0b', color: '#fff', fontSize: '0.68rem' } : { fontSize: '0.68rem' }}>
                                                {r.status === 'FAILED' && <AlertTriangle size={11} style={{ marginRight: '3px' }} />}
                                                {r.status}
                                            </span>
                                        </td>
                                        <td style={{ fontSize: '0.78rem' }}>
                                            <div>{r.fileName || r.targetInfo || '—'}</div>
                                            {r.fileSizeBytes ? <div className="text-muted" style={{ fontSize: '0.71rem' }}>{fmtSize(r.fileSizeBytes)}</div> : null}
                                        </td>
                                        <td>
                                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                                {r.encrypted && <span className="badge success" style={{ fontSize: '0.66rem' }}>AES-256</span>}
                                                {r.cloudUploaded && <span className="badge" style={{ backgroundColor: '#2563eb', color: '#fff', fontSize: '0.66rem' }}>Nube</span>}
                                                {r.sha256Checksum && <span className="text-muted" style={{ fontSize: '0.68rem', fontFamily: 'monospace' }}>{r.sha256Checksum.slice(0, 10)}…</span>}
                                            </div>
                                        </td>
                                        <td style={{ fontSize: '0.78rem', maxWidth: '300px' }}>{r.details || '—'}</td>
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
