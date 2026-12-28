type FaceApiModule = typeof import('@vladmandic/face-api');

const MODEL_URL = '/models';

let faceapiModule: FaceApiModule | null = null;
let liveModelsLoaded = false;
let fullModelsLoaded = false;
let liveLoadingPromise: Promise<void> | null = null;
let fullLoadingPromise: Promise<void> | null = null;
let backendInitialized = false;

// Reusable offscreen canvas to avoid recreating/uploading huge HD frames to WebGL
let sharedDetectionCanvas: HTMLCanvasElement | null = null;

async function getFaceApi(): Promise<FaceApiModule> {
    if (!faceapiModule) {
        faceapiModule = await import('@vladmandic/face-api');
    }
    return faceapiModule;
}

async function ensureTfBackend(faceapi: FaceApiModule) {
    if (backendInitialized) return;
    const tf = (faceapi as any).tf;
    if (tf) {
        try {
            await tf.setBackend('webgl');
            await tf.ready();
        } catch {
            await tf.setBackend('cpu');
            await tf.ready();
        }
    }
    backendInitialized = true;
}

export interface FaceDetectionResult {
    descriptor: Float32Array;
    box: { x: number; y: number; width: number; height: number };
    score: number;
    elapsedMs: number;
}

export interface FaceExtractionResult {
    descriptor: number[] | null;
    score: number;
    error?: string;
}

export interface EnrolledGalleryEntry {
    id: number;
    fullName: string;
    documentId?: string;
    pinZkteco?: number;
    profileImageUrl?: string;
    descriptor: Float32Array;
    currentPlanName?: string;
    currentStartDate?: string;
    currentEndDate?: string;
    maxEntries?: number | null;
    entriesUsed?: number | null;
    entriesRemaining?: number | null;
    membershipStatus?: string;
}

/**
 * Loads face recognition models.
 * - 'live': fast startup (~6.7MB) for real-time webcam scanning + WebGL shader warmup
 * - 'full': also loads SSD MobileNet + full 68-landmark net for maximum photo enrollment accuracy
 */
export async function loadFaceModels(mode: 'live' | 'full' = 'live'): Promise<void> {
    if (mode === 'live' && liveModelsLoaded) return;
    if (mode === 'full' && fullModelsLoaded) return;

    if (!liveModelsLoaded) {
        if (!liveLoadingPromise) {
            liveLoadingPromise = (async () => {
                try {
                    const faceapi = await getFaceApi();
                    await ensureTfBackend(faceapi);

                    await Promise.all([
                        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
                        faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL),
                        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
                        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
                    ]);

                    // Pre-compile WebGL shaders once so the first real person is instant
                    try {
                        const dummy = document.createElement('canvas');
                        dummy.width = 160;
                        dummy.height = 160;
                        await faceapi
                            .detectSingleFace(dummy, new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.9 }))
                            .withFaceLandmarks(false)
                            .withFaceDescriptor();
                    } catch {
                        // ignore warmup errors
                    }

                    liveModelsLoaded = true;
                } catch (err) {
                    liveLoadingPromise = null;
                    throw err;
                }
            })();
        }
        await liveLoadingPromise;
    }

    if (mode === 'full' && !fullModelsLoaded) {
        if (!fullLoadingPromise) {
            fullLoadingPromise = (async () => {
                try {
                    const faceapi = await getFaceApi();
                    await ensureTfBackend(faceapi);

                    await Promise.all([
                        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
                        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
                    ]);

                    fullModelsLoaded = true;
                } catch (err) {
                    fullLoadingPromise = null;
                    throw err;
                }
            })();
        }
        await fullLoadingPromise;
    }
}

export function areFaceModelsLoaded(): boolean {
    return liveModelsLoaded;
}

export function serializeDescriptor(descriptor: Float32Array | number[]): string {
    const rounded = Array.from(descriptor).map((n) => Number(n.toFixed(6)));
    return JSON.stringify(rounded);
}

