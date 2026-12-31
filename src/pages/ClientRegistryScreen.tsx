import { useState, useRef, useEffect } from 'react';
import { useCustomerStore } from '../store/customerStore';
import { useBranchStore } from '../store/branchStore';
import { useMembershipStore } from '../store/membershipStore';
import { Upload, User, Mail, Calendar, Camera, CheckCircle, AlertTriangle, Loader2, ShieldCheck, Info } from 'lucide-react';
import { apiClient } from '../api/client';
import { compressImage } from '../utils/imageCompressor';
import { extractFaceDescriptorFromFile, serializeDescriptor } from '../utils/faceRecognition';
import { getLocalTodayIso, calculateAge, isFutureDateIso } from '../utils/dateUtils';
import { formatPlanDuration } from '../utils/planUtils';
import WebcamCaptureModal from '../components/WebcamCaptureModal';
import PrivacyPolicyModal from '../components/PrivacyPolicyModal';
import { PRIVACY_POLICY_VERSION } from '../constants/privacyPolicy';
import { useNavigate } from 'react-router-dom';

const ENROLLMENT_FEE = 10;

export default function ClientRegistryScreen() {
    const { registerCustomer } = useCustomerStore();
    const { branches, fetchBranches } = useBranchStore();
    const { plans, fetchPlans, isLoading, renewMembership } = useMembershipStore();
    const navigate = useNavigate();

    const fileInputRef = useRef<HTMLInputElement>(null);
    const [selectedImage, setSelectedImage] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [faceDescriptor, setFaceDescriptor] = useState<string | null>(null);
    const [faceStatus, setFaceStatus] = useState<'idle' | 'analyzing' | 'ok' | 'none'>('idle');
    const [isCameraOpen, setIsCameraOpen] = useState(false);

    const [docId, setDocId] = useState("");
    const [fullName, setFullName] = useState("");
    const [email, setEmail] = useState("");
    const [birthDate, setBirthDate] = useState("");
    const [branchId, setBranchId] = useState("");
    const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
    const [paymentMethod, setPaymentMethod] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA'>('EFECTIVO');
    const [transactionDate, setTransactionDate] = useState(() => getLocalTodayIso());

    // Consentimiento unificado LOPDP (datos personales + fotografía/reconocimiento facial)
    const [consentGiven, setConsentGiven] = useState(false);
    const [showPrivacyModal, setShowPrivacyModal] = useState(false);

    // LOPDP Art. 21 Minors (< 18 years old)
    const [legalRepName, setLegalRepName] = useState("");
    const [legalRepDoc, setLegalRepDoc] = useState("");
    const [legalRepConsent, setLegalRepConsent] = useState(false);

    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        fetchBranches();
        fetchPlans();
    }, [fetchBranches, fetchPlans]);

    const futureBirthDate = isFutureDateIso(birthDate);
    const calculatedAge = calculateAge(birthDate);
    const isMinor = calculatedAge !== null && calculatedAge < 18;
    const isMinorValid = !isMinor || (!!legalRepName.trim() && !!legalRepDoc.trim() && legalRepConsent);
    const canCapturePhoto = isMinorValid;
    const selectedPlanObj = plans.find(p => p.id === selectedPlanId) || null;
    const totalToCharge = selectedPlanObj
        ? Math.round((Number(selectedPlanObj.priceAmount) + ENROLLMENT_FEE) * 100) / 100
        : 0;

    const clearBiometricCapture = () => {
        setSelectedImage(null);
        setImagePreview(null);
        setFaceDescriptor(null);
        setFaceStatus('idle');
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleLegalRepConsentToggle = (checked: boolean) => {
        setLegalRepConsent(checked);
        if (!checked && isMinor) {
            clearBiometricCapture();
        }
    };

    const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!canCapturePhoto) {
            alert("Para clientes menores de edad, completa primero los datos y autorización del representante legal (Art. 21 LOPDP).");
            return;
        }
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setSelectedImage(file);
            setImagePreview(URL.createObjectURL(file));
            setFaceDescriptor(null);
            setFaceStatus('analyzing');
            const extraction = await extractFaceDescriptorFromFile(file);
            if (extraction.descriptor) {
                setFaceDescriptor(serializeDescriptor(extraction.descriptor));
                setFaceStatus('ok');
            } else {
                setFaceDescriptor(null);
                setFaceStatus('none');
            }
        }
    };

    const handleWebcamCapture = (file: File, previewUrl: string, descriptorJson: string | null) => {
        if (!canCapturePhoto) return;
        setSelectedImage(file);
        setImagePreview(previewUrl);
        setFaceDescriptor(descriptorJson);
        setFaceStatus(descriptorJson ? 'ok' : 'none');
    };

    const handleRegister = async () => {
        if (!fullName || !docId || !branchId || !selectedPlanId) {
            return alert("Nombre, Cédula, Sucursal y Plan son obligatorios");
        }
        if (futureBirthDate) {
            return alert("La fecha de nacimiento no puede ser futura.");
        }
        if (!consentGiven) {
            return alert("Debe aceptar la Política de Privacidad para gestión de membresía (LOPDP).");
        }
        if (isMinor && !isMinorValid) {
            return alert("El cliente es menor de edad: ingrese nombre, cédula y autorización expresa del representante legal (Art. 21 LOPDP).");
        }

        setIsSubmitting(true);
        const selectedPlan = plans.find(p => p.id === selectedPlanId);
        let finalImageUrl = "";
        const finalFaceDescriptor = canCapturePhoto ? (faceDescriptor || undefined) : undefined;

        if (canCapturePhoto && selectedImage) {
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
                setIsSubmitting(false);
                return;
            }
        }

        // 1. Registra al cliente con consentimiento unificado LOPDP (datos + imagen/reconocimiento facial)
        const customer = await registerCustomer({
            documentId: docId || undefined,
            fullName,
            email: email || undefined,
            birthDate: birthDate || undefined,
            homeBranchId: branchId ? Number(branchId) : undefined,
            profileImageUrl: canCapturePhoto ? (finalImageUrl || undefined) : undefined,
            faceDescriptor: finalFaceDescriptor,
            consentGiven,
            biometricConsentGiven: consentGiven && canCapturePhoto,
            privacyPolicyVersion: PRIVACY_POLICY_VERSION,
            legalRepresentativeName: isMinor ? legalRepName.trim() : undefined,
            legalRepresentativeDoc: isMinor ? legalRepDoc.trim() : undefined,
            legalRepresentativeConsent: isMinor ? legalRepConsent : false,
        });

        if (customer) {
            // 2. Registra la membresía sumando $10.00 de inscripción por nuevo cliente
            const amountWithEnrollment = selectedPlan
                ? Math.round((Number(selectedPlan.priceAmount) + ENROLLMENT_FEE) * 100) / 100
                : ENROLLMENT_FEE;
            const memSuccess = await renewMembership({
                customerId: customer.id,
                documentId: docId || undefined,
                customerFullName: fullName,
                branchId: branchId ? Number(branchId) : undefined,
                planId: selectedPlanId,
                amountPaid: amountWithEnrollment,
                paymentMethod,
                startDate: transactionDate,
                consentGiven,
                privacyPolicyVersion: PRIVACY_POLICY_VERSION,
            });

            if (memSuccess) {
                alert(`Cliente Registrado y Membresía Creada. Total cobrado: $${amountWithEnrollment.toFixed(2)} (incluye $${ENROLLMENT_FEE.toFixed(2)} de inscripción). ¡Felicidades!`);
                navigate('/clients');
            } else {
                alert("Cliente registrado, pero hubo un error creando la membresía.");
            }
        } else {
            const errMsg = useCustomerStore.getState().error;
            alert(errMsg || "No se pudo registrar el cliente. Revisa los datos e intenta nuevamente.");
        }
        setIsSubmitting(false);
    };

    const submitDisabled =
        isSubmitting ||
        isLoading ||
        !fullName ||
        !docId ||
        !branchId ||
        !selectedPlanId ||
        !consentGiven ||
        futureBirthDate ||
        !isMinorValid;

    return (
        <div>
            <h1 className="page-title">Nueva Membresía</h1>
            <p className="page-subtitle">Registra un nuevo cliente</p>

            <div className="grid-cols-2">
                <div>
                    <h3 style={{marginBottom: '10px'}}>Datos del Cliente</h3>

                    <div style={{position: 'relative', marginBottom: '16px'}}>
                        <User size={18} style={{position:'absolute', left:'12px', top:'14px', color:'var(--text-muted)'}}/>
                        <input className="form-input" style={{paddingLeft: '40px', margin:0}} placeholder="Nombre Completo *" value={fullName} onChange={e=>setFullName(e.target.value)} required />
                    </div>

                    <div style={{position: 'relative', marginBottom: '16px'}}>
                        <User size={18} style={{position:'absolute', left:'12px', top:'14px', color:'var(--text-muted)'}}/>
                        <input className="form-input" style={{paddingLeft: '40px', margin:0}} placeholder="Documento (Cédula) *" value={docId} onChange={e=>setDocId(e.target.value)} required />
                    </div>

                    <div style={{position: 'relative', marginBottom: '16px'}}>
                        <Mail size={18} style={{position:'absolute', left:'12px', top:'14px', color:'var(--text-muted)'}}/>
                        <input className="form-input" style={{paddingLeft: '40px', margin:0}} placeholder="Email (Opcional)" value={email} onChange={e=>setEmail(e.target.value)} />
                    </div>

                    <div style={{marginBottom: '16px'}}>
                        <label style={{display: 'block', marginBottom: '6px', fontSize: '0.88rem', fontWeight: '500', color: 'var(--text-muted)'}}>
                            Fecha de Nacimiento (Opcional)
                        </label>
                        <div style={{position: 'relative'}}>
                            <Calendar size={18} style={{position:'absolute', left:'12px', top:'14px', color:'var(--text-muted)'}}/>
                            <input
                                className="form-input"
                                type="date"
                                style={{paddingLeft: '40px', margin:0, borderColor: futureBirthDate ? '#dc2626' : isMinor ? '#d97706' : undefined}}
                                title="Fecha de Nacimiento"
                                value={birthDate}
                                onChange={e => {
                                    const nextVal = e.target.value;
                                    setBirthDate(nextVal);
                                    const nextAge = calculateAge(nextVal);
                                    if (nextAge !== null && nextAge < 18 && !legalRepConsent) {
                                        clearBiometricCapture();
                                    }
                                }}
                            />
                        </div>
                        {futureBirthDate && (
                            <div style={{marginTop: '6px', fontSize: '0.82rem', color: '#dc2626', fontWeight: 500}}>
                                La fecha de nacimiento no puede ser futura.
                            </div>
                        )}
                    </div>

                    {/* Alerta y autorización obligatoria para menores de edad (Art. 21 LOPDP) */}
                    {isMinor && (
                        <div
                            className="card"
                            style={{
                                backgroundColor: '#fffbeb',
                                border: '1px solid #f59e0b',
                                marginBottom: '16px',
                                padding: '14px',
                            }}
                        >
                            <div style={{display: 'flex', alignItems: 'center', gap: '8px', color: '#92400e', fontWeight: 700, marginBottom: '6px', fontSize: '0.92rem'}}>
                                <AlertTriangle size={18} />
                                <span>Cliente menor de edad ({calculatedAge} años) — Art. 21 LOPDP</span>
                            </div>
                            <p style={{margin: '0 0 12px 0', fontSize: '0.82rem', color: '#78350f', lineHeight: 1.45}}>
                                {calculatedAge !== null && calculatedAge < 15
                                    ? 'Los menores de 15 años requieren obligatoriamente el consentimiento expreso de su representante legal para cualquier tratamiento de datos.'
                                    : 'Los menores de 18 años requieren datos y autorización expresa de su representante legal antes del registro y para habilitar reconocimiento facial.'}
                            </p>
                            <input
                                className="form-input"
                                style={{marginBottom: '10px'}}
                                placeholder="Nombre completo del representante legal *"
                                value={legalRepName}
                                onChange={e => setLegalRepName(e.target.value)}
                                required
                            />
                            <input
                                className="form-input"
                                style={{marginBottom: '10px'}}
                                placeholder="Cédula / Documento del representante legal *"
                                value={legalRepDoc}
                                onChange={e => setLegalRepDoc(e.target.value)}
                                required
                            />
                            <label style={{display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.84rem', color: '#78350f', cursor: 'pointer'}}>
                                <input
                                    type="checkbox"
                                    checked={legalRepConsent}
                                    onChange={e => handleLegalRepConsentToggle(e.target.checked)}
                                    style={{marginTop: '3px'}}
                                />
                                <span>
                                    El representante legal identificado arriba autoriza expresamente el registro y tratamiento de datos personales del menor conforme al Art. 21 de la LOPDP. *
                                </span>
                            </label>
                        </div>
                    )}

                    <select className="form-input" value={branchId} onChange={e=>setBranchId(e.target.value)} required>
                        <option value="">Seleccione Su Sucursal Base *</option>
                        {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>

                    {/* Foto de Perfil / Reconocimiento Facial (Opcional — cubierto por el consentimiento unificado) */}
                    <div className="card" style={{marginBottom: '20px', textAlign: 'center'}}>
                        <div style={{fontWeight: 600, fontSize: '0.9rem', marginBottom: '10px', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                            <span>Fotografía / Reconocimiento Facial (Opcional)</span>
                            {imagePreview && (
                                <button
                                    type="button"
                                    className="btn-outline"
                                    style={{padding: '3px 8px', fontSize: '0.75rem'}}
                                    onClick={clearBiometricCapture}
                                >
                                    Quitar foto
                                </button>
                            )}
                        </div>
                        {isMinor && !isMinorValid ? (
                            <div style={{padding: '14px', borderRadius: '8px', backgroundColor: '#fffbeb', border: '1px solid #f59e0b', color: '#92400e', fontSize: '0.82rem'}}>
                                Completa los datos y autorización del representante legal arriba para habilitar la captura de foto de un menor de edad.
                            </div>
                        ) : (
                            <>
                                {imagePreview ? (
                                    <img src={imagePreview} alt="Preview" style={{width: '128px', height: '128px', borderRadius: '50%', objectFit: 'cover', border: faceStatus === 'ok' ? '3px solid #16a34a' : '2px solid var(--border-color)'}} />
                                ) : (
                                    <div style={{padding: '18px', border: '2px dashed var(--border-color)', borderRadius: '8px', cursor: 'pointer'}} onClick={() => setIsCameraOpen(true)}>
                                        <Camera size={30} style={{margin: '0 auto 8px', color: 'var(--primary-color)', display: 'block'}} />
                                        <span className="text-muted">Captura el rostro o sube una foto frontal</span>
                                    </div>
                                )}
                                <input type="file" ref={fileInputRef} style={{display: 'none'}} accept="image/*" onChange={handleImageChange} />

                                <div style={{display: 'flex', justifyContent: 'center', gap: '10px', marginTop: '12px', flexWrap: 'wrap'}}>
                                    <button type="button" className="btn-primary" style={{padding: '8px 14px', fontSize: '0.88rem', gap: '6px'}} onClick={() => setIsCameraOpen(true)}>
                                        <Camera size={16} /> Tomar con Cámara
                                    </button>
                                    <button type="button" className="btn-outline" style={{padding: '8px 14px', fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '6px'}} onClick={() => fileInputRef.current?.click()}>
                                        <Upload size={16} /> Subir Archivo
                                    </button>
                                </div>

                                {faceStatus === 'analyzing' && (
                                    <div style={{marginTop: '10px', fontSize: '0.82rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px'}}>
                                        <Loader2 size={14} className="spin-icon" /> Analizando rostro para reconocimiento facial...
                                    </div>
                                )}
                                {faceStatus === 'ok' && (
                                    <div style={{marginTop: '10px', fontSize: '0.82rem', color: '#166534', backgroundColor: '#dcfce7', padding: '6px 10px', borderRadius: '6px', display: 'inline-flex', alignItems: 'center', gap: '6px'}}>
                                        <CheckCircle size={14} /> Rostro detectado y listo para reconocimiento facial
                                    </div>
                                )}
                                {faceStatus === 'none' && (
                                    <div style={{marginTop: '10px', fontSize: '0.82rem', color: '#92400e', backgroundColor: '#fef3c7', padding: '6px 10px', borderRadius: '6px', display: 'inline-flex', alignItems: 'center', gap: '6px'}}>
                                        <AlertTriangle size={14} /> No se detectó un rostro claro — intenta otra foto de frente
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>

                <div>
                    <h3 style={{marginBottom: '10px'}}>Detalles del Pago y Membresía</h3>

                    {/* Aviso automático de inscripción de $10 por nueva membresía */}
                    <div
                        style={{
                            marginBottom: '16px',
                            padding: '12px 14px',
                            borderRadius: '10px',
                            backgroundColor: '#eff6ff',
                            border: '1px solid #93c5fd',
                            color: '#1e3a8a',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '10px',
                            fontSize: '0.88rem',
                        }}
                    >
                        <Info size={18} style={{flexShrink: 0, marginTop: '2px', color: '#2563eb'}} />
                        <div>
                            <strong>Inscripción de ${ENROLLMENT_FEE.toFixed(2)}:</strong> Al ser una nueva membresía, se cobrará automáticamente <strong>${ENROLLMENT_FEE.toFixed(2)} de inscripción</strong> adicionales al valor del plan elegido.
                        </div>
                    </div>

                    <div className="card" style={{marginBottom: '20px'}}>
                        <div style={{marginBottom: '16px'}}>
                            <label style={{display:'block', marginBottom:'8px', fontWeight:'500'}}>Fecha de Registro</label>
                            <div style={{position: 'relative'}}>
                                <Calendar size={18} style={{position:'absolute', left:'12px', top:'14px', color:'var(--text-muted)'}}/>
                                <input
                                    type="date"
                                    className="form-input"
                                    style={{paddingLeft: '40px', margin:0}}
                                    value={transactionDate}
                                    onChange={e=>setTransactionDate(e.target.value)}
                                />
                            </div>
                        </div>

                        <div>
                            <label style={{display:'block', marginBottom:'8px', fontWeight:'500'}}>Método de Pago</label>
                            <div style={{display: 'flex', gap: '8px'}}>
                                {(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'] as const).map(method => (
                                    <button
                                        key={method}
                                        type="button"
                                        className={paymentMethod === method ? 'btn-primary' : 'btn-outline'}
                                        style={{flex: 1, padding: '8px 10px', fontSize: '0.85rem'}}
                                        onClick={() => setPaymentMethod(method)}
                                    >
                                        {method === 'EFECTIVO' ? 'Efectivo' : method === 'TRANSFERENCIA' ? 'Transferencia' : 'Tarjeta'}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <h3 style={{marginBottom: '10px'}}>Elegir Plan *</h3>
                    <div style={{display: 'flex', flexDirection: 'column', gap: '10px'}}>
                        {plans.filter(p => p.isActive !== false).map(p => (
                            <div
                                key={p.id}
                                className="card flex-between"
                                style={{
                                    border: selectedPlanId === p.id ? '2px solid var(--primary-color)' : '1px solid var(--border-color)',
                                    cursor: 'pointer',
                                    margin: 0
                                }}
                                onClick={() => setSelectedPlanId(p.id)}
                            >
                                <div>
                                    <h4 style={{margin: '0 0 4px 0'}}>{p.name}</h4>
                                    <span className="text-muted" style={{fontSize: '0.85rem'}}>
                                        {formatPlanDuration(p)}
                                        {p.maxEntries ? ` • Máx. ${p.maxEntries} ingresos` : ' • Ingresos ilimitados'}
                                    </span>
                                </div>
                                <div style={{fontSize: '1.2rem', fontWeight: 'bold'}}>${p.priceAmount}</div>
                            </div>
                        ))}
                    </div>

                    {selectedPlanObj && (
                        <div
                            className="card"
                            style={{
                                marginTop: '14px',
                                marginBottom: 0,
                                backgroundColor: '#f8fafc',
                                border: '1px solid #cbd5e1',
                                padding: '14px 16px',
                            }}
                        >
                            <div style={{fontSize: '0.82rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px'}}>
                                Resumen a Cobrar
                            </div>
                            <div className="flex-between" style={{fontSize: '0.9rem', marginBottom: '4px'}}>
                                <span>Plan ({selectedPlanObj.name})</span>
                                <span>${Number(selectedPlanObj.priceAmount).toFixed(2)}</span>
                            </div>
                            <div className="flex-between" style={{fontSize: '0.9rem', marginBottom: '8px', color: '#1d4ed8'}}>
                                <span>Inscripción (nueva membresía)</span>
                                <span>+${ENROLLMENT_FEE.toFixed(2)}</span>
                            </div>
                            <div
                                className="flex-between"
                                style={{
                                    borderTop: '1px solid #cbd5e1',
                                    paddingTop: '8px',
                                    fontSize: '1.08rem',
                                    fontWeight: 800,
                                }}
                            >
                                <span>Total a cobrar</span>
                                <span style={{color: '#16a34a'}}>${totalToCharge.toFixed(2)}</span>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Consentimiento unificado LOPDP (datos personales + fotografía/reconocimiento facial) */}
            <div className="card" style={{marginTop: '20px', marginBottom: 0, backgroundColor: '#fafafa'}}>
                <div style={{display: 'flex', alignItems: 'flex-start', gap: '10px'}}>
                    <input
                        type="checkbox"
                        id="consent"
                        checked={consentGiven}
                        onChange={e => setConsentGiven(e.target.checked)}
                        style={{marginTop: '4px'}}
                    />
                    <div style={{fontSize: '0.9rem', color: 'var(--text-main)'}}>
                        <label htmlFor="consent" style={{cursor: 'pointer'}}>
                            El cliente ha sido informado y acepta la <strong>Política de Privacidad y Tratamiento de Datos Personales</strong>, incluyendo el uso de su fotografía y reconocimiento facial para control de acceso, gestión de membresía y obligaciones tributarias conforme a la LOPDP (Ecuador). *
                        </label>
                        <div style={{marginTop: '6px'}}>
                            <button
                                type="button"
                                className="btn-outline"
                                style={{padding: '4px 10px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '5px'}}
                                onClick={() => setShowPrivacyModal(true)}
                            >
                                <ShieldCheck size={14} /> Leer Política de Privacidad (v{PRIVACY_POLICY_VERSION})
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            <div style={{display: 'flex', justifyContent: 'flex-end', gap: '16px', marginTop: '20px', borderTop: '1px solid var(--border-color)', paddingTop: '20px'}}>
                <button className="btn-outline" onClick={() => navigate('/dashboard')} disabled={isSubmitting || isLoading}>Cancelar</button>
                <button
                    className="btn-primary"
                    onClick={handleRegister}
                    disabled={submitDisabled}
                    style={{ opacity: submitDisabled ? 0.6 : 1 }}
                >
                    {isSubmitting || isLoading
                        ? 'Guardando...'
                        : selectedPlanObj
                            ? `Crear Membresía y Cobrar $${totalToCharge.toFixed(2)}`
                            : 'Crear Membresía y Cliente'}
                </button>
            </div>

            <WebcamCaptureModal
                isOpen={isCameraOpen}
                onClose={() => setIsCameraOpen(false)}
                onCapture={handleWebcamCapture}
                title="Registrar Rostro del Cliente (Opcional — LOPDP)"
            />
            <PrivacyPolicyModal
                isOpen={showPrivacyModal}
                onClose={() => setShowPrivacyModal(false)}
            />
        </div>
    );
}
