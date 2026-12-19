import { useEffect, useState, useRef } from 'react';
import { useCustomerStore } from '../store/customerStore';
import { useMembershipStore } from '../store/membershipStore';
import { Edit2, X, Search, Upload, Trash2, Eye, Camera, ScanFace, CheckCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { apiClient } from '../api/client';
import { compressImage } from '../utils/imageCompressor';
import {
    extractFaceDescriptorFromFile,
    extractFaceDescriptorFromUrl,
    serializeDescriptor,
} from '../utils/faceRecognition';
import WebcamCaptureModal from '../components/WebcamCaptureModal';

export default function ClientListScreen() {
    const { pagedCustomers, fetchCustomersPaged, isLoading, updateCustomer } = useCustomerStore();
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
    const [selectedImage, setSelectedImage] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [editFaceDescriptor, setEditFaceDescriptor] = useState<string | null>(null);
    const [editFaceStatus, setEditFaceStatus] = useState<'idle' | 'analyzing' | 'ok' | 'none'>('idle');
    const [isCameraOpen, setIsCameraOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    
    // History Modal State
    const [historyCustomer, setHistoryCustomer] = useState<any>(null);
    const [customerHistory, setCustomerHistory] = useState<any[] | null>(null);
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

    const handleEditClick = (c: any) => {
        setEditingCustomer(c);
        setEditName(c.fullName);
        setEditDoc(c.documentId);
        setEditEmail(c.email || '');
        setEditBirthDate(c.birthDate || '');
        setEditStartDate(c.currentStartDate || '');
        setImagePreview(c.profileImageUrl || null);
        setSelectedImage(null);
        setEditFaceDescriptor(null);
        setEditFaceStatus(c.hasFaceDescriptor ? 'ok' : 'idle');
    };

    const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setSelectedImage(file);
            setImagePreview(URL.createObjectURL(file));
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
        setEditFaceDescriptor(descriptorJson);
        setEditFaceStatus(descriptorJson ? 'ok' : 'none');
    };

    const handleAnalyzeExistingPhoto = async () => {
        if (!editingCustomer?.profileImageUrl) return;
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
        setIsHistoryLoading(true);
        const history = await fetchCustomerHistory(c.id);
        
        // Filtrar duplicados exactos (misma fecha, plan y monto) que podrían generarse por doble clic al renovar
        const uniqueHistory = history ? history.filter((v, i, a) => 
            a.findIndex(t => 
                new Date(t.transactionDate).toDateString() === new Date(v.transactionDate).toDateString() && 
                t.planName === v.planName && 
                t.amountPaid === v.amountPaid
            ) === i
        ) : [];
        
        setCustomerHistory(uniqueHistory);
        setIsHistoryLoading(false);
    };

    const handleSaveEdit = async () => {
        if (!editingCustomer) return;
        if (!editName || !editDoc) return alert("Nombre y Cédula son obligatorios");

        // Check if anything actually changed
        const hasDataChanged = 
            editName !== editingCustomer.fullName ||
            editDoc !== editingCustomer.documentId ||
            editEmail !== (editingCustomer.email || '') ||
            editBirthDate !== (editingCustomer.birthDate || '');
            
        const hasDateChanged = editStartDate !== (editingCustomer.currentStartDate || '');
        const hasImageChanged = selectedImage !== null;
        const hasFaceChanged = editFaceDescriptor !== null;

        if (!hasDataChanged && !hasDateChanged && !hasImageChanged && !hasFaceChanged) {
            return setEditingCustomer(null); // No changes made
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
            customerUpdated = await updateCustomer(editingCustomer.id, {
                fullName: editName,
                documentId: editDoc,
                email: editEmail,
                birthDate: editBirthDate || undefined,
                profileImageUrl: finalImageUrl || undefined,
                faceDescriptor: editFaceDescriptor || undefined
            });
        }

        let dateUpdated = true;
        if (hasDateChanged && editingCustomer.membershipStatus === 'ACTIVE') {
            dateUpdated = await updateMembershipStartDate(editingCustomer.id, editStartDate);
        }
        
        setIsSaving(false);

        if (customerUpdated && dateUpdated) {
            setEditingCustomer(null);
            alert("Actualizado exitosamente");
            fetchCustomersPaged(page, size, debouncedSearch, filterStatus); // Refresh
        } else {
            alert("Hubo un problema al actualizar algunos datos.");
        }
    };

    const handleDeleteCustomer = async () => {
        if (!editingCustomer) return;
        if (confirm("¿Estás seguro de ELIMINAR este cliente?\nEsta acción anonimizará sus datos y borrará su foto para cumplir con la ley de protección de datos. Es irreversible.")) {
            setIsSaving(true);
            try {
                const res = await apiClient.delete(`/customers/${editingCustomer.id}`);
                if (res.data.success) {
                    alert("Cliente eliminado exitosamente según la LOPDP.");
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
                                        <td><span className="badge dark">{c?.currentPlanName || 'Ninguna'}</span></td>
                                        <td className="text-muted">{c?.currentStartDate || '—'}</td>
                                        <td className="text-muted">{c?.currentEndDate || '—'}</td>
                                        <td>
                                            <span className={`badge ${c?.membershipStatus === 'ACTIVE' ? 'success' : 'danger'}`}>
                                                {c?.membershipStatus === 'ACTIVE' ? 'Activo' : 'Inactivo'}
                                            </span>
                                        </td>
                                        <td style={{ display: 'flex', gap: '8px' }}>
                                            <button className="btn-outline" style={{padding: '6px 10px'}} onClick={() => handleViewHistory(c)} title="Ver Historial">
                                                <Eye size={16} />
                                            </button>
                                            <button className="btn-outline" style={{padding: '6px 10px'}} onClick={() => handleEditClick(c)} title="Editar">
                                                <Edit2 size={16} />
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
                    <div className="card" style={{width: '90%', maxWidth: '440px', margin: 0, maxHeight: '92vh', overflowY: 'auto'}}>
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
                                <button type="button" className="btn-primary" style={{padding: '6px 12px', fontSize: '0.82rem', gap: '5px'}} onClick={() => setIsCameraOpen(true)}>
                                    <Camera size={14} /> Tomar con Cámara
                                </button>
                                <button type="button" className="btn-outline" style={{padding: '6px 12px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '5px'}} onClick={() => fileInputRef.current?.click()}>
                                    <Upload size={14} /> Subir Foto
                                </button>
                                {editingCustomer.profileImageUrl && !editingCustomer.hasFaceDescriptor && !selectedImage && editFaceStatus !== 'ok' && (
                                    <button type="button" className="btn-outline" style={{padding: '6px 12px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '5px', borderColor: '#16a34a', color: '#16a34a'}} onClick={handleAnalyzeExistingPhoto}>
                                        <ScanFace size={14} /> Activar Facial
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
                                    disabled={isSaving}
                                />
                                <p style={{fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '-10px', marginBottom: '16px'}}>
                                    * Cambiar la fecha de inicio recalculará automáticamente la fecha de caducidad.
                                </p>
                            </>
                        )}

                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '24px', paddingTop: '16px', borderTop: '1px solid var(--border-color)'}}>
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
                                    disabled={isSaving || (!editName || !editDoc)}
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
                    <div className="card" style={{width: '90%', maxWidth: '500px', margin: 0, maxHeight: '80vh', display: 'flex', flexDirection: 'column'}}>
                        <div className="flex-between" style={{marginBottom: '16px', paddingBottom: '16px', borderBottom: '1px solid var(--border-color)'}}>
                            <div>
                                <h3 style={{margin: 0}}>Historial del Cliente</h3>
                                <p style={{margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)'}}>{historyCustomer.fullName}</p>
                            </div>
                            <button className="btn-outline" style={{border: 'none', padding: '4px'}} onClick={() => setHistoryCustomer(null)}>
                                <X size={20} />
                            </button>
                        </div>
                        
                        <div style={{overflowY: 'auto', flex: 1, paddingRight: '8px'}}>
                            {isHistoryLoading ? (
                                <p style={{textAlign: 'center', color: 'var(--text-muted)'}}>Cargando historial...</p>
                            ) : (
                                customerHistory && customerHistory.length > 0 ? (
                                    <div style={{position: 'relative', paddingLeft: '20px', borderLeft: '2px solid var(--border-color)', margin: '10px 0 10px 10px'}}>
                                        {customerHistory.map((h, idx) => {
                                            const date = new Date(h.transactionDate);
                                            const formattedDate = date.toLocaleDateString('es-EC', { year: 'numeric', month: 'long', day: 'numeric' });
                                            
                                            // Check for gaps (e.g. if previous transaction was > 40 days ago)
                                            let showGap = false;
                                            if (idx < customerHistory.length - 1) {
                                                const prevDate = new Date(customerHistory[idx+1].transactionDate);
                                                const diffTime = Math.abs(date.getTime() - prevDate.getTime());
                                                const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                                                if (diffDays > 40) showGap = true; // More than 40 days implies a missed month/gap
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
                                                    <div className="card" style={{margin: 0, padding: '12px', backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)'}}>
                                                        <div className="flex-between">
                                                            <strong style={{color: 'var(--text-main)'}}>{h.planName}</strong>
                                                            <span style={{fontWeight: 600, color: '#16a34a'}}>${h.amountPaid}</span>
                                                        </div>
                                                        <div style={{fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px'}}>
                                                            Sucursal: {h.branchName}
                                                        </div>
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