export function parseDescriptor(raw?: string | null): Float32Array | null {
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === 128) {
            return new Float32Array(parsed);
        }
        return null;
    } catch {
        return null;
    }
}

export function euclideanDistance(a: Float32Array, b: Float32Array): number {
    if (a.length !== b.length) return Number.POSITIVE_INFINITY;
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
        const diff = a[i] - b[i];
        sum += diff * diff;
    }
    return Math.sqrt(sum);
}

export function findBestFaceMatch(
    probe: Float32Array,
    gallery: EnrolledGalleryEntry[],
    threshold = 0.42,
    minMargin = 0.035
): { entry: EnrolledGalleryEntry; distance: number; margin: number } | null {
    let bestEntry: EnrolledGalleryEntry | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    let secondBestDistance = Number.POSITIVE_INFINITY;

    for (let i = 0; i < gallery.length; i++) {
        const dist = euclideanDistance(probe, gallery[i].descriptor);
        if (dist < bestDistance) {
            secondBestDistance = bestDistance;
            bestDistance = dist;
            bestEntry = gallery[i];
        } else if (dist < secondBestDistance) {
            secondBestDistance = dist;
        }
    }

    if (!bestEntry || bestDistance >= threshold) {
        return null;
    }

    const margin = secondBestDistance - bestDistance;
    // If multiple people are enrolled and the top 2 candidates are too close, reject ambiguous match
    if (gallery.length > 1 && margin < minMargin) {
        return null;
    }

    return { entry: bestEntry, distance: bestDistance, margin };
}

function getScaledVideoCanvas(video: HTMLVideoElement, maxWidth = 480): { canvas: HTMLCanvasElement; scaleX: number; scaleY: number } {
    if (!sharedDetectionCanvas) {
        sharedDetectionCanvas = document.createElement('canvas');
    }
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const targetW = vw > maxWidth ? maxWidth : vw;
    const targetH = vw > maxWidth ? Math.round((vh * maxWidth) / vw) : vh;

    if (sharedDetectionCanvas.width !== targetW || sharedDetectionCanvas.height !== targetH) {
        sharedDetectionCanvas.width = targetW;
        sharedDetectionCanvas.height = targetH;
    }

    const ctx = sharedDetectionCanvas.getContext('2d', { willReadFrequently: false });
    if (ctx) {
        ctx.drawImage(video, 0, 0, targetW, targetH);
    }

    return {
        canvas: sharedDetectionCanvas,
        scaleX: vw / targetW,
        scaleY: vh / targetH,
    };
}

/**
 * Ultra-fast face presence check (~15ms) used for live framing preview without running ResNet recognition.
 */
export async function detectFaceBoxOnly(video: HTMLVideoElement): Promise<{ score: number } | null> {
    if (!liveModelsLoaded) await loadFaceModels('live');
    const faceapi = await getFaceApi();
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return null;
    }

    const { canvas } = getScaledVideoCanvas(video, 320);
    const detection = await faceapi.detectSingleFace(
        canvas,
        new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 })
    );

    return detection ? { score: detection.score } : null;
}

/**
 * Real-time / on-demand video face recognition.
 * Uses full 68-point facial landmark alignment for higher accuracy and fewer false positives.
 */
export async function detectFaceFromVideo(
    video: HTMLVideoElement,
    highPrecision = false
): Promise<FaceDetectionResult | null> {
    if (highPrecision && !fullModelsLoaded) {
        await loadFaceModels('full');
    } else if (!liveModelsLoaded) {
        await loadFaceModels('live');
    }

    const faceapi = await getFaceApi();
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return null;
    }

    const start = performance.now();
    const { canvas, scaleX, scaleY } = getScaledVideoCanvas(video, highPrecision ? 640 : 480);

    const options = highPrecision
        ? new faceapi.SsdMobilenetv1Options({ minConfidence: 0.6 })
        : new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.58 });

    const detection = await faceapi
        .detectSingleFace(canvas, options)
        .withFaceLandmarks(false)
        .withFaceDescriptor();

    const elapsedMs = Math.round(performance.now() - start);
    if (!detection) return null;

    const { x, y, width, height } = detection.detection.box;
    return {
        descriptor: detection.descriptor,
        box: {
            x: x * scaleX,
            y: y * scaleY,
            width: width * scaleX,
            height: height * scaleY,
        },
        score: detection.detection.score,
        elapsedMs,
    };
}

