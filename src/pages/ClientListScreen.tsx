import { useEffect, useState, useRef } from 'react';
import { useCustomerStore } from '../store/customerStore';
import { useMembershipStore } from '../store/membershipStore';
import { Edit2, X, Search, Upload, Trash2, Eye, Camera, ScanFace, CheckCircle, AlertTriangle, Loader2, Download, ShieldOff, Printer, ShieldCheck } from 'lucide-react';
import { apiClient } from '../api/client';
import { compressImage } from '../utils/imageCompressor';
import {
    extractFaceDescriptorFromFile,
    extractFaceDescriptorFromUrl,
    serializeDescriptor,
} from '../utils/faceRecognition';
import { calculateAge, isFutureDateIso, getLocalTodayIso } from '../utils/dateUtils';
import { clearKioskGalleryCache } from '../utils/kioskCache';
import { PRIVACY_POLICY_VERSION } from '../constants/privacyPolicy';
import WebcamCaptureModal from '../components/WebcamCaptureModal';

function escapeHtml(value: unknown): string {
    if (value === null || value === undefined) return '—';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function downloadJsonFile(data: any, documentId?: string) {
    const safeDoc = (documentId || 'cliente').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `datos_personales_${safeDoc}_${getLocalTodayIso()}.json`;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function openPrintableExport(data: any) {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
        alert('El navegador bloqueó la ventana emergente. Habilita las ventanas emergentes para imprimir/guardar en PDF.');
        return;
    }
    win.opener = null;

    const p = data.personalData || {};
    const c = data.consents || {};
    const rep = data.legalRepresentative || null;
    const memberships = Array.isArray(data.memberships) ? data.memberships : [];
    const payments = Array.isArray(data.paymentHistory) ? data.paymentHistory : [];
    const attendance = Array.isArray(data.attendanceLogs) ? data.attendanceLogs : [];

    const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Reporte de Datos Personales LOPDP - ${escapeHtml(p.fullName)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #111; padding: 24px; line-height: 1.5; }
  h1 { margin: 0 0 4px 0; font-size: 20px; color: #b91515; }
  h2 { margin: 22px 0 8px 0; font-size: 15px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
  .meta { font-size: 12px; color: #555; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 6px; }
  th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
  th { background: #f3f4f6; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; font-size: 13px; }
  @media print { .no-print { display: none; } }
</style>
</head>
<body>
  <div class="no-print" style="margin-bottom: 16px; text-align: right;">
    <button onclick="window.print()" style="padding: 8px 16px; background: #d62020; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">Imprimir / Guardar PDF</button>
  </div>
  <h1>Gym Friends Fitness — Reporte de Datos Personales (LOPDP)</h1>
  <div class="meta">
    ${escapeHtml(data.legalBasis)}<br/>
    Fecha de exportación: ${escapeHtml(data.exportedAt)}
  </div>

  <h2>1. Datos Personales</h2>
  <div class="grid">
    <div><strong>Nombre:</strong> ${escapeHtml(p.fullName)}</div>
    <div><strong>Cédula / Documento:</strong> ${escapeHtml(p.documentId)}</div>
    <div><strong>Email:</strong> ${escapeHtml(p.email)}</div>
    <div><strong>Teléfono:</strong> ${escapeHtml(p.phone)}</div>
    <div><strong>Fecha de Nacimiento:</strong> ${escapeHtml(p.birthDate)}</div>
    <div><strong>Sucursal:</strong> ${escapeHtml(p.homeBranchName)}</div>
    <div><strong>Estado:</strong> ${escapeHtml(p.status)}</div>
    <div><strong>Fecha de Registro:</strong> ${escapeHtml(p.createdAt)}</div>
  </div>

  <h2>2. Consentimientos Registrados</h2>
  <div class="grid">
    <div><strong>Consentimiento General:</strong> ${c.generalConsentGiven ? 'Sí' : 'No'} (${escapeHtml(c.generalConsentGivenAt)})</div>
    <div><strong>Consentimiento Biométrico:</strong> ${c.biometricConsentGiven ? 'Sí' : 'No'} (${escapeHtml(c.biometricConsentGivenAt)})</div>
    <div><strong>Versión de Política:</strong> ${escapeHtml(c.privacyPolicyVersion)}</div>
    <div><strong>Plantilla Facial Activa:</strong> ${c.hasFacialBiometricTemplate ? 'Sí' : 'No'} • <strong>Foto:</strong> ${c.hasProfilePhoto ? 'Sí' : 'No'}</div>
  </div>

  ${rep ? `
  <h2>3. Representante Legal (Menor de Edad — Art. 21 LOPDP)</h2>
  <div class="grid">
    <div><strong>Representante:</strong> ${escapeHtml(rep.fullName)}</div>
    <div><strong>Documento:</strong> ${escapeHtml(rep.documentId)}</div>
    <div><strong>Autorización registrada:</strong> ${rep.consentGiven ? 'Sí' : 'No'}</div>
  </div>` : ''}

  <h2>Historial de Membresías (${memberships.length})</h2>
  <table>
    <thead><tr><th>Plan</th><th>Sucursal</th><th>Inicio</th><th>Fin</th><th>Estado</th><th>Ingresos</th></tr></thead>
    <tbody>
      ${memberships.length === 0 ? '<tr><td colspan="6">Sin registros</td></tr>' : memberships.map((m: any) =>
        `<tr><td>${escapeHtml(m.planName)}</td><td>${escapeHtml(m.branchName)}</td><td>${escapeHtml(m.startDate)}</td><td>${escapeHtml(m.endDate)}</td><td>${escapeHtml(m.status)}</td><td>${m.maxEntries != null ? `${escapeHtml(m.entriesUsed ?? 0)}/${escapeHtml(m.maxEntries)}` : 'Ilimitado'}</td></tr>`
      ).join('')}
    </tbody>
  </table>

  <h2>Historial de Pagos (${payments.length})</h2>
  <table>
    <thead><tr><th>Fecha</th><th>Plan</th><th>Monto</th><th>Método</th><th>Sucursal</th></tr></thead>
    <tbody>
      ${payments.length === 0 ? '<tr><td colspan="5">Sin registros</td></tr>' : payments.map((t: any) =>
        `<tr><td>${escapeHtml(t.transactionDate)}</td><td>${escapeHtml(t.planName)}</td><td>$${escapeHtml(t.amountPaid)}</td><td>${escapeHtml(t.paymentMethod)}</td><td>${escapeHtml(t.branchName)}</td></tr>`
      ).join('')}
    </tbody>
  </table>

  <h2>Historial de Asistencias (${attendance.length})</h2>
  <table>
    <thead><tr><th>Fecha y Hora</th><th>Plan</th><th>Estado</th><th>Método</th><th>Contabilizado</th></tr></thead>
    <tbody>
      ${attendance.length === 0 ? '<tr><td colspan="5">Sin registros</td></tr>' : attendance.map((a: any) =>
        `<tr><td>${escapeHtml(a.checkedAt)}</td><td>${escapeHtml(a.planName)}</td><td>${escapeHtml(a.accessStatus)}</td><td>${escapeHtml(a.source)}</td><td>${a.entryCounted ? 'Sí' : 'No'}</td></tr>`
      ).join('')}
    </tbody>
  </table>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
}

export default function ClientListScreen() {
    const { pagedCustomers, fetchCustomersPaged, isLoading, updateCustomer, revokeBiometrics, exportCustomerData } = useCustomerStore();
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [filterStatus, setFilterStatus] = useState<'ALL' | 'ACTIVE' | 'EXPIRED' | 'EXPIRING_TODAY'>('ALL');
    const [page, setPage] = useState(0);
    const size = 10;

    // Edit Modal State
    const [editingCustomer, setEditingCustomer] = useState<any>(null);
    const [editName, setEditName] = useState('');
    const [editDoc, setEditDoc] = useState('');
    const [editEmail, setEditEmail] = useState('');
    const [editBirthDate, setEditBirthDate] = useState('');
    const [editStartDate, setEditStartDate] = useState('');
    const [editBiometricConsent, setEditBiometricConsent] = useState(false);
    const [editLegalRepName, setEditLegalRepName] = useState('');
    const [editLegalRepDoc, setEditLegalRepDoc] = useState('');
    const [editLegalRepConsent, setEditLegalRepConsent] = useState(false);
    const [selectedImage, setSelectedImage] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [editFaceDescriptor, setEditFaceDescriptor] = useState<string | null>(null);
    const [editFaceStatus, setEditFaceStatus] = useState<'idle' | 'analyzing' | 'ok' | 'none'>('idle');
    const [isCameraOpen, setIsCameraOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [exportingId, setExportingId] = useState<number | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // History Modal State
    const [historyCustomer, setHistoryCustomer] = useState<any>(null);
    const [historyTab, setHistoryTab] = useState<'PAYMENTS' | 'ATTENDANCE'>('PAYMENTS');
    const [customerHistory, setCustomerHistory] = useState<any[] | null>(null);
    const [customerAttendance, setCustomerAttendance] = useState<any[]>([]);
    const [isHistoryLoading, setIsHistoryLoading] = useState(false);

    const { updateMembershipStartDate, fetchCustomerHistory } = useMembershipStore();

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchTerm);
            setPage(0); // reset page on search change
        }, 500);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    useEffect(() => {
        fetchCustomersPaged(page, size, debouncedSearch, filterStatus);
    }, [fetchCustomersPaged, page, size, debouncedSearch, filterStatus]);

    const editAge = calculateAge(editBirthDate);
    const editIsMinor = editAge !== null && editAge < 18;
    const editFutureBirthDate = isFutureDateIso(editBirthDate);
    const editMinorHasValidRep = !!editLegalRepName.trim() && !!editLegalRepDoc.trim() && editLegalRepConsent;
    const editCanCaptureBiometrics = !editIsMinor || editMinorHasValidRep;

    const handleEditClick = (c: any) => {
        setEditingCustomer(c);
        setEditName(c.fullName);
        setEditDoc(c.documentId);
        setEditEmail(c.email || '');
        setEditBirthDate(c.birthDate || '');
        setEditStartDate(c.currentStartDate || '');
        setEditBiometricConsent(Boolean(c.biometricConsentGiven || c.hasFaceDescriptor || c.consentGiven));
        setEditLegalRepName(c.legalRepresentativeName || '');
        setEditLegalRepDoc(c.legalRepresentativeDoc || '');
        setEditLegalRepConsent(Boolean(c.legalRepresentativeConsent));
        setImagePreview(c.profileImageUrl || null);
        setSelectedImage(null);
        setEditFaceDescriptor(null);
        setEditFaceStatus(c.hasFaceDescriptor ? 'ok' : 'idle');
    };

    const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!editCanCaptureBiometrics) {
            alert('Para clientes menores de edad, completa primero los datos y autorización del representante legal (Art. 21 LOPDP).');
            return;
        }
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setSelectedImage(file);
            setImagePreview(URL.createObjectURL(file));
            setEditBiometricConsent(true);
            setEditFaceDescriptor(null);
            setEditFaceStatus('analyzing');
            const extraction = await extractFaceDescriptorFromFile(file);
            if (extraction.descriptor) {
                setEditFaceDescriptor(serializeDescriptor(extraction.descriptor));
                setEditFaceStatus('ok');
            } else {
                setEditFaceDescriptor(null);
                setEditFaceStatus('none');
            }
        }
    };

    const handleWebcamCapture = (file: File, previewUrl: string, descriptorJson: string | null) => {
        setSelectedImage(file);
        setImagePreview(previewUrl);
        setEditBiometricConsent(true);
        setEditFaceDescriptor(descriptorJson);
        setEditFaceStatus(descriptorJson ? 'ok' : 'none');
    };

    const handleAnalyzeExistingPhoto = async () => {
        if (!editingCustomer?.profileImageUrl) return;
        if (!editCanCaptureBiometrics) {
            alert('Para clientes menores de edad, completa primero los datos y autorización del representante legal (Art. 21 LOPDP).');
            return;
        }
        setEditBiometricConsent(true);
        setEditFaceStatus('analyzing');
        const extraction = await extractFaceDescriptorFromUrl(editingCustomer.profileImageUrl);
        if (extraction.descriptor) {
            setEditFaceDescriptor(serializeDescriptor(extraction.descriptor));
            setEditFaceStatus('ok');
        } else {
            setEditFaceDescriptor(null);
            setEditFaceStatus('none');
        }
    };

    const handleViewHistory = async (c: any) => {
        setHistoryCustomer(c);
        setHistoryTab('PAYMENTS');
        setIsHistoryLoading(true);
        const [history, attendanceRes] = await Promise.all([
            fetchCustomerHistory(c.id),
            apiClient.get(`/access/customer/${c.id}`).catch(() => ({ data: { success: false, data: [] } })),
        ]);

        // Filtrar duplicados exactos (misma fecha, plan y monto) que podrían generarse por doble clic al renovar
        const uniqueHistory = history ? history.filter((v, i, a) =>
            a.findIndex(t =>
                new Date(t.transactionDate).toDateString() === new Date(v.transactionDate).toDateString() &&
                t.planName === v.planName &&
                t.amountPaid === v.amountPaid
            ) === i
        ) : [];

        setCustomerHistory(uniqueHistory);
        setCustomerAttendance(attendanceRes.data?.success ? (attendanceRes.data.data || []) : []);
        setIsHistoryLoading(false);
    };

    const handleExportData = async (c: any, format: 'json' | 'print') => {
        setExportingId(c.id);
        const exported = await exportCustomerData(c.id);
        setExportingId(null);
        if (!exported) {
            alert('No se pudo generar la exportación de datos personales.');
            return;
        }
        if (format === 'json') {
            downloadJsonFile(exported, c.documentId);
        } else {
            openPrintableExport(exported);
        }
    };

    const handleRevokeBiometrics = async () => {
        if (!editingCustomer) return;
        const confirmed = confirm(
            `¿Revocar los datos faciales y fotografía de ${editingCustomer.fullName}?\n\n` +
            'Se eliminará permanentemente su descriptor facial y foto de perfil (Art. 8 y 25 LOPDP). ' +
            'El cliente y su membresía permanecerán activos y podrá ingresar mediante su cédula.'
        );
        if (!confirmed) return;

        setIsSaving(true);
        const updated = await revokeBiometrics(editingCustomer.id);
        setIsSaving(false);

        if (updated) {
            clearKioskGalleryCache();
            setEditingCustomer(updated);
            setImagePreview(null);
            setSelectedImage(null);
            setEditFaceDescriptor(null);
            setEditFaceStatus('idle');
            setEditBiometricConsent(false);
            alert('Datos biométricos y fotografía revocados correctamente según la LOPDP.');
            fetchCustomersPaged(page, size, debouncedSearch, filterStatus);
        } else {
            alert(useCustomerStore.getState().error || 'No se pudieron revocar los datos biométricos.');
        }
    };

    const handleSaveEdit = async () => {
        if (!editingCustomer) return;
        if (!editName || !editDoc) return alert("Nombre y Cédula son obligatorios");
        if (editFutureBirthDate) return alert("La fecha de nacimiento no puede ser futura.");

        const hasDataChanged =
            editName !== editingCustomer.fullName ||
            editDoc !== editingCustomer.documentId ||
            editEmail !== (editingCustomer.email || '') ||
            editBirthDate !== (editingCustomer.birthDate || '') ||
            editLegalRepName !== (editingCustomer.legalRepresentativeName || '') ||
            editLegalRepDoc !== (editingCustomer.legalRepresentativeDoc || '') ||
            editLegalRepConsent !== Boolean(editingCustomer.legalRepresentativeConsent);

        const hasDateChanged = editStartDate !== (editingCustomer.currentStartDate || '');
        const hasImageChanged = selectedImage !== null;
        const hasFaceChanged = editFaceDescriptor !== null;

        if (!hasDataChanged && !hasDateChanged && !hasImageChanged && !hasFaceChanged) {
            return setEditingCustomer(null); // No changes made
        }

        if (editingCustomer.membershipStatus === 'ACTIVE' && hasDateChanged && !editStartDate.trim()) {
            return alert("La fecha de inicio de la membresía activa no puede quedar vacía.");
        }

        const birthDateChangedToMinor = editIsMinor && editBirthDate !== (editingCustomer.birthDate || '');
        const minorNeedsRepValidation = editIsMinor && (editBiometricConsent || hasFaceChanged || birthDateChangedToMinor);
        if (minorNeedsRepValidation && !editMinorHasValidRep) {
            return alert('Para clientes menores de edad se requieren nombre, cédula y autorización expresa del representante legal (Art. 21 LOPDP), especialmente si tiene reconocimiento facial activo.');
        }

        setIsSaving(true);
        let finalImageUrl = editingCustomer.profileImageUrl;

        if (selectedImage) {
            try {
                // Resize to max 640px and 82% quality so photos stay sharp for facial recognition
                const compressedImage = await compressImage(selectedImage, 640, 0.82);
                const formData = new FormData();
                formData.append("file", compressedImage);
                const imgRes = await apiClient.post<{success: boolean, data: {url: string}}>("/users/upload-image", formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                if (imgRes.data.success) {
                    finalImageUrl = imgRes.data.data.url;
                }
            } catch (e) {
                console.error("Backend image upload error", e);
                alert("Error al subir foto de perfil");
                setIsSaving(false);
                return;
            }
        }

        let customerUpdated = true;
        if (hasDataChanged || hasImageChanged || hasFaceChanged) {
            const enableBiometrics = hasImageChanged || hasFaceChanged ? true : undefined;
            customerUpdated = await updateCustomer(editingCustomer.id, {
                fullName: editName,
                documentId: editDoc,
                email: editEmail,
                birthDate: editBirthDate || undefined,
                profileImageUrl: hasImageChanged ? (finalImageUrl || undefined) : undefined,
                faceDescriptor: editFaceDescriptor || undefined,
                biometricConsentGiven: enableBiometrics,
                privacyPolicyVersion: PRIVACY_POLICY_VERSION,
                legalRepresentativeName: editLegalRepName.trim(),
                legalRepresentativeDoc: editLegalRepDoc.trim(),
                legalRepresentativeConsent: editLegalRepConsent,
            });
        }

        let dateUpdated = true;
        if (hasDateChanged && editingCustomer.membershipStatus === 'ACTIVE') {
            dateUpdated = await updateMembershipStartDate(editingCustomer.id, editStartDate);
        }

        setIsSaving(false);

        if (customerUpdated && dateUpdated) {
            if (!editBiometricConsent || hasFaceChanged) {
                clearKioskGalleryCache();
            }
            setEditingCustomer(null);
            alert("Actualizado exitosamente");
            fetchCustomersPaged(page, size, debouncedSearch, filterStatus); // Refresh
        } else {
            alert(
                (!customerUpdated ? useCustomerStore.getState().error : null) ||
                (!dateUpdated ? useMembershipStore.getState().error : null) ||
                "Hubo un problema al actualizar algunos datos."
            );
        }
    };

    const handleDeleteCustomer = async () => {
        if (!editingCustomer) return;
        if (confirm("¿Estás seguro de ELIMINAR este cliente?\nEsta acción anonimizará sus datos personales, fecha de nacimiento, historial de accesos y borrará su foto/biometría para cumplir con el Art. 15 de la LOPDP. Es irreversible.")) {
            setIsSaving(true);
            try {
                const res = await apiClient.delete(`/customers/${editingCustomer.id}`);
                if (res.data.success) {
                    clearKioskGalleryCache();
                    alert("Cliente anonimizado y eliminado exitosamente según la LOPDP.");
                    setEditingCustomer(null);
                    fetchCustomersPaged(page, size, debouncedSearch, filterStatus);
                }
            } catch (e) {
                console.error(e);
                alert("Hubo un error al eliminar el cliente.");
            }
            setIsSaving(false);
        }
    };

    const displayedCustomers = pagedCustomers?.content || [];

    return (
        <div>
            <h1 className="page-title">Todos los Clientes</h1>
            <p className="page-subtitle">{pagedCustomers?.totalElements || 0} clientes registrados</p>

            <div className="flex-between" style={{marginBottom: '20px', flexWrap: 'wrap', gap: '1rem'}}>
                <div style={{position: 'relative', flex: 1, minWidth: '300px'}}>
                    <Search size={18} style={{position:'absolute', left:'12px', top:'14px', color:'var(--text-muted)'}}/>
                    <input
                        className="form-input"
                        style={{paddingLeft: '40px', margin:0}}
                        placeholder="Buscar por nombre, cédula o email..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>

                <div style={{display: 'flex', gap: '8px', overflowX: 'auto'}}>
                    <button className={filterStatus === 'ALL' ? 'btn-primary' : 'btn-outline'} style={filterStatus === 'ALL' ? {backgroundColor: '#000'} : {}} onClick={() => {setFilterStatus('ALL'); setPage(0);}}>Todas</button>
                    <button className={filterStatus === 'ACTIVE' ? 'btn-primary' : 'btn-outline'} onClick={() => {setFilterStatus('ACTIVE'); setPage(0);}}>Activas</button>
                    <button className={filterStatus === 'EXPIRING_TODAY' ? 'btn-primary' : 'btn-outline'} onClick={() => {setFilterStatus('EXPIRING_TODAY'); setPage(0);}}>Vencen Hoy</button>
                    <button className={filterStatus === 'EXPIRED' ? 'btn-primary' : 'btn-outline'} onClick={() => {setFilterStatus('EXPIRED'); setPage(0);}}>Vencidas</button>
                </div>
            </div>

            {isLoading ? <p>Cargando clientes...</p> : (
                <div className="table-container">
                    <table className="table">
                        <thead>
                            <tr>
                                <th>Foto</th>
                                <th>Nombre</th>
                                <th>Cédula</th>
                                <th>Nacimiento</th>
                                <th>Membresía</th>
                                <th>F. Inicio</th>
                                <th>F. Caduca</th>
                                <th>Estado</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {displayedCustomers.length === 0 ? (
                                <tr>
                                    <td colSpan={9} style={{textAlign: 'center'}} className="text-muted">No se encontraron clientes</td>
                                </tr>
                            ) : (
                                displayedCustomers.map(c => (
                                    <tr key={c.id}>
                                        <td>
                                            <div style={{position: 'relative', display: 'inline-block'}}>
                                                <img
                                                    src={c?.profileImageUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(c?.fullName || 'Cliente')}&background=d62020&color=fff`}
                                                    alt={c?.fullName || 'Cliente'}
                                                    className="client-avatar"
                                                    style={{margin:0, width:'40px', height:'40px'}}
                                                    onError={(e) => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=C&background=d62020&color=fff`; }}
                                                />
                                                {c?.hasFaceDescriptor && (
                                                    <span
                                                        title="Rostro registrado para reconocimiento facial"
                                                        style={{
                                                            position: 'absolute',
                                                            right: '-4px',
                                                            bottom: '-4px',
                                                            width: '18px',
                                                            height: '18px',
                                                            borderRadius: '50%',
                                                            backgroundColor: '#16a34a',
                                                            color: '#fff',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            border: '2px solid #fff'
                                                        }}
                                                    >
                                                        <ScanFace size={11} />
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td style={{fontWeight: '500'}}>{c?.fullName || '—'}</td>
                                        <td className="text-muted">{c?.documentId || '—'}</td>
                                        <td className="text-muted">{c?.birthDate || '—'}</td>
                                        <td>
                                            <span className="badge dark">{c?.currentPlanName || 'Ninguna'}</span>
                                            {c?.currentMaxEntries != null && (
                                                <div style={{fontSize: '0.75rem', color: (c.currentEntriesRemaining ?? 0) <= 3 ? '#d97706' : 'var(--text-muted)', marginTop: '4px', fontWeight: 600}}>
                                                    {c.currentEntriesUsed ?? 0} / {c.currentMaxEntries} ing.
                                                </div>
                                            )}
                                        </td>
                                        <td className="text-muted">{c?.currentStartDate || '—'}</td>
                                        <td className="text-muted">{c?.currentEndDate || '—'}</td>
                                        <td>
                                            <span className={`badge ${c?.membershipStatus === 'ACTIVE' ? 'success' : 'danger'}`}>
                                                {c?.membershipStatus === 'ACTIVE' ? 'Activo' : 'Inactivo'}
                                            </span>
                                        </td>
                                        <td style={{ display: 'flex', gap: '6px' }}>
                                            <button className="btn-outline" style={{padding: '6px 9px'}} onClick={() => handleViewHistory(c)} title="Ver Historial">
                                                <Eye size={16} />
                                            </button>
                                            <button className="btn-outline" style={{padding: '6px 9px'}} onClick={() => handleEditClick(c)} title="Editar / LOPDP">
                                                <Edit2 size={16} />
                                            </button>
                                            <button
                                                className="btn-outline"
                                                style={{padding: '6px 9px'}}
                                                disabled={exportingId === c.id}
                                                onClick={() => handleExportData(c, 'json')}
                                                title="Exportar datos del cliente (JSON — Art. 13 y 17 LOPDP)"
                                            >
                                                {exportingId === c.id ? <Loader2 size={16} className="spin-icon" /> : <Download size={16} />}
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>

                    {pagedCustomers && pagedCustomers.totalPages > 1 && (
                        <div style={{display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '16px', marginTop: '20px'}}>
                            <button
                                className="btn-outline"
                                disabled={page === 0}
                                onClick={() => setPage(page - 1)}
                            >
                                Anterior
                            </button>
                            <span style={{fontSize: '0.9rem', color: 'var(--text-muted)'}}>
                                Página {page + 1} de {pagedCustomers.totalPages}
                            </span>
                            <button
                                className="btn-outline"
                                disabled={page >= pagedCustomers.totalPages - 1}
                                onClick={() => setPage(page + 1)}
                            >
                                Siguiente
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Modal de Edición */}
            {editingCustomer && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000,
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}>
                    <div className="card" style={{width: '92%', maxWidth: '500px', margin: 0, maxHeight: '92vh', overflowY: 'auto'}}>
                        <div className="flex-between" style={{marginBottom: '12px'}}>
                            <div>
                                <h3 style={{margin: 0}}>Editar Cliente</h3>
                                {editingCustomer.pinZkteco && (
                                    <span style={{fontSize: '0.78rem', color: 'var(--text-muted)'}}>PIN Biométrico: #{editingCustomer.pinZkteco}</span>
                                )}
                            </div>
                            <button className="btn-outline" style={{border: 'none', padding: '4px'}} onClick={() => setEditingCustomer(null)}>
                                <X size={20} />
                            </button>
                        </div>

                        {/* Estado de consentimientos LOPDP */}
                        <div style={{padding: '10px 12px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '14px', fontSize: '0.8rem'}}>
                            <div style={{display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, marginBottom: '6px', color: '#334155'}}>
                                <ShieldCheck size={15} color="var(--primary-color)" /> Trazabilidad de Consentimiento (LOPDP)
                            </div>
                            <div style={{display: 'flex', flexWrap: 'wrap', gap: '8px', color: '#475569'}}>
                                <span>General: <strong>{editingCustomer.consentGiven ? 'Aceptado' : 'Sin registro'}</strong></span>
                                <span>•</span>
                                <span>Biométrico: <strong>{editingCustomer.biometricConsentGiven ? 'Autorizado' : 'No autorizado'}</strong></span>
                                {editingCustomer.privacyPolicyVersion && (
                                    <>
                                        <span>•</span>
                                        <span>Política: <strong>v{editingCustomer.privacyPolicyVersion}</strong></span>
                                    </>
                                )}
                            </div>
                        </div>

                        <div style={{textAlign: 'center', marginBottom: '16px'}}>
                            {imagePreview ? (
                                <img src={imagePreview} alt="Preview" style={{width: '104px', height: '104px', borderRadius: '50%', objectFit: 'cover', border: editFaceStatus === 'ok' ? '3px solid #16a34a' : '2px solid var(--border-color)'}} />
                            ) : (
                                <div style={{width: '104px', height: '104px', margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '2px dashed var(--border-color)', borderRadius: '50%'}}>
                                    <Upload size={24} style={{color: 'var(--text-muted)', marginBottom: '4px'}} />
                                </div>
                            )}
                            <input type="file" ref={fileInputRef} style={{display: 'none'}} accept="image/*" onChange={handleImageChange} />

                            <div style={{display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '10px', flexWrap: 'wrap'}}>
                                <button
                                    type="button"
                                    className="btn-primary"
                                    disabled={!editCanCaptureBiometrics || isSaving}
                                    style={{padding: '6px 12px', fontSize: '0.82rem', gap: '5px', opacity: editCanCaptureBiometrics ? 1 : 0.55}}
                                    onClick={() => setIsCameraOpen(true)}
                                >
                                    <Camera size={14} /> Tomar con Cámara
                                </button>
                                <button
                                    type="button"
                                    className="btn-outline"
                                    disabled={!editCanCaptureBiometrics || isSaving}
                                    style={{padding: '6px 12px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '5px', opacity: editCanCaptureBiometrics ? 1 : 0.55}}
                                    onClick={() => fileInputRef.current?.click()}
                                >
                                    <Upload size={14} /> Subir Foto
                                </button>
                                {editingCustomer.profileImageUrl && !editingCustomer.hasFaceDescriptor && !selectedImage && editFaceStatus !== 'ok' && (
                                    <button
                                        type="button"
                                        className="btn-outline"
                                        disabled={!editCanCaptureBiometrics || isSaving}
                                        style={{padding: '6px 12px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '5px', borderColor: '#16a34a', color: '#16a34a', opacity: editCanCaptureBiometrics ? 1 : 0.55}}
                                        onClick={handleAnalyzeExistingPhoto}
                                    >
                                        <ScanFace size={14} /> Activar Facial
                                    </button>
                                )}
                                {(editingCustomer.hasFaceDescriptor || editingCustomer.profileImageUrl || editingCustomer.biometricConsentGiven) && (
                                    <button
                                        type="button"
                                        className="btn-outline"
                                        disabled={isSaving}
                                        style={{padding: '6px 12px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '5px', borderColor: '#d97706', color: '#b45309'}}
                                        onClick={handleRevokeBiometrics}
                                        title="Elimina descriptor facial y foto sin borrar al cliente ni su membresía"
                                    >
                                        <ShieldOff size={14} /> Revocar datos faciales
                                    </button>
                                )}
                            </div>
                            {editFaceStatus === 'analyzing' && (
                                <div style={{marginTop: '8px', fontSize: '0.78rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '5px'}}>
                                    <Loader2 size={13} className="spin-icon" /> Analizando rostro...
                                </div>
                            )}
                            {editFaceStatus === 'ok' && (
                                <div style={{marginTop: '8px', fontSize: '0.78rem', color: '#166534', backgroundColor: '#dcfce7', padding: '4px 10px', borderRadius: '6px', display: 'inline-flex', alignItems: 'center', gap: '5px'}}>
                                    <CheckCircle size={13} /> Reconocimiento facial activo
                                </div>
                            )}
                            {editFaceStatus === 'none' && (
                                <div style={{marginTop: '8px', fontSize: '0.78rem', color: '#92400e', backgroundColor: '#fef3c7', padding: '4px 10px', borderRadius: '6px', display: 'inline-flex', alignItems: 'center', gap: '5px'}}>
                                    <AlertTriangle size={13} /> No se detectó un rostro claro — intenta otra foto
                                </div>
                            )}
                        </div>

                        <label style={{display: 'block', marginBottom: '4px', fontSize: '0.9rem'}}>Nombre Completo *</label>
                        <input className="form-input" value={editName} onChange={e=>setEditName(e.target.value)} />

                        <label style={{display: 'block', marginBottom: '4px', fontSize: '0.9rem'}}>Cédula / Documento *</label>
                        <input className="form-input" value={editDoc} onChange={e=>setEditDoc(e.target.value)} disabled={isSaving} />

                        <label style={{display: 'block', marginBottom: '4px', fontSize: '0.9rem'}}>Email (Opcional)</label>
                        <input className="form-input" value={editEmail} onChange={e=>setEditEmail(e.target.value)} disabled={isSaving} />

                        <label style={{display: 'block', marginBottom: '4px', fontSize: '0.9rem'}}>Fecha de Nacimiento (Opcional)</label>
                        <input type="date" className="form-input" value={editBirthDate} onChange={e=>setEditBirthDate(e.target.value)} disabled={isSaving} />
                        {editFutureBirthDate && (
                            <p style={{fontSize: '0.8rem', color: '#dc2626', marginTop: '-10px', marginBottom: '12px'}}>
                                La fecha de nacimiento no puede ser futura.
                            </p>
                        )}

                        {editIsMinor && (
                            <div style={{padding: '12px', borderRadius: '8px', backgroundColor: '#fffbeb', border: '1px solid #f59e0b', marginBottom: '14px'}}>
                                <div style={{display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.85rem', color: '#92400e', marginBottom: '8px'}}>
                                    <AlertTriangle size={15} /> Menor de edad ({editAge} años) — Representante Legal (Art. 21 LOPDP)
                                </div>
                                <input
                                    className="form-input"
                                    style={{marginBottom: '8px'}}
                                    placeholder="Nombre completo del representante legal"
                                    value={editLegalRepName}
                                    onChange={e => setEditLegalRepName(e.target.value)}
                                    disabled={isSaving}
                                />
                                <input
                                    className="form-input"
                                    style={{marginBottom: '8px'}}
                                    placeholder="Cédula del representante legal"
                                    value={editLegalRepDoc}
                                    onChange={e => setEditLegalRepDoc(e.target.value)}
                                    disabled={isSaving}
                                />
                                <label style={{display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.8rem', color: '#78350f', cursor: 'pointer'}}>
                                    <input
                                        type="checkbox"
                                        checked={editLegalRepConsent}
                                        onChange={e => setEditLegalRepConsent(e.target.checked)}
                                        style={{marginTop: '2px'}}
                                    />
                                    <span>El representante legal autoriza el tratamiento de datos (requerido para biometría).</span>
                                </label>
                            </div>
                        )}

                        {editingCustomer.membershipStatus === 'ACTIVE' && (
                            <>
                                <label style={{display: 'block', marginBottom: '4px', fontSize: '0.9rem', color: 'var(--primary-color)'}}>
                                    Fecha Inicio (Membresía Activa)
                                </label>
                                <input
                                    type="date"
                                    className="form-input"
                                    style={{borderColor: 'var(--primary-color)'}}
                                    value={editStartDate}
                                    onChange={e=>setEditStartDate(e.target.value)}
                                    required
                                    disabled={isSaving}
                                />
                                <p style={{fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '-10px', marginBottom: '16px'}}>
                                    * Cambiar la fecha de inicio recalculará automáticamente la fecha de caducidad.
                                </p>
                            </>
                        )}

                        {/* Derechos ARCO+ Acceso / Portabilidad */}
                        <div style={{display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid var(--border-color)'}}>
                            <button
                                type="button"
                                className="btn-outline"
                                style={{padding: '6px 10px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '5px'}}
                                onClick={() => handleExportData(editingCustomer, 'json')}
                                disabled={isSaving || exportingId === editingCustomer.id}
                            >
                                <Download size={14} /> Exportar JSON (LOPDP)
                            </button>
                            <button
                                type="button"
                                className="btn-outline"
                                style={{padding: '6px 10px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '5px'}}
                                onClick={() => handleExportData(editingCustomer, 'print')}
                                disabled={isSaving || exportingId === editingCustomer.id}
                            >
                                <Printer size={14} /> Imprimir / PDF
                            </button>
                        </div>

                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '10px'}}>
                            <button
                                className="btn-outline"
                                style={{borderColor: 'red', color: 'red', padding: '8px 12px', fontSize: '0.85rem'}}
                                onClick={handleDeleteCustomer}
                                disabled={isSaving}
                            >
                                <Trash2 size={14} style={{display: 'inline', marginRight: '4px', verticalAlign: 'middle'}}/>
                                Eliminar (LOPDP)
                            </button>

                            <div style={{display: 'flex', gap: '8px'}}>
                                <button className="btn-outline" onClick={() => setEditingCustomer(null)} disabled={isSaving}>Cancelar</button>
                                <button
                                    className="btn-primary"
                                    onClick={handleSaveEdit}
                                    disabled={isSaving || !editName || !editDoc || editFutureBirthDate}
                                >
                                    {isSaving ? 'Guardando...' : 'Guardar Cambios'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal de Historial */}
            {historyCustomer && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000,
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}>
                    <div className="card" style={{width: '90%', maxWidth: '540px', margin: 0, maxHeight: '84vh', display: 'flex', flexDirection: 'column'}}>
                        <div className="flex-between" style={{marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid var(--border-color)', gap: '8px'}}>
                            <div>
                                <h3 style={{margin: 0}}>Historial del Cliente</h3>
                                <p style={{margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)'}}>
                                    {historyCustomer.fullName}
                                    {historyCustomer.currentMaxEntries != null && (
                                        <span> • Cupo actual: <strong>{historyCustomer.currentEntriesUsed ?? 0}/{historyCustomer.currentMaxEntries}</strong> ingresos</span>
                                    )}
                                </p>
                            </div>
                            <div style={{display: 'flex', gap: '6px', alignItems: 'center'}}>
                                <button
                                    type="button"
                                    className="btn-outline"
                                    style={{padding: '5px 8px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '4px'}}
                                    onClick={() => handleExportData(historyCustomer, 'json')}
                                    title="Descargar JSON (LOPDP)"
                                >
                                    <Download size={14} /> JSON
                                </button>
                                <button
                                    type="button"
                                    className="btn-outline"
                                    style={{padding: '5px 8px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '4px'}}
                                    onClick={() => handleExportData(historyCustomer, 'print')}
                                    title="Imprimir / Guardar PDF (LOPDP)"
                                >
                                    <Printer size={14} /> PDF
                                </button>
                                <button className="btn-outline" style={{border: 'none', padding: '4px'}} onClick={() => setHistoryCustomer(null)}>
                                    <X size={20} />
                                </button>
                            </div>
                        </div>

                        <div style={{display: 'flex', gap: '8px', marginBottom: '14px'}}>
                            <button
                                className={historyTab === 'PAYMENTS' ? 'btn-primary' : 'btn-outline'}
                                style={{flex: 1, padding: '8px 12px', fontSize: '0.88rem'}}
                                onClick={() => setHistoryTab('PAYMENTS')}
                            >
                                Pagos ({customerHistory?.length || 0})
                            </button>
                            <button
                                className={historyTab === 'ATTENDANCE' ? 'btn-primary' : 'btn-outline'}
                                style={{flex: 1, padding: '8px 12px', fontSize: '0.88rem'}}
                                onClick={() => setHistoryTab('ATTENDANCE')}
                            >
                                Asistencias ({customerAttendance.filter(a => a.entryCounted).length} días)
                            </button>
                        </div>

                        <div style={{overflowY: 'auto', flex: 1, paddingRight: '8px'}}>
                            {isHistoryLoading ? (
                                <p style={{textAlign: 'center', color: 'var(--text-muted)'}}>Cargando historial...</p>
                            ) : historyTab === 'PAYMENTS' ? (
                                customerHistory && customerHistory.length > 0 ? (
                                    <div style={{position: 'relative', paddingLeft: '20px', borderLeft: '2px solid var(--border-color)', margin: '10px 0 10px 10px'}}>
                                        {customerHistory.map((h, idx) => {
                                            const date = new Date(h.transactionDate);
                                            const formattedDate = date.toLocaleDateString('es-EC', { year: 'numeric', month: 'long', day: 'numeric' });

                                            let showGap = false;
                                            if (idx < customerHistory.length - 1) {
                                                const prevDate = new Date(customerHistory[idx+1].transactionDate);
                                                const diffTime = Math.abs(date.getTime() - prevDate.getTime());
                                                const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                                                if (diffDays > 40) showGap = true;
                                            }

                                            return (
                                                <div key={idx} style={{position: 'relative', marginBottom: '24px'}}>
                                                    <div style={{
                                                        position: 'absolute', left: '-27px', top: '4px', width: '12px', height: '12px',
                                                        borderRadius: '50%', backgroundColor: idx === 0 ? '#16a34a' : '#d62020', border: '2px solid white'
                                                    }}></div>
                                                    <div style={{fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px'}}>
                                                        {formattedDate}
                                                    </div>
                                                    <div className="card" style={{margin: 0, padding: '12px', backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)', opacity: h.cancelled ? 0.55 : 1}}>
                                                        <div className="flex-between">
                                                            <strong style={{color: 'var(--text-main)', textDecoration: h.cancelled ? 'line-through' : 'none'}}>
                                                                {h.planName}
                                                            </strong>
                                                            <div style={{display: 'flex', alignItems: 'center', gap: '6px'}}>
                                                                {h.cancelled && <span className="badge danger" style={{fontSize: '0.7rem'}}>Anulado</span>}
                                                                <span style={{fontWeight: 600, color: h.cancelled ? '#999' : '#16a34a', textDecoration: h.cancelled ? 'line-through' : 'none'}}>
                                                                    ${h.amountPaid}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div style={{fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px'}}>
                                                            Sucursal: {h.branchName} • Pago: {h.paymentMethod || 'EFECTIVO'}
                                                        </div>
                                                        {h.cancelled && h.cancelReason && (
                                                            <div style={{fontSize: '0.76rem', color: '#991b1b', marginTop: '4px', fontStyle: 'italic'}}>
                                                                Motivo anulación: {h.cancelReason}
                                                            </div>
                                                        )}
                                                    </div>

                                                    {showGap && (
                                                        <div style={{
                                                            position: 'relative',
                                                            padding: '24px 0 0 0',
                                                            color: 'var(--text-muted)',
                                                            fontSize: '0.8rem',
                                                            fontStyle: 'italic',
                                                            left: '-20px'
                                                        }}>
                                                            <div style={{position: 'absolute', left: '-5px', top: '16px', bottom: '0', borderLeft: '2px dashed var(--border-color)', height: '100%'}}></div>
                                                            <span style={{paddingLeft: '24px', opacity: 0.7}}>Período inactivo...</span>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <p style={{textAlign: 'center', color: 'var(--text-muted)', marginTop: '20px'}}>No hay pagos registrados para este cliente.</p>
                                )
                            ) : customerAttendance.length > 0 ? (
                                <div style={{display: 'flex', flexDirection: 'column', gap: '8px'}}>
                                    {customerAttendance.map((a) => {
                                        const dt = a.checkedAt ? new Date(a.checkedAt) : null;
                                        const statusOk = a.accessStatus === 'ACTIVE' || a.accessStatus === 'EXPIRING_SOON';
                                        return (
                                            <div key={a.id} className="flex-between" style={{padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--border-color)', backgroundColor: '#fafafa'}}>
                                                <div>
                                                    <div style={{fontWeight: 600, fontSize: '0.9rem'}}>
                                                        {dt ? dt.toLocaleDateString('es-EC', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : a.accessDate}
                                                        {' • '}
                                                        <span style={{color: 'var(--text-muted)'}}>
                                                            {dt ? dt.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }) : ''}
                                                        </span>
                                                    </div>
                                                    <div style={{fontSize: '0.78rem', color: 'var(--text-muted)'}}>
                                                        {a.planName || 'Membresía'} • {a.source === 'MANUAL' ? 'Manual' : 'Facial'}
                                                        {a.maxEntries != null && a.entriesRemaining != null ? ` • Quedaron ${a.entriesRemaining}/${a.maxEntries}` : ''}
                                                    </div>
                                                </div>
                                                <div style={{textAlign: 'right'}}>
                                                    <span className={`badge ${statusOk ? 'success' : 'danger'}`} style={{fontSize: '0.74rem'}}>
                                                        {a.accessStatus === 'NO_ENTRIES' ? 'Sin cupos' : statusOk ? (a.entryCounted ? 'Ingreso OK' : 'Re-ingreso') : 'Vencido'}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p style={{textAlign: 'center', color: 'var(--text-muted)', marginTop: '20px'}}>Aún no hay asistencias registradas para este cliente.</p>
                            )}
                        </div>
                    </div>
                </div>
            )}
            <WebcamCaptureModal
                isOpen={isCameraOpen}
                onClose={() => setIsCameraOpen(false)}
                onCapture={handleWebcamCapture}
                title={`Actualizar Rostro — ${editingCustomer?.fullName || ''}`}
            />
        </div>
    );
}
