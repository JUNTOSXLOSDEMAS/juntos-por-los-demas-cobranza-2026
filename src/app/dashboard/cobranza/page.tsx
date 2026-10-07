import { getPatientsWithPaymentStatus, getPatientsForSuspension, getServicePrices } from '@/lib/actions/patient.actions';
import { getSystemSettings } from '@/lib/actions/settings.actions';
import { PaymentStatusBadge } from '@/components/cobranza/PaymentStatusBadge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CobrarButton } from './CobrarButton';
import { ExtraChargeModal, type PackageOption } from './ExtraChargeModal';
import { formatModality, packageLabel } from '@/lib/billing/packages';
import { getChurnForMonth, shiftMonth } from '@/lib/reports/churn';
import { currentMexicoMonth } from '@/lib/reports/params';
import { formatMXN, monthLabel } from '@/lib/utils/format';
import { StatCard } from '@/components/reports/StatCard';
import { RevisarBajasButton } from './RevisarBajasButton';
import { EditPatientModal } from './EditPatientModal';
import { requirePageUser } from '@/lib/auth-guards';
import { isDemoMode as demoModeEnabled } from '@/lib/demo-mode';
import { canWrite } from '@/lib/roles';
import { Users } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function CobranzaPage() {
  const user = await requirePageUser();
  const isDemoMode = demoModeEnabled();
  const demoPatients = [
    {
      id: 'demo-patient-1', folio: 'PAC-0001', fullName: 'María González', category: 'FUNDACION', status: 'ACTIVE',
      serviceName: 'Equinoterapia', frequency: 2, scheduleType: 'A', baseAmount: 1800,
      hasLateFee: false, totalDebt: 1800, paymentColor: 'red', hasPendingTransfer: false,
      pendingCharges: [{ id: 'demo-charge-1', patientId: 'demo-patient-1', periodMonth: new Date().getMonth() + 1, periodYear: new Date().getFullYear(), concept: null, baseAmount: 1800, lateFee: 0, dueDate: new Date(), status: 'PENDING', createdAt: new Date(), updatedAt: new Date(), calculatedLateFee: 0 }]
    },
    {
      id: 'demo-patient-2', folio: 'PAC-0002', fullName: 'Carlos Ramírez', category: 'PARTICULAR', status: 'ACTIVE',
      serviceName: 'Terapia física', frequency: 1, scheduleType: 'B', baseAmount: 1200,
      hasLateFee: false, totalDebt: 0, paymentColor: 'green', hasPendingTransfer: false, pendingCharges: []
    }
  ] as unknown as Awaited<ReturnType<typeof getPatientsWithPaymentStatus>>;
  const demoServicePrices = [{ id: 'demo-price-1', serviceId: 'demo-service-1', frequency: 2, scheduleType: 'A', monthlyPrice: 1800, isActive: true, effectiveDate: new Date(), service: { id: 'demo-service-1', name: 'Equinoterapia' } }] as unknown as Awaited<ReturnType<typeof getServicePrices>>;
  // bajas del mes calendario anterior: lo que se deja de cobrar cada mes por ellas
  const previousMonth = shiftMonth(currentMexicoMonth(), -1);
  const [patients, rawSuspendable, servicePrices, settings, previousChurn] = isDemoMode
    ? [demoPatients, [], demoServicePrices, null, []]
    : await Promise.all([
        getPatientsWithPaymentStatus(),
        getPatientsForSuspension(),
        getServicePrices(),
        getSystemSettings(),
        getChurnForMonth(previousMonth)
      ]);
  const previousChurnLoss = previousChurn.reduce((acc, r) => acc + r.monthlyLoss, 0);
  const role = user?.role;
  const canEdit = isDemoMode || canWrite(role);
  const isAdmin = role === 'ADMIN';
  const quarterlyDiscountPct = settings?.quarterlyDiscount ?? 0.10;
  
  const groupedServices = servicePrices.reduce((acc: Record<string, typeof servicePrices[0][]>, curr: typeof servicePrices[0]) => {
    const sName = curr.service.name;
    if (!acc[sName]) acc[sName] = [];
    acc[sName].push(curr);
    return acc;
  }, {} as Record<string, typeof servicePrices>);

  // paquetes de pago unico que se pueden vender desde Cargo Extra
  const packages: PackageOption[] = servicePrices
    .filter(sp => sp.service.isOneTime)
    .map(sp => ({
      id: sp.id,
      serviceName: sp.service.name,
      label: packageLabel(sp),
      frequency: sp.frequency,
      price: sp.monthlyPrice
    }));

  const suspendablePatients = rawSuspendable.map((p: Awaited<ReturnType<typeof getPatientsForSuspension>>[number]) => ({
    id: p.id,
    folio: p.folio,
    fullName: p.fullName,
    lastPaymentDate: p.payments[0]?.paymentDate
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100 mb-6 gap-4 sm:gap-0">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-800">Control de Cobranza</h1>
        {canEdit && <RevisarBajasButton suspendablePatients={suspendablePatients} />}
      </div>

      {!isDemoMode && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <StatCard
            label={`Ingreso mensual que se deja de percibir por bajas de ${monthLabel(previousMonth.year, previousMonth.month)}`}
            value={formatMXN(previousChurnLoss)}
            detail={`${previousChurn.length} ${previousChurn.length === 1 ? 'baja' : 'bajas'}`}
            tone="orange"
            href={`/dashboard/reportes/comercial?y=${previousMonth.year}&m=${previousMonth.month}`}
            hrefLabel="Ver Reporte Área Comercial"
          />
        </div>
      )}

      <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl shadow-blue-900/5 overflow-x-auto">
        <Table className="min-w-[900px] whitespace-nowrap">
          <TableHeader className="bg-slate-50/50">
            <TableRow className="hover:bg-transparent">
              <TableHead>Folio</TableHead>
              <TableHead>Nombre del Paciente</TableHead>
              <TableHead>Servicio</TableHead>
              <TableHead>Modalidad</TableHead>
              <TableHead>Estado de Pago</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {patients.map((patient) => (
              <TableRow key={patient.id} className="hover:bg-slate-50/80 transition-colors duration-200">
                <TableCell className="font-semibold text-slate-700">{patient.folio || 'N/A'}</TableCell>
                <TableCell className="font-medium">{patient.fullName}</TableCell>
                <TableCell className="text-slate-600">{patient.serviceName}</TableCell>
                <TableCell className="text-slate-600">{formatModality(patient)}</TableCell>
                <TableCell>
                  <PaymentStatusBadge 
                    status={patient.status} 
                    hasPendingTransfer={patient.hasPendingTransfer}
                    hasLateFee={patient.hasLateFee}
                    isSuspended={patient.status === 'SUSPENDED'}
                    paymentColor={patient.paymentColor}
                  />
                </TableCell>
                <TableCell className="text-right flex items-center justify-end">
                  <CobrarButton
                    patient={patient}
                    disabled={patient.status === 'SUSPENDED'}
                    recordedBy={user?.name || 'Desconocido'}
                    canCharge={canEdit}
                    canWaiveLateFee={isAdmin}
                    canVoidPayments={isAdmin}
                    quarterlyDiscountPct={quarterlyDiscountPct}
                  />
                  {canEdit && <ExtraChargeModal patientId={patient.id} patientName={patient.fullName} packages={packages} />}
                  {canEdit && <EditPatientModal patient={patient} groupedServices={groupedServices} />}
                </TableCell>
              </TableRow>
            ))}
            {patients.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-20">
                  <div className="flex flex-col items-center justify-center space-y-3">
                    <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-2">
                      <Users className="w-8 h-8 text-slate-300" />
                    </div>
                    <p className="text-lg font-semibold text-slate-700">No hay pacientes</p>
                    <p className="text-sm text-slate-500">Comienza agregando un paciente nuevo al sistema.</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
