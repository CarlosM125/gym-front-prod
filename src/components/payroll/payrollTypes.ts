export interface PayrollSettings {
    id?: number;
    sbuAmount: number;
    iessPersonalRate: number;
    iessEmployerRate: number;
    ieceRate: number;
    secapRate: number;
    reserveFundRate: number;
    profitSharingRate: number;
    decimo14Region: 'SIERRA_ORIENTE' | 'COSTA_GALAPAGOS';
    annualVacationDays: number;
    aportaDecimos: boolean;
    aportaDecimosEffectiveDate?: string;
    defaultIvaRate: number;
    companySriStatus: 'AGENTE_RETENCION' | 'CONTRIBUYENTE_ESPECIAL' | 'NO_AGENTE_RETENCION';
    basicFamilyBasket: number;
    effectiveYear: number;
    effectiveFrom?: string;
    effectiveTo?: string;
    legalReference?: string;
    approvedBy?: string;
    notes?: string;
}

export interface Employee {
    id: number;
    fullName: string;
    documentId?: string;
    position: string;
    phone?: string;
    email?: string;
    branchId?: number;
    branchName?: string;
    paymentScheme: 'MENSUAL' | 'QUINCENAL' | 'POR_HORA' | 'COMISION' | 'MIXTO';
    contractType?: 'INDEFINIDO' | 'JORNADA_PARCIAL' | 'PRUEBA' | 'TEMPORADA' | 'EVENTUAL';
    baseSalary: number;
    hourlyRate?: number;
    iessAffiliated: boolean;
    monthlyizeBenefits: boolean;
    reserveFundEligible: boolean;
    reserveFundMode?: 'ROL_MENSUAL' | 'FONDO_IESS';
    familyDependentsCount?: number;
    projectedAnnualExpenses?: number;
    hireDate?: string;
    terminationDate?: string;
    terminationReason?: string;
    emergencyContact?: string;
    bankAccountInfo?: string;
    notes?: string;
    isActive: boolean;
    pendingAdvancesTotal: number;
    pendingAdvancesCount: number;
    activeLoansBalance?: number;
    monthlyLoanInstallment?: number;
    monthsOfService?: number;
    tenureLabel?: string;
    vacationEarnedDays?: number;
    vacationTakenDays?: number;
    vacationAvailableDays?: number;
    cedulaValid?: boolean;
    duplicateBankAccountAlert?: boolean;
}

export interface BenefitsPreview {
    employeeId: number;
    employeeName: string;
    hireDate: string;
    asOfDate: string;
    settingsVersionId?: number;
    sbuApplied?: number;
    aportaDecimosActive?: boolean;
    monthsOfService: number;
    yearsOfService: number;
    tenureLabel: string;
    baseSalary: number;
    suggestedDaysWorked: number;
    unpaidLeaveDaysInMonth: number;
    suggestedRegularBase: number;
    hourlyReference240: number;
    iessAffiliated: boolean;
    monthlyizeBenefits: boolean;
    eligibleForReserveFund: boolean;
    reserveFundMode: 'ROL_MENSUAL' | 'FONDO_IESS';
    familyDependentsCount: number;
    projectedAnnualExpenses: number;
    suggestedAnnualIncomeTax: number;
    suggestedMonthlyIncomeTax: number;
    pendingAdvancesTotal: number;
    pendingAdvancesCount: number;
    activeLoansBalance: number;
    activeLoansCount: number;
    monthlyLoanInstallment: number;
    decimo13PeriodLabel: string;
    decimo13DaysWorked: number;
    decimo13MonthsWorked: number;
    decimo13RecordedBaseSum: number;
    projectedDecimo13: number;
    suggestedDecimo13: number;
    decimo13PreCutoffAmount: number;
    decimo13PostCutoffAmount: number;
    decimo13Basis: 'ROLES_REGISTRADOS' | 'PROYECCION_SUELDO_BASE';
    decimo14Region: string;
    decimo14PeriodLabel: string;
    decimo14DaysWorked: number;
    decimo14MonthsWorked: number;
    suggestedDecimo14: number;
    decimo14PreCutoffAmount: number;
    decimo14PostCutoffAmount: number;
    vacationAnnualEntitlement: number;
    vacationEarnedDays: number;
    vacationTakenDays: number;
    vacationAvailableDays: number;
}

