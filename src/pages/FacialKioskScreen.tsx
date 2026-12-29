import { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ScanFace,
    Maximize2,
    Minimize2,
    Settings,
    Volume2,
    VolumeX,
    RefreshCw,
    UserPlus,
    ArrowLeft,
    CheckCircle2,
    AlertTriangle,
    XCircle,
    UserX,
    Search,
    Sparkles,
    X,
    Camera,
    Loader2,
    Clock,
    CreditCard,
} from 'lucide-react';
import { apiClient } from '../api/client';
import gymLogo from '../assets/logo gym.jpeg';
import { compressImage } from '../utils/imageCompressor';
import { isMinorBirthDate } from '../utils/dateUtils';
import {
    saveSanitizedGalleryCache,
    loadSanitizedGalleryCache,
    clearKioskGalleryCache,
} from '../utils/kioskCache';
import { PRIVACY_POLICY_VERSION } from '../constants/privacyPolicy';
import {
    loadFaceModels,
    detectFaceFromVideo,
    findBestFaceMatch,
    parseDescriptor,
    serializeDescriptor,
    extractFaceDescriptorFromImageElement,
    extractFaceDescriptorFromUrl,
    playAccessSound,
    EnrolledGalleryEntry,
} from '../utils/faceRecognition';

interface FaceGalleryApiItem {
    id: number;
    fullName: string;
    documentId?: string;
    pinZkteco?: number;
    profileImageUrl?: string;
    faceDescriptor?: string;
    currentPlanName?: string;
    currentStartDate?: string;
    currentEndDate?: string;
    maxEntries?: number | null;
    entriesUsed?: number | null;
    entriesRemaining?: number | null;
    membershipStatus?: string;
}

interface AccessCheckResult {
    customerId?: number;
    fullName?: string;
    documentId?: string;
    pinZkteco?: number;
    profileImageUrl?: string;
    homeBranchName?: string;
    accessStatus: 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'NO_ENTRIES' | 'NO_MEMBERSHIP' | 'NOT_FOUND';
    planName?: string;
    startDate?: string;
    endDate?: string;
    daysRemaining?: number | null;
    maxEntries?: number | null;
    entriesUsed?: number | null;
    entriesRemaining?: number | null;
    entryCounted?: boolean;
    alreadyEnteredToday?: boolean;
    message: string;
    checkedAt?: string;
    similarity?: number;
}

interface AccessLogItem {
    id: number;
    customerId?: number;
    customerName: string;
    documentId?: string;
    profileImageUrl?: string;
    accessStatus: string;
    daysRemaining?: number | null;
    maxEntries?: number | null;
    entriesRemaining?: number | null;
    entryCounted?: boolean;
    planName?: string;
    source?: string;
    checkedAt: string;
}

interface KioskSettings {
    settingsVersion: number;
    warningDays: number;
    warningEntries: number;
    displaySeconds: number;
    matchThreshold: number;
    soundEnabled: boolean;
    mirrorVideo: boolean;
    highPrecisionMode: boolean;
    autoScan: boolean;
    cameraId: string;
}

const DEFAULT_SETTINGS: KioskSettings = {
    settingsVersion: 2,
    warningDays: 5,
    warningEntries: 3,
    displaySeconds: 5,
    matchThreshold: 0.42,
    soundEnabled: true,
    mirrorVideo: true,
    highPrecisionMode: false,
    autoScan: false,
    cameraId: '',
};

function loadSettings(): KioskSettings {
    try {
        const raw = localStorage.getItem('gym_kiosk_settings');
        if (raw) {
            const parsed = JSON.parse(raw);
            // Migrate older saved settings (v1 had permissive 0.50 threshold & continuous scanning)
            if (!parsed.settingsVersion || parsed.settingsVersion < 2) {
                return {
                    ...DEFAULT_SETTINGS,
                    warningDays: parsed.warningDays ?? DEFAULT_SETTINGS.warningDays,
                    displaySeconds: parsed.displaySeconds ?? DEFAULT_SETTINGS.displaySeconds,
                    soundEnabled: parsed.soundEnabled ?? DEFAULT_SETTINGS.soundEnabled,
                    mirrorVideo: parsed.mirrorVideo ?? DEFAULT_SETTINGS.mirrorVideo,
                    cameraId: parsed.cameraId ?? (localStorage.getItem('gym_preferred_camera') || ''),
                    matchThreshold: DEFAULT_SETTINGS.matchThreshold,
                    autoScan: false,
                    settingsVersion: 2,
                };
            }
            return { ...DEFAULT_SETTINGS, ...parsed };
        }
    } catch {
        // ignore storage errors
    }
    const preferredCamera = localStorage.getItem('gym_preferred_camera') || '';
    return { ...DEFAULT_SETTINGS, cameraId: preferredCamera };
}

function formatDateSpanish(dateStr?: string | null): string {
    if (!dateStr) return '—';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' });
}

function formatTimeShort(iso?: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
}

