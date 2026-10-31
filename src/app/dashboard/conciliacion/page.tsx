import { getPendingTransfers } from '@/lib/actions/payment.actions';
import { requirePageUser } from '@/lib/auth-guards';
import { isDemoMode } from '@/lib/demo-mode';
import { canWrite } from '@/lib/roles';
import { toMexicoTime } from '@/lib/utils/financial-rules';
import { format } from 'date-fns';
import { TransfersTable, type TransferRow } from './TransfersTable';

export const dynamic = 'force-dynamic';

export default async function ConciliacionPage() {
  const user = await requirePageUser();
  const canEdit = isDemoMode() || canWrite(user?.role);
  const { patientTransfers, sponsorTransfers } = await getPendingTransfers();
  const allPayments: TransferRow[] = [
    ...patientTransfers.map(p => ({
      id: p.id,
      type: 'PATIENT' as const,
      createdAt: new Date(p.createdAt).getTime(),
      dateLabel: format(toMexicoTime(new Date(p.createdAt)), 'dd/MM/yyyy HH:mm'),
      name: p.patient?.fullName ?? '',
      folio: p.patient?.folio ?? '',
      amount: p.finalAmountPaid,
      period: p.chargeAllocations?.map(ca => `${ca.charge.periodMonth}/${ca.charge.periodYear}`).join(', ') || 'N/A',
      recordedBy: p.recordedBy || 'Sistema',
    })),
    ...sponsorTransfers.map(p => ({
      id: p.id,
      type: 'SPONSOR' as const,
      createdAt: new Date(p.createdAt).getTime(),
      dateLabel: format(toMexicoTime(new Date(p.createdAt)), 'dd/MM/yyyy HH:mm'),
      name: p.sponsor?.name ?? '',
      folio: p.sponsor?.folio ?? '',
      amount: p.amount,
      period: p.periodCovered || 'Donativo',
      recordedBy: 'Sistema', // los donativos de padrinos no guardan quien los registro
    })),
  ].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm border border-slate-100 mb-6">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-800">Conciliación de Transferencias</h1>
      </div>

      <TransfersTable rows={allPayments} canEdit={canEdit} />
    </div>
  );
}
