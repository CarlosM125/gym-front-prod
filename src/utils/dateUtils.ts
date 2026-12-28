export function formatLocalIso(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function getLocalTodayIso(): string {
    return formatLocalIso(new Date());
}

export function getLocalYesterdayIso(): string {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return formatLocalIso(d);
}

export function formatDateSpanish(iso?: string | null): string {
    if (!iso) return '—';
    const datePart = iso.includes('T') ? iso.split('T')[0] : iso;
    const parts = datePart.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('es-EC', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });
}

export function calculateAge(birthDateIso?: string | null): number | null {
    if (!birthDateIso) return null;
    const datePart = birthDateIso.includes('T') ? birthDateIso.split('T')[0] : birthDateIso;
    const parts = datePart.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;

    const [year, month, day] = parts;
    const today = new Date();
    const birth = new Date(year, month - 1, day);
    if (Number.isNaN(birth.getTime())) return null;

    const todayDateOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (birth > todayDateOnly) return null;

    let age = today.getFullYear() - year;
    const monthDiff = today.getMonth() + 1 - month;
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
        age--;
    }
    return age >= 0 ? age : null;
}

export function isFutureDateIso(iso?: string | null): boolean {
    if (!iso) return false;
    const datePart = iso.includes('T') ? iso.split('T')[0] : iso;
    const parts = datePart.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return false;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    const now = new Date();
    const todayOnly = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return d > todayOnly;
}

export function isMinorBirthDate(birthDateIso?: string | null): boolean {
    const age = calculateAge(birthDateIso);
    return age !== null && age < 18;
}
