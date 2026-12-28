/**
 * Normaliza entradas monetarias aceptando tanto punto (.) como coma (,)
 * y convirtiéndolas automáticamente al formato decimal con punto que espera la base de datos.
 */
export function normalizeMoneyInput(raw: string): string {
    if (!raw) return '';

    // Permitir únicamente dígitos, puntos y comas
    let cleaned = raw.replace(/[^0-9.,]/g, '');
    if (!cleaned) return '';

    // Si el usuario pegó un monto con separadores de miles y decimales (ej. 1.250,50 o 1,250.50),
    // tomamos el último separador como punto decimal y removemos los anteriores.
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastDot !== -1 && lastComma !== -1) {
        const decimalPos = Math.max(lastDot, lastComma);
        const intPart = cleaned.slice(0, decimalPos).replace(/[.,]/g, '');
        const decPart = cleaned.slice(decimalPos + 1).replace(/[.,]/g, '');
        cleaned = `${intPart}.${decPart}`;
    } else {
        // Convertir coma a punto para consistencia con la BD / JSON
        cleaned = cleaned.replace(/,/g, '.');
    }

    // Dejar máximo un punto decimal
    const firstDot = cleaned.indexOf('.');
    if (firstDot !== -1) {
        const intPart = cleaned.slice(0, firstDot);
        const decPart = cleaned.slice(firstDot + 1).replace(/\./g, '').slice(0, 2);
        return `${intPart}.${decPart}`;
    }

    return cleaned;
}

/**
 * Formatea a 2 decimales con punto al salir del campo (ej. "35" -> "35.00", ".5" -> "0.50").
 */
export function formatMoneyOnBlur(raw: string | number | null | undefined): string {
    if (raw === null || raw === undefined) return '';
    const text = String(raw).trim();
    if (!text) return '';
    const parsed = parseMoneyInput(text);
    if (parsed === null) return '';
    return parsed.toFixed(2);
}

/**
 * Convierte el texto ingresado (con punto o coma) a número listo para la API/PostgreSQL.
 */
export function parseMoneyInput(raw: string | number | null | undefined): number | null {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'number') {
        return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : null;
    }
    const normalized = normalizeMoneyInput(raw).trim();
    if (!normalized || normalized === '.') return null;
    const num = Number(normalized);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.round(num * 100) / 100;
}
