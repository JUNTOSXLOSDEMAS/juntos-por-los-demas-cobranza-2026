import { PageHeader } from '@/components/layout/PageHeader';
import { getPatientsWithPaymentStatus, getPatientsForSuspension, getServicePrices } from '@/lib/actions/patient.actions';
import { getSystemSettings } from '@/lib/actions/settings.actions';
import { CobranzaTable } from './CobranzaTable';
import { getChurnForMonth, shiftMonth } from '@/lib/reports/churn';
import { currentMexicoMonth } from '@/lib/reports/params';
import { formatMXN, monthLabel } from '@/lib/utils/format';
import { StatCard } from '@/components/reports/StatCard';
import { RevisarBajasButton } from './RevisarBajasButton';
import { ConsultaMedicaButton } from './ConsultaMedicaButton';
import { requirePageUser } from '@/lib/auth-guards';
import { isDemoMode as demoModeEnabled } from '@/lib/demo-mode';
import { capabilitiesFor, DEMO_CAPABILITIES } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Cobranza' };

export default async function CobranzaPage() {
  const user = await requirePageUser({ allowDemo: true });
  const isDemoMode = demoModeEnabled();
  const demoPatients = [
    {
      id: 'demo-patient-1', folio: 'PAC-0001', fullName: 'María González', category: 'FUNDACION', status: 'ACTIVE',
      serviceName: 'Equinoterapia', frequency: 2, scheduleType: 'A', baseAmount: 1800,
      hasLateFee: false, totalDebt: 1800, paymentColor: 'lateBlue', hasPendingTransfer: false,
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
  // permisos del rol calculados en el servidor; el servidor los vuelve a revisar en cada accion
  const can = isDemoMode ? DEMO_CAPABILITIES : capabilitiesFor(user?.role);
  const quarterlyDiscountPct = settings?.quarterlyDiscount ?? 0.10;
  const lateFeePct = settings?.lateFeePercentage ?? 0.10;
  const graceDays = settings?.daysBeforeLateFee ?? 5;
  
  const groupedServices = servicePrices.reduce((acc: Record<string, typeof servicePrices[0][]>, curr: typeof servicePrices[0]) => {
    const sName = curr.service.name;
    if (!acc[sName]) acc[sName] = [];
    acc[sName].push(curr);
    return acc;
  }, {} as Record<string, typeof servicePrices>);

  const suspendablePatients = rawSuspendable.map((p: Awaited<ReturnType<typeof getPatientsForSuspension>>[number]) => ({
    id: p.id,
    folio: p.folio,
    fullName: p.fullName,
    lastPaymentDate: p.payments[0]?.paymentDate
  }));

  return (
    <div className="space-y-6">
      <PageHeader title="Control de Cobranza">
        {can.applyCharge && !isDemoMode && (
          <ConsultaMedicaButton
            recordedBy={user?.name || 'Desconocido'}
            canWaiveLateFee={can.waiveLateFee}
            quarterlyDiscountPct={quarterlyDiscountPct}
            lateFeePct={lateFeePct}
            graceDays={graceDays}
          />
        )}
        {can.requestBaja && <RevisarBajasButton suspendablePatients={suspendablePatients} weeks={Math.max(1, settings?.weeksBeforeSuspension ?? 4)} />}
      </PageHeader>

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

      <CobranzaTable
        patients={patients}
        groupedServices={can.editPatient ? groupedServices : {}}
        recordedBy={user?.name || 'Desconocido'}
        can={can}
        quarterlyDiscountPct={quarterlyDiscountPct}
        lateFeePct={lateFeePct}
        graceDays={graceDays}
      />
    </div>
  );
}