function computeLocalOptimisticResult(
    entry: EnrolledGalleryEntry,
    warningDays: number,
    warningEntries: number,
    distance: number
): AccessCheckResult {
    const similarity = Math.max(0, Math.min(100, Math.round((1 - distance) * 100)));
    if (!entry.currentEndDate) {
        return {
            customerId: entry.id,
            fullName: entry.fullName,
            documentId: entry.documentId,
            pinZkteco: entry.pinZkteco,
            profileImageUrl: entry.profileImageUrl,
            accessStatus: 'NO_MEMBERSHIP',
            planName: entry.currentPlanName || 'Sin plan',
            message: 'Sin membresía activa — Acércate a recepción',
            similarity,
        };
    }

    const parts = entry.currentEndDate.split('-').map(Number);
    const endDate = new Date(parts[0], parts[1] - 1, parts[2]);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const daysRemaining = Math.round((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    const maxEntries = entry.maxEntries ?? null;
    const entriesUsed = entry.entriesUsed ?? 0;
    const entriesRemaining = maxEntries != null ? Math.max(0, maxEntries - entriesUsed) : null;

    let accessStatus: AccessCheckResult['accessStatus'] = 'ACTIVE';
    let message = '¡Bienvenido! Membresía vigente';

    if (daysRemaining <= 0) {
        accessStatus = 'EXPIRED';
        if (daysRemaining === 0) {
            message = '¡Tu membresía vence hoy! — Debes renovar hoy para entrenar';
        } else {
            message = 'Membresía vencida — Acércate a recepción para renovar';
        }
    } else if (maxEntries != null && entriesUsed >= maxEntries) {
        accessStatus = 'NO_ENTRIES';
        message = `Cupos agotados (ya usaste ${entriesUsed} de ${maxEntries} ingresos)`;
    } else if (daysRemaining === 1) {
        accessStatus = 'EXPIRING_SOON';
        message = '¡Hoy es tu último día de entrenamiento! — Tu pago vence mañana';
    } else if (entriesRemaining != null && entriesRemaining <= warningEntries) {
        accessStatus = 'EXPIRING_SOON';
        message = entriesRemaining === 1
            ? '¡Pocos ingresos! Te queda 1 ingreso más'
            : `¡Pocos ingresos! Te quedan ${entriesRemaining} ingresos`;
    } else if (daysRemaining <= warningDays) {
        accessStatus = 'EXPIRING_SOON';
        message = '¡Cerca de caducar! Tu membresía está próxima a vencer';
    }

    return {
        customerId: entry.id,
        fullName: entry.fullName,
        documentId: entry.documentId,
        pinZkteco: entry.pinZkteco,
        profileImageUrl: entry.profileImageUrl,
        accessStatus,
        planName: entry.currentPlanName || 'Membresía',
        startDate: entry.currentStartDate,
        endDate: entry.currentEndDate,
        daysRemaining,
        maxEntries,
        entriesUsed,
        entriesRemaining,
        message,
        similarity,
    };
}

export default function FacialKioskScreen() {
    const navigate = useNavigate();

    const videoRef = useRef<HTMLVideoElement>(null);
    const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const galleryRef = useRef<EnrolledGalleryEntry[]>([]);
    const lastVersionRef = useRef<string | null>(null);
    const settingsRef = useRef<KioskSettings>(loadSettings());
    const cooldownMapRef = useRef<Map<number, number>>(new Map());
    const lastUnknownTimeRef = useRef<number>(0);
    const streakRef = useRef<{ id: number | 'UNKNOWN' | null; count: number }>({ id: null, count: 0 });
    const resetTimerRef = useRef<number | null>(null);
    const batchCancelRef = useRef<boolean>(false);

    const [settings, setSettings] = useState<KioskSettings>(settingsRef.current);
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [modelsReady, setModelsReady] = useState(false);
    const [modelError, setModelError] = useState<string | null>(null);
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [isFullscreen, setIsFullscreen] = useState(false);

    const [enrolledCount, setEnrolledCount] = useState(0);
    const [pendingCount, setPendingCount] = useState(0);
    const [isSyncingGallery, setIsSyncingGallery] = useState(false);
    const [authError, setAuthError] = useState<string | null>(null);
    const [usingCachedGallery, setUsingCachedGallery] = useState(false);
    const [recentLogs, setRecentLogs] = useState<AccessLogItem[]>([]);
    const isPermanentKiosk = !!localStorage.getItem('gym_kiosk_key');
    const hasUserSession = !!localStorage.getItem('gym_jwt');
    const [activeResult, setActiveResult] = useState<AccessCheckResult | null>(null);
    const [resultKey, setResultKey] = useState(0);
    const [nowClock, setNowClock] = useState(() => new Date());
    const [lastScanMs, setLastScanMs] = useState<number | null>(null);
    const [isScanning, setIsScanning] = useState(false);
    const [scanNotice, setScanNotice] = useState<string | null>(null);
    const scanTimeoutRef = useRef<number | null>(null);

    // Modals
    const [showSettings, setShowSettings] = useState(false);
    const [showEnrollModal, setShowEnrollModal] = useState(false);
    const [showManualModal, setShowManualModal] = useState(false);
    const [showBatchModal, setShowBatchModal] = useState(false);

    // Quick Enroll state
    const [enrollSearch, setEnrollSearch] = useState('');
    const [enrollResults, setEnrollResults] = useState<any[]>([]);
    const [selectedEnrollCustomer, setSelectedEnrollCustomer] = useState<any | null>(null);
    const [enrollUpdatePhoto, setEnrollUpdatePhoto] = useState(true);
    const [enrollBiometricConsent, setEnrollBiometricConsent] = useState(false);
    const [isEnrolling, setIsEnrolling] = useState(false);
    const [enrollFeedback, setEnrollFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    // Manual Document Check state
    const [manualDoc, setManualDoc] = useState('');
    const [isCheckingManual, setIsCheckingManual] = useState(false);

    // Batch Sync existing Cloudinary photos state
    const [batchItems, setBatchItems] = useState<FaceGalleryApiItem[]>([]);
    const [batchRunning, setBatchRunning] = useState(false);
    const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0, success: 0, failed: 0, currentName: '' });

    // Sync settingsRef
    useEffect(() => {
        settingsRef.current = settings;
        try {
            localStorage.setItem('gym_kiosk_settings', JSON.stringify(settings));
            if (settings.cameraId) {
                localStorage.setItem('gym_preferred_camera', settings.cameraId);
            }
        } catch {
            // ignore
        }
    }, [settings]);

    // Live clock
    useEffect(() => {
        const id = window.setInterval(() => setNowClock(new Date()), 1000);
        return () => window.clearInterval(id);
    }, []);

    // Fullscreen listener
    useEffect(() => {
        const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', onFsChange);
        return () => document.removeEventListener('fullscreenchange', onFsChange);
    }, []);

    const applyGalleryItems = useCallback((items: FaceGalleryApiItem[]) => {
        const parsed: EnrolledGalleryEntry[] = [];
        for (const item of items) {
            const vec = parseDescriptor(item.faceDescriptor);
            if (vec) {
                parsed.push({
                    id: item.id,
                    fullName: item.fullName,
                    documentId: item.documentId,
                    pinZkteco: item.pinZkteco,
                    profileImageUrl: item.profileImageUrl,
                    descriptor: vec,
                    currentPlanName: item.currentPlanName,
                    currentStartDate: item.currentStartDate,
                    currentEndDate: item.currentEndDate,
                    maxEntries: item.maxEntries,
                    entriesUsed: item.entriesUsed,
                    entriesRemaining: item.entriesRemaining,
                    membershipStatus: item.membershipStatus,
                });
            }
        }
        galleryRef.current = parsed;
        setEnrolledCount(parsed.length);
    }, []);

    const fetchGalleryAndLogs = useCallback(
        async (forceFull = true) => {
            setIsSyncingGallery(true);
            try {
                // Lightweight version check (~90 bytes) to avoid re-downloading all face vectors unnecessarily
                const versionRes = await apiClient.get<{
                    success: boolean;
                    data: { version: string; enrolledCount: number; pendingCount: number };
                }>('/access/gallery-version');

                setAuthError(null);
                setUsingCachedGallery(false);

                const serverVersion = versionRes.data?.data?.version || null;
                if (versionRes.data?.data?.pendingCount != null) {
                    setPendingCount(versionRes.data.data.pendingCount);
                }

                // Skip heavy face-gallery transfer if nothing changed and we already have faces loaded
                if (!forceFull && serverVersion && serverVersion === lastVersionRef.current && galleryRef.current.length > 0) {
                    setIsSyncingGallery(false);
                    return;
                }

                const [galleryRes, pendingRes, logsRes] = await Promise.all([
                    apiClient.get<{ success: boolean; data: FaceGalleryApiItem[] }>('/access/face-gallery'),
                    apiClient.get<{ success: boolean; data: FaceGalleryApiItem[] }>('/access/pending-enrollment'),
                    apiClient.get<{ success: boolean; data: AccessLogItem[] }>('/access/recent'),
                ]);

                if (galleryRes.data.success) {
                    const rawItems = galleryRes.data.data || [];
                    applyGalleryItems(rawItems);
                    if (serverVersion) {
                        lastVersionRef.current = serverVersion;
                    }
                    // Persist sanitized local cache (omits cédula/documentId per LOPDP Art. 10 & 37)
                    saveSanitizedGalleryCache(rawItems, serverVersion);
                }

                if (pendingRes.data.success) {
                    const pendingList = pendingRes.data.data || [];
                    setBatchItems(pendingList);
                    setPendingCount(pendingList.length);
                }

                if (logsRes.data.success) {
                    setRecentLogs(logsRes.data.data || []);
                }
            } catch (err: any) {
                const status = err?.response?.status;
                if (status === 401 || status === 403) {
                    // LOPDP Art. 37: Immediately wipe local biometric cache & in-memory gallery on auth/key revocation
                    clearKioskGalleryCache();
                    galleryRef.current = [];
                    lastVersionRef.current = null;
                    setEnrolledCount(0);
                    setUsingCachedGallery(false);
                    setAuthError(
                        isPermanentKiosk
                            ? 'La llave de Kiosco fue revocada o es inválida. Se limpió la caché facial local. Pide un nuevo enlace en Ajustes / Admin.'
                            : 'Tu sesión venció. Se limpió la caché facial local. Inicia sesión nuevamente o vincula una Llave de Kiosco permanente en Ajustes / Admin.'
                    );
                } else if (galleryRef.current.length > 0) {
                    setUsingCachedGallery(true);
                }
                console.error('Error syncing face gallery', err);
            } finally {
                setIsSyncingGallery(false);
            }
        },
        [applyGalleryItems, isPermanentKiosk]
    );

    // Load local cache instantly + load fast live models + lightweight version check every 4 min
    useEffect(() => {
        let active = true;

        // 1. Hydrate sanitized local cache immediately so scanning works even while Render cold-starts
        const { items: cachedItems, version: cachedVersion } = loadSanitizedGalleryCache();
        if (cachedItems.length > 0) {
            applyGalleryItems(cachedItems);
            lastVersionRef.current = cachedVersion;
            setUsingCachedGallery(true);
        }

        loadFaceModels('live')
            .then(() => {
                if (active) setModelsReady(true);
            })
            .catch((err) => {
                console.error('Model load error', err);
                if (active) setModelError('No se pudieron cargar los modelos de reconocimiento facial.');
            });

        // 2. Check version on mount (skips full download if local cache is already up to date!)
        fetchGalleryAndLogs(false);

        // 3. Lightweight version poll every 5 minutes (keeps Render awake <15min & only downloads faces when something changed)
        const refreshInterval = window.setInterval(() => fetchGalleryAndLogs(false), 5 * 60 * 1000);

        return () => {
            active = false;
            window.clearInterval(refreshInterval);
            if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
            if (scanTimeoutRef.current) window.clearTimeout(scanTimeoutRef.current);
        };
    }, [applyGalleryItems, fetchGalleryAndLogs]);

    // Camera lifecycle
    const stopCamera = useCallback(() => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
        }
    }, []);

    useEffect(() => {
        let cancelled = false;

        const startCamera = async () => {
            setCameraError(null);
            stopCamera();
            try {
                const constraints: MediaStreamConstraints = {
                    video: settings.cameraId
                        ? { deviceId: { exact: settings.cameraId }, width: { ideal: 640 }, height: { ideal: 480 } }
                        : { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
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

                const allDevices = await navigator.mediaDevices.enumerateDevices();
                setDevices(allDevices.filter((d) => d.kind === 'videoinput'));
            } catch (err) {
                console.error('Kiosk camera error', err);
                setCameraError('No se pudo activar la cámara. Revisa que esté conectada y otorga permiso en el navegador.');
            }
        };

        startCamera();
        return () => {
            cancelled = true;
            stopCamera();
        };
    }, [settings.cameraId, stopCamera]);

    const displayResult = useCallback((result: AccessCheckResult, playSound = true) => {
        setActiveResult(result);
        setResultKey((k) => k + 1);

        if (playSound && settingsRef.current.soundEnabled) {
            playAccessSound(result.accessStatus);
        }

        if (resetTimerRef.current) {
            window.clearTimeout(resetTimerRef.current);
        }
        resetTimerRef.current = window.setTimeout(() => {
            setActiveResult(null);
        }, settingsRef.current.displaySeconds * 1000);
    }, []);

    const verifyCustomerLive = useCallback(
        async (entry: EnrolledGalleryEntry, distance: number) => {
            const warningDays = settingsRef.current.warningDays;
            const warningEntries = settingsRef.current.warningEntries ?? 3;
            // 1. Show instant feedback immediately from cached gallery
            const optimistic = computeLocalOptimisticResult(entry, warningDays, warningEntries, distance);
            displayResult(optimistic, true);

            // 2. Confirm live status with backend & log attendance
            try {
                const res = await apiClient.post<{ success: boolean; data: AccessCheckResult }>('/access/check', {
                    customerId: entry.id,
                    source: 'PC_KIOSK',
                    confidence: Number((1 - distance).toFixed(4)),
                    warningDays,
                    warningEntries,
                });
                if (res.data.success && res.data.data) {
                    const liveData: AccessCheckResult = {
                        ...res.data.data,
                        similarity: optimistic.similarity,
                    };
                    // Sync updated entriesUsed right into local gallery cache!
                    if (liveData.entriesUsed != null) {
                        entry.entriesUsed = liveData.entriesUsed;
                        entry.entriesRemaining = liveData.entriesRemaining ?? null;
                    }
                    // If backend status changed (e.g. renewed moments ago or entries counted), update screen smoothly
                    const statusChanged = liveData.accessStatus !== optimistic.accessStatus;
                    setActiveResult(liveData);
                    if (statusChanged && settingsRef.current.soundEnabled) {
                        playAccessSound(liveData.accessStatus);
                    }
                    // Refresh recent check-ins silently
                    apiClient
                        .get<{ success: boolean; data: AccessLogItem[] }>('/access/recent')
                        .then((r) => {
                            if (r.data.success) setRecentLogs(r.data.data || []);
                        })
                        .catch(() => {});
                }
            } catch (err) {
                console.error('Live access check failed (using cached status)', err);
            }
        },
        [displayResult]
    );

    // Draw sleek corner brackets on the video canvas
    const drawOverlayBox = useCallback(
        (box: { x: number; y: number; width: number; height: number } | null, color: string, label?: string) => {
            const canvas = overlayCanvasRef.current;
            const video = videoRef.current;
            if (!canvas || !video) return;

            if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
                canvas.width = video.videoWidth || 640;
                canvas.height = video.videoHeight || 480;
            }
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            if (!box) return;

            const mirrored = settingsRef.current.mirrorVideo;
            const drawX = mirrored ? canvas.width - box.x - box.width : box.x;
            const drawY = box.y;
            const w = box.width;
            const h = box.height;
            const corner = Math.min(w, h) * 0.22;

            ctx.strokeStyle = color;
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';

            // Top-left
            ctx.beginPath();
            ctx.moveTo(drawX, drawY + corner);
            ctx.lineTo(drawX, drawY);
            ctx.lineTo(drawX + corner, drawY);
            ctx.stroke();

            // Top-right
            ctx.beginPath();
            ctx.moveTo(drawX + w - corner, drawY);
            ctx.lineTo(drawX + w, drawY);
            ctx.lineTo(drawX + w, drawY + corner);
            ctx.stroke();

            // Bottom-left
            ctx.beginPath();
            ctx.moveTo(drawX, drawY + h - corner);
            ctx.lineTo(drawX, drawY + h);
            ctx.lineTo(drawX + corner, drawY + h);
            ctx.stroke();

            // Bottom-right
            ctx.beginPath();
            ctx.moveTo(drawX + w - corner, drawY + h);
            ctx.lineTo(drawX + w, drawY + h);
            ctx.lineTo(drawX + w, drawY + h - corner);
            ctx.stroke();

            if (label) {
                ctx.font = 'bold 20px Inter, sans-serif';
                const textWidth = ctx.measureText(label).width;
                const pillX = drawX + w / 2 - (textWidth + 24) / 2;
                const pillY = Math.max(12, drawY - 38);
                ctx.fillStyle = color;
                if (typeof ctx.roundRect === 'function') {
                    ctx.beginPath();
                    ctx.roundRect(pillX, pillY, textWidth + 24, 30, 8);
                    ctx.fill();
                } else {
                    ctx.fillRect(pillX, pillY, textWidth + 24, 30);
                }
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, drawX + w / 2, pillY + 15);
            }
        },
        []
    );

    const stopManualScan = useCallback(() => {
        setIsScanning(false);
        streakRef.current = { id: null, count: 0 };
        if (scanTimeoutRef.current) {
            window.clearTimeout(scanTimeoutRef.current);
            scanTimeoutRef.current = null;
        }
    }, []);

    const startManualScan = useCallback(() => {
        if (!modelsReady || cameraError) return;
        if (resetTimerRef.current) {
            window.clearTimeout(resetTimerRef.current);
            resetTimerRef.current = null;
        }
        setActiveResult(null);
        setScanNotice(null);
        streakRef.current = { id: null, count: 0 };
        setIsScanning(true);

        if (scanTimeoutRef.current) {
            window.clearTimeout(scanTimeoutRef.current);
        }
        scanTimeoutRef.current = window.setTimeout(() => {
            setIsScanning(false);
            streakRef.current = { id: null, count: 0 };
            setScanNotice('No se detectó un rostro claro. Acércate a la cámara y vuelve a presionar Escanear.');
        }, 4500);
    }, [modelsReady, cameraError]);

    // Detection loop: runs ONLY when user pressed "Escanear Rostro" (or when autoScan is enabled in Settings)
    const isModalOpen = showSettings || showEnrollModal || showManualModal || showBatchModal;
    const shouldRunScanLoop = modelsReady && !cameraError && !isModalOpen && (settings.autoScan || isScanning);

    // Stop any active manual scan if a modal opens
    useEffect(() => {
        if (isModalOpen && isScanning) {
            stopManualScan();
        }
    }, [isModalOpen, isScanning, stopManualScan]);

    // Spacebar / Enter shortcut to trigger scan cleanly from keyboard
    useEffect(() => {
        if (isModalOpen || settings.autoScan) return;
        const onKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
                return;
            }
            if (e.code === 'Space' || e.code === 'Enter') {
                e.preventDefault();
                if (isScanning) {
                    stopManualScan();
                } else {
                    startManualScan();
                }
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isModalOpen, settings.autoScan, isScanning, startManualScan, stopManualScan]);

    useEffect(() => {
        if (!shouldRunScanLoop) {
            drawOverlayBox(null, '#fff');
            return;
        }

        let cancelled = false;
        let loopTimer: number;

        const scanLoop = async () => {
            if (cancelled) return;
            const video = videoRef.current;
            let nextDelay = 60;

            if (video && video.readyState >= 2 && video.videoWidth > 0) {
                try {
                    const detection = await detectFaceFromVideo(video, settingsRef.current.highPrecisionMode);

                    if (cancelled) return;

                    if (!detection) {
                        streakRef.current = { id: null, count: 0 };
                        drawOverlayBox(null, '#fff');
                    } else {
                        nextDelay = 40;
                        setLastScanMs(detection.elapsedMs);

                        // Require face to be reasonably close (>= 16% of video width) for reliable accuracy
                        const isCloseEnough = detection.box.width >= video.videoWidth * 0.16;
                        if (!isCloseEnough) {
                            streakRef.current = { id: null, count: 0 };
                            drawOverlayBox(detection.box, 'rgba(255,255,255,0.55)', 'Acércate un poco más');
                        } else {
                            const threshold = settingsRef.current.matchThreshold;
                            const match = findBestFaceMatch(
                                detection.descriptor,
                                galleryRef.current,
                                threshold,
                                0.035
                            );

                            if (match) {
                                const matchedId = match.entry.id;
                                const now = Date.now();
                                const lastTriggered = cooldownMapRef.current.get(matchedId) || 0;
                                const cooldownMs = (settingsRef.current.displaySeconds + 3) * 1000;

                                const optimistic = computeLocalOptimisticResult(
                                    match.entry,
                                    settingsRef.current.warningDays,
                                    settingsRef.current.warningEntries ?? 3,
                                    match.distance
                                );
                                const boxColor =
                                    optimistic.accessStatus === 'ACTIVE'
                                        ? '#22c55e'
                                        : optimistic.accessStatus === 'EXPIRING_SOON'
                                        ? '#f59e0b'
                                        : '#ef4444';

                                drawOverlayBox(detection.box, boxColor, match.entry.fullName);

                                if (streakRef.current.id === matchedId) {
                                    streakRef.current.count += 1;
                                } else {
                                    streakRef.current = { id: matchedId, count: 1 };
                                }

                                // Require 2 consecutive matching frames (or 1 ultra-strong match <= threshold - 0.06)
                                const isUltraStrongMatch = match.distance <= threshold - 0.06;
                                const requiredFrames = isUltraStrongMatch ? 1 : 2;
                                const isManualMode = !settingsRef.current.autoScan;

                                if (
                                    streakRef.current.count >= requiredFrames &&
                                    (isManualMode || now - lastTriggered > cooldownMs)
                                ) {
                                    cooldownMapRef.current.set(matchedId, now);
                                    if (isManualMode) {
                                        stopManualScan();
                                    }
                                    verifyCustomerLive(match.entry, match.distance);
                                    if (isManualMode) return;
                                }
                            } else {
                                drawOverlayBox(detection.box, '#94a3b8', 'Analizando...');
                                if (streakRef.current.id === 'UNKNOWN') {
                                    streakRef.current.count += 1;
                                } else {
                                    streakRef.current = { id: 'UNKNOWN', count: 1 };
                                }

                                const now = Date.now();
                                const isManualMode = !settingsRef.current.autoScan;
                                if (
                                    streakRef.current.count >= 3 &&
                                    (isManualMode || now - lastUnknownTimeRef.current > (settingsRef.current.displaySeconds + 2) * 1000)
                                ) {
                                    lastUnknownTimeRef.current = now;
                                    if (isManualMode) {
                                        stopManualScan();
                                    }
                                    displayResult(
                                        {
                                            accessStatus: 'NOT_FOUND',
                                            message: 'Rostro no reconocido con suficiente certeza — Acércate a recepción',
                                        },
                                        true
                                    );
                                    if (isManualMode) return;
                                }
                            }
                        }
                    }
                } catch (err) {
                    console.error('Detection frame error', err);
                }
            }

            if (!cancelled) {
                loopTimer = window.setTimeout(scanLoop, nextDelay);
            }
        };

        loopTimer = window.setTimeout(scanLoop, 50);

        return () => {
            cancelled = true;
            window.clearTimeout(loopTimer);
        };
    }, [shouldRunScanLoop, drawOverlayBox, verifyCustomerLive, displayResult, stopManualScan]);

    // Search customers inside Quick Enroll modal
    useEffect(() => {
        if (!showEnrollModal) return;
        const t = window.setTimeout(async () => {
            try {
                const res = await apiClient.get('/customers/paged', {
                    params: { page: 0, size: 8, search: enrollSearch, filterStatus: 'ALL' },
                });
                if (res.data.success) {
                    setEnrollResults(res.data.data?.content || []);
                }
            } catch (e) {
                console.error(e);
            }
        }, 300);
        return () => window.clearTimeout(t);
    }, [showEnrollModal, enrollSearch]);

    const handleQuickEnrollCapture = async () => {
        if (!selectedEnrollCustomer || !videoRef.current) return;
        const selectedIsMinorWithoutRep =
            isMinorBirthDate(selectedEnrollCustomer.birthDate) && !selectedEnrollCustomer.legalRepresentativeConsent;
        if (selectedIsMinorWithoutRep) {
            setEnrollFeedback({
                type: 'err',
                text: 'Cliente menor de edad sin autorización del representante legal (Art. 21 LOPDP). Regístrela primero en Todos los Clientes.',
            });
            return;
        }
        if (!enrollBiometricConsent) {
            setEnrollFeedback({
                type: 'err',
                text: 'Debes confirmar la autorización expresa de datos biométricos del cliente antes de capturar su rostro (Art. 25 LOPDP).',
            });
            return;
        }
        const video = videoRef.current;
        if (video.videoWidth === 0) {
            setEnrollFeedback({ type: 'err', text: 'La cámara no está lista.' });
            return;
        }

        setIsEnrolling(true);
        setEnrollFeedback(null);

        try {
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
            if (!ctx) throw new Error('Canvas no disponible');
            ctx.drawImage(video, 0, 0, width, height);

            const extraction = await extractFaceDescriptorFromImageElement(canvas);
            if (!extraction.descriptor) {
                setEnrollFeedback({
                    type: 'err',
                    text: 'No se detectó un rostro claro frente a la cámara. Pídele al cliente mirar de frente con buena luz e intenta de nuevo.',
                });
                setIsEnrolling(false);
                return;
            }

            let uploadedUrl: string | undefined;
            if (enrollUpdatePhoto || !selectedEnrollCustomer.profileImageUrl) {
                const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
                if (blob) {
                    const file = new File([blob], `enroll_${selectedEnrollCustomer.id}.jpeg`, { type: 'image/jpeg' });
                    const compressed = await compressImage(file, 640, 0.82);
                    const formData = new FormData();
                    formData.append('file', compressed);
                    const imgRes = await apiClient.post<{ success: boolean; data: { url: string } }>(
                        '/users/upload-image',
                        formData,
                        { headers: { 'Content-Type': 'multipart/form-data' } }
                    );
                    if (imgRes.data.success) {
                        uploadedUrl = imgRes.data.data.url;
                    }
                }
            }

            const saveRes = await apiClient.put(`/customers/${selectedEnrollCustomer.id}/face-descriptor`, {
                faceDescriptor: serializeDescriptor(extraction.descriptor),
                profileImageUrl: uploadedUrl,
                biometricConsentGiven: true,
                privacyPolicyVersion: PRIVACY_POLICY_VERSION,
            });

            if (saveRes.data.success) {
                setEnrollFeedback({
                    type: 'ok',
                    text: `¡Rostro de ${selectedEnrollCustomer.fullName} registrado! Ya puede pasar frente a la cámara.`,
                });
                cooldownMapRef.current.delete(selectedEnrollCustomer.id);
                await fetchGalleryAndLogs(true);
            } else {
                setEnrollFeedback({ type: 'err', text: 'No se pudo guardar el rostro en el servidor.' });
            }
        } catch (err: any) {
            console.error(err);
            setEnrollFeedback({ type: 'err', text: err?.message || 'Error registrando rostro.' });
        } finally {
            setIsEnrolling(false);
        }
    };

    const handleManualDocumentCheck = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!manualDoc.trim()) return;
        setIsCheckingManual(true);
        try {
            const res = await apiClient.post<{ success: boolean; data: AccessCheckResult }>('/access/check', {
                documentId: manualDoc.trim(),
                source: 'MANUAL',
                warningDays: settings.warningDays,
                warningEntries: settings.warningEntries ?? 3,
            });
            if (res.data.success && res.data.data) {
                setShowManualModal(false);
                setManualDoc('');
                displayResult(res.data.data, true);
                fetchGalleryAndLogs(true);
            }
        } catch (err) {
            console.error(err);
            alert('Error consultando documento');
        } finally {
            setIsCheckingManual(false);
        }
    };

    const handleStartBatchSync = async () => {
        if (batchItems.length === 0) return;
        batchCancelRef.current = false;
        setBatchRunning(true);
        let success = 0;
        let failed = 0;
        const total = batchItems.length;
        setBatchProgress({ done: 0, total, success: 0, failed: 0, currentName: '' });

        for (let i = 0; i < batchItems.length; i++) {
            if (batchCancelRef.current) break;
            const item = batchItems[i];
            setBatchProgress({ done: i, total, success, failed, currentName: item.fullName });

            if (!item.profileImageUrl) {
                failed++;
                continue;
            }

            try {
                const extraction = await extractFaceDescriptorFromUrl(item.profileImageUrl);
                if (extraction.descriptor) {
                    await apiClient.put(`/customers/${item.id}/face-descriptor`, {
                        faceDescriptor: serializeDescriptor(extraction.descriptor),
                        biometricConsentGiven: true,
                        privacyPolicyVersion: PRIVACY_POLICY_VERSION,
                    });
                    success++;
                } else {
                    failed++;
                }
            } catch {
                failed++;
            }

            setBatchProgress({ done: i + 1, total, success, failed, currentName: item.fullName });
        }

        setBatchRunning(false);
        await fetchGalleryAndLogs(true);
    };

    const toggleFullscreen = async () => {
        try {
            if (!document.fullscreenElement) {
                await document.documentElement.requestFullscreen();
            } else {
                await document.exitFullscreen();
            }
        } catch (err) {
            console.error('Fullscreen error', err);
        }
    };

    // Visual theme per status
    const getStatusTheme = (status?: AccessCheckResult['accessStatus']) => {
        switch (status) {
            case 'ACTIVE':
                return {
                    bg: 'linear-gradient(145deg, #14532d 0%, #16a34a 100%)',
                    border: '#22c55e',
                    badgeBg: 'rgba(255,255,255,0.2)',
                    title: 'MEMBRESÍA VIGENTE',
                    icon: <CheckCircle2 size={58} color="#fff" />,
                };
            case 'EXPIRING_SOON': {
                let title = 'CERCA DE CADUCAR';
                if (activeResult?.maxEntries != null && activeResult.entriesRemaining === 0) {
                    title = 'ÚLTIMO INGRESO';
                } else if (activeResult?.daysRemaining === 1) {
                    title = 'ÚLTIMO DÍA';
                } else if (
                    activeResult?.maxEntries != null &&
                    activeResult.entriesRemaining != null &&
                    activeResult.entriesRemaining <= (settings.warningEntries ?? 3)
                ) {
                    title = 'POCOS INGRESOS';
                }
                return {
                    bg: 'linear-gradient(145deg, #92400e 0%, #d97706 100%)',
                    border: '#fbbf24',
                    badgeBg: 'rgba(255,255,255,0.22)',
                    title,
                    icon: <AlertTriangle size={58} color="#fff" />,
                };
            }
            case 'EXPIRED':
                return {
                    bg: 'linear-gradient(145deg, #7f1d1d 0%, #dc2626 100%)',
                    border: '#f87171',
                    badgeBg: 'rgba(255,255,255,0.2)',
                    title: activeResult?.daysRemaining === 0 ? 'VENCE HOY — DEBE PAGAR' : 'MEMBRESÍA VENCIDA',
                    icon: <XCircle size={58} color="#fff" />,
                };
            case 'NO_ENTRIES':
                return {
                    bg: 'linear-gradient(145deg, #7f1d1d 0%, #dc2626 100%)',
                    border: '#f87171',
                    badgeBg: 'rgba(255,255,255,0.2)',
                    title: 'CUPOS AGOTADOS',
                    icon: <XCircle size={58} color="#fff" />,
                };
            case 'NO_MEMBERSHIP':
                return {
                    bg: 'linear-gradient(145deg, #7f1d1d 0%, #b91c1c 100%)',
                    border: '#f87171',
                    badgeBg: 'rgba(255,255,255,0.2)',
                    title: 'SIN MEMBRESÍA ACTIVA',
                    icon: <XCircle size={58} color="#fff" />,
                };
            default:
                return {
                    bg: 'linear-gradient(145deg, #1e293b 0%, #334155 100%)',
                    border: '#94a3b8',
                    badgeBg: 'rgba(255,255,255,0.16)',
                    title: 'ROSTRO NO REGISTRADO',
                    icon: <UserX size={58} color="#e2e8f0" />,
                };
        }
    };

    const statusTheme = activeResult ? getStatusTheme(activeResult.accessStatus) : null;

    const getLogDotColor = (status: string) => {
        if (status === 'ACTIVE') return '#22c55e';
        if (status === 'EXPIRING_SOON') return '#f59e0b';
        if (status === 'EXPIRED' || status === 'NO_ENTRIES' || status === 'NO_MEMBERSHIP') return '#ef4444';
        return '#94a3b8';
    };

    const getLogBadgeLabel = (status: string, days?: number | null, entriesRemaining?: number | null, maxEntries?: number | null) => {
        if (status === 'NO_ENTRIES') return '0 cupos';
        if (status === 'EXPIRED') return days === 0 ? 'Paga hoy' : 'Vencida';
        if (status === 'NO_MEMBERSHIP') return 'Sin plan';
        if (maxEntries != null && entriesRemaining != null) {
            return `${entriesRemaining}/${maxEntries} ing.`;
        }
        if (days === 1) return 'Último día';
        if (status === 'EXPIRING_SOON') return 'Por vencer';
        if (status === 'ACTIVE') return 'Vigente';
        return 'Sin plan';
    };

    return (
        <div
            style={{
                minHeight: '100vh',
                height: '100vh',
                display: 'flex',
                flexDirection: 'column',
                background: 'radial-gradient(circle at top left, #1c0505 0%, #09090b 55%, #050507 100%)',
                color: '#fff',
                padding: '16px 20px',
                overflow: 'hidden',
            }}
        >
            {/* Top Toolbar */}
            <header
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    marginBottom: '14px',
                    flexWrap: 'wrap',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <img
                        src={gymLogo}
                        alt="Friends Fitness"
                        style={{
                            width: '44px',
                            height: '44px',
                            borderRadius: '50%',
                            objectFit: 'cover',
                            border: '2px solid var(--primary-color)',
                        }}
                    />
                    <div>
                        <div style={{ fontSize: '1.15rem', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15 }}>
                            Friends Fitness <span style={{ color: '#f87171', fontWeight: 500 }}>• Pantalla Facial</span>
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', gap: '10px', marginTop: '2px' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                <span
                                    style={{
                                        width: '8px',
                                        height: '8px',
                                        borderRadius: '50%',
                                        backgroundColor: modelsReady && !cameraError ? '#22c55e' : '#f59e0b',
                                        display: 'inline-block',
                                    }}
                                />
                                        <span>
                                            {modelError
                                                ? 'Error en modelos'
                                                : !modelsReady
                                                ? 'Cargando IA facial...'
                                                : cameraError
                                                ? 'Sin cámara'
                                                : settings.autoScan
                                                ? 'Escaneo continuo'
                                                : isScanning
                                                ? 'Escaneando rostro...'
                                                : 'En espera (modo botón)'}
                                        </span>
                            </span>
                            <span>•</span>
                            <span>{enrolledCount} rostros cargados</span>
                            <span>•</span>
                            <span>Alerta: ≤ {settings.warningDays} días</span>
                            {isPermanentKiosk && (
                                <>
                                    <span>•</span>
                                    <span style={{ color: '#93c5fd', fontWeight: 600 }}>Kiosco permanente</span>
                                </>
                            )}
                            {usingCachedGallery && (
                                <>
                                    <span>•</span>
                                    <span style={{ color: '#fcd34d' }}>Caché local activa</span>
                                </>
                            )}
                            {lastScanMs != null && (
                                <>
                                    <span>•</span>
                                    <span style={{ color: '#86efac' }}>⚡ {lastScanMs}ms</span>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {pendingCount > 0 && (
                        <button
                            onClick={() => setShowBatchModal(true)}
                            style={{
                                backgroundColor: 'rgba(245, 158, 11, 0.18)',
                                border: '1px solid rgba(245, 158, 11, 0.5)',
                                color: '#fcd34d',
                                padding: '8px 12px',
                                borderRadius: '8px',
                                fontSize: '0.84rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                            }}
                            title="Extraer vectores faciales de clientes que ya tienen foto"
                        >
                            <Sparkles size={15} /> Sincronizar fotos ({pendingCount})
                        </button>
                    )}

                    <button
                        onClick={() => {
                            setEnrollFeedback(null);
                            setSelectedEnrollCustomer(null);
                            setEnrollBiometricConsent(false);
                            setEnrollSearch('');
                            setShowEnrollModal(true);
                        }}
                        style={{
                            backgroundColor: 'var(--primary-color)',
                            border: 'none',
                            color: '#fff',
                            padding: '8px 14px',
                            borderRadius: '8px',
                            fontSize: '0.84rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                        }}
                    >
                        <UserPlus size={15} /> Registrar Rostro
                    </button>

                    <button
                        onClick={() => setShowManualModal(true)}
                        style={{
                            backgroundColor: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.16)',
                            color: '#fff',
                            padding: '8px 12px',
                            borderRadius: '8px',
                            fontSize: '0.84rem',
                            fontWeight: 500,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                        }}
                        title="Consultar vigencia por cédula"
                    >
                        <CreditCard size={15} /> Cédula
                    </button>

                    <button
                        onClick={() => fetchGalleryAndLogs(true)}
                        disabled={isSyncingGallery}
                        style={{
                            backgroundColor: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.16)',
                            color: '#fff',
                            padding: '8px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                        }}
                        title="Actualizar clientes y vigencias"
                    >
                        <RefreshCw size={16} className={isSyncingGallery ? 'spin-icon' : ''} />
                    </button>

                    <button
                        onClick={() => setSettings((s) => ({ ...s, soundEnabled: !s.soundEnabled }))}
                        style={{
                            backgroundColor: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.16)',
                            color: settings.soundEnabled ? '#fff' : '#f87171',
                            padding: '8px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                        }}
                        title={settings.soundEnabled ? 'Silenciar sonidos' : 'Activar sonidos'}
                    >
                        {settings.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
                    </button>

                    <button
                        onClick={() => setShowSettings(true)}
                        style={{
                            backgroundColor: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.16)',
                            color: '#fff',
                            padding: '8px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                        }}
                        title="Configuración del Kiosco"
                    >
                        <Settings size={16} />
                    </button>

                    <button
                        onClick={toggleFullscreen}
                        style={{
                            backgroundColor: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.16)',
                            color: '#fff',
                            padding: '8px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                        }}
                        title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                    >
                        {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                    </button>

                    <button
                        onClick={() => navigate(hasUserSession ? '/dashboard' : '/login')}
                        style={{
                            backgroundColor: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.16)',
                            color: '#e5e7eb',
                            padding: '8px 12px',
                            borderRadius: '8px',
                            fontSize: '0.84rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                        }}
                    >
                        <ArrowLeft size={15} /> <span>{hasUserSession ? 'Panel' : 'Login Panel'}</span>
                    </button>
                </div>
            </header>

            {authError && (
                <div
                    style={{
                        marginBottom: '12px',
                        padding: '10px 14px',
                        borderRadius: '10px',
                        backgroundColor: 'rgba(220, 38, 38, 0.2)',
                        border: '1px solid rgba(248, 113, 113, 0.6)',
                        color: '#fecaca',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        fontSize: '0.88rem',
                    }}
                >
                    <span>⚠️ {authError}</span>
                    <button
                        onClick={() => {
                            localStorage.removeItem('gym_kiosk_key');
                            clearKioskGalleryCache();
                            navigate('/login');
                        }}
                        style={{
                            backgroundColor: '#dc2626',
                            color: '#fff',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        Ir a Login
                    </button>
                </div>
            )}

            {/* Main Split Viewport */}
            <div className="kiosk-grid">
                {/* Left: Live Camera Feed */}
                <div
                    style={{
                        position: 'relative',
                        borderRadius: '18px',
                        overflow: 'hidden',
                        backgroundColor: '#000',
                        border: `3px solid ${
                            statusTheme
                                ? statusTheme.border
                                : isScanning
                                ? '#38bdf8'
                                : 'rgba(255,255,255,0.12)'
                        }`,
                        boxShadow: statusTheme
                            ? `0 0 40px ${statusTheme.border}40`
                            : isScanning
                            ? '0 0 36px rgba(56, 189, 248, 0.45)'
                            : '0 16px 40px rgba(0,0,0,0.6)',
                        transition: 'border-color 0.25s, box-shadow 0.25s',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '340px',
                    }}
                >
                    {cameraError ? (
                        <div style={{ textAlign: 'center', padding: '32px', maxWidth: '420px' }}>
                            <AlertTriangle size={48} color="#f87171" style={{ marginBottom: '12px' }} />
                            <h3 style={{ margin: '0 0 8px 0' }}>Cámara no disponible</h3>
                            <p style={{ color: 'rgba(255,255,255,0.7)', margin: 0, fontSize: '0.95rem' }}>{cameraError}</p>
                        </div>
                    ) : (
                        <>
                            <video
                                ref={videoRef}
                                playsInline
                                muted
                                style={{
                                    width: '100%',
                                    height: '100%',
                                    objectFit: 'cover',
                                    transform: settings.mirrorVideo ? 'scaleX(-1)' : 'none',
                                }}
                            />
                            <canvas
                                ref={overlayCanvasRef}
                                style={{
                                    position: 'absolute',
                                    inset: 0,
                                    width: '100%',
                                    height: '100%',
                                    objectFit: 'cover',
                                    pointerEvents: 'none',
                                }}
                            />

                            {/* Subtle face guide oval when idle */}
                            {!activeResult && modelsReady && (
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
                                            width: '36%',
                                            minWidth: '210px',
                                            maxWidth: '300px',
                                            aspectRatio: '3 / 4',
                                            borderRadius: '50%',
                                            border: isScanning
                                                ? '3px solid #38bdf8'
                                                : '2px dashed rgba(255,255,255,0.35)',
                                            boxShadow: isScanning ? '0 0 24px rgba(56,189,248,0.4)' : 'none',
                                            transition: 'all 0.2s',
                                        }}
                                    />
                                </div>
                            )}

                            {/* Loading overlay */}
                            {!modelsReady && !modelError && (
                                <div
                                    style={{
                                        position: 'absolute',
                                        inset: 0,
                                        backgroundColor: 'rgba(0,0,0,0.65)',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '12px',
                                    }}
                                >
                                    <Loader2 size={42} color="#ef4444" className="spin-icon" />
                                    <span style={{ fontSize: '1.05rem', fontWeight: 600 }}>
                                        Cargando motor de reconocimiento facial...
                                    </span>
                                    <span style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.65)' }}>
                                        (Solo demora unos segundos la primera vez)
                                    </span>
                                </div>
                            )}

                            {/* Bottom Info Overlay on Camera */}
                            <div
                                style={{
                                    position: 'absolute',
                                    left: '16px',
                                    right: '16px',
                                    bottom: '16px',
                                    backgroundColor: 'rgba(0,0,0,0.68)',
                                    backdropFilter: 'blur(10px)',
                                    borderRadius: '12px',
                                    padding: '10px 16px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '12px',
                                    border: '1px solid rgba(255,255,255,0.12)',
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.92rem' }}>
                                    <ScanFace size={20} color={isScanning ? '#38bdf8' : '#f87171'} />
                                    <span>
                                        {isScanning
                                            ? 'Escaneando... Mantén tu rostro quieto mirando a la cámara'
                                            : settings.autoScan
                                            ? 'Coloca tu rostro frente a la cámara para verificar tu membresía'
                                            : 'Centra tu rostro en el óvalo y presiona "Escanear Rostro" (o tecla Espacio)'}
                                    </span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', whiteSpace: 'nowrap' }}>
                                    {!settings.autoScan && modelsReady && (
                                        <button
                                            onClick={isScanning ? stopManualScan : startManualScan}
                                            style={{
                                                backgroundColor: isScanning ? '#334155' : 'var(--primary-color)',
                                                color: '#fff',
                                                border: 'none',
                                                padding: '8px 16px',
                                                borderRadius: '8px',
                                                fontWeight: 700,
                                                fontSize: '0.9rem',
                                                cursor: 'pointer',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '7px',
                                            }}
                                        >
                                            {isScanning ? <Loader2 size={16} className="spin-icon" /> : <ScanFace size={17} />}
                                            <span>{isScanning ? 'Cancelar' : 'Escanear'}</span>
                                        </button>
                                    )}
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '1rem' }}>
                                        <Clock size={16} color="rgba(255,255,255,0.6)" />
                                        {nowClock.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </div>

                {/* Right: High-Contrast Status Panel */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minHeight: 0 }}>
                    {activeResult && statusTheme ? (
                        <div
                            key={resultKey}
                            className="kiosk-result-card"
                            style={{
                                flex: 1,
                                background: statusTheme.bg,
                                borderRadius: '18px',
                                padding: '28px 24px',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                textAlign: 'center',
                                border: `2px solid ${statusTheme.border}`,
                                boxShadow: `0 20px 50px ${statusTheme.border}35`,
                                position: 'relative',
                                overflow: 'hidden',
                            }}
                        >
                            {/* Status Banner */}
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                                {statusTheme.icon}
                                <div
                                    style={{
                                        fontSize: '1.75rem',
                                        fontWeight: 900,
                                        letterSpacing: '0.04em',
                                        textTransform: 'uppercase',
                                        lineHeight: 1.1,
                                    }}
                                >
                                    {statusTheme.title}
                                </div>
                            </div>

                            {/* Client Identity */}
                            {activeResult.accessStatus !== 'NOT_FOUND' ? (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', width: '100%' }}>
                                    <img
                                        src={
                                            activeResult.profileImageUrl ||
                                            `https://ui-avatars.com/api/?name=${encodeURIComponent(activeResult.fullName || 'Cliente')}&background=111&color=fff&size=200`
                                        }
                                        alt={activeResult.fullName}
                                        style={{
                                            width: '132px',
                                            height: '132px',
                                            borderRadius: '50%',
                                            objectFit: 'cover',
                                            border: '4px solid rgba(255,255,255,0.85)',
                                            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
                                        }}
                                    />
                                    <div>
                                        <div style={{ fontSize: '1.85rem', fontWeight: 800, lineHeight: 1.15 }}>
                                            {activeResult.fullName}
                                        </div>
                                        <div style={{ fontSize: '0.95rem', opacity: 0.85, marginTop: '4px' }}>
                                            {activeResult.planName || 'Membresía'}
                                            {activeResult.documentId ? ` • CI: ${activeResult.documentId}` : ''}
                                        </div>
                                    </div>

                                    {/* Big Days / Entries Counter Box */}
                                    <div
                                        style={{
                                            width: '100%',
                                            backgroundColor: statusTheme.badgeBg,
                                            borderRadius: '14px',
                                            padding: '16px 18px',
                                            backdropFilter: 'blur(8px)',
                                        }}
                                    >
                                        {activeResult.maxEntries != null && activeResult.accessStatus !== 'EXPIRED' ? (
                                            <>
                                                <div style={{ fontSize: '1.95rem', fontWeight: 900, lineHeight: 1.12 }}>
                                                    {activeResult.accessStatus === 'NO_ENTRIES'
                                                        ? '0 INGRESOS DISPONIBLES'
                                                        : activeResult.entriesRemaining === 0
                                                        ? 'HOY ES TU ÚLTIMO INGRESO'
                                                        : activeResult.entriesRemaining === 1
                                                        ? 'TE QUEDA 1 INGRESO MÁS'
                                                        : `TE QUEDAN ${activeResult.entriesRemaining} INGRESOS`}
                                                </div>
                                                <div style={{ fontSize: '0.96rem', marginTop: '7px', opacity: 0.94 }}>
                                                    Usados: <strong>{activeResult.entriesUsed ?? 0} de {activeResult.maxEntries}</strong>
                                                    {activeResult.accessStatus !== 'NO_ENTRIES' ? ' (incluyendo hoy)' : ''}
                                                    {activeResult.endDate && (
                                                        <>
                                                            {' • '}
                                                            {activeResult.daysRemaining === 0
                                                                ? 'Vence hoy — debes renovar'
                                                                : activeResult.daysRemaining === 1
                                                                ? `Hoy es tu último día (pago: ${formatDateSpanish(activeResult.endDate)})`
                                                                : `Fecha de pago: ${formatDateSpanish(activeResult.endDate)}`}
                                                        </>
                                                    )}
                                                </div>
                                                {activeResult.alreadyEnteredToday && (
                                                    <div style={{ fontSize: '0.82rem', marginTop: '6px', opacity: 0.9, fontWeight: 600 }}>
                                                        ✓ Ingreso de hoy ya registrado (no descuenta otro cupo)
                                                    </div>
                                                )}
                                            </>
                                        ) : activeResult.daysRemaining != null ? (
                                            <>
                                                {activeResult.daysRemaining > 1 ? (
                                                    <>
                                                        <div style={{ fontSize: '0.82rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.85, marginBottom: '4px' }}>
                                                            Próxima fecha de pago
                                                        </div>
                                                        <div style={{ fontSize: '1.85rem', fontWeight: 900, lineHeight: 1.15 }}>
                                                            {formatDateSpanish(activeResult.endDate)}
                                                        </div>
                                                        <div style={{ fontSize: '0.96rem', marginTop: '7px', opacity: 0.94 }}>
                                                            {activeResult.accessStatus === 'EXPIRING_SOON'
                                                                ? 'Tu membresía está próxima a vencer — recuerda renovar a tiempo'
                                                                : '¡Bienvenido! Disfruta tu entrenamiento'}
                                                        </div>
                                                    </>
                                                ) : activeResult.daysRemaining === 1 ? (
                                                    <>
                                                        <div style={{ fontSize: '2.05rem', fontWeight: 900, lineHeight: 1.12 }}>
                                                            HOY ES TU ÚLTIMO DÍA
                                                        </div>
                                                        <div style={{ fontSize: '0.98rem', marginTop: '7px', opacity: 0.94 }}>
                                                            Puedes entrenar hoy — tu próxima fecha de pago es el <strong>{formatDateSpanish(activeResult.endDate)}</strong>
                                                        </div>
                                                    </>
                                                ) : activeResult.daysRemaining === 0 ? (
                                                    <>
                                                        <div style={{ fontSize: '2.05rem', fontWeight: 900, lineHeight: 1.12 }}>
                                                            HOY DEBES RENOVAR
                                                        </div>
                                                        <div style={{ fontSize: '0.98rem', marginTop: '7px', opacity: 0.94 }}>
                                                            Tu mensualidad venció hoy (<strong>{formatDateSpanish(activeResult.endDate)}</strong>) — Renueva en recepción para entrenar
                                                        </div>
                                                    </>
                                                ) : (
                                                    <>
                                                        <div style={{ fontSize: '2.05rem', fontWeight: 900, lineHeight: 1.12 }}>
                                                            MEMBRESÍA VENCIDA
                                                        </div>
                                                        <div style={{ fontSize: '0.98rem', marginTop: '7px', opacity: 0.94 }}>
                                                            Tu fecha de pago fue el <strong>{formatDateSpanish(activeResult.endDate)}</strong>
                                                        </div>
                                                    </>
                                                )}
                                            </>
                                        ) : (
                                            <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{activeResult.message}</div>
                                        )}
                                    </div>

                                    {activeResult.accessStatus !== 'ACTIVE' && (
                                        <div style={{ fontSize: '0.95rem', fontWeight: 600, opacity: 0.95 }}>
                                            Por favor acércate a recepción para renovar tu membresía
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div style={{ padding: '12px 0' }}>
                                    <p style={{ fontSize: '1.2rem', margin: '0 0 18px 0', color: '#e2e8f0' }}>
                                        {activeResult.message}
                                    </p>
                                    <button
                                        onClick={() => {
                                            setActiveResult(null);
                                            setEnrollFeedback(null);
                                            setSelectedEnrollCustomer(null);
                                            setEnrollBiometricConsent(false);
                                            setShowEnrollModal(true);
                                        }}
                                        style={{
                                            backgroundColor: '#fff',
                                            color: '#0f172a',
                                            border: 'none',
                                            padding: '10px 18px',
                                            borderRadius: '10px',
                                            fontWeight: 700,
                                            cursor: 'pointer',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <UserPlus size={18} /> Registrar este rostro ahora
                                    </button>
                                </div>
                            )}

                            {/* Countdown Progress Bar + Quick Next Scan button */}
                            <div style={{ width: '100%', marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                {!settings.autoScan && (
                                    <button
                                        onClick={startManualScan}
                                        style={{
                                            width: '100%',
                                            backgroundColor: 'rgba(255,255,255,0.2)',
                                            color: '#fff',
                                            border: '1px solid rgba(255,255,255,0.45)',
                                            padding: '10px 16px',
                                            borderRadius: '10px',
                                            fontWeight: 700,
                                            fontSize: '0.95rem',
                                            cursor: 'pointer',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <ScanFace size={18} /> Escanear siguiente persona
                                    </button>
                                )}
                                <div
                                    style={{
                                        height: '5px',
                                        width: '100%',
                                        backgroundColor: 'rgba(255,255,255,0.22)',
                                        borderRadius: '999px',
                                        overflow: 'hidden',
                                    }}
                                >
                                    <div
                                        style={{
                                            height: '100%',
                                            backgroundColor: '#fff',
                                            animation: `kioskCountdown ${settings.displaySeconds}s linear forwards`,
                                        }}
                                    />
                                </div>
                            </div>
                        </div>
                    ) : (
                        <>
                            {/* Idle Welcome Card */}
                            <div
                                style={{
                                    backgroundColor: 'rgba(255,255,255,0.04)',
                                    border: '1px solid rgba(255,255,255,0.1)',
                                    borderRadius: '18px',
                                    padding: '28px 24px',
                                    textAlign: 'center',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flex: 1,
                                }}
                            >
                                <div
                                    style={{
                                        width: '84px',
                                        height: '84px',
                                        borderRadius: '50%',
                                        background: isScanning ? 'rgba(56, 189, 248, 0.2)' : 'rgba(214, 32, 32, 0.16)',
                                        border: `2px solid ${isScanning ? '#38bdf8' : 'rgba(214, 32, 32, 0.45)'}`,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        marginBottom: '14px',
                                    }}
                                >
                                    {isScanning ? (
                                        <Loader2 size={42} color="#38bdf8" className="spin-icon" />
                                    ) : (
                                        <ScanFace size={42} color="#f87171" />
                                    )}
                                </div>
                                <h2 style={{ margin: '0 0 8px 0', fontSize: '1.55rem', fontWeight: 800 }}>
                                    {isScanning ? 'Escaneando rostro...' : 'Listo para verificar'}
                                </h2>
                                <p style={{ margin: '0 0 18px 0', color: 'rgba(255,255,255,0.65)', fontSize: '0.95rem', maxWidth: '330px' }}>
                                    {isScanning
                                        ? 'Mantén el rostro centrado y mirando a la cámara.'
                                        : settings.autoScan
                                        ? 'Pide al cliente que mire a la cámara durante 1 segundo para ver el estado de su membresía.'
                                        : 'Pide al cliente que mire a la cámara y presiona el botón para verificar su vigencia.'}
                                </p>

                                {!settings.autoScan && (
                                    <button
                                        onClick={isScanning ? stopManualScan : startManualScan}
                                        disabled={!modelsReady || !!cameraError}
                                        style={{
                                            width: '100%',
                                            maxWidth: '300px',
                                            padding: '15px 22px',
                                            borderRadius: '12px',
                                            border: 'none',
                                            background: isScanning
                                                ? '#334155'
                                                : 'linear-gradient(135deg, var(--primary-color), var(--primary-hover))',
                                            color: '#fff',
                                            fontSize: '1.1rem',
                                            fontWeight: 800,
                                            cursor: !modelsReady || !!cameraError ? 'not-allowed' : 'pointer',
                                            opacity: !modelsReady || !!cameraError ? 0.6 : 1,
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: '10px',
                                            boxShadow: isScanning ? 'none' : '0 8px 24px rgba(214, 32, 32, 0.45)',
                                            marginBottom: '16px',
                                        }}
                                    >
                                        {isScanning ? <X size={20} /> : <ScanFace size={22} />}
                                        <span>{isScanning ? 'Cancelar Escaneo' : 'Escanear Rostro'}</span>
                                    </button>
                                )}

                                {scanNotice && !isScanning && (
                                    <div
                                        style={{
                                            marginBottom: '14px',
                                            padding: '9px 12px',
                                            borderRadius: '8px',
                                            backgroundColor: 'rgba(245, 158, 11, 0.16)',
                                            border: '1px solid rgba(245, 158, 11, 0.45)',
                                            color: '#fde68a',
                                            fontSize: '0.84rem',
                                            maxWidth: '320px',
                                        }}
                                    >
                                        {scanNotice}
                                    </div>
                                )}

                                {/* Legend */}
                                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                                    <span style={{ padding: '5px 10px', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 600, backgroundColor: 'rgba(34,197,94,0.18)', color: '#86efac', border: '1px solid rgba(34,197,94,0.35)' }}>
                                        ● Vigente
                                    </span>
                                    <span style={{ padding: '5px 10px', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 600, backgroundColor: 'rgba(245,158,11,0.18)', color: '#fcd34d', border: '1px solid rgba(245,158,11,0.35)' }}>
                                        ● Por vencer
                                    </span>
                                    <span style={{ padding: '5px 10px', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 600, backgroundColor: 'rgba(239,68,68,0.18)', color: '#fca5a5', border: '1px solid rgba(239,68,68,0.35)' }}>
                                        ● Vencida
                                    </span>
                                </div>

                                {enrolledCount === 0 && modelsReady && (
                                    <div
                                        style={{
                                            marginTop: '20px',
                                            padding: '12px 14px',
                                            borderRadius: '10px',
                                            backgroundColor: 'rgba(245,158,11,0.14)',
                                            border: '1px solid rgba(245,158,11,0.4)',
                                            color: '#fde68a',
                                            fontSize: '0.85rem',
                                        }}
                                    >
                                        Aún no hay rostros registrados. Usa <strong>"Sincronizar fotos"</strong> (si tus clientes ya tienen foto) o <strong>"Registrar Rostro"</strong>.
                                    </div>
                                )}
                            </div>

                            {/* Recent Check-ins Strip */}
                            <div
                                style={{
                                    backgroundColor: 'rgba(255,255,255,0.04)',
                                    border: '1px solid rgba(255,255,255,0.1)',
                                    borderRadius: '16px',
                                    padding: '14px 16px',
                                    maxHeight: '240px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                }}
                            >
                                <div className="flex-between" style={{ marginBottom: '10px' }}>
                                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                        Últimas verificaciones
                                    </span>
                                    <span style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.45)' }}>
                                        {recentLogs.length} recientes
                                    </span>
                                </div>

                                <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                    {recentLogs.length === 0 ? (
                                        <span style={{ fontSize: '0.84rem', color: 'rgba(255,255,255,0.4)', textAlign: 'center', padding: '14px 0' }}>
                                            Sin registros todavía
                                        </span>
                                    ) : (
                                        recentLogs.slice(0, 6).map((log) => (
                                            <div
                                                key={log.id}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    gap: '10px',
                                                    padding: '7px 10px',
                                                    borderRadius: '10px',
                                                    backgroundColor: 'rgba(255,255,255,0.04)',
                                                }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                                                    <span
                                                        style={{
                                                            width: '9px',
                                                            height: '9px',
                                                            borderRadius: '50%',
                                                            backgroundColor: getLogDotColor(log.accessStatus),
                                                            flexShrink: 0,
                                                        }}
                                                    />
                                                    <span style={{ fontSize: '0.88rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                        {log.customerName}
                                                    </span>
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                                                    <span
                                                        style={{
                                                            fontSize: '0.74rem',
                                                            fontWeight: 700,
                                                            padding: '2px 7px',
                                                            borderRadius: '6px',
                                                            backgroundColor: `${getLogDotColor(log.accessStatus)}26`,
                                                            color: getLogDotColor(log.accessStatus),
                                                        }}
                                                    >
                                                        {getLogBadgeLabel(log.accessStatus, log.daysRemaining, log.entriesRemaining, log.maxEntries)}
                                                    </span>
                                                    <span style={{ fontSize: '0.76rem', color: 'rgba(255,255,255,0.5)' }}>
                                                        {formatTimeShort(log.checkedAt)}
                                                    </span>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* MODAL 1: Settings */}
            {showSettings && (
                <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.75)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
                    <div className="card" style={{ width: '100%', maxWidth: '460px', color: '#111', margin: 0, borderRadius: '14px', padding: '22px' }}>
                        <div className="flex-between" style={{ marginBottom: '16px' }}>
                            <h3 style={{ margin: 0 }}>Ajustes de Pantalla Facial</h3>
                            <button className="btn-outline" style={{ border: 'none', padding: '4px' }} onClick={() => setShowSettings(false)}>
                                <X size={20} />
                            </button>
                        </div>

                        <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, marginBottom: '4px' }}>Cámara Web</label>
                        <select
                            className="form-input"
                            value={settings.cameraId}
                            onChange={(e) => setSettings((s) => ({ ...s, cameraId: e.target.value }))}
                        >
                            <option value="">Cámara predeterminada</option>
                            {devices.map((d, i) => (
                                <option key={d.deviceId} value={d.deviceId}>
                                    {d.label || `Cámara ${i + 1}`}
                                </option>
                            ))}
                        </select>

                        <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, marginBottom: '4px' }}>
                            Avisar "Cerca de caducar" cuando falten (días): <strong>{settings.warningDays} días</strong>
                        </label>
                        <input
                            type="range"
                            min={1}
                            max={15}
                            value={settings.warningDays}
                            onChange={(e) => setSettings((s) => ({ ...s, warningDays: Number(e.target.value) }))}
                            style={{ width: '100%', marginBottom: '16px' }}
                        />

                        <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, marginBottom: '4px' }}>
                            Avisar "Pocos ingresos" en planes por cupo cuando queden: <strong>{settings.warningEntries} ingresos</strong>
                        </label>
                        <input
                            type="range"
                            min={1}
                            max={10}
                            value={settings.warningEntries}
                            onChange={(e) => setSettings((s) => ({ ...s, warningEntries: Number(e.target.value) }))}
                            style={{ width: '100%', marginBottom: '16px' }}
                        />

                        <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, marginBottom: '4px' }}>
                            Tiempo en pantalla del resultado: <strong>{settings.displaySeconds} segundos</strong>
                        </label>
                        <input
                            type="range"
                            min={3}
                            max={10}
                            value={settings.displaySeconds}
                            onChange={(e) => setSettings((s) => ({ ...s, displaySeconds: Number(e.target.value) }))}
                            style={{ width: '100%', marginBottom: '16px' }}
                        />

                        <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, marginBottom: '4px' }}>
                            Nivel de exigencia del reconocimiento facial
                        </label>
                        <select
                            className="form-input"
                            value={settings.matchThreshold}
                            onChange={(e) => setSettings((s) => ({ ...s, matchThreshold: Number(e.target.value) }))}
                        >
                            <option value={0.38}>Muy estricta (máxima seguridad, exige buena luz frontal)</option>
                            <option value={0.42}>Estricta (Recomendado — casi cero confusiones)</option>
                            <option value={0.46}>Equilibrada (un poco más flexible con lentes o luz baja)</option>
                        </select>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.9rem' }}>
                                <input
                                    type="checkbox"
                                    checked={settings.autoScan}
                                    onChange={(e) => {
                                        const checked = e.target.checked;
                                        setSettings((s) => ({ ...s, autoScan: checked }));
                                        if (checked) stopManualScan();
                                    }}
                                />
                                Escaneo automático continuo (sin presionar botón)
                            </label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.9rem' }}>
                                <input
                                    type="checkbox"
                                    checked={settings.mirrorVideo}
                                    onChange={(e) => setSettings((s) => ({ ...s, mirrorVideo: e.target.checked }))}
                                />
                                Modo espejo (más natural para el cliente frente al monitor)
                            </label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.9rem' }}>
                                <input
                                    type="checkbox"
                                    checked={settings.highPrecisionMode}
                                    onChange={(e) => setSettings((s) => ({ ...s, highPrecisionMode: e.target.checked }))}
                                />
                                Detector SSD de alta precisión (útil si hay contraluz fuerte)
                            </label>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button className="btn-primary" onClick={() => setShowSettings(false)}>
                                Guardar y Cerrar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL 2: Quick Enroll existing client */}
            {showEnrollModal && (
                <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.75)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
                    <div className="card" style={{ width: '100%', maxWidth: '500px', color: '#111', margin: 0, borderRadius: '14px', padding: '22px', maxHeight: '90vh', overflowY: 'auto' }}>
                        <div className="flex-between" style={{ marginBottom: '12px' }}>
                            <h3 style={{ margin: 0 }}>Registrar Rostro Rápido</h3>
                            <button className="btn-outline" style={{ border: 'none', padding: '4px' }} onClick={() => setShowEnrollModal(false)}>
                                <X size={20} />
                            </button>
                        </div>
                        <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginTop: 0 }}>
                            Busca al cliente, pídele que mire a la cámara de fondo y presiona <strong>Capturar Rostro</strong>.
                        </p>

                        <div style={{ position: 'relative', marginBottom: '12px' }}>
                            <Search size={16} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-muted)' }} />
                            <input
                                className="form-input"
                                style={{ paddingLeft: '36px', marginBottom: 0 }}
                                placeholder="Buscar cliente por nombre o cédula..."
                                value={enrollSearch}
                                onChange={(e) => setEnrollSearch(e.target.value)}
                                autoFocus
                            />
                        </div>

                        <div style={{ maxHeight: '210px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '8px', marginBottom: '14px' }}>
                            {enrollResults.length === 0 ? (
                                <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                                    No se encontraron clientes
                                </div>
                            ) : (
                                enrollResults.map((c) => {
                                    const selected = selectedEnrollCustomer?.id === c.id;
                                    return (
                                        <div
                                            key={c.id}
                                            onClick={() => {
                                                setSelectedEnrollCustomer(c);
                                                setEnrollBiometricConsent(Boolean(c.biometricConsentGiven || c.consentGiven));
                                                setEnrollFeedback(null);
                                            }}
                                            style={{
                                                padding: '10px 12px',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                cursor: 'pointer',
                                                backgroundColor: selected ? '#fef2f2' : '#fff',
                                                borderBottom: '1px solid var(--border-color)',
                                            }}
                                        >
                                            <div>
                                                <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{c.fullName}</div>
                                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                    CI: {c.documentId || '—'} {c.pinZkteco ? `• PIN #${c.pinZkteco}` : ''}
                                                </div>
                                            </div>
                                            <span className={`badge ${c.hasFaceDescriptor ? 'success' : 'dark'}`} style={{ fontSize: '0.72rem' }}>
                                                {c.hasFaceDescriptor ? 'Rostro OK' : 'Sin rostro'}
                                            </span>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {selectedEnrollCustomer && (
                            <div style={{ padding: '12px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '14px' }}>
                                <div style={{ fontWeight: 700, marginBottom: '6px' }}>
                                    Seleccionado: {selectedEnrollCustomer.fullName}
                                </div>
                                {isMinorBirthDate(selectedEnrollCustomer.birthDate) && !selectedEnrollCustomer.legalRepresentativeConsent ? (
                                    <div style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#fffbeb', border: '1px solid #f59e0b', color: '#92400e', fontSize: '0.82rem', marginBottom: '8px' }}>
                                        <strong>Bloqueado (Art. 21 LOPDP):</strong> Cliente menor de edad sin autorización del representante legal registrada. Edita su ficha en <em>Todos los Clientes</em> para registrar al representante primero.
                                    </div>
                                ) : (
                                    <>
                                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.84rem', cursor: 'pointer', marginBottom: '8px' }}>
                                            <input
                                                type="checkbox"
                                                checked={enrollBiometricConsent}
                                                onChange={(e) => setEnrollBiometricConsent(e.target.checked)}
                                                style={{ marginTop: '2px' }}
                                            />
                                            <span>
                                                El cliente acepta la Política de Privacidad y el uso de su fotografía / reconocimiento facial para control de acceso (LOPDP). *
                                            </span>
                                        </label>
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', cursor: 'pointer' }}>
                                            <input
                                                type="checkbox"
                                                checked={enrollUpdatePhoto}
                                                onChange={(e) => setEnrollUpdatePhoto(e.target.checked)}
                                            />
                                            Guardar también esta captura como su foto de perfil
                                        </label>
                                    </>
                                )}
                            </div>
                        )}

                        {enrollFeedback && (
                            <div
                                style={{
                                    padding: '10px 12px',
                                    borderRadius: '8px',
                                    marginBottom: '14px',
                                    fontSize: '0.88rem',
                                    fontWeight: 500,
                                    backgroundColor: enrollFeedback.type === 'ok' ? '#dcfce7' : '#fef2f2',
                                    color: enrollFeedback.type === 'ok' ? '#166534' : '#991b1b',
                                }}
                            >
                                {enrollFeedback.text}
                            </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                            <button className="btn-outline" onClick={() => setShowEnrollModal(false)}>
                                Cerrar
                            </button>
                            <button
                                className="btn-primary"
                                disabled={
                                    !selectedEnrollCustomer ||
                                    isEnrolling ||
                                    !enrollBiometricConsent ||
                                    (isMinorBirthDate(selectedEnrollCustomer.birthDate) && !selectedEnrollCustomer.legalRepresentativeConsent)
                                }
                                onClick={handleQuickEnrollCapture}
                                style={{ gap: '6px' }}
                            >
                                {isEnrolling ? <Loader2 size={16} className="spin-icon" /> : <Camera size={16} />}
                                <span>{isEnrolling ? 'Capturando...' : 'Capturar Rostro de Cámara'}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL 3: Manual Document Fallback */}
            {showManualModal && (
                <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.75)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
                    <form
                        onSubmit={handleManualDocumentCheck}
                        className="card"
                        style={{ width: '100%', maxWidth: '400px', color: '#111', margin: 0, borderRadius: '14px', padding: '22px' }}
                    >
                        <div className="flex-between" style={{ marginBottom: '12px' }}>
                            <h3 style={{ margin: 0 }}>Consulta por Cédula</h3>
                            <button type="button" className="btn-outline" style={{ border: 'none', padding: '4px' }} onClick={() => setShowManualModal(false)}>
                                <X size={20} />
                            </button>
                        </div>
                        <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginTop: 0 }}>
                            Úsalo si el cliente aún no tiene su rostro registrado.
                        </p>
                        <input
                            className="form-input"
                            placeholder="Número de cédula..."
                            value={manualDoc}
                            onChange={(e) => setManualDoc(e.target.value)}
                            autoFocus
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                            <button type="button" className="btn-outline" onClick={() => setShowManualModal(false)}>
                                Cancelar
                            </button>
                            <button type="submit" className="btn-primary" disabled={isCheckingManual || !manualDoc.trim()}>
                                {isCheckingManual ? 'Consultando...' : 'Verificar Vigencia'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* MODAL 4: Batch Sync Existing Photos */}
            {showBatchModal && (
                <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.75)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
                    <div className="card" style={{ width: '100%', maxWidth: '480px', color: '#111', margin: 0, borderRadius: '14px', padding: '22px' }}>
                        <div className="flex-between" style={{ marginBottom: '12px' }}>
                            <h3 style={{ margin: 0 }}>Sincronizar Fotos Existentes</h3>
                            {!batchRunning && (
                                <button className="btn-outline" style={{ border: 'none', padding: '4px' }} onClick={() => setShowBatchModal(false)}>
                                    <X size={20} />
                                </button>
                            )}
                        </div>

                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginTop: 0 }}>
                            Detectamos <strong>{batchItems.length}</strong> clientes que ya tienen foto de perfil pero aún no tienen firma facial.
                            Esto analizará automáticamente sus fotos para habilitar el reconocimiento facial sin volver a fotografiarlos.
                        </p>

                        {(batchRunning || batchProgress.total > 0) && (
                            <div style={{ marginBottom: '16px', padding: '12px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                                <div className="flex-between" style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px' }}>
                                    <span>
                                        {batchRunning ? `Analizando: ${batchProgress.currentName}` : 'Proceso finalizado'}
                                    </span>
                                    <span>
                                        {batchProgress.done} / {batchProgress.total}
                                    </span>
                                </div>
                                <div style={{ height: '8px', backgroundColor: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', marginBottom: '8px' }}>
                                    <div
                                        style={{
                                            height: '100%',
                                            width: `${batchProgress.total > 0 ? (batchProgress.done / batchProgress.total) * 100 : 0}%`,
                                            backgroundColor: '#16a34a',
                                            transition: 'width 0.2s',
                                        }}
                                    />
                                </div>
                                <div style={{ display: 'flex', gap: '16px', fontSize: '0.82rem' }}>
                                    <span style={{ color: '#166534', fontWeight: 600 }}>✓ Listos: {batchProgress.success}</span>
                                    <span style={{ color: '#92400e', fontWeight: 600 }}>⚠ Sin rostro claro: {batchProgress.failed}</span>
                                </div>
                            </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                            {batchRunning ? (
                                <button
                                    className="btn-outline"
                                    style={{ borderColor: 'red', color: 'red' }}
                                    onClick={() => {
                                        batchCancelRef.current = true;
                                    }}
                                >
                                    Detener
                                </button>
                            ) : (
                                <>
                                    <button className="btn-outline" onClick={() => setShowBatchModal(false)}>
                                        Cerrar
                                    </button>
                                    {batchItems.length > 0 && (
                                        <button className="btn-primary" onClick={handleStartBatchSync} disabled={!modelsReady}>
                                            <Sparkles size={16} style={{ marginRight: '6px' }} /> Iniciar Sincronización
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
