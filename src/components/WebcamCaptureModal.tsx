import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, CheckCircle, AlertTriangle, X, Loader2 } from 'lucide-react';
import {
    loadFaceModels,
    detectFaceBoxOnly,
    extractFaceDescriptorFromImageElement,
    serializeDescriptor,
} from '../utils/faceRecognition';

interface WebcamCaptureModalProps {
    isOpen: boolean;
    onClose: () => void;
    onCapture: (file: File, previewUrl: string, faceDescriptorJson: string | null) => void;
    title?: string;
}

export default function WebcamCaptureModal({
    isOpen,
    onClose,
    onCapture,
    title = 'Capturar Foto con Cámara',
}: WebcamCaptureModalProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);

    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [selectedDeviceId, setSelectedDeviceId] = useState<string>(() => localStorage.getItem('gym_preferred_camera') || '');
    const [modelsReady, setModelsReady] = useState(false);
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [liveFaceDetected, setLiveFaceDetected] = useState(false);

    const [capturedFile, setCapturedFile] = useState<File | null>(null);
    const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
    const [capturedDescriptor, setCapturedDescriptor] = useState<string | null>(null);
    const [captureMessage, setCaptureMessage] = useState<string>('');
    const [isAnalyzing, setIsAnalyzing] = useState(false);

    // Load face models once when modal opens
    useEffect(() => {
        if (!isOpen) return;
        let active = true;
        loadFaceModels('live')
            .then(() => {
                if (active) setModelsReady(true);
                // Preload full precision models in background for snap extraction
                loadFaceModels('full').catch(() => {});
            })
            .catch((e) => {
                console.error('Error loading face models', e);
            });
        return () => {
            active = false;
        };
    }, [isOpen]);

    // Start/stop camera
    useEffect(() => {
        if (!isOpen) {
            stopCamera();
            resetCapture();
            return;
        }
        if (capturedPreview) {
            stopCamera();
            return;
        }

        let cancelled = false;

        const startCamera = async () => {
            setCameraError(null);
            stopCamera();
            try {
                const constraints: MediaStreamConstraints = {
                    video: selectedDeviceId
                        ? { deviceId: { exact: selectedDeviceId }, width: { ideal: 960 }, height: { ideal: 720 } }
                        : { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } },
                    audio: false,
                };
                const stream = await navigator.mediaDevices.getUserMedia(constraints);
                if (cancelled) {
                    stream.getTracks().forEach((t) => t.stop());
                    return;
                }
                streamRef.current = stream;
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    await videoRef.current.play();
                }

                // Enumerate available cameras after permission is granted
                const allDevices = await navigator.mediaDevices.enumerateDevices();
                const videoInputs = allDevices.filter((d) => d.kind === 'videoinput');
                setDevices(videoInputs);
            } catch (err: any) {
                console.error('Camera access error', err);
                setCameraError(
                    'No se pudo acceder a la cámara. Verifica que esté conectada y que el navegador tenga permisos de cámara.'
                );
            }
        };

        startCamera();

        return () => {
            cancelled = true;
            stopCamera();
        };
    }, [isOpen, selectedDeviceId, capturedPreview]);

    // Live face detection indicator while framing
    useEffect(() => {
        if (!isOpen || !modelsReady || capturedPreview || cameraError) return;
        let running = true;
        let timer: number;

        const checkFrame = async () => {
            if (!running) return;
            if (videoRef.current && videoRef.current.readyState >= 2) {
                try {
                    const result = await detectFaceBoxOnly(videoRef.current);
                    if (running) {
                        setLiveFaceDetected(!!result && result.score > 0.5);
                    }
                } catch {
                    // ignore transient frame errors
                }
            }
            if (running) {
                timer = window.setTimeout(checkFrame, 200);
            }
        };

        timer = window.setTimeout(checkFrame, 500);
        return () => {
            running = false;
            window.clearTimeout(timer);
        };
    }, [isOpen, modelsReady, capturedPreview, cameraError]);

    const stopCamera = () => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
    };

    const resetCapture = () => {
        if (capturedPreview) URL.revokeObjectURL(capturedPreview);
        setCapturedFile(null);
        setCapturedPreview(null);
        setCapturedDescriptor(null);
        setCaptureMessage('');
        setIsAnalyzing(false);
    };

    const handleSnap = async () => {
        const video = videoRef.current;
        if (!video || video.videoWidth === 0) return;

        setIsAnalyzing(true);
        const canvas = document.createElement('canvas');
        const maxWidth = 800;
        let width = video.videoWidth;
        let height = video.videoHeight;
        if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            setIsAnalyzing(false);
            return;
        }
        ctx.drawImage(video, 0, 0, width, height);

        // Extract high-accuracy face descriptor directly from the snapped canvas
        const extraction = await extractFaceDescriptorFromImageElement(canvas);

        canvas.toBlob(
            (blob) => {
                if (!blob) {
                    setIsAnalyzing(false);
                    return;
                }
                const file = new File([blob], `face_${Date.now()}.jpeg`, { type: 'image/jpeg' });
                const preview = URL.createObjectURL(blob);
                setCapturedFile(file);
                setCapturedPreview(preview);

                if (extraction.descriptor) {
                    setCapturedDescriptor(serializeDescriptor(extraction.descriptor));
                    setCaptureMessage('Rostro detectado correctamente — listo para reconocimiento facial');
                } else {
                    setCapturedDescriptor(null);
                    setCaptureMessage(
                        extraction.error || 'No se detectó un rostro claro. Intenta con mejor iluminación y mirando al frente.'
                    );
                }
                setIsAnalyzing(false);
            },
            'image/jpeg',
            0.88
        );
    };

    const handleConfirm = () => {
        if (!capturedFile || !capturedPreview) return;
        const fileToSend = capturedFile;
        const descriptorToSend = capturedDescriptor;
        // Create a fresh object URL for the parent so cleanup here doesn't revoke it
        const parentPreview = URL.createObjectURL(fileToSend);
        onCapture(fileToSend, parentPreview, descriptorToSend);
        stopCamera();
        resetCapture();
        onClose();
    };

    const handleDeviceChange = (id: string) => {
        setSelectedDeviceId(id);
        localStorage.setItem('gym_preferred_camera', id);
    };

    if (!isOpen) return null;

    return (
        <div
            style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(0,0,0,0.72)',
                zIndex: 1200,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
            }}
        >
            <div
                className="card"
                style={{
                    width: '100%',
                    maxWidth: '540px',
                    margin: 0,
                    padding: '20px',
                    backgroundColor: '#fff',
                    borderRadius: '12px',
                }}
            >
                <div className="flex-between" style={{ marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Camera size={20} color="var(--primary-color)" />
                        <h3 style={{ margin: 0 }}>{title}</h3>
                    </div>
                    <button
                        className="btn-outline"
                        style={{ border: 'none', padding: '4px' }}
                        onClick={() => {
                            stopCamera();
                            resetCapture();
                            onClose();
                        }}
                    >
                        <X size={20} />
                    </button>
                </div>

                {devices.length > 1 && !capturedPreview && (
                    <select
                        className="form-input"
                        style={{ marginBottom: '12px', padding: '8px 10px', fontSize: '0.9rem' }}
                        value={selectedDeviceId}
                        onChange={(e) => handleDeviceChange(e.target.value)}
                    >
                        <option value="">Cámara predeterminada</option>
                        {devices.map((d, idx) => (
                            <option key={d.deviceId} value={d.deviceId}>
                                {d.label || `Cámara ${idx + 1}`}
                            </option>
                        ))}
                    </select>
                )}

                {cameraError ? (
                    <div
                        style={{
                            padding: '24px',
                            borderRadius: '8px',
                            backgroundColor: '#fef2f2',
                            border: '1px solid #fecaca',
                            color: '#991b1b',
                            textAlign: 'center',
                            marginBottom: '16px',
                        }}
                    >
                        <AlertTriangle size={32} style={{ marginBottom: '8px' }} />
                        <p style={{ margin: 0 }}>{cameraError}</p>
                    </div>
                ) : capturedPreview ? (
                    <div style={{ textAlign: 'center', marginBottom: '16px' }}>
                        <img
                            src={capturedPreview}
                            alt="Captura"
                            style={{
                                width: '100%',
                                maxHeight: '340px',
                                objectFit: 'cover',
                                borderRadius: '10px',
                                border: capturedDescriptor ? '3px solid #16a34a' : '3px solid #f59e0b',
                            }}
                        />
                        <div
                            style={{
                                marginTop: '10px',
                                padding: '10px 12px',
                                borderRadius: '8px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '8px',
                                fontSize: '0.9rem',
                                fontWeight: 500,
                                backgroundColor: capturedDescriptor ? '#dcfce7' : '#fef3c7',
                                color: capturedDescriptor ? '#166534' : '#92400e',
                            }}
                        >
                            {capturedDescriptor ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
                            <span>{captureMessage}</span>
                        </div>
                    </div>
                ) : (
                    <div
                        style={{
                            position: 'relative',
                            width: '100%',
                            aspectRatio: '4 / 3',
                            backgroundColor: '#111',
                            borderRadius: '10px',
                            overflow: 'hidden',
                            marginBottom: '14px',
                        }}
                    >
                        <video
                            ref={videoRef}
                            playsInline
                            muted
                            style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                transform: 'scaleX(-1)',
                            }}
                        />
                        {/* Face alignment oval guide */}
                        <div
                            style={{
                                position: 'absolute',
                                inset: 0,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                pointerEvents: 'none',
                            }}
                        >
                            <div
                                style={{
                                    width: '48%',
                                    height: '72%',
                                    borderRadius: '50%',
                                    border: `3px dashed ${liveFaceDetected ? '#22c55e' : 'rgba(255,255,255,0.65)'}`,
                                    boxShadow: '0 0 0 9999px rgba(0,0,0,0.28)',
                                    transition: 'border-color 0.2s',
                                }}
                            />
                        </div>
                        <div
                            style={{
                                position: 'absolute',
                                bottom: '12px',
                                left: '50%',
                                transform: 'translateX(-50%)',
                                backgroundColor: liveFaceDetected ? 'rgba(22, 163, 74, 0.9)' : 'rgba(0,0,0,0.72)',
                                color: '#fff',
                                padding: '6px 14px',
                                borderRadius: '999px',
                                fontSize: '0.82rem',
                                fontWeight: 600,
                                whiteSpace: 'nowrap',
                            }}
                        >
                            {!modelsReady
                                ? 'Cargando detector facial...'
                                : liveFaceDetected
                                ? '✓ Rostro detectado — listo para capturar'
                                : 'Centra el rostro mirando a la cámara'}
                        </div>
                    </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                    {capturedPreview ? (
                        <>
                            <button className="btn-outline" onClick={resetCapture} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <RefreshCw size={16} /> Tomar otra
                            </button>
                            <button className="btn-primary" onClick={handleConfirm} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <CheckCircle size={16} /> Usar esta foto
                            </button>
                        </>
                    ) : (
                        <>
                            <button
                                className="btn-outline"
                                onClick={() => {
                                    stopCamera();
                                    onClose();
                                }}
                            >
                                Cancelar
                            </button>
                            <button
                                className="btn-primary"
                                onClick={handleSnap}
                                disabled={!!cameraError || isAnalyzing}
                                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                            >
                                {isAnalyzing ? <Loader2 size={16} className="spin-icon" /> : <Camera size={16} />}
                                {isAnalyzing ? 'Analizando rostro...' : 'Capturar Foto'}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
