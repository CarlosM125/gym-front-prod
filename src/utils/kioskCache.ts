export const KIOSK_GALLERY_CACHE_KEY = 'gym_kiosk_gallery_cache';
export const KIOSK_GALLERY_VERSION_KEY = 'gym_kiosk_gallery_version';

export interface CachedFaceGalleryItem {
    id: number;
    fullName: string;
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

/**
 * LOPDP Art. 10 & 37 (Data minimization in local browser storage):
 * Explicitly strips documentId (cédula) before persisting facial gallery cache in localStorage.
 */
export function saveSanitizedGalleryCache(items: Array<CachedFaceGalleryItem & { documentId?: string }>, version: string | null) {
    try {
        const sanitized: CachedFaceGalleryItem[] = items.map((item) => ({
            id: item.id,
            fullName: item.fullName,
            pinZkteco: item.pinZkteco,
            profileImageUrl: item.profileImageUrl,
            faceDescriptor: item.faceDescriptor,
            currentPlanName: item.currentPlanName,
            currentStartDate: item.currentStartDate,
            currentEndDate: item.currentEndDate,
            maxEntries: item.maxEntries,
            entriesUsed: item.entriesUsed,
            entriesRemaining: item.entriesRemaining,
            membershipStatus: item.membershipStatus,
        }));
        localStorage.setItem(KIOSK_GALLERY_CACHE_KEY, JSON.stringify(sanitized));
        if (version) {
            localStorage.setItem(KIOSK_GALLERY_VERSION_KEY, version);
        } else {
            localStorage.removeItem(KIOSK_GALLERY_VERSION_KEY);
        }
    } catch {
        // Ignore localStorage quota errors
    }
}

export function loadSanitizedGalleryCache(): { items: CachedFaceGalleryItem[]; version: string | null } {
    try {
        const raw = localStorage.getItem(KIOSK_GALLERY_CACHE_KEY);
        const version = localStorage.getItem(KIOSK_GALLERY_VERSION_KEY);
        if (!raw) return { items: [], version: null };
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return { items: [], version: null };
        // Ensure legacy cache entries never expose documentId
        const sanitized: CachedFaceGalleryItem[] = parsed.map((item: CachedFaceGalleryItem) => ({
            id: item.id,
            fullName: item.fullName,
            pinZkteco: item.pinZkteco,
            profileImageUrl: item.profileImageUrl,
            faceDescriptor: item.faceDescriptor,
            currentPlanName: item.currentPlanName,
            currentStartDate: item.currentStartDate,
            currentEndDate: item.currentEndDate,
            maxEntries: item.maxEntries,
            entriesUsed: item.entriesUsed,
            entriesRemaining: item.entriesRemaining,
            membershipStatus: item.membershipStatus,
        }));
        return { items: sanitized, version };
    } catch {
        return { items: [], version: null };
    }
}

export function clearKioskGalleryCache() {
    try {
        localStorage.removeItem(KIOSK_GALLERY_CACHE_KEY);
        localStorage.removeItem(KIOSK_GALLERY_VERSION_KEY);
    } catch {
        // Ignore storage errors
    }
}
