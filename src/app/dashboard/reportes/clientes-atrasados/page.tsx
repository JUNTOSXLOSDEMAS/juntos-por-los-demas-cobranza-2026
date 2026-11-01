import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable, type DataColumn, type DataRow } from '@/components/table/DataTable';
import { PaymentStatusBadge, paymentStatusLabel, paymentStatusUrgency } from '@/components/cobranza/PaymentStatusBadge';
import { StatCard } from '@/components/reports/StatCard';
import { BarChartView } from '@/components/reports/charts/BarChartView';
import { SERIES_COLORS } from '@/components/reports/charts/colors';
import { currentMexicoMonth } from '@/lib/reports/params';
import { getPatientsWithPaymentStatus } from '@/lib/actions/patient.actions';
import { requirePageUser } from '@/lib/auth-guards';
import { roundMoney } from '@/lib/billing/packages';
import { EMPTY_VALUE, formatMXN, monthLabel } from '@/lib/utils/format';
import { isPastDueMexico } from '@/lib/utils/financial-rules';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Clientes Atrasados' };

const COLUMNS: DataColumn[] = [
  { key: 'folio', label: 'Folio', className: 'font-medium' },
  { key: 'name', label: 'Nombre del Paciente' },
  { key: 'service', label: 'Servicio', className: 'text-slate-600' },
  { key: 'overdue', label: 'Mensualidades vencidas', type: 'number', align: 'center' },
  { key: 'since', label: 'Atrasado desde', className: 'text-slate-600', searchable: false },
  { key: 'lateFee', label: 'Mora', type: 'money', align: 'right' },
  { key: 'debt', label: 'Deuda', type: 'money', align: 'right' },
  { key: 'status', label: 'Estado', searchable: false },
];

export default async function ClientesAtrasadosPage() {
  await requirePageUser();
  const now = new Date();
  const patients = await getPatientsWithPaymentStatus();

  // atrasado = tiene una mensualidad pendiente cuya fecha limite ya paso. Las bajas definitivas
  // quedan fuera (su deuda se ve en el Reporte de Bajas); los cargos sin concepto son las mensualidades
  const late = patients
    .filter(p => p.status !== 'INACTIVE')
    .map(p => {
      const overdue = p.pendingCharges.filter(c => c.concept === null && isPastDueMexico(c.dueDate, now));
      const oldest = overdue.reduce<{ year: number; month: number } | null>((acc, c) => {
        const older = !acc || c.periodYear < acc.year || (c.periodYear === acc.year && c.periodMonth < acc.month);
        return older ? { year: c.periodYear, month: c.periodMonth } : acc;
      }, null);
      return {
        id: p.id,
        folio: p.folio,
        fullName: p.fullName,
        serviceName: p.serviceName,
        status: p.status,
        paymentColor: p.paymentColor,
        hasPendingTransfer: p.hasPendingTransfer,
        overdueCount: overdue.length,
        oldest,
        lateFee: roundMoney(p.pendingCharges.reduce((acc, c) => acc + c.calculatedLateFee, 0)),
        debt: roundMoney(p.totalDebt),
      };
    })
    .filter(p => p.overdueCount > 0)
    .sort((a, b) => b.debt - a.debt);

  const totalDebt = roundMoney(late.reduce((acc, p) => acc + p.debt, 0));
  const totalLateFee = roundMoney(late.reduce((acc, p) => acc + p.lateFee, 0));

  // antiguedad = meses entre su mensualidad vencida mas vieja y el mes actual
  const today = currentMexicoMonth();
  const AGE_LABELS = ['Este mes', '1 mes', '2 meses', '3 meses o más'];
  const ageBuckets = AGE_LABELS.map(label => ({ label, clients: 0, debt: 0 }));
  for (const p of late) {
    if (!p.oldest) continue;
    const age = Math.max(0, (today.year * 12 + today.month) - (p.oldest.year * 12 + p.oldest.month));
    const bucket = ageBuckets[Math.min(age, ageBuckets.length - 1)];
    bucket.clients += 1;
    bucket.debt = roundMoney(bucket.debt + p.debt);
  }
  const ageChart = ageBuckets.map(b => ({
    antiguedad: `${b.label} · ${b.clients} ${b.clients === 1 ? 'cliente' : 'clientes'}`,
    deuda: b.debt,
  }));

  const rows: DataRow[] = late.map(p => {
    const badge = {
      status: p.status,
      hasPendingTransfer: p.hasPendingTransfer,
      hasLateFee: p.lateFee > 0,
      isSuspended: p.status === 'SUSPENDED',
      paymentColor: p.paymentColor,
    };
    return {
      id: p.id,
      values: {
        folio: p.folio || EMPTY_VALUE,
        name: p.fullName,
        service: p.serviceName,
        overdue: p.overdueCount,
        // año y mes juntos para que ordene por fecha y no por nombre del mes
        since: p.oldest ? p.oldest.year * 100 + p.oldest.month : null,
        lateFee: p.lateFee,
        debt: p.debt,
        status: paymentStatusUrgency(badge),
      },
      searchExtra: `${p.oldest ? monthLabel(p.oldest.year, p.oldest.month) : ''} ${paymentStatusLabel(badge)}`,
      display: {
        since: p.oldest ? monthLabel(p.oldest.year, p.oldest.month) : '—',
        lateFee: p.lateFee > 0 ? formatMXN(p.lateFee) : <span className="text-slate-400">—</span>,
        debt: <span className="font-semibold text-red-600">{formatMXN(p.debt)}</span>,
        status: <PaymentStatusBadge {...badge} />,
      },
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100 gap-4">
        <div className="flex items-center gap-4">
          <Link href="/dashboard/reportes">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-800">Clientes Atrasados</h1>
            <p className="text-slate-500 mt-1">Pacientes con una mensualidad vencida, de mayor a menor deuda. No incluye a quien solo debe una inscripción o un paquete de sesiones.</p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard
          label="Clientes atrasados"
          value={late.length.toLocaleString('es-MX')}
          detail="Con al menos una mensualidad vencida"
          tone="orange"
        />
        <StatCard
          label="Deuda total"
          value={formatMXN(totalDebt)}
          detail="Todos sus cargos pendientes, con mora"
          tone="red"
        />
        <StatCard
          label="Mora acumulada"
          value={formatMXN(totalLateFee)}
          detail="Incluida en la deuda total"
          tone="slate"
        />
      </div>

      {late.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-2">
          <div>
            <h2 className="text-lg font-bold text-slate-800">Antigüedad de la deuda</h2>
            <p className="text-sm text-slate-500">Deuda de cada cliente según el mes de su mensualidad vencida más antigua.</p>
          </div>
          <BarChartView
            data={ageChart}
            categoryKey="antiguedad"
            orientation="bars"
            valueFormat="currency"
            showValueLabels
            height={ageChart.length * 48 + 40}
            ariaLabel="Gráfica de barras: deuda de los clientes atrasados según la antigüedad de su mensualidad vencida"
            series={[{ key: 'deuda', name: 'Deuda', color: SERIES_COLORS.orange }]}
          />
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-100 shadow-xl shadow-blue-900/5 overflow-x-auto">
        <DataTable
          columns={COLUMNS}
          rows={rows}
          className="min-w-225"
          searchPlaceholder="Buscar por folio, nombre, servicio o estado"
          emptyMessage="No hay clientes atrasados."
          initialSort={{ key: 'debt', dir: 'desc' }}
        />
      </div>
    </div>
  );
}
