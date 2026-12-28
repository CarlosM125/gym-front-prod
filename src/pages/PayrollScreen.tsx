import { useCallback, useEffect, useState } from 'react';
import {
    Wallet,
    Palmtree,
    UserCheck,
    SlidersHorizontal,
    FileSpreadsheet,
    Landmark,
    Plus,
    Trash2,
    RefreshCw,
    CheckCircle2,
    Printer,
    Power,
    Edit2,
    X,
    Bell,
    AlertTriangle,
    FileCheck,
    Banknote,
    Calculator,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useBranchStore } from '../store/branchStore';
import { getLocalTodayIso } from '../utils/dateUtils';
import { normalizeMoneyInput, formatMoneyOnBlur, parseMoneyInput } from '../utils/moneyInput';
import HonorariosTab from '../components/payroll/HonorariosTab';
import VacationsLeavesTab from '../components/payroll/VacationsLeavesTab';
import LoansAndSettlementTab from '../components/payroll/LoansAndSettlementTab';
import LegalSettingsTab from '../components/payroll/LegalSettingsTab';
import {
    BenefitsPreview,
    ComplianceAlert,
    DEFAULT_SETTINGS,
    Employee,
    EmployeeLoan,
    LeaveRecord,
    PayrollAdvance,
    PayrollPayment,
    PayrollSettings,
    PayrollSummary,
    ProfessionalInvoice,
    ProfessionalProvider,
    ProfitSharingPreview,
    VacationRecord,
    fmtMoney,
    getApiError,
    openPayrollReceipt,
    paymentTypeLabel,
    round2,
} from '../components/payroll/payrollTypes';

type PaymentMode = 'ROL_REGULAR' | 'ADELANTO' | 'DECIMO_TERCERO' | 'DECIMO_CUARTO' | 'UTILIDADES';
type TabId = 'PAYMENTS' | 'HONORARIOS' | 'VACATIONS' | 'LOANS' | 'EMPLOYEES' | 'SETTINGS';

const getMonthStartIso = () => `${getLocalTodayIso().slice(0, 7)}-01`;
const getCurrentPeriod = () => getLocalTodayIso().slice(0, 7);