export interface PayrollAdvance {
    id: number;
    employeeId: number;
    employeeName: string;
    branchName?: string;
    advanceDate: string;
    amount: number;
    paymentMethod: string;
    status: 'PENDIENTE' | 'DESCONTADO';
    deductedInPaymentId?: number;
    recordedBy?: string;
    notes?: string;
    cancelled: boolean;
}

export interface EmployeeLoan {
    id: number;
    employeeId: number;
    employeeName: string;
    branchName?: string;
    loanType: 'PRESTAMO_EMPRESA' | 'QUIROGRAFARIO_IESS' | 'HIPOTECARIO_IESS' | 'RETENCION_JUDICIAL';
    startDate: string;
    totalAmount: number;
    installmentsTotal: number;
    installmentsPaid: number;
    installmentAmount: number;
    remainingBalance: number;
    paymentMethod?: string;
    referenceDocument?: string;
    status: 'ACTIVO' | 'PAGADO' | 'ANULADO';
    recordedBy?: string;
    notes?: string;
}

export interface PayrollPayment {
    id: number;
    employeeId: number;
    employeeName: string;
    employeeDoc?: string;
    employeePosition?: string;
    branchName?: string;
    periodLabel: string;
    paymentType: 'ROL_REGULAR' | 'DECIMO_TERCERO' | 'DECIMO_CUARTO' | 'UTILIDADES' | 'LIQUIDACION';
    paymentDate: string;
    workflowStatus?: 'BORRADOR' | 'APROBADO' | 'PAGADO';
    approvedBy?: string;
    daysWorked?: number;
    baseAmount: number;
    hoursWorked?: number;
    hourlyPay: number;
    commissions: number;
    bonuses: number;
    overtimePay: number;
    nightHours?: number;
    nightSurchargeAmount?: number;
    supplementaryHours50?: number;
    supplementary50Amount?: number;
    supplementaryHours100?: number;
    supplementary100Amount?: number;
    extraordinaryHours100?: number;
    extraordinary100Amount?: number;
    decimoTerceroAmount: number;
    decimoCuartoAmount: number;
    reserveFundAmount: number;
    profitSharingAmount: number;
    grossTotal: number;
    advancesDeducted: number;
    loansDeducted?: number;
    iessDeduction: number;
    decimosIessPersonalDeduction?: number;
    incomeTaxDeduction?: number;
    employerIessContribution: number;
    ieceContribution?: number;
    secapContribution?: number;
    decimosIessEmployerContribution?: number;
    vacationProvision?: number;
    totalEmployerCost?: number;
    iessPersonalRateApplied?: number;
    iessEmployerRateApplied?: number;
    aportaDecimosApplied?: boolean;
    otherDeductions: number;
    netPaid: number;
    paymentMethod: string;
    recordedBy?: string;
    notes?: string;
    cancelled: boolean;
}

export interface VacationRecord {
    id: number;
    employeeId: number;
    employeeName: string;
    startDate: string;
    endDate: string;
    daysCount: number;
    status: 'PROGRAMADA' | 'APROBADA' | 'TOMADA' | 'CANCELADA';
    recordedBy?: string;
    notes?: string;
}

