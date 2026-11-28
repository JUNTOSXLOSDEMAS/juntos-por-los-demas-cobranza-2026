import { getPatientsWithPaymentStatus, getServicePrices } from '@/lib/actions/patient.actions';
import { getSessionBalances } from '@/lib/actions/session.actions';
import { getSystemSettings } from '@/lib/actions/settings.actions';
import { requirePageUser } from '@/lib/auth-guards';
import { isDemoMode } from '@/lib/demo-mode';
import { capabilitiesFor, DEMO_CAPABILITIES } from '@/lib/permissions';
import { PatientList } from './PatientList';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Pacientes' };

export default async function PacientesPage() {
  const user = await requirePageUser();
  // permisos del rol calculados en el servidor; el servidor los vuelve a revisar en cada accion
  const can = isDemoMode() ? DEMO_CAPABILITIES : capabilitiesFor(user?.role);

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
      can={can}
      recordedBy={user?.name || 'Desconocido'}
      sessionBalances={sessionBalances}
      defaultInscriptionFee={settings.inscriptionFee}
      paymentRules={{ quarterlyDiscountPct: settings.quarterlyDiscount, lateFeePct: settings.lateFeePercentage, graceDays: settings.daysBeforeLateFee }}
    />
  );
}
