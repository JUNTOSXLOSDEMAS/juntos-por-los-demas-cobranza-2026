import { PageHeader } from '@/components/layout/PageHeader';
import Link from 'next/link';
import { getPendingTransfers } from '@/lib/actions/payment.actions';
import { getReconciliationSheet, type ReconciliationSheetResult } from '@/lib/actions/reconciliation.actions';
import { requirePageUser } from '@/lib/auth-guards';
import { isDemoMode } from '@/lib/demo-mode';
import { hasPermission } from '@/lib/permissions';
import { currentMexicoMonth, FIRST_REPORT_YEAR, parseIntParam, reportYears } from '@/lib/reports/params';
import { toMexicoTime } from '@/lib/utils/financial-rules';
import { EMPTY_VALUE, monthLabel } from '@/lib/utils/format';
import { MonthYearPicker } from '@/components/reports/MonthYearPicker';
import { format } from 'date-fns';
import { TransfersTable, type TransferRow } from './TransfersTable';
import { ReconciliationSheet } from './ReconciliationSheet';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Conciliación' };

const tabClass = (active: boolean) =>
  `rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${active ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`;

export default async function ConciliacionPage({ searchParams }: { searchParams: Promise<{ tab?: string; m?: string; y?: string }> }) {
  const user = await requirePageUser();
  const params = await searchParams;
  // aprobar o rechazar transferencias y editar la hoja del CRM: "Permiso para Conciliar"
  const canEdit = isDemoMode() || hasPermission(user?.role, 'conciliation.manage');
  const showSheet = params.tab === 'hoja';

  const header = (
    <>
      <PageHeader title="Conciliación" />
      <nav className="flex flex-wrap gap-2" aria-label="Secciones de conciliación">
        <Link href="/dashboard/conciliacion" className={tabClass(!showSheet)} aria-current={!showSheet ? 'page' : undefined}>
          Transferencias pendientes
        </Link>
        <Link href="/dashboard/conciliacion?tab=hoja" className={tabClass(showSheet)} aria-current={showSheet ? 'page' : undefined}>
          Hoja del CRM
        </Link>
      </nav>
    </>
  );

  if (showSheet) {
    const current = currentMexicoMonth();
    const year = parseIntParam(params.y, FIRST_REPORT_YEAR, current.year) ?? current.year;
    const month = parseIntParam(params.m, 1, 12) ?? current.month;

    // si todavia no se corrio el SQL 005 la tabla no existe: se avisa en lugar de tronar la pagina
    let sheet: ReconciliationSheetResult | null = null;
    let missingTable = false;
    try {
      sheet = await getReconciliationSheet(year, month);
    } catch (error) {
      // P2021: la tabla no existe todavia. Cualquier otro error es otra cosa y no se disfraza
      missingTable = (error as { code?: string })?.code === 'P2021';
      console.error('No se pudo leer la hoja de conciliación:', (error as { name?: string })?.name ?? 'Error');
    }

    return (
      <div className="space-y-6">
        {header}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-800">Hoja de {monthLabel(year, month)}</h2>
            <p className="text-sm text-slate-500">Pega aquí lo que sale del CRM para cruzarlo con las transferencias. Cada mes tiene su propia hoja.</p>
          </div>
          <MonthYearPicker year={year} month={month} years={reportYears(current.year)} hidden={{ tab: 'hoja' }} />
        </div>
        {sheet?.damaged ? (
          <p className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800">
            La hoja guardada de este mes no se puede leer. No se muestra vacía ni se puede guardar encima para no borrarla: avisa a quien administra el sistema.
          </p>
        ) : sheet ? (
          // la llave reinicia la hoja al cambiar de mes en lugar de arrastrar lo que se estaba editando
          <ReconciliationSheet key={`${year}-${month}`} year={year} month={month} initial={sheet} canEdit={canEdit} />
        ) : (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-800">
            {missingTable
              ? 'La hoja de conciliación todavía no está disponible. Avisa a quien administra el sistema.'
              : 'No se pudo cargar la hoja. Intenta de nuevo en un momento.'}
          </p>
        )}
      </div>
    );
  }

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
      period: p.chargeAllocations?.map(ca => monthLabel(ca.charge.periodYear, ca.charge.periodMonth)).join(', ') || EMPTY_VALUE,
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
      {header}
      <TransfersTable rows={allPayments} canEdit={canEdit} />
    </div>
  );
}