export interface LeaveRecord {
    id: number;
    employeeId: number;
    employeeName: string;
    leaveType:
        | 'ENFERMEDAD_EMPLEADOR'
        | 'ENFERMEDAD_IESS'
        | 'MATERNIDAD'
        | 'PATERNIDAD'
        | 'LACTANCIA'
        | 'CALAMIDAD_DOMESTICA'
        | 'PERMISO_CON_SUELDO'
        | 'PERMISO_SIN_SUELDO';
    startDate: string;
    endDate: string;
    daysCount: number;
    affectsPay: boolean;
    employerPayPercentage: number;
    status: 'SOLICITADA' | 'APROBADA' | 'RECHAZADA' | 'CANCELADA';
    supportDocument?: string;
    recordedBy?: string;
    approvedBy?: string;
    notes?: string;
}

export interface ProfessionalProvider {
    id: number;
    fullName: string;
    documentOrRuc: string;
    providerType: 'PERSONA_NATURAL' | 'SOCIEDAD';
    taxRegime: 'GENERAL' | 'RIMPE_EMPRENDEDOR' | 'RIMPE_NEGOCIO_POPULAR';
    defaultServiceConcept:
        | 'ENTRENADOR_DEPORTISTA'
        | 'PN_INTELECTO'
        | 'DOCENCIA_PN'
        | 'PN_MANO_OBRA'
        | 'SOCIEDAD_SERVICIOS'
        | 'OTRO_SERVICIO';
    hasUniversityDegree: boolean;
    accountingRequired: boolean;
    specialty?: string;
    contractReference?: string;
    contractRateType?: 'POR_CLASE' | 'POR_HORA' | 'VALOR_FIJO' | 'POR_CLIENTE';
    contractRateAmount?: number;
    phone?: string;
    email?: string;
    bankAccountInfo?: string;
    branchId?: number;
    branchName?: string;
    hasFixedSchedule?: boolean;
    hasExclusivity?: boolean;
    identicalMonthlyPay?: boolean;
    permanentRole?: boolean;
    dependencyRiskLevel?: 'BAJO' | 'MEDIO' | 'ALTO';
    dualRoleAlert?: boolean;
    riskReviewNotes?: string;
    notes?: string;
    isActive: boolean;
}

export interface ProfessionalInvoice {
    id: number;
    providerId: number;
    providerName: string;
    providerRuc: string;
    branchName?: string;
    invoiceNumber: string;
    sriAccessKey?: string;
    invoiceDate: string;
    servicePeriod?: string;
    serviceDescription: string;
    sessionsOrHours?: number;
    serviceConcept: string;
    subtotal: number;
    ivaRate: number;
    ivaAmount: number;
    totalInvoice: number;
    rentaRetentionRate: number;
    rentaRetentionAmount: number;
    ivaRetentionRate: number;
    ivaRetentionAmount: number;
    netToPay: number;
    retentionNumber?: string;
    retentionStatus: 'PENDIENTE' | 'EMITIDA' | 'NO_APLICA' | 'ANULADA';
    retentionDueDate?: string;
    retentionIssuedDate?: string;
    retentionOverdue?: boolean;
    serviceConformityApproved: boolean;
    serviceConformityBy?: string;
    paymentStatus: 'REGISTRADA' | 'CONFORMIDAD_OK' | 'PAGADA' | 'ANULADA';
    paymentDate?: string;
    paymentMethod?: string;
    notes?: string;
}

export interface ProfitSharingPreview {
    fiscalYear: number;
    companyNetProfit: number;
    totalPool15: number;
    pool10Days: number;
    pool5Dependents: number;
    sbuUsed: number;
    legalCapPerEmployee: number;
    totalEmployeeDays: number;
    totalWeightedDependents: number;
    rows: Array<{
        employeeId: number;
        employeeName: string;
        position: string;
        isActive: boolean;
        daysWorkedInYear: number;
        familyDependentsCount: number;
        share10Days: number;
        share5Dependents: number;
        rawTotal: number;
        payableAmount: number;
        excessOverCap: number;
    }>;
}