export async function extractFaceDescriptorFromImageElement(
    img: HTMLImageElement | HTMLCanvasElement
): Promise<FaceExtractionResult> {
    try {
        if (!fullModelsLoaded) await loadFaceModels('full');
        const faceapi = await getFaceApi();

        // Try SSD MobileNet first (most accurate for enrollment photos), then fallback to TinyFaceDetector
        let detection = await faceapi
            .detectSingleFace(img, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.42 }))
            .withFaceLandmarks(false)
            .withFaceDescriptor();

        if (!detection) {
            detection = await faceapi
                .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.35 }))
                .withFaceLandmarks(false)
                .withFaceDescriptor();
        }

        if (!detection) {
            return {
                descriptor: null,
                score: 0,
                error: 'No se detectó un rostro claro en la imagen',
            };
        }

        return {
            descriptor: Array.from(detection.descriptor).map((n) => Number(n.toFixed(6))),
            score: detection.detection.score,
        };
    } catch (err: any) {
        return {
            descriptor: null,
            score: 0,
            error: err?.message || 'Error procesando la imagen facial',
        };
    }
}

export async function extractFaceDescriptorFromFile(file: File): Promise<FaceExtractionResult> {
    const objectUrl = URL.createObjectURL(file);
    try {
        const img = await loadImage(objectUrl, false);
        return await extractFaceDescriptorFromImageElement(img);
    } catch (err: any) {
        return {
            descriptor: null,
            score: 0,
            error: err?.message || 'No se pudo cargar la imagen',
        };
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}

export async function extractFaceDescriptorFromUrl(url: string): Promise<FaceExtractionResult> {
    try {
        const img = await loadImage(url, true);
        return await extractFaceDescriptorFromImageElement(img);
    } catch (err: any) {
        return {
            descriptor: null,
            score: 0,
            error: err?.message || 'No se pudo descargar la imagen para análisis facial',
        };
    }
}

function loadImage(src: string, anonymousCors: boolean): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        if (anonymousCors) {
            img.crossOrigin = 'anonymous';
        }
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Error cargando imagen'));
        img.src = src;
    });
}

// Synthesized Web Audio feedback tones (no external audio assets needed)
let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
    try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return null;
        if (!sharedAudioCtx) {
            sharedAudioCtx = new AudioCtx();
        }
        if (sharedAudioCtx.state === 'suspended') {
            sharedAudioCtx.resume();
        }
        return sharedAudioCtx;
    } catch {
        return null;
    }
}

export function playAccessSound(status: 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'NO_ENTRIES' | 'NO_MEMBERSHIP' | 'NOT_FOUND') {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number, type: OscillatorType = 'sine', volume = 0.18) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(volume, now + startOffset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
    };

    if (status === 'ACTIVE') {
        playTone(587.33, 0, 0.14, 'sine', 0.18);    // D5
        playTone(880.0, 0.11, 0.24, 'sine', 0.2);   // A5
    } else if (status === 'EXPIRING_SOON') {
        playTone(659.25, 0, 0.14, 'triangle', 0.2);    // E5
        playTone(523.25, 0.16, 0.14, 'triangle', 0.2); // C5
        playTone(659.25, 0.32, 0.2, 'triangle', 0.2);  // E5
    } else if (status === 'EXPIRED' || status === 'NO_ENTRIES' || status === 'NO_MEMBERSHIP') {
        playTone(260, 0, 0.2, 'sawtooth', 0.12);
        playTone(195, 0.22, 0.3, 'sawtooth', 0.12);
    } else {
        playTone(340, 0, 0.16, 'sine', 0.1);
    }
}
