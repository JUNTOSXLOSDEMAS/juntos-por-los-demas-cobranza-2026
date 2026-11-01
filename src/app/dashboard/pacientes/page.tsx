import { getPatientsWithPaymentStatus, getServicePrices } from '@/lib/actions/patient.actions';
import { getSessionBalances } from '@/lib/actions/session.actions';
import { getSystemSettings } from '@/lib/actions/settings.actions';
import { requirePageUser } from '@/lib/auth-guards';
import { isDemoMode } from '@/lib/demo-mode';
import { canWrite } from '@/lib/roles';
import { PatientList } from './PatientList';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Pacientes' };

export default async function PacientesPage() {
  const user = await requirePageUser();
  const canEdit = isDemoMode() || canWrite(user?.role);

  const [patients, servicePrices, sessionBalances, settings] = await Promise.all([
    getPatientsWithPaymentStatus(),
    getServicePrices(),
    getSessionBalances(),
    getSystemSettings()
  ]);

  const groupedServices = servicePrices.reduce((acc, curr) => {
    const sName = curr.service.name;
    if (!acc[sName]) acc[sName] = [];
    acc[sName].push(curr);
    return acc;
  }, {} as Record<string, typeof servicePrices>);

  return (
    <PatientList
      patients={patients}
      groupedServices={groupedServices}
      canEdit={canEdit}
      isAdmin={user?.role === 'ADMIN'}
      recordedBy={user?.name || 'Desconocido'}
      sessionBalances={sessionBalances}
      defaultInscriptionFee={settings.inscriptionFee}
      paymentRules={{ quarterlyDiscountPct: settings.quarterlyDiscount, lateFeePct: settings.lateFeePercentage, graceDays: settings.daysBeforeLateFee }}
    />
  );
}