export interface SettlementPreview {
    employeeId: number;
    employeeName: string;
    position: string;
    hireDate: string;
    terminationDate: string;
    causal: string;
    completedYears: number;
    monthsOfService: number;
    tenureLabel: string;
    lastMonthlySalary: number;
    pendingMonthDays: number;
    pendingSalaryAmount: number;
    proportionalDecimo13: number;
    proportionalDecimo14: number;
    unusedVacationDays: number;
    unusedVacationAmount: number;
    desahucioIndemnity: number;
    despidoIndemnity: number;
    grossSettlement: number;
    pendingAdvancesDeduction: number;
    activeLoansDeduction: number;
    netSettlement: number;
    legalSummary: string;
}

export interface ComplianceAlert {
    code: string;
    severity: 'CRITICAL' | 'WARNING' | 'INFO';
    title: string;
    message: string;
    dueDate?: string;
}

export interface PayrollSummary {
    activeEmployees: number;
    paymentCount: number;
    draftOrPendingCount?: number;
    totalGross: number;
    totalNetPaid: number;
    totalAdvancesDeducted: number;
    totalLoansDeducted?: number;
    totalEmployeeIess: number;
    totalEmployerIess: number;
    totalIessPayable: number;
    totalIncomeTax?: number;
    totalLegalBenefits: number;
    totalEmployerCost?: number;
    pendingAdvancesTotal: number;
    pendingAdvancesCount: number;
}

export const DEFAULT_SETTINGS: PayrollSettings = {
    sbuAmount: 482,
    iessPersonalRate: 9.45,
    iessEmployerRate: 11.15,
    ieceRate: 0.5,
    secapRate: 0.5,
    reserveFundRate: 8.33,
    profitSharingRate: 15,
    decimo14Region: 'SIERRA_ORIENTE',
    annualVacationDays: 15,
    aportaDecimos: false,
    aportaDecimosEffectiveDate: '2027-01-01',
    defaultIvaRate: 15,
    companySriStatus: 'AGENTE_RETENCION',
    basicFamilyBasket: 800,
    effectiveYear: new Date().getFullYear(),
    notes: '',
};

export const fmtMoney = (v?: number) => `$${Number(v || 0).toFixed(2)}`;
export const round2 = (v: number) => Math.round(v * 100) / 100;

export const countInclusiveDays = (startIso: string, endIso: string): number => {
    if (!startIso || !endIso || endIso < startIso) return 0;
    const [sy, sm, sd] = startIso.split('-').map(Number);
    const [ey, em, ed] = endIso.split('-').map(Number);
    const s = new Date(sy, sm - 1, sd);
    const e = new Date(ey, em - 1, ed);
    return Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
};

export const getApiError = (err: unknown, fallback: string): string => {
    if (err && typeof err === 'object' && 'response' in err) {
        const resp = (err as { response?: { data?: { message?: string } } }).response;
        if (resp?.data?.message) return resp.data.message;
    }
    return fallback;
};

export const paymentTypeLabel = (type?: string): string => {
    switch (type) {
        case 'ADELANTO': return 'Adelanto';
        case 'DECIMO_TERCERO': return 'Décimo 13°';
        case 'DECIMO_CUARTO': return 'Décimo 14°';
        case 'UTILIDADES': return 'Utilidades';
        case 'LIQUIDACION': return 'Finiquito / Liquidación';
        default: return 'Rol Regular';
    }
};

