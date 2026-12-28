import { MembershipPlan } from '../store/membershipStore';

/**
 * Formatea de manera segura la duración de un plan de membresía,
 * manejando también planes históricos que solo tenían durationDays en la base de datos.
 */
export function formatPlanDuration(plan: Pick<MembershipPlan, 'durationUnit' | 'durationDays' | 'durationMonths'>): string {
    if (plan.durationUnit === 'DAYS' && plan.durationDays && plan.durationDays > 0) {
        return `${plan.durationDays} ${plan.durationDays === 1 ? 'día' : 'días'}`;
    }
    if (plan.durationMonths && plan.durationMonths > 0) {
        return `${plan.durationMonths} ${plan.durationMonths === 1 ? 'mes' : 'meses'}`;
    }
    if (plan.durationDays && plan.durationDays > 0) {
        if (plan.durationDays % 30 === 0) {
            const months = plan.durationDays / 30;
            return `${months} ${months === 1 ? 'mes' : 'meses'}`;
        }
        return `${plan.durationDays} ${plan.durationDays === 1 ? 'día' : 'días'}`;
    }
    return '1 mes';
}