export default function PayrollScreen() {
    const { branches, fetchBranches } = useBranchStore();
    const todayIso = getLocalTodayIso();

    const [activeTab, setActiveTab] = useState<TabId>('PAYMENTS');
    const [toast, setToast] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [showAlerts, setShowAlerts] = useState(true);

    // Date Filters
    const [fromDate, setFromDate] = useState(getMonthStartIso);
    const [toDate, setToDate] = useState(todayIso);
    const [historyFilter, setHistoryFilter] = useState<'ALL' | 'ROL_REGULAR' | 'ADELANTO' | 'BENEFITS'>('ALL');

    // Loaded ERP Data
    const [settings, setSettings] = useState<PayrollSettings>(DEFAULT_SETTINGS);
    const [settingsVersions, setSettingsVersions] = useState<PayrollSettings[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [advances, setAdvances] = useState<PayrollAdvance[]>([]);
    const [loans, setLoans] = useState<EmployeeLoan[]>([]);
    const [payments, setPayments] = useState<PayrollPayment[]>([]);
    const [vacations, setVacations] = useState<VacationRecord[]>([]);
    const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
    const [providers, setProviders] = useState<ProfessionalProvider[]>([]);
    const [invoices, setInvoices] = useState<ProfessionalInvoice[]>([]);
    const [alerts, setAlerts] = useState<ComplianceAlert[]>([]);
    const [summary, setSummary] = useState<PayrollSummary | null>(null);

    // Unified Payment Form State
    const [payMode, setPayMode] = useState<PaymentMode>('ROL_REGULAR');
    const [payEmployeeId, setPayEmployeeId] = useState('');
    const [preview, setPreview] = useState<BenefitsPreview | null>(null);
    const [isLoadingPreview, setIsLoadingPreview] = useState(false);
    const [payPeriod, setPayPeriod] = useState(getCurrentPeriod);
    const [payDate, setPayDate] = useState(todayIso);
    const [payMethod, setPayMethod] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA'>('TRANSFERENCIA');
    const [payNotes, setPayNotes] = useState('');
    const [isSavingPay, setIsSavingPay] = useState(false);

    // Regular Payroll fields (exact Sec. 7.1 / 7.3)
    const [payDaysWorked, setPayDaysWorked] = useState('30');
    const [payBase, setPayBase] = useState('');
    const [payHours, setPayHours] = useState('');
    const [payHourly, setPayHourly] = useState('');
    const [payCommissions, setPayCommissions] = useState('');
    const [payBonuses, setPayBonuses] = useState('');
    const [payNightHours, setPayNightHours] = useState('');
    const [paySup50Hours, setPaySup50Hours] = useState('');
    const [paySup100Hours, setPaySup100Hours] = useState('');
    const [payExtra100Hours, setPayExtra100Hours] = useState('');
    const [payOvertimeManual, setPayOvertimeManual] = useState('');
    const [autoCalcMonthlyBenefits, setAutoCalcMonthlyBenefits] = useState(false);
    const [payAutoDeductAdvances, setPayAutoDeductAdvances] = useState(true);
    const [payAutoDeductLoans, setPayAutoDeductLoans] = useState(true);
    const [autoCalcIess, setAutoCalcIess] = useState(true);
    const [autoCalcIr, setAutoCalcIr] = useState(true);
    const [payIessManual, setPayIessManual] = useState('');
    const [payOtherDed, setPayOtherDed] = useState('');
    const [singleAmount, setSingleAmount] = useState('');

    // Exact Profit Sharing Calculator (10% days + 5% dependents, 24 SBU cap)
    const [companyAnnualProfit, setCompanyAnnualProfit] = useState('');
    const [profitPreview, setProfitPreview] = useState<ProfitSharingPreview | null>(null);
    const [isLoadingProfit, setIsLoadingProfit] = useState(false);

    // Tab: Employees Form State
    const [empName, setEmpName] = useState('');
    const [empDoc, setEmpDoc] = useState('');
    const [empPosition, setEmpPosition] = useState('Entrenador');
    const [empHireDate, setEmpHireDate] = useState(todayIso);
    const [empPhone, setEmpPhone] = useState('');
    const [empEmergency, setEmpEmergency] = useState('');
    const [empBranchId, setEmpBranchId] = useState('');
    const [empScheme, setEmpScheme] = useState<Employee['paymentScheme']>('MENSUAL');
    const [empContractType, setEmpContractType] = useState<NonNullable<Employee['contractType']>>('INDEFINIDO');
    const [empSalary, setEmpSalary] = useState('');
    const [empHourlyRate, setEmpHourlyRate] = useState('');
    const [empDependents, setEmpDependents] = useState('0');
    const [empProjExpenses, setEmpProjExpenses] = useState('');
    const [empIess, setEmpIess] = useState(false);
    const [empMonthlyize, setEmpMonthlyize] = useState(false);
    const [empReserveMode, setEmpReserveMode] = useState<'ROL_MENSUAL' | 'FONDO_IESS'>('ROL_MENSUAL');
    const [empBank, setEmpBank] = useState('');
    const [empNotes, setEmpNotes] = useState('');
    const [editingEmp, setEditingEmp] = useState<Employee | null>(null);

    useEffect(() => {
        fetchBranches();
    }, [fetchBranches]);

    useEffect(() => {
        if (!empBranchId && branches.length > 0) {
            setEmpBranchId(branches[0].id.toString());
        }
    }, [branches, empBranchId]);

    const fetchAll = useCallback(async () => {
        if (fromDate > toDate) return;
        setIsLoading(true);
        try {
            const params = { fromDate, toDate };
            const [setRes, verRes, empRes, advRes, loanRes, payRes, vacRes, lvRes, provRes, invRes, alertRes, sumRes] = await Promise.all([
                apiClient.get('/payroll/settings'),
                apiClient.get('/payroll/settings/versions'),
                apiClient.get('/payroll/employees', { params: { includeInactive: true } }),
                apiClient.get('/payroll/advances', { params }),
                apiClient.get('/payroll/loans'),
                apiClient.get('/payroll/payments', { params }),
                apiClient.get('/payroll/vacations'),
                apiClient.get('/payroll/leaves'),
                apiClient.get('/payroll/contractors', { params: { includeInactive: true } }),
                apiClient.get('/payroll/contractors/invoices', { params }),
                apiClient.get('/payroll/alerts'),
                apiClient.get('/payroll/summary', { params }),
            ]);
            if (setRes.data?.success && setRes.data.data) setSettings(setRes.data.data);
            if (verRes.data?.success) setSettingsVersions(verRes.data.data || []);
            if (empRes.data?.success) setEmployees(empRes.data.data || []);
            if (advRes.data?.success) setAdvances(advRes.data.data || []);
            if (loanRes.data?.success) setLoans(loanRes.data.data || []);
            if (payRes.data?.success) setPayments(payRes.data.data || []);
            if (vacRes.data?.success) setVacations(vacRes.data.data || []);
            if (lvRes.data?.success) setLeaves(lvRes.data.data || []);
            if (provRes.data?.success) setProviders(provRes.data.data || []);
            if (invRes.data?.success) setInvoices(invRes.data.data || []);
            if (alertRes.data?.success) setAlerts(alertRes.data.data || []);
            if (sumRes.data?.success) setSummary(sumRes.data.data || null);
        } catch (err) {
            console.error('Error loading payroll ERP data', err);
        } finally {
            setIsLoading(false);
        }
    }, [fromDate, toDate]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const activeEmployees = employees.filter((e) => e.isActive);
    const selectedPayEmp = activeEmployees.find((e) => e.id === Number(payEmployeeId)) || null;

    // Authoritative backend preview (tenure, unpaid leaves -> daysWorked, IR 2027, 2026/2027 split)
    const loadEmployeePreview = useCallback(async (empId: string, refDate: string, mode: PaymentMode) => {
        if (!empId) {
            setPreview(null);
            setPayBase('');
            setSingleAmount('');
            return;
        }
        setIsLoadingPreview(true);
        try {
            const res = await apiClient.get(`/payroll/employees/${empId}/benefits-preview`, {
                params: { date: refDate },
            });
            if (res.data?.success && res.data.data) {
                const pv: BenefitsPreview = res.data.data;
                setPreview(pv);

                if (mode === 'ROL_REGULAR') {
                    setPayDaysWorked(String(pv.suggestedDaysWorked ?? 30));
                    setPayBase(pv.suggestedRegularBase > 0 ? formatMoneyOnBlur(pv.suggestedRegularBase) : '');
                    setAutoCalcIess(pv.iessAffiliated);
                    setAutoCalcMonthlyBenefits(pv.monthlyizeBenefits);
                    setPayAutoDeductAdvances(pv.pendingAdvancesTotal > 0);
                    setPayAutoDeductLoans(pv.monthlyLoanInstallment > 0);
                } else if (mode === 'DECIMO_TERCERO') {
                    setSingleAmount(pv.suggestedDecimo13 > 0 ? formatMoneyOnBlur(pv.suggestedDecimo13) : '');
                } else if (mode === 'DECIMO_CUARTO') {
                    setSingleAmount(pv.suggestedDecimo14 > 0 ? formatMoneyOnBlur(pv.suggestedDecimo14) : '');
                } else if (mode === 'ADELANTO') {
                    setSingleAmount('');
                    setPayMethod('EFECTIVO');
                }
            }
        } catch (err) {
            console.error('Error loading benefits preview', err);
        } finally {
            setIsLoadingPreview(false);
        }
    }, []);

    useEffect(() => {
        loadEmployeePreview(payEmployeeId, payDate, payMode);
    }, [payEmployeeId, payDate, payMode, loadEmployeePreview]);

    const handleModeChange = (nextMode: PaymentMode) => {
        setPayMode(nextMode);
        setPayHours('');
        setPayHourly('');
        setPayCommissions('');
        setPayBonuses('');
        setPayNightHours('');
        setPaySup50Hours('');
        setPaySup100Hours('');
        setPayExtra100Hours('');
        setPayOvertimeManual('');
        setPayIessManual('');
        setPayOtherDed('');
        setPayNotes('');
        setPayMethod(nextMode === 'ADELANTO' ? 'EFECTIVO' : 'TRANSFERENCIA');
        setPayPeriod(nextMode === 'DECIMO_TERCERO' || nextMode === 'DECIMO_CUARTO' || nextMode === 'UTILIDADES'
            ? payDate.slice(0, 4)
            : payDate.slice(0, 7));
    };

    const handleHoursChange = (val: string) => {
        setPayHours(normalizeMoneyInput(val));
        const hrs = parseMoneyInput(val);
        if (hrs !== null && selectedPayEmp?.hourlyRate) {
            setPayHourly(formatMoneyOnBlur(hrs * selectedPayEmp.hourlyRate));
        }
    };

    const handleDaysWorkedChange = (val: string) => {
        setPayDaysWorked(val);
        const days = Math.min(30, Math.max(0, Number(val) || 0));
        if (selectedPayEmp && selectedPayEmp.paymentScheme !== 'QUINCENAL' && selectedPayEmp.baseSalary > 0) {
            setPayBase(formatMoneyOnBlur(round2((selectedPayEmp.baseSalary * days) / 30)));
        }
    };

    const handleCalculateProfitSharing = async () => {
        const profit = parseMoneyInput(companyAnnualProfit);
        if (profit === null || profit <= 0) return alert('Ingresa la utilidad neta anual de la empresa.');
        setIsLoadingProfit(true);
        try {
            const year = Number(payPeriod.slice(0, 4)) || new Date().getFullYear();
            const res = await apiClient.get('/payroll/utilidades/preview', {
                params: { fiscalYear: year, companyNetProfit: profit },
            });
            if (res.data?.success) setProfitPreview(res.data.data);
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo calcular el reparto de utilidades'));
        } finally {
            setIsLoadingProfit(false);
        }
    };

    // Live exact Regular Payroll math (synchronized with EcuadorPayrollCalculator — Sec. 7.1 & 7.3)
    const baseVal = parseMoneyInput(payBase) ?? 0;
    const hourlyVal = parseMoneyInput(payHourly) ?? 0;
    const commVal = parseMoneyInput(payCommissions) ?? 0;
    const bonusVal = parseMoneyInput(payBonuses) ?? 0;
    const salaryRef = (selectedPayEmp?.baseSalary && selectedPayEmp.baseSalary > 0) ? selectedPayEmp.baseSalary : baseVal;
    const valorHora = salaryRef / 240;

    const nightHrs = parseMoneyInput(payNightHours) ?? 0;
    const sup50Hrs = parseMoneyInput(paySup50Hours) ?? 0;
    const sup100Hrs = parseMoneyInput(paySup100Hours) ?? 0;
    const extra100Hrs = parseMoneyInput(payExtra100Hours) ?? 0;
    const manualOtVal = parseMoneyInput(payOvertimeManual) ?? 0;

    const nightAmt = round2(nightHrs * valorHora * 0.25);
    const sup50Amt = round2(sup50Hrs * valorHora * 1.5);
    const sup100Amt = round2(sup100Hrs * valorHora * 2.0);
    const extra100Amt = round2(extra100Hrs * valorHora * 2.0);
    const totalOvertimeVal = round2(nightAmt + sup50Amt + sup100Amt + extra100Amt + manualOtVal);

    const aportableIncome = round2(baseVal + hourlyVal + commVal + totalOvertimeVal);
    const effectiveSbu = preview?.sbuApplied ?? settings.sbuAmount;
    const daysWorkedNum = Math.min(30, Math.max(1, Number(payDaysWorked) || 30));
    const eligibleReserve = Boolean(preview?.eligibleForReserveFund || selectedPayEmp?.reserveFundEligible);
    const depositReserveInIess = (preview?.reserveFundMode || selectedPayEmp?.reserveFundMode) === 'FONDO_IESS';

    const calcDecimo13 = payMode === 'ROL_REGULAR' && autoCalcMonthlyBenefits ? round2(aportableIncome / 12) : 0;
    const calcDecimo14 = payMode === 'ROL_REGULAR' && autoCalcMonthlyBenefits && aportableIncome > 0
        ? (selectedPayEmp?.paymentScheme === 'QUINCENAL'
            ? round2(effectiveSbu / 24)
            : round2((effectiveSbu * (daysWorkedNum / 30)) / 12))
        : 0;
    const calcReserveFund = payMode === 'ROL_REGULAR' && autoCalcMonthlyBenefits && eligibleReserve
        ? round2(aportableIncome * (settings.reserveFundRate / 100))
        : 0;

    const calcGrossRegular = round2(aportableIncome + bonusVal + calcDecimo13 + calcDecimo14 + (depositReserveInIess ? 0 : calcReserveFund));
    const calcAdvancesDed = payAutoDeductAdvances ? (preview?.pendingAdvancesTotal ?? 0) : 0;
    const calcLoansDed = payAutoDeductLoans ? (preview?.monthlyLoanInstallment ?? 0) : 0;

    const isIessActive = payMode === 'ROL_REGULAR' && Boolean(selectedPayEmp?.iessAffiliated) && aportableIncome > 0;
    const calcIessPersonal = isIessActive && autoCalcIess
        ? round2(aportableIncome * (settings.iessPersonalRate / 100))
        : (parseMoneyInput(payIessManual) ?? 0);
    const aportaDecimosActive = Boolean(preview?.aportaDecimosActive);
    const calcDecimosIessPersonal = isIessActive && aportaDecimosActive
        ? round2((calcDecimo13 + calcDecimo14) * (settings.iessPersonalRate / 100))
        : 0;
    const calcIncomeTax = payMode === 'ROL_REGULAR' && autoCalcIr ? (preview?.suggestedMonthlyIncomeTax ?? 0) : 0;

    const calcIessPatronalBase = isIessActive ? round2(aportableIncome * (settings.iessEmployerRate / 100)) : 0;
    const calcIece = isIessActive ? round2(aportableIncome * ((settings.ieceRate ?? 0.5) / 100)) : 0;
    const calcSecap = isIessActive ? round2(aportableIncome * ((settings.secapRate ?? 0.5) / 100)) : 0;
    const calcPatronalTotal = round2(calcIessPatronalBase + calcIece + calcSecap);
    const calcDecimosIessEmployer = isIessActive && aportaDecimosActive
        ? round2((calcDecimo13 + calcDecimo14) * (settings.iessEmployerRate / 100))
        : 0;
    const calcVacProvision = aportableIncome > 0 ? round2(aportableIncome / 24) : 0;
    const calcTotalEmployerCost = round2(
        calcGrossRegular + calcPatronalTotal + calcDecimosIessEmployer + calcVacProvision + (depositReserveInIess ? calcReserveFund : 0)
    );

    const calcOtherDed = parseMoneyInput(payOtherDed) ?? 0;
    const calcNetRegular = round2(
        calcGrossRegular - calcAdvancesDed - calcLoansDed - calcIessPersonal - calcDecimosIessPersonal - calcIncomeTax - calcOtherDed
    );

    const handleSubmitPayment = async (workflowStatus: 'BORRADOR' | 'PAGADO' = 'PAGADO') => {
        if (!selectedPayEmp) return alert('Selecciona un colaborador.');

        setIsSavingPay(true);
        setToast(null);
        try {
            if (payMode === 'ADELANTO') {
                const amt = parseMoneyInput(singleAmount);
                if (amt === null || amt <= 0) {
                    setIsSavingPay(false);
                    return alert('Ingresa un monto válido para el adelanto.');
                }
                const res = await apiClient.post('/payroll/advances', {
                    employeeId: selectedPayEmp.id,
                    advanceDate: payDate,
                    amount: amt,
                    paymentMethod: payMethod,
                    notes: payNotes.trim() || null,
                });
                if (res.data?.success) {
                    setToast(`✓ Adelanto de ${fmtMoney(amt)} registrado para ${selectedPayEmp.fullName}.`);
                    setSingleAmount('');
                    setPayNotes('');
                    await fetchAll();
                    loadEmployeePreview(payEmployeeId, payDate, payMode);
                }
            } else if (payMode === 'ROL_REGULAR') {
                if (calcGrossRegular <= 0) {
                    setIsSavingPay(false);
                    return alert('Ingresa un sueldo, horas o comisión mayor a 0.');
                }
                if (calcNetRegular < 0) {
                    setIsSavingPay(false);
                    return alert('Los descuentos superan el total de ingresos.');
                }
                const res = await apiClient.post('/payroll/payments', {
                    employeeId: selectedPayEmp.id,
                    branchId: selectedPayEmp.branchId || null,
                    periodLabel: payPeriod.trim() || getCurrentPeriod(),
                    paymentType: 'ROL_REGULAR',
                    workflowStatus,
                    paymentDate: payDate,
                    daysWorked: daysWorkedNum,
                    baseAmount: baseVal,
                    hoursWorked: payHours.trim() ? parseMoneyInput(payHours) : null,
                    hourlyPay: hourlyVal,
                    commissions: commVal,
                    bonuses: bonusVal,
                    nightHours: nightHrs,
                    supplementaryHours50: sup50Hrs,
                    supplementaryHours100: sup100Hrs,
                    extraordinaryHours100: extra100Hrs,
                    overtimePay: manualOtVal,
                    autoCalculateMonthlyBenefits: autoCalcMonthlyBenefits,
                    autoDeductPendingAdvances: payAutoDeductAdvances,
                    autoDeductActiveLoans: payAutoDeductLoans,
                    autoCalculateIess: isIessActive && autoCalcIess,
                    iessDeduction: isIessActive && autoCalcIess ? null : calcIessPersonal,
                    autoCalculateIncomeTax: autoCalcIr,
                    otherDeductions: calcOtherDed,
                    paymentMethod: payMethod,
                    notes: payNotes.trim() || null,
                });
                if (res.data?.success) {
                    const created: PayrollPayment = res.data.data;
                    setToast(
                        workflowStatus === 'BORRADOR'
                            ? `✓ Borrador #${created.id} guardado para ${created.employeeName} (Neto simulado: ${fmtMoney(created.netPaid)} • Costo Empleador: ${fmtMoney(created.totalEmployerCost)}).`
                            : `✓ Rol Regular #${created.id} pagado para ${created.employeeName} — Neto: ${fmtMoney(created.netPaid)} • Costo Real: ${fmtMoney(created.totalEmployerCost)}.`
                    );
                    setPayHours('');
                    setPayHourly('');
                    setPayCommissions('');
                    setPayBonuses('');
                    setPayNightHours('');
                    setPaySup50Hours('');
                    setPaySup100Hours('');
                    setPayExtra100Hours('');
                    setPayOvertimeManual('');
                    setPayOtherDed('');
                    setPayNotes('');
                    await fetchAll();
                    loadEmployeePreview(payEmployeeId, payDate, payMode);
                }
            } else {
                const amt = parseMoneyInput(singleAmount);
                if (amt === null || amt <= 0) {
                    setIsSavingPay(false);
                    return alert(`Ingresa un monto válido para ${paymentTypeLabel(payMode)}.`);
                }
                const res = await apiClient.post('/payroll/payments', {
                    employeeId: selectedPayEmp.id,
                    branchId: selectedPayEmp.branchId || null,
                    periodLabel: payPeriod.trim() || payDate.slice(0, 4),
                    paymentType: payMode,
                    workflowStatus: 'PAGADO',
                    paymentDate: payDate,
                    baseAmount: 0,
                    decimoTerceroAmount: payMode === 'DECIMO_TERCERO' ? amt : 0,
                    decimoCuartoAmount: payMode === 'DECIMO_CUARTO' ? amt : 0,
                    profitSharingAmount: payMode === 'UTILIDADES' ? amt : 0,
                    autoCalculateMonthlyBenefits: false,
                    autoDeductPendingAdvances: false,
                    autoCalculateIess: false,
                    paymentMethod: payMethod,
                    notes: payNotes.trim() || null,
                });
                if (res.data?.success) {
                    const created: PayrollPayment = res.data.data;
                    setToast(`✓ ${paymentTypeLabel(payMode)} #${created.id} registrado para ${created.employeeName} (${fmtMoney(created.netPaid)}).`);
                    setPayNotes('');
                    await fetchAll();
                }
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo registrar el pago'));
        } finally {
            setIsSavingPay(false);
        }
    };

    const handleApprovePayment = async (p: PayrollPayment) => {
        try {
            const res = await apiClient.put(`/payroll/payments/${p.id}/approve`);
            if (res.data?.success) {
                setToast(`✓ Rol #${p.id} de ${p.employeeName} aprobado.`);
                fetchAll();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo aprobar el rol'));
        }
    };

    const handleMarkPaid = async (p: PayrollPayment) => {
        if (!confirm(`¿Confirmar pago efectivo de ${fmtMoney(p.netPaid)} a ${p.employeeName}? Se registrará en caja/egresos y se descontarán adelantos/cuotas.`)) return;
        try {
            const res = await apiClient.put(`/payroll/payments/${p.id}/pay`, {
                paymentMethod: p.paymentMethod || 'TRANSFERENCIA',
                paymentDate: todayIso,
            });
            if (res.data?.success) {
                setToast(`✓ Rol #${p.id} liquidado (${fmtMoney(p.netPaid)}) y contabilizado.`);
                fetchAll();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo liquidar el rol'));
        }
    };

    const handleCancelPayment = async (p: PayrollPayment) => {
        if (!confirm(`¿Anular ${paymentTypeLabel(p.paymentType)} #${p.id} de ${p.employeeName} (${fmtMoney(p.netPaid)})?`)) return;
        try {
            const res = await apiClient.put(`/payroll/payments/${p.id}/cancel`);
            if (res.data?.success) {
                setToast(`Comprobante #${p.id} anulado.`);
                fetchAll();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo anular el pago'));
        }
    };

    const handleCancelAdvance = async (a: PayrollAdvance) => {
        if (!confirm(`¿Anular el adelanto de ${fmtMoney(a.amount)} de ${a.employeeName}?`)) return;
        try {
            const res = await apiClient.put(`/payroll/advances/${a.id}/cancel`);
            if (res.data?.success) fetchAll();
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo anular el adelanto'));
        }
    };

    // Employees CRUD
    const handleCreateEmployee = async () => {
        if (!empName.trim()) return alert('El nombre completo es obligatorio.');
        try {
            const res = await apiClient.post('/payroll/employees', {
                fullName: empName.trim(),
                documentId: empDoc.trim() || null,
                position: empPosition,
                hireDate: empHireDate || todayIso,
                phone: empPhone.trim() || null,
                emergencyContact: empEmergency.trim() || null,
                branchId: empBranchId ? Number(empBranchId) : null,
                paymentScheme: empScheme,
                contractType: empContractType,
                baseSalary: parseMoneyInput(empSalary) ?? 0,
                hourlyRate: empHourlyRate.trim() ? parseMoneyInput(empHourlyRate) : null,
                familyDependentsCount: Math.max(0, Number(empDependents) || 0),
                projectedAnnualExpenses: parseMoneyInput(empProjExpenses) ?? 0,
                iessAffiliated: empIess,
                monthlyizeBenefits: empMonthlyize,
                reserveFundMode: empReserveMode,
                bankAccountInfo: empBank.trim() || null,
                notes: empNotes.trim() || null,
            });
            if (res.data?.success) {
                setToast(`✓ Colaborador "${empName.trim()}" registrado.`);
                setEmpName('');
                setEmpDoc('');
                setEmpPhone('');
                setEmpEmergency('');
                setEmpSalary('');
                setEmpHourlyRate('');
                setEmpDependents('0');
                setEmpProjExpenses('');
                setEmpIess(false);
                setEmpMonthlyize(false);
                setEmpBank('');
                setEmpNotes('');
                fetchAll();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'No se pudo crear el colaborador'));
        }
    };

    const handleSaveEditEmployee = async () => {
        if (!editingEmp) return;
        try {
            const res = await apiClient.put(`/payroll/employees/${editingEmp.id}`, {
                fullName: editingEmp.fullName,
                documentId: editingEmp.documentId,
                position: editingEmp.position,
                hireDate: editingEmp.hireDate || todayIso,
                phone: editingEmp.phone,
                emergencyContact: editingEmp.emergencyContact,
                paymentScheme: editingEmp.paymentScheme,
                contractType: editingEmp.contractType || 'INDEFINIDO',
                baseSalary: parseMoneyInput(editingEmp.baseSalary) ?? 0,
                hourlyRate: editingEmp.hourlyRate != null ? parseMoneyInput(editingEmp.hourlyRate) : null,
                familyDependentsCount: Math.max(0, Number(editingEmp.familyDependentsCount) || 0),
                projectedAnnualExpenses: parseMoneyInput(editingEmp.projectedAnnualExpenses) ?? 0,
                iessAffiliated: editingEmp.iessAffiliated,
                monthlyizeBenefits: editingEmp.monthlyizeBenefits,
                reserveFundMode: editingEmp.reserveFundMode || 'ROL_MENSUAL',
                bankAccountInfo: editingEmp.bankAccountInfo,
                notes: editingEmp.notes,
                isActive: editingEmp.isActive,
            });
            if (res.data?.success) {
                setEditingEmp(null);
                fetchAll();
            }
        } catch (err: unknown) {
            alert(getApiError(err, 'Error actualizando colaborador'));
        }
    };

    const handleToggleEmployee = async (e: Employee) => {
        try {
            await apiClient.put(`/payroll/employees/${e.id}`, { isActive: !e.isActive });
            fetchAll();
        } catch {
            alert('No se pudo actualizar el estado');
        }
    };

    type UnifiedRow =
        | { kind: 'PAYMENT'; date: string; id: number; data: PayrollPayment }
        | { kind: 'ADVANCE'; date: string; id: number; data: PayrollAdvance };

    const unifiedHistory: UnifiedRow[] = [
        ...payments.map((p) => ({ kind: 'PAYMENT' as const, date: p.paymentDate, id: p.id, data: p })),
        ...advances.map((a) => ({ kind: 'ADVANCE' as const, date: a.advanceDate, id: a.id, data: a })),
    ]
        .filter((row) => {
            if (historyFilter === 'ALL') return true;
            if (historyFilter === 'ADELANTO') return row.kind === 'ADVANCE';
            if (historyFilter === 'ROL_REGULAR') return row.kind === 'PAYMENT' && row.data.paymentType === 'ROL_REGULAR';
            return row.kind === 'PAYMENT' && row.data.paymentType !== 'ROL_REGULAR';
        })
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

    const criticalAlertsCount = alerts.filter((a) => a.severity === 'CRITICAL').length;
    const activeLoansCount = loans.filter((l) => l.status === 'ACTIVO').length;
    const pendingInvoicesCount = invoices.filter((i) => i.paymentStatus !== 'PAGADA' && i.paymentStatus !== 'ANULADA').length;

    return (
        <div>
            {/* Header */}
            <div className="flex-between" style={{ marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                    <h1 className="page-title" style={{ marginBottom: '4px' }}>Nómina, Honorarios y Talento Humano (Ecuador)</h1>
                    <p className="page-subtitle" style={{ margin: 0 }}>
                        Motor decimal exacto (IESS + IECE/SECAP, horas /240, IR 2027, Utilidades 10%/5%, Finiquitos) y Honorarios con Retenciones SRI
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                    {alerts.length > 0 && (
                        <button
                            className="btn-outline"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                borderColor: criticalAlertsCount > 0 ? '#dc2626' : '#d97706',
                                color: criticalAlertsCount > 0 ? '#dc2626' : '#b45309',
                            }}
                            onClick={() => setShowAlerts((s) => !s)}
                        >
                            <Bell size={15} /> Obligaciones y Alertas ({alerts.length})
                        </button>
                    )}
                    <button className="btn-outline" onClick={fetchAll} disabled={isLoading} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <RefreshCw size={15} className={isLoading ? 'spin-icon' : ''} /> Actualizar
                    </button>
                </div>
            </div>

            {/* Toast */}
            {toast && (
                <div style={{ marginBottom: '14px', padding: '11px 15px', borderRadius: '8px', backgroundColor: '#dcfce7', border: '1px solid #86efac', color: '#166534', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}><CheckCircle2 size={17} /> {toast}</span>
                    <button className="btn-outline" style={{ padding: '4px 8px', fontSize: '0.76rem' }} onClick={() => setToast(null)}>OK</button>
                </div>
            )}

            {/* Legal Obligations Calendar & Compliance Alerts Banner (Sec. 12 & 8.4) */}
            {showAlerts && alerts.length > 0 && (
                <div className="card" style={{ marginBottom: '16px', padding: '12px 14px', borderLeft: `4px solid ${criticalAlertsCount > 0 ? '#dc2626' : '#f59e0b'}` }}>
                    <div className="flex-between" style={{ marginBottom: '8px' }}>
                        <strong style={{ fontSize: '0.86rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <AlertTriangle size={16} color={criticalAlertsCount > 0 ? '#dc2626' : '#d97706'} />
                            Alertas Legales y Calendario de Obligaciones ({alerts.length})
                        </strong>
                        <button className="btn-outline" style={{ padding: '2px 8px', fontSize: '0.73rem' }} onClick={() => setShowAlerts(false)}>Ocultar</button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '8px' }}>
                        {alerts.slice(0, 6).map((al, idx) => (
                            <div
                                key={`${al.code}-${idx}`}
                                style={{
                                    padding: '8px 10px',
                                    borderRadius: '6px',
                                    fontSize: '0.79rem',
                                    backgroundColor: al.severity === 'CRITICAL' ? '#fef2f2' : al.severity === 'WARNING' ? '#fffbeb' : '#eff6ff',
                                    border: `1px solid ${al.severity === 'CRITICAL' ? '#fca5a5' : al.severity === 'WARNING' ? '#fcd34d' : '#bfdbfe'}`,
                                    color: al.severity === 'CRITICAL' ? '#991b1b' : al.severity === 'WARNING' ? '#92400e' : '#1e3a8a',
                                }}
                            >
                                <div style={{ fontWeight: 700 }}>{al.title} <span style={{ opacity: 0.75, fontWeight: 500 }}>[{al.code}]</span></div>
                                <div style={{ marginTop: '2px' }}>{al.message}</div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* KPIs */}
            <div className="grid-cols-4" style={{ marginBottom: '18px' }}>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #dc2626' }}>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Pagado Neto ({summary?.paymentCount || 0})</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#dc2626', marginTop: '3px' }}>{fmtMoney(summary?.totalNetPaid)}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Costo Empleador: <strong>{fmtMoney(summary?.totalEmployerCost)}</strong></div>
                </div>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #2563eb' }}>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Planilla IESS + IECE/SECAP</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1d4ed8', marginTop: '3px' }}>{fmtMoney(summary?.totalIessPayable)}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Pers: {fmtMoney(summary?.totalEmployeeIess)} • Patr: {fmtMoney(summary?.totalEmployerIess)}</div>
                </div>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #16a34a' }}>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Beneficios de Ley e IR</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#16a34a', marginTop: '3px' }}>{fmtMoney(summary?.totalLegalBenefits)}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Retención IR 2027: {fmtMoney(summary?.totalIncomeTax)}</div>
                </div>
                <div className="card" style={{ margin: 0, borderLeft: '4px solid #d97706' }}>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Adelantos / Préstamos Activos</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#b45309', marginTop: '3px' }}>{fmtMoney(summary?.pendingAdvancesTotal)}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Préstamos activos: {activeLoansCount} • Equipo: {activeEmployees.length}</div>
                </div>
            </div>

            {/* 6 Clean ERP Tabs */}
            <div style={{ display: 'flex', gap: '6px', marginBottom: '18px', borderBottom: '1px solid var(--border-color)', overflowX: 'auto' }}>
                {([
                    { id: 'PAYMENTS', label: 'Pagos de Nómina', icon: <Wallet size={15} /> },
                    { id: 'HONORARIOS', label: `Honorarios / Facturas (${pendingInvoicesCount > 0 ? `${pendingInvoicesCount} pend.` : providers.length})`, icon: <FileSpreadsheet size={15} /> },
                    { id: 'VACATIONS', label: `Vacaciones y Permisos`, icon: <Palmtree size={15} /> },
                    { id: 'LOANS', label: `Préstamos y Finiquitos (${activeLoansCount})`, icon: <Landmark size={15} /> },
                    { id: 'EMPLOYEES', label: `Personal (${activeEmployees.length})`, icon: <UserCheck size={15} /> },
                    { id: 'SETTINGS', label: `Parámetros (SBU $${settings.sbuAmount})`, icon: <SlidersHorizontal size={15} /> },
                ] as const).map((t) => (
                    <button
                        key={t.id}
                        className="btn-outline"
                        style={{
                            border: 'none',
                            borderRadius: 0,
                            borderBottom: activeTab === t.id ? '3px solid var(--primary-color)' : '3px solid transparent',
                            color: activeTab === t.id ? 'var(--primary-color)' : 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            whiteSpace: 'nowrap',
                            fontSize: '0.84rem',
                        }}
                        onClick={() => setActiveTab(t.id)}
                    >
                        {t.icon} {t.label}
                    </button>
                ))}
            </div>

            {/* =================================================================
                TAB 1: UNIFIED PAYMENTS (ADAPTIVE FORM + WORKFLOW)
               ================================================================= */}
            {activeTab === 'PAYMENTS' && (
                <div>
                    <div className="card" style={{ marginBottom: '20px' }}>
                        {/* Step 1: Payment Concept */}
                        <div style={{ marginBottom: '14px' }}>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '7px' }}>
                                1. Concepto de Pago
                            </label>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                {([
                                    { id: 'ROL_REGULAR', label: 'Rol Regular (Sueldo)' },
                                    { id: 'ADELANTO', label: 'Adelanto / Quincena' },
                                    { id: 'DECIMO_TERCERO', label: 'Décimo 13°' },
                                    { id: 'DECIMO_CUARTO', label: 'Décimo 14°' },
                                    { id: 'UTILIDADES', label: 'Utilidades (10% / 5%)' },
                                ] as const).map((m) => (
                                    <button
                                        key={m.id}
                                        type="button"
                                        className={payMode === m.id ? 'btn-primary' : 'btn-outline'}
                                        style={{ padding: '7px 13px', fontSize: '0.83rem' }}
                                        onClick={() => handleModeChange(m.id)}
                                    >
                                        {m.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Step 2: Select Employee + Date + Period + Method */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '10px', marginBottom: '12px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>2. Colaborador *</label>
                                <select className="form-input" style={{ margin: 0 }} value={payEmployeeId} onChange={(e) => setPayEmployeeId(e.target.value)}>
                                    <option value="">Selecciona empleado / entrenador...</option>
                                    {activeEmployees.map((e) => (
                                        <option key={e.id} value={e.id}>
                                            {e.fullName} — {e.position} ({fmtMoney(e.baseSalary)})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Fecha de Pago</label>
                                <input type="date" className="form-input" style={{ margin: 0 }} value={payDate} onChange={(e) => setPayDate(e.target.value)} />
                            </div>
                            {payMode !== 'ADELANTO' && (
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Período</label>
                                    <input className="form-input" style={{ margin: 0 }} value={payPeriod} onChange={(e) => setPayPeriod(e.target.value)} />
                                </div>
                            )}
                            <div>
                                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Método de Pago</label>
                                <select className="form-input" style={{ margin: 0 }} value={payMethod} onChange={(e) => setPayMethod(e.target.value as 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA')}>
                                    <option value="TRANSFERENCIA">Transferencia</option>
                                    <option value="EFECTIVO">Efectivo (sale de gaveta)</option>
                                    <option value="TARJETA">Tarjeta</option>
                                </select>
                            </div>
                        </div>

                        {/* Context Card */}
                        {selectedPayEmp && preview && (
                            <div style={{ padding: '10px 13px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '12px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', fontSize: '0.81rem' }}>
                                <span><strong>Ingreso:</strong> {preview.hireDate} ({preview.tenureLabel})</span>
                                <span>•</span>
                                <span><strong>Base:</strong> {fmtMoney(preview.baseSalary)} (Valor hora /240: <strong>{fmtMoney(preview.hourlyReference240)}</strong>)</span>
                                <span>•</span>
                                <span><strong>Cargas:</strong> {preview.familyDependentsCount}</span>
                                <span>•</span>
                                <span><strong>SBU vigencia:</strong> {fmtMoney(effectiveSbu)}</span>
                                <span className={`badge ${preview.iessAffiliated ? 'success' : 'dark'}`} style={{ fontSize: '0.7rem' }}>
                                    {preview.iessAffiliated ? `IESS ${settings.iessPersonalRate}% / ${(settings.iessEmployerRate + (settings.ieceRate ?? 0.5) + (settings.secapRate ?? 0.5)).toFixed(2)}%` : 'Sin IESS'}
                                </span>
                                {preview.aportaDecimosActive && (
                                    <span className="badge danger" style={{ fontSize: '0.7rem' }}>APORTA_DECIMOS ACTIVO</span>
                                )}
                                {preview.unpaidLeaveDaysInMonth > 0 && (
                                    <span className="badge" style={{ backgroundColor: '#f59e0b', color: '#fff', fontSize: '0.7rem' }}>
                                        Permisos sin sueldo en mes: {preview.unpaidLeaveDaysInMonth}d → {preview.suggestedDaysWorked}/30 días
                                    </span>
                                )}
                                {isLoadingPreview && <span className="text-muted">Recalculando...</span>}
                            </div>
                        )}

                        {/* ADAPTIVE BODY A: ROL REGULAR */}
                        {selectedPayEmp && payMode === 'ROL_REGULAR' && (
                            <>
                                {((preview?.pendingAdvancesTotal ?? 0) > 0 || (preview?.monthlyLoanInstallment ?? 0) > 0) && (
                                    <div style={{ padding: '9px 13px', borderRadius: '8px', backgroundColor: '#fffbeb', border: '1px solid #f59e0b', marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', fontSize: '0.82rem', color: '#92400e' }}>
                                        {(preview?.pendingAdvancesTotal ?? 0) > 0 && (
                                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: 600 }}>
                                                <input type="checkbox" checked={payAutoDeductAdvances} onChange={(e) => setPayAutoDeductAdvances(e.target.checked)} />
                                                Descontar adelantos pendientes: {fmtMoney(preview?.pendingAdvancesTotal)}
                                            </label>
                                        )}
                                        {(preview?.monthlyLoanInstallment ?? 0) > 0 && (
                                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: 600 }}>
                                                <input type="checkbox" checked={payAutoDeductLoans} onChange={(e) => setPayAutoDeductLoans(e.target.checked)} />
                                                Descontar cuota préstamos/IESS: {fmtMoney(preview?.monthlyLoanInstallment)} (saldo {fmtMoney(preview?.activeLoansBalance)})
                                            </label>
                                        )}
                                    </div>
                                )}

                                {/* Base Income Row */}
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '9px', marginBottom: '10px' }}>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Días Trabajados</label>
                                        <input className="form-input" style={{ margin: 0 }} type="number" min={1} max={30} value={payDaysWorked} onChange={(e) => handleDaysWorkedChange(e.target.value)} />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Sueldo Base ($)</label>
                                        <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" value={payBase} onChange={(e) => setPayBase(normalizeMoneyInput(e.target.value))} onBlur={() => setPayBase((p) => formatMoneyOnBlur(p))} />
                                    </div>
                                    {(selectedPayEmp.paymentScheme === 'POR_HORA' || selectedPayEmp.hourlyRate) && (
                                        <>
                                            <div>
                                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Horas ({fmtMoney(selectedPayEmp.hourlyRate)}/h)</label>
                                                <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" placeholder="0" value={payHours} onChange={(e) => handleHoursChange(e.target.value)} />
                                            </div>
                                            <div>
                                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Pago Horas ($)</label>
                                                <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" value={payHourly} onChange={(e) => setPayHourly(normalizeMoneyInput(e.target.value))} onBlur={() => setPayHourly((p) => formatMoneyOnBlur(p))} />
                                            </div>
                                        </>
                                    )}
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Comisiones ($)</label>
                                        <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" placeholder="0.00" value={payCommissions} onChange={(e) => setPayCommissions(normalizeMoneyInput(e.target.value))} onBlur={() => setPayCommissions((p) => formatMoneyOnBlur(p))} />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Bonos no gravados ($)</label>
                                        <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" placeholder="0.00" value={payBonuses} onChange={(e) => setPayBonuses(normalizeMoneyInput(e.target.value))} onBlur={() => setPayBonuses((p) => formatMoneyOnBlur(p))} />
                                    </div>
                                </div>

                                {/* Legal Overtime & Night Surcharges (/240 — Sec. 7.1 & 7.3) */}
                                <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '10px' }}>
                                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '6px' }}>
                                        Recargos Nocturnos y Horas Adicionales (Cálculo legal valor_hora = sueldo / 240 = {fmtMoney(valorHora)})
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '8px' }}>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: '3px' }}>H. Nocturnas (+25%) → {fmtMoney(nightAmt)}</label>
                                            <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" placeholder="0 h" value={payNightHours} onChange={(e) => setPayNightHours(normalizeMoneyInput(e.target.value))} />
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: '3px' }}>H. Suplem. (+50%) → {fmtMoney(sup50Amt)}</label>
                                            <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" placeholder="0 h" value={paySup50Hours} onChange={(e) => setPaySup50Hours(normalizeMoneyInput(e.target.value))} />
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: '3px' }}>H. Suplem. (+100%) → {fmtMoney(sup100Amt)}</label>
                                            <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" placeholder="0 h" value={paySup100Hours} onChange={(e) => setPaySup100Hours(normalizeMoneyInput(e.target.value))} />
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: '3px' }}>H. Extraord. (+100%) → {fmtMoney(extra100Amt)}</label>
                                            <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" placeholder="0 h" value={payExtra100Hours} onChange={(e) => setPayExtra100Hours(normalizeMoneyInput(e.target.value))} />
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: '3px' }}>Otro Recargo Manual ($)</label>
                                            <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" placeholder="0.00" value={payOvertimeManual} onChange={(e) => setPayOvertimeManual(normalizeMoneyInput(e.target.value))} onBlur={() => setPayOvertimeManual((p) => formatMoneyOnBlur(p))} />
                                        </div>
                                    </div>
                                </div>

                                {/* Monthlyized Benefits */}
                                <div style={{ padding: '9px 12px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '10px' }}>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}>
                                        <input type="checkbox" checked={autoCalcMonthlyBenefits} onChange={(e) => setAutoCalcMonthlyBenefits(e.target.checked)} />
                                        Incluir beneficios mensualizados en este rol (Décimo 13°, Décimo 14°{eligibleReserve ? ` y Fondos de Reserva ${settings.reserveFundRate}% (${depositReserveInIess ? 'al IESS' : 'en rol'})` : ''})
                                    </label>
                                    {autoCalcMonthlyBenefits && (
                                        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '6px', fontSize: '0.81rem', color: '#166534' }}>
                                            <span>13°: <strong>+{fmtMoney(calcDecimo13)}</strong></span>
                                            <span>14° (SBU {fmtMoney(effectiveSbu)}): <strong>+{fmtMoney(calcDecimo14)}</strong></span>
                                            {eligibleReserve && <span>Fondos Reserva: <strong>{depositReserveInIess ? `${fmtMoney(calcReserveFund)} (IESS)` : `+${fmtMoney(calcReserveFund)}`}</strong></span>}
                                        </div>
                                    )}
                                </div>

                                {/* Deductions, IESS & IR 2027 */}
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '9px', marginBottom: '10px', alignItems: 'end' }}>
                                    <div>
                                        <div className="flex-between" style={{ marginBottom: '3px' }}>
                                            <label style={{ fontSize: '0.74rem', fontWeight: 600 }}>IESS Personal ({settings.iessPersonalRate}%)</label>
                                            {isIessActive && (
                                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.72rem', color: '#1d4ed8', fontWeight: 600, cursor: 'pointer' }}>
                                                    <input type="checkbox" checked={autoCalcIess} onChange={(e) => setAutoCalcIess(e.target.checked)} /> Auto
                                                </label>
                                            )}
                                        </div>
                                        <input
                                            className="form-input"
                                            style={{ margin: 0, backgroundColor: isIessActive && autoCalcIess ? '#eff6ff' : '#fff', fontWeight: isIessActive ? 700 : 400 }}
                                            type="text"
                                            inputMode="decimal"
                                            disabled={isIessActive && autoCalcIess}
                                            value={isIessActive && autoCalcIess ? calcIessPersonal.toFixed(2) : payIessManual}
                                            onChange={(e) => setPayIessManual(normalizeMoneyInput(e.target.value))}
                                            onBlur={() => setPayIessManual((p) => formatMoneyOnBlur(p))}
                                            placeholder="0.00"
                                        />
                                    </div>
                                    <div>
                                        <div className="flex-between" style={{ marginBottom: '3px' }}>
                                            <label style={{ fontSize: '0.74rem', fontWeight: 600 }}>Retención IR 2027</label>
                                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.72rem', color: '#1d4ed8', fontWeight: 600, cursor: 'pointer' }}>
                                                <input type="checkbox" checked={autoCalcIr} onChange={(e) => setAutoCalcIr(e.target.checked)} /> Auto
                                            </label>
                                        </div>
                                        <input className="form-input" style={{ margin: 0, backgroundColor: '#f8fafc', fontWeight: 700 }} disabled value={calcIncomeTax.toFixed(2)} />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Otros Descuentos ($)</label>
                                        <input className="form-input" style={{ margin: 0 }} type="text" inputMode="decimal" placeholder="0.00" value={payOtherDed} onChange={(e) => setPayOtherDed(normalizeMoneyInput(e.target.value))} onBlur={() => setPayOtherDed((p) => formatMoneyOnBlur(p))} />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Observaciones</label>
                                        <input className="form-input" style={{ margin: 0 }} placeholder="Comprobante / nota..." value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
                                    </div>
                                </div>

                                {/* Employer Real Cost Breakdown (Caso 7.3) */}
                                <div style={{ padding: '9px 12px', borderRadius: '6px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontSize: '0.8rem', marginBottom: '12px', lineHeight: 1.5 }}>
                                    <strong>Base aportable: {fmtMoney(aportableIncome)}</strong> •{' '}
                                    {isIessActive && (
                                        <>
                                            Patronal + IECE + SECAP: <strong>{fmtMoney(calcPatronalTotal)}</strong>
                                            {calcDecimosIessEmployer > 0 && <> • Patronal Décimos: <strong>{fmtMoney(calcDecimosIessEmployer)}</strong></>} •{' '}
                                        </>
                                    )}
                                    Provisión Vacaciones (/24): <strong>{fmtMoney(calcVacProvision)}</strong> &nbsp;|&nbsp;
                                    <strong>Costo Mensual Real Empleador: {fmtMoney(calcTotalEmployerCost)}</strong>
                                </div>

                                <div className="flex-between" style={{ paddingTop: '12px', borderTop: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '12px' }}>
                                    <div style={{ fontSize: '0.84rem' }}>
                                        Bruto: <strong>{fmtMoney(calcGrossRegular)}</strong> − Desc: <strong style={{ color: '#b45309' }}>{fmtMoney(calcAdvancesDed + calcLoansDed + calcIessPersonal + calcDecimosIessPersonal + calcIncomeTax + calcOtherDed)}</strong>
                                        <div style={{ fontSize: '1.35rem', fontWeight: 900, color: calcNetRegular < 0 ? '#dc2626' : '#16a34a', marginTop: '2px' }}>
                                            Neto a Recibir: {fmtMoney(calcNetRegular)}
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                        <button className="btn-outline" style={{ padding: '11px 16px' }} onClick={() => handleSubmitPayment('BORRADOR')} disabled={isSavingPay}>
                                            Guardar Borrador
                                        </button>
                                        <button className="btn-primary" style={{ padding: '11px 20px', gap: '6px' }} onClick={() => handleSubmitPayment('PAGADO')} disabled={isSavingPay}>
                                            <Plus size={16} /> {isSavingPay ? 'Guardando...' : 'Registrar Rol Pagado'}
                                        </button>
                                    </div>
                                </div>
                            </>
                        )}

                        {/* ADAPTIVE BODY B: ADELANTO */}
                        {selectedPayEmp && payMode === 'ADELANTO' && (
                            <div style={{ paddingTop: '6px' }}>
                                <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: '12px', marginBottom: '12px' }}>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Monto Adelanto ($) *</label>
                                        <input className="form-input" style={{ margin: 0, fontWeight: 700, fontSize: '1.08rem' }} type="text" inputMode="decimal" placeholder="0.00" value={singleAmount} onChange={(e) => setSingleAmount(normalizeMoneyInput(e.target.value))} onBlur={() => setSingleAmount((p) => formatMoneyOnBlur(p))} />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Motivo / Nota</label>
                                        <input className="form-input" style={{ margin: 0 }} placeholder="Ej. Adelanto primera quincena" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
                                    </div>
                                </div>
                                <div className="flex-between" style={{ paddingTop: '10px', borderTop: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '10px' }}>
                                    <span className="text-muted" style={{ fontSize: '0.82rem' }}>Sale de caja hoy y se descontará automáticamente en su próximo rol sin duplicar el egreso.</span>
                                    <button className="btn-primary" style={{ padding: '10px 20px', gap: '6px' }} onClick={() => handleSubmitPayment('PAGADO')} disabled={isSavingPay}>
                                        <Plus size={16} /> Registrar Adelanto
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* ADAPTIVE BODY C: DECIMO 13, DECIMO 14, UTILIDADES */}
                        {(payMode === 'DECIMO_TERCERO' || payMode === 'DECIMO_CUARTO' || payMode === 'UTILIDADES') && (
                            <div style={{ paddingTop: '4px' }}>
                                {payMode === 'DECIMO_TERCERO' && preview && (
                                    <div style={{ padding: '11px 13px', borderRadius: '8px', backgroundColor: '#f0fdf4', border: '1px solid #86efac', marginBottom: '12px', fontSize: '0.83rem', color: '#166534' }}>
                                        <div><strong>Décimo 13°</strong> • Período: <strong>{preview.decimo13PeriodLabel}</strong> ({preview.decimo13MonthsWorked} meses / {preview.decimo13DaysWorked} días)</div>
                                        <div style={{ marginTop: '3px' }}>
                                            Devengo separado corte 2027 (Sec. 5.1): Pre-2027 <strong>{fmtMoney(preview.decimo13PreCutoffAmount)}</strong> • Post-2027 <strong>{fmtMoney(preview.decimo13PostCutoffAmount)}</strong> • Sugerido total: <strong>{fmtMoney(preview.suggestedDecimo13)}</strong>
                                        </div>
                                    </div>
                                )}
                                {payMode === 'DECIMO_CUARTO' && preview && (
                                    <div style={{ padding: '11px 13px', borderRadius: '8px', backgroundColor: '#f0fdf4', border: '1px solid #86efac', marginBottom: '12px', fontSize: '0.83rem', color: '#166534' }}>
                                        <div><strong>Décimo 14°</strong> • {preview.decimo14Region === 'COSTA_GALAPAGOS' ? 'Costa / Galápagos' : 'Sierra / Oriente'} ({preview.decimo14PeriodLabel}) • SBU {fmtMoney(effectiveSbu)}</div>
                                        <div style={{ marginTop: '3px' }}>
                                            Devengo separado corte 2027 (Criterio 5): Pre-2027 <strong>{fmtMoney(preview.decimo14PreCutoffAmount)}</strong> • Post-2027 <strong>{fmtMoney(preview.decimo14PostCutoffAmount)}</strong> • Sugerido total: <strong>{fmtMoney(preview.suggestedDecimo14)}</strong>
                                        </div>
                                    </div>
                                )}
                                {payMode === 'UTILIDADES' && (
                                    <div style={{ padding: '12px 14px', borderRadius: '8px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', marginBottom: '12px', fontSize: '0.83rem', color: '#1e3a8a' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                            <strong>Reparto Legal Exacto (10% días + 5% cargas, tope 24 SBU):</strong>
                                            <input className="form-input" style={{ margin: 0, width: '150px', padding: '6px 10px' }} type="text" inputMode="decimal" placeholder="Utilidad anual $" value={companyAnnualProfit} onChange={(e) => setCompanyAnnualProfit(normalizeMoneyInput(e.target.value))} />
                                            <button type="button" className="btn-outline" style={{ padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '5px' }} onClick={handleCalculateProfitSharing} disabled={isLoadingProfit}>
                                                <Calculator size={14} /> {isLoadingProfit ? 'Calculando...' : 'Calcular Reparto'}
                                            </button>
                                        </div>
                                        {profitPreview && (
                                            <div style={{ marginTop: '10px' }}>
                                                <div style={{ marginBottom: '6px' }}>
                                                    Fondo 15%: <strong>{fmtMoney(profitPreview.totalPool15)}</strong> (10% días: {fmtMoney(profitPreview.pool10Days)} + 5% cargas: {fmtMoney(profitPreview.pool5Dependents)}) • Tope 24 SBU: <strong>{fmtMoney(profitPreview.legalCapPerEmployee)}</strong>
                                                </div>
                                                <div className="table-container" style={{ background: '#fff', borderRadius: '6px' }}>
                                                    <table className="table">
                                                        <thead><tr><th>Colaborador</th><th>Días</th><th>Cargas</th><th>10%</th><th>5%</th><th>A Pagar</th><th></th></tr></thead>
                                                        <tbody>
                                                            {profitPreview.rows.map((r) => (
                                                                <tr key={r.employeeId}>
                                                                    <td>{r.employeeName} {!r.isActive && <span className="badge dark" style={{ fontSize: '0.65rem' }}>Ex-emp</span>}</td>
                                                                    <td>{r.daysWorkedInYear}</td>
                                                                    <td>{r.familyDependentsCount}</td>
                                                                    <td>{fmtMoney(r.share10Days)}</td>
                                                                    <td>{fmtMoney(r.share5Dependents)}</td>
                                                                    <td style={{ fontWeight: 700 }}>{fmtMoney(r.payableAmount)}</td>
                                                                    <td>
                                                                        <button type="button" className="btn-outline" style={{ padding: '3px 8px', fontSize: '0.73rem' }} onClick={() => { setPayEmployeeId(String(r.employeeId)); setSingleAmount(formatMoneyOnBlur(r.payableAmount)); }}>
                                                                            Usar
                                                                        </button>
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {selectedPayEmp && (
                                    <>
                                        <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: '12px', marginBottom: '12px' }}>
                                            <div>
                                                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Monto {paymentTypeLabel(payMode)} ($) *</label>
                                                <input className="form-input" style={{ margin: 0, fontWeight: 800, fontSize: '1.1rem', color: '#166534' }} type="text" inputMode="decimal" placeholder="0.00" value={singleAmount} onChange={(e) => setSingleAmount(normalizeMoneyInput(e.target.value))} onBlur={() => setSingleAmount((p) => formatMoneyOnBlur(p))} />
                                            </div>
                                            <div>
                                                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '4px' }}>Observaciones</label>
                                                <input className="form-input" style={{ margin: 0 }} placeholder="Comprobante / nota..." value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
                                            </div>
                                        </div>
                                        <div className="flex-between" style={{ paddingTop: '10px', borderTop: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '10px' }}>
                                            <span className="text-muted" style={{ fontSize: '0.82rem' }}>Se contabiliza automáticamente en Nómina y genera comprobante PDF.</span>
                                            <button className="btn-primary" style={{ padding: '10px 20px', gap: '6px' }} onClick={() => handleSubmitPayment('PAGADO')} disabled={isSavingPay}>
                                                <Plus size={16} /> Registrar {paymentTypeLabel(payMode)}
                                            </button>
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Unified Payment & Advances History */}
                    <div className="card">
                        <div className="flex-between" style={{ marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                            <h3 style={{ margin: 0 }}>Historial de Pagos ({unifiedHistory.length})</h3>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                <select className="form-input" style={{ margin: 0, width: '160px' }} value={historyFilter} onChange={(e) => setHistoryFilter(e.target.value as typeof historyFilter)}>
                                    <option value="ALL">Todos</option>
                                    <option value="ROL_REGULAR">Solo Roles Regulares</option>
                                    <option value="ADELANTO">Solo Adelantos</option>
                                    <option value="BENEFITS">Décimos / Utilid. / Finiquitos</option>
                                </select>
                                <input type="date" className="form-input" style={{ margin: 0, width: '142px' }} value={fromDate} max={toDate} onChange={(e) => setFromDate(e.target.value)} />
                                <input type="date" className="form-input" style={{ margin: 0, width: '142px' }} value={toDate} min={fromDate} onChange={(e) => setToDate(e.target.value)} />
                            </div>
                        </div>

                        <div className="table-container">
                            <table className="table">
                                <thead>
                                    <tr><th>Fecha / Tipo</th><th>Colaborador</th><th>Detalle / Costo Real</th><th>Neto</th><th>Acciones</th></tr>
                                </thead>
                                <tbody>
                                    {unifiedHistory.length === 0 ? (
                                        <tr><td colSpan={5} style={{ textAlign: 'center' }} className="text-muted">Sin movimientos en este rango.</td></tr>
                                    ) : (
                                        unifiedHistory.map((row) => {
                                            if (row.kind === 'ADVANCE') {
                                                const a = row.data;
                                                return (
                                                    <tr key={`adv-${a.id}`} style={{ opacity: a.cancelled ? 0.45 : 1 }}>
                                                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                                                            <span className="badge" style={{ backgroundColor: '#d97706', color: '#fff', fontSize: '0.68rem' }}>Adelanto</span>
                                                            <div className="text-muted" style={{ fontSize: '0.73rem', marginTop: '2px' }}>{a.advanceDate} • {a.paymentMethod}</div>
                                                        </td>
                                                        <td style={{ fontWeight: 600, textDecoration: a.cancelled ? 'line-through' : 'none' }}>{a.employeeName}</td>
                                                        <td style={{ fontSize: '0.8rem' }}>
                                                            {a.cancelled ? <span className="badge danger" style={{ fontSize: '0.68rem' }}>Anulado</span>
                                                                : a.status === 'DESCONTADO' ? <span className="badge success" style={{ fontSize: '0.68rem' }}>Descontado en Rol #{a.deductedInPaymentId}</span>
                                                                    : <span className="badge" style={{ backgroundColor: '#f59e0b', color: '#fff', fontSize: '0.68rem' }}>Pendiente</span>}
                                                        </td>
                                                        <td style={{ fontWeight: 800 }}>{fmtMoney(a.amount)}</td>
                                                        <td>
                                                            {!a.cancelled && a.status === 'PENDIENTE' && (
                                                                <button className="btn-outline" style={{ padding: '4px 7px', borderColor: '#dc2626', color: '#dc2626' }} onClick={() => handleCancelAdvance(a)} title="Anular"><Trash2 size={13} /></button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            }
                                            const p = row.data;
                                            const wf = p.workflowStatus || 'PAGADO';
                                            return (
                                                <tr key={`pay-${p.id}`} style={{ opacity: p.cancelled ? 0.45 : 1 }}>
                                                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                                                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                                            <span className="badge dark" style={{ fontSize: '0.68rem' }}>{paymentTypeLabel(p.paymentType)}</span>
                                                            <span className={`badge ${wf === 'PAGADO' ? 'success' : wf === 'APROBADO' ? '' : 'dark'}`} style={wf === 'APROBADO' ? { backgroundColor: '#2563eb', color: '#fff', fontSize: '0.66rem' } : { fontSize: '0.66rem' }}>
                                                                {wf}
                                                            </span>
                                                        </div>
                                                        <div style={{ fontWeight: 600, marginTop: '2px' }}>{p.periodLabel}</div>
                                                        <div className="text-muted" style={{ fontSize: '0.72rem' }}>{p.paymentDate} • {p.paymentMethod}</div>
                                                    </td>
                                                    <td>
                                                        <div style={{ fontWeight: 600, textDecoration: p.cancelled ? 'line-through' : 'none' }}>{p.employeeName}</div>
                                                        <div className="text-muted" style={{ fontSize: '0.74rem' }}>{p.employeePosition}</div>
                                                    </td>
                                                    <td style={{ fontSize: '0.79rem' }}>
                                                        <div>Bruto: <strong>{fmtMoney(p.grossTotal)}</strong> {(p.incomeTaxDeduction || 0) > 0 ? `• IR: -${fmtMoney(p.incomeTaxDeduction)}` : ''} {(p.loansDeducted || 0) > 0 ? `• Cuotas: -${fmtMoney(p.loansDeducted)}` : ''}</div>
                                                        {(p.totalEmployerCost || 0) > 0 && (
                                                            <div style={{ fontSize: '0.72rem', color: '#1d4ed8' }}>
                                                                IESS Pers: {fmtMoney((p.iessDeduction || 0) + (p.decimosIessPersonalDeduction || 0))} • Costo Empleador: <strong>{fmtMoney(p.totalEmployerCost)}</strong>
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td style={{ fontWeight: 800, color: p.cancelled ? '#999' : '#16a34a' }}>{fmtMoney(p.netPaid)}</td>
                                                    <td>
                                                        {p.cancelled ? (
                                                            <span className="badge danger" style={{ fontSize: '0.7rem' }}>Anulado</span>
                                                        ) : (
                                                            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                                                                {wf === 'BORRADOR' && (
                                                                    <button className="btn-outline" style={{ padding: '4px 7px', fontSize: '0.72rem', borderColor: '#2563eb', color: '#2563eb', display: 'inline-flex', alignItems: 'center', gap: '3px' }} onClick={() => handleApprovePayment(p)}>
                                                                        <FileCheck size={13} /> Aprobar
                                                                    </button>
                                                                )}
                                                                {(wf === 'BORRADOR' || wf === 'APROBADO') && (
                                                                    <button className="btn-outline" style={{ padding: '4px 7px', fontSize: '0.72rem', borderColor: '#16a34a', color: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: '3px' }} onClick={() => handleMarkPaid(p)}>
                                                                        <Banknote size={13} /> Pagar
                                                                    </button>
                                                                )}
                                                                <button className="btn-outline" style={{ padding: '4px 7px', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '3px' }} onClick={() => openPayrollReceipt(p)}>
                                                                    <Printer size={13} /> PDF
                                                                </button>
                                                                <button className="btn-outline" style={{ padding: '4px 7px', borderColor: '#dc2626', color: '#dc2626' }} onClick={() => handleCancelPayment(p)} title="Anular">
                                                                    <Trash2 size={13} />
                                                                </button>
                                                            </div>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 2: HONORARIOS / SERVICIOS PROFESIONALES */}
            {activeTab === 'HONORARIOS' && (
                <HonorariosTab
                    settings={settings}
                    branches={branches}
                    providers={providers}
                    invoices={invoices}
                    onRefresh={fetchAll}
                    onToast={(msg) => setToast(msg)}
                />
            )}

            {/* TAB 3: VACATIONS & LEAVES */}
            {activeTab === 'VACATIONS' && (
                <VacationsLeavesTab
                    settings={settings}
                    activeEmployees={activeEmployees}
                    vacations={vacations}
                    leaves={leaves}
                    onRefresh={fetchAll}
                    onToast={(msg) => setToast(msg)}
                />
            )}

            {/* TAB 4: LOANS & SETTLEMENTS (FINIQUITOS) */}
            {activeTab === 'LOANS' && (
                <LoansAndSettlementTab
                    activeEmployees={activeEmployees}
                    loans={loans}
                    onRefresh={fetchAll}
                    onToast={(msg) => setToast(msg)}
                />
            )}

            {/* TAB 5: EMPLOYEES DIRECTORY (ENRICHED EXPEDIENTE) */}
            {activeTab === 'EMPLOYEES' && (
                <div className="grid-cols-2" style={{ alignItems: 'start' }}>
                    <div className="card" style={{ margin: 0 }}>
                        <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Nuevo Colaborador (Dependencia)</h3>
                        <input className="form-input" placeholder="Nombre completo *" value={empName} onChange={(e) => setEmpName(e.target.value)} />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Cédula (10 dígitos)</label>
                                <input className="form-input" placeholder="17XXXXXXXX" value={empDoc} onChange={(e) => setEmpDoc(e.target.value)} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Fecha de Ingreso *</label>
                                <input type="date" className="form-input" value={empHireDate} onChange={(e) => setEmpHireDate(e.target.value)} />
                            </div>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                            <select className="form-input" value={empPosition} onChange={(e) => setEmpPosition(e.target.value)}>
                                <option value="Entrenador">Entrenador</option>
                                <option value="Recepcionista">Recepcionista</option>
                                <option value="Ventas">Ventas</option>
                                <option value="Limpieza">Limpieza</option>
                                <option value="Administrador">Administrador</option>
                                <option value="Mantenimiento">Mantenimiento</option>
                            </select>
                            <select className="form-input" value={empContractType} onChange={(e) => setEmpContractType(e.target.value as NonNullable<Employee['contractType']>)}>
                                <option value="INDEFINIDO">Indefinido</option>
                                <option value="PRUEBA">Prueba (90d)</option>
                                <option value="JORNADA_PARCIAL">Jornada Parcial</option>
                                <option value="TEMPORADA">Temporada</option>
                                <option value="EVENTUAL">Eventual</option>
                            </select>
                            <select className="form-input" value={empScheme} onChange={(e) => setEmpScheme(e.target.value as Employee['paymentScheme'])}>
                                <option value="MENSUAL">Mensual</option>
                                <option value="QUINCENAL">Quincenal</option>
                                <option value="POR_HORA">Por Hora</option>
                                <option value="COMISION">Comisión</option>
                                <option value="MIXTO">Mixto</option>
                            </select>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <input className="form-input" type="text" inputMode="decimal" placeholder={`Sueldo base (SBU $${settings.sbuAmount})`} value={empSalary} onChange={(e) => setEmpSalary(normalizeMoneyInput(e.target.value))} onBlur={() => setEmpSalary((p) => formatMoneyOnBlur(p))} />
                            <input className="form-input" type="text" inputMode="decimal" placeholder="Tarifa por hora ($ opc.)" value={empHourlyRate} onChange={(e) => setEmpHourlyRate(normalizeMoneyInput(e.target.value))} onBlur={() => setEmpHourlyRate((p) => formatMoneyOnBlur(p))} />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Cargas Familiares (Utilidades/IR)</label>
                                <input className="form-input" type="number" min={0} max={20} value={empDependents} onChange={(e) => setEmpDependents(e.target.value)} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '3px' }}>Gastos Personales Proy. IR ($/año)</label>
                                <input className="form-input" type="text" inputMode="decimal" placeholder="0.00" value={empProjExpenses} onChange={(e) => setEmpProjExpenses(normalizeMoneyInput(e.target.value))} onBlur={() => setEmpProjExpenses((p) => formatMoneyOnBlur(p))} />
                            </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px', padding: '10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.83rem' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                                <input type="checkbox" checked={empIess} onChange={(e) => setEmpIess(e.target.checked)} />
                                <span><strong>Afiliado al IESS</strong> ({settings.iessPersonalRate}% pers. / {(settings.iessEmployerRate + (settings.ieceRate ?? 0.5) + (settings.secapRate ?? 0.5)).toFixed(2)}% patr.+IECE+SECAP)</span>
                            </label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                                <input type="checkbox" checked={empMonthlyize} onChange={(e) => setEmpMonthlyize(e.target.checked)} />
                                <span>Mensualizar Décimo 13° y 14° en cada rol</span>
                            </label>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span>Fondos de Reserva:</span>
                                <select className="form-input" style={{ margin: 0, width: '190px', padding: '4px 8px' }} value={empReserveMode} onChange={(e) => setEmpReserveMode(e.target.value as 'ROL_MENSUAL' | 'FONDO_IESS')}>
                                    <option value="ROL_MENSUAL">Pagar mensual en rol</option>
                                    <option value="FONDO_IESS">Acumular en el IESS</option>
                                </select>
                            </div>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <select className="form-input" value={empBranchId} onChange={(e) => setEmpBranchId(e.target.value)}>
                                <option value="">Sucursal General</option>
                                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                            <input className="form-input" placeholder="Teléfono" value={empPhone} onChange={(e) => setEmpPhone(e.target.value)} />
                        </div>
                        <input className="form-input" placeholder="Contacto de emergencia (Nombre + Teléfono)" value={empEmergency} onChange={(e) => setEmpEmergency(e.target.value)} />
                        <input className="form-input" placeholder="Banco / Cuenta bancaria (opc.)" value={empBank} onChange={(e) => setEmpBank(e.target.value)} />
                        <input className="form-input" placeholder="Notas..." value={empNotes} onChange={(e) => setEmpNotes(e.target.value)} />
                        <button className="btn-primary" style={{ width: '100%', gap: '6px' }} onClick={handleCreateEmployee}>
                            <Plus size={16} /> Registrar Personal
                        </button>
                    </div>

                    <div className="card" style={{ margin: 0 }}>
                        <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Equipo Registrado ({employees.length})</h3>
                        {employees.length === 0 ? (
                            <p className="text-muted">Aún no hay empleados registrados.</p>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                {employees.map((e) => (
                                    <div key={e.id} style={{ padding: '12px', borderRadius: '8px', border: '1px solid var(--border-color)', opacity: e.isActive ? 1 : 0.55, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                        <div>
                                            <div style={{ fontWeight: 700 }}>
                                                {e.fullName} <span className="badge dark" style={{ fontSize: '0.68rem', marginLeft: '4px' }}>{e.position}</span>
                                                {e.terminationDate && <span className="badge danger" style={{ fontSize: '0.66rem', marginLeft: '4px' }}>Salida: {e.terminationDate}</span>}
                                            </div>
                                            <div className="text-muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>
                                                Ingreso: <strong>{e.hireDate || '—'}</strong> ({e.tenureLabel}) • {e.contractType || 'INDEFINIDO'} • Base: <strong>{fmtMoney(e.baseSalary)}</strong> • Cargas: <strong>{e.familyDependentsCount ?? 0}</strong>
                                            </div>
                                            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '5px' }}>
                                                {e.iessAffiliated && <span className="badge" style={{ backgroundColor: '#2563eb', color: '#fff', fontSize: '0.66rem' }}>IESS</span>}
                                                {e.monthlyizeBenefits && <span className="badge success" style={{ fontSize: '0.66rem' }}>Décimos Mensuales</span>}
                                                {e.reserveFundEligible && <span className="badge" style={{ backgroundColor: '#7c3aed', color: '#fff', fontSize: '0.66rem' }}>Fondos ({e.reserveFundMode === 'FONDO_IESS' ? 'IESS' : 'Rol'})</span>}
                                                <span className="badge dark" style={{ fontSize: '0.66rem' }}>Vac: {Number(e.vacationAvailableDays ?? 0).toFixed(1)}d</span>
                                                {e.cedulaValid === false && <span className="badge danger" style={{ fontSize: '0.66rem' }}>Cédula inválida</span>}
                                                {e.duplicateBankAccountAlert && <span className="badge danger" style={{ fontSize: '0.66rem' }}>Cuenta bancaria duplicada</span>}
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', gap: '6px' }}>
                                            <button className="btn-outline" style={{ padding: '5px 8px' }} onClick={() => setEditingEmp({ ...e })} title="Editar"><Edit2 size={14} /></button>
                                            <button className="btn-outline" style={{ padding: '5px 8px' }} onClick={() => handleToggleEmployee(e)} title={e.isActive ? 'Desactivar' : 'Reactivar'}><Power size={14} /></button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* TAB 6: VERSIONED LEGAL SETTINGS */}
            {activeTab === 'SETTINGS' && (
                <LegalSettingsTab
                    settings={settings}
                    versions={settingsVersions}
                    onRefresh={fetchAll}
                    onToast={(msg) => setToast(msg)}
                />
            )}

            {/* Edit Employee Modal */}
            {editingEmp && (
                <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
                    <div className="card" style={{ width: '100%', maxWidth: '500px', margin: 0, maxHeight: '90vh', overflowY: 'auto' }}>
                        <div className="flex-between" style={{ marginBottom: '12px' }}>
                            <h3 style={{ margin: 0 }}>Editar Colaborador</h3>
                            <button className="btn-outline" style={{ border: 'none', padding: '4px' }} onClick={() => setEditingEmp(null)}><X size={18} /></button>
                        </div>
                        <input className="form-input" value={editingEmp.fullName} onChange={(e) => setEditingEmp({ ...editingEmp, fullName: e.target.value })} placeholder="Nombre completo" />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <input className="form-input" value={editingEmp.documentId || ''} onChange={(e) => setEditingEmp({ ...editingEmp, documentId: e.target.value })} placeholder="Cédula" />
                            <input type="date" className="form-input" value={editingEmp.hireDate || todayIso} onChange={(e) => setEditingEmp({ ...editingEmp, hireDate: e.target.value })} />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <input className="form-input" value={editingEmp.position} onChange={(e) => setEditingEmp({ ...editingEmp, position: e.target.value })} placeholder="Cargo" />
                            <select className="form-input" value={editingEmp.paymentScheme} onChange={(e) => setEditingEmp({ ...editingEmp, paymentScheme: e.target.value as Employee['paymentScheme'] })}>
                                <option value="MENSUAL">Mensual</option>
                                <option value="QUINCENAL">Quincenal</option>
                                <option value="POR_HORA">Por Hora</option>
                                <option value="COMISION">Comisión</option>
                                <option value="MIXTO">Mixto</option>
                            </select>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <input className="form-input" type="text" inputMode="decimal" placeholder="Sueldo base ($)" value={String(editingEmp.baseSalary ?? '')} onChange={(e) => setEditingEmp({ ...editingEmp, baseSalary: (normalizeMoneyInput(e.target.value) as unknown as number) })} />
                            <input className="form-input" type="text" inputMode="decimal" placeholder="Tarifa hora ($)" value={editingEmp.hourlyRate != null ? String(editingEmp.hourlyRate) : ''} onChange={(e) => setEditingEmp({ ...editingEmp, hourlyRate: (normalizeMoneyInput(e.target.value) as unknown as number) })} />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 600, marginBottom: '2px' }}>Cargas Familiares</label>
                                <input className="form-input" type="number" min={0} max={20} value={editingEmp.familyDependentsCount ?? 0} onChange={(e) => setEditingEmp({ ...editingEmp, familyDependentsCount: Number(e.target.value) || 0 })} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 600, marginBottom: '2px' }}>Gastos Pers. IR ($/año)</label>
                                <input className="form-input" type="text" inputMode="decimal" value={String(editingEmp.projectedAnnualExpenses ?? 0)} onChange={(e) => setEditingEmp({ ...editingEmp, projectedAnnualExpenses: (normalizeMoneyInput(e.target.value) as unknown as number) })} />
                            </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px', fontSize: '0.84rem' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <input type="checkbox" checked={editingEmp.iessAffiliated} onChange={(e) => setEditingEmp({ ...editingEmp, iessAffiliated: e.target.checked })} /> Afiliado al IESS
                            </label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <input type="checkbox" checked={editingEmp.monthlyizeBenefits} onChange={(e) => setEditingEmp({ ...editingEmp, monthlyizeBenefits: e.target.checked })} /> Mensualizar Décimo 13° y 14°
                            </label>
                            <select className="form-input" value={editingEmp.reserveFundMode || 'ROL_MENSUAL'} onChange={(e) => setEditingEmp({ ...editingEmp, reserveFundMode: e.target.value as 'ROL_MENSUAL' | 'FONDO_IESS' })}>
                                <option value="ROL_MENSUAL">Fondos Reserva: Pagar en Rol</option>
                                <option value="FONDO_IESS">Fondos Reserva: Acumular en IESS</option>
                            </select>
                        </div>
                        <input className="form-input" value={editingEmp.emergencyContact || ''} onChange={(e) => setEditingEmp({ ...editingEmp, emergencyContact: e.target.value })} placeholder="Contacto de emergencia" />
                        <input className="form-input" value={editingEmp.bankAccountInfo || ''} onChange={(e) => setEditingEmp({ ...editingEmp, bankAccountInfo: e.target.value })} placeholder="Banco / Cuenta" />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                            <button className="btn-outline" onClick={() => setEditingEmp(null)}>Cancelar</button>
                            <button className="btn-primary" onClick={handleSaveEditEmployee}>Guardar</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