export const escapeHtml = (value: unknown): string => {
    if (value === null || value === undefined) return '—';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

export function openPayrollReceipt(p: PayrollPayment) {
    const win = window.open('', '_blank', 'width=860,height=760');
    if (!win) {
        alert('Habilita las ventanas emergentes en tu navegador para imprimir o guardar el rol de pago en PDF.');
        return;
    }
    win.opener = null;

    const iessPersonalLabel = p.iessPersonalRateApplied != null
        ? `Aporte Personal IESS (${p.iessPersonalRateApplied}%)`
        : 'Aporte Personal IESS';
    const totalDeductions =
        (p.advancesDeducted || 0)
        + (p.loansDeducted || 0)
        + (p.iessDeduction || 0)
        + (p.decimosIessPersonalDeduction || 0)
        + (p.incomeTaxDeduction || 0)
        + (p.otherDeductions || 0);
    const totalPatronal =
        (p.employerIessContribution || 0)
        + (p.ieceContribution || 0)
        + (p.secapContribution || 0)
        + (p.decimosIessEmployerContribution || 0);

    const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Comprobante #${p.id} - ${escapeHtml(p.employeeName)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #111; padding: 26px; max-width: 760px; margin: 0 auto; }
  .header { border-bottom: 3px solid #d62020; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; }
  h1 { margin: 0; font-size: 20px; color: #09090b; }
  .sub { font-size: 12px; color: #555; margin-top: 3px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px; font-size: 13px; margin-bottom: 16px; background: #f8fafc; padding: 12px; border-radius: 6px; border: 1px solid #e2e8f0; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 14px; }
  th, td { border: 1px solid #e2e8f0; padding: 6px 10px; text-align: left; }
  th { background: #f1f5f9; }
  .right { text-align: right; }
  .net { background: #052e16; color: #fff; padding: 14px 16px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; font-size: 18px; font-weight: bold; }
  .employer-note { margin-top: 10px; font-size: 12px; color: #334155; background: #f1f5f9; padding: 9px 12px; border-radius: 6px; line-height: 1.5; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 48px; text-align: center; font-size: 12px; }
  .sig-line { border-top: 1px solid #333; padding-top: 6px; }
  @media print { .no-print { display: none; } }
</style>
</head>
<body>
  <div class="no-print" style="text-align:right;margin-bottom:12px;">
    <button onclick="window.print()" style="padding:8px 16px;background:#d62020;color:#fff;border:none;border-radius:4px;cursor:pointer;font-weight:bold;">Imprimir / Guardar PDF</button>
  </div>
  <div class="header">
    <div>
      <h1>Friends Fitness — ${escapeHtml(paymentTypeLabel(p.paymentType))}</h1>
      <div class="sub">Comprobante #${p.id} • Estado: ${escapeHtml(p.workflowStatus || 'PAGADO')}</div>
    </div>
    <div style="text-align:right;font-size:13px;">
      <strong>Período:</strong> ${escapeHtml(p.periodLabel)} (${p.daysWorked ?? 30} días)<br/>
      <strong>Fecha Pago:</strong> ${escapeHtml(p.paymentDate)}
    </div>
  </div>
  <div class="grid">
    <div><strong>Colaborador:</strong> ${escapeHtml(p.employeeName)}</div>
    <div><strong>Cédula:</strong> ${escapeHtml(p.employeeDoc)}</div>
    <div><strong>Cargo:</strong> ${escapeHtml(p.employeePosition)}</div>
    <div><strong>Sucursal:</strong> ${escapeHtml(p.branchName || 'General')}</div>
    <div><strong>Método de Pago:</strong> ${escapeHtml(p.paymentMethod)}</div>
    <div><strong>Aprobado / Registrado:</strong> ${escapeHtml(p.approvedBy || p.recordedBy)}</div>
  </div>
  <table>
    <thead><tr><th>Ingresos y Beneficios</th><th class="right">Valor</th><th>Descuentos y Retenciones</th><th class="right">Valor</th></tr></thead>
    <tbody>
      <tr><td>Sueldo Base</td><td class="right">$${Number(p.baseAmount || 0).toFixed(2)}</td><td>Adelantos Descontados</td><td class="right">$${Number(p.advancesDeducted || 0).toFixed(2)}</td></tr>
      <tr><td>Horas (${p.hoursWorked || 0} h) / Comisiones / Bonos</td><td class="right">$${Number((p.hourlyPay || 0) + (p.commissions || 0) + (p.bonuses || 0)).toFixed(2)}</td><td>Préstamos / IESS / Ret. Judicial</td><td class="right">$${Number(p.loansDeducted || 0).toFixed(2)}</td></tr>
      <tr><td>Recargos y H. Extra (Noct. $${Number(p.nightSurchargeAmount || 0).toFixed(2)} • Supl/Ext $${Number((p.supplementary50Amount || 0) + (p.supplementary100Amount || 0) + (p.extraordinary100Amount || 0)).toFixed(2)})</td><td class="right">$${Number(p.overtimePay || 0).toFixed(2)}</td><td>${escapeHtml(iessPersonalLabel)}</td><td class="right">$${Number(p.iessDeduction || 0).toFixed(2)}</td></tr>
      <tr><td>Décimo 13° ($${Number(p.decimoTerceroAmount || 0).toFixed(2)}) / 14° ($${Number(p.decimoCuartoAmount || 0).toFixed(2)})</td><td class="right">$${Number((p.decimoTerceroAmount || 0) + (p.decimoCuartoAmount || 0)).toFixed(2)}</td><td>IESS sobre Décimos / Imp. Renta (IR)</td><td class="right">$${Number((p.decimosIessPersonalDeduction || 0) + (p.incomeTaxDeduction || 0)).toFixed(2)}</td></tr>
      <tr><td>Fondos Reserva / Utilidades</td><td class="right">$${Number((p.reserveFundAmount || 0) + (p.profitSharingAmount || 0)).toFixed(2)}</td><td>Otros Descuentos</td><td class="right">$${Number(p.otherDeductions || 0).toFixed(2)}</td></tr>
      <tr><td><strong>Total Ingresos Brutos</strong></td><td class="right"><strong>$${Number(p.grossTotal || 0).toFixed(2)}</strong></td><td><strong>Total Descuentos</strong></td><td class="right"><strong>$${totalDeductions.toFixed(2)}</strong></td></tr>
    </tbody>
  </table>
  <div class="net"><span>NETO A RECIBIR</span><span>$${Number(p.netPaid || 0).toFixed(2)}</span></div>
  ${(totalPatronal > 0 || (p.vacationProvision || 0) > 0) ? `<div class="employer-note">
    <strong>Control Interno Empleador (no descontado al colaborador):</strong><br/>
    Patronal IESS (${p.iessEmployerRateApplied ?? 11.15}%): <strong>$${Number(p.employerIessContribution || 0).toFixed(2)}</strong> •
    IECE: <strong>$${Number(p.ieceContribution || 0).toFixed(2)}</strong> •
    SECAP: <strong>$${Number(p.secapContribution || 0).toFixed(2)}</strong>
    ${(p.decimosIessEmployerContribution || 0) > 0 ? ` • Patronal Décimos: <strong>$${Number(p.decimosIessEmployerContribution).toFixed(2)}</strong>` : ''} •
    Provisión Vacaciones (/24): <strong>$${Number(p.vacationProvision || 0).toFixed(2)}</strong><br/>
    <strong>Total Planilla IESS:</strong> $${Number((p.iessDeduction || 0) + (p.decimosIessPersonalDeduction || 0) + totalPatronal).toFixed(2)} &nbsp;|&nbsp;
    <strong>Costo Total Empleador:</strong> $${Number(p.totalEmployerCost || 0).toFixed(2)}
  </div>` : ''}
  ${p.notes ? `<p style="font-size:12px;color:#555;margin-top:12px;"><strong>Observaciones:</strong> ${escapeHtml(p.notes)}</p>` : ''}
  <div class="signatures">
    <div class="sig-line"><strong>Empleador / Administración</strong><br/>Friends Fitness</div>
    <div class="sig-line"><strong>Recibí Conforme</strong><br/>${escapeHtml(p.employeeName)} • CI: ${escapeHtml(p.employeeDoc)}</div>
  </div>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
}
