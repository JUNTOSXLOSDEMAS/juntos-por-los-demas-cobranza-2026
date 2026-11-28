import { PageHeader } from '@/components/layout/PageHeader';
import prisma from '@/lib/prisma';
import { DataTable, type DataColumn, type DataRow } from '@/components/table/DataTable';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

import { requirePageUser } from '@/lib/auth-guards';
import { currentMexicoMonth, FIRST_REPORT_YEAR, parseIntParam, parseMonthFilter, periodLabel, periodRange, reportYears } from '@/lib/reports/params';
import { MonthYearPicker } from '@/components/reports/MonthYearPicker';
import { StatCard } from '@/components/reports/StatCard';
import { BarChartView } from '@/components/reports/charts/BarChartView';
import { SERIES_COLORS } from '@/components/reports/charts/colors';
import { roundMoney } from '@/lib/billing/packages';
import { CONSULTATION_PATIENT_ID, consultationNameFromConcept } from '@/lib/billing/consultation';
import { cashTotalsByDay } from '@/lib/reports/cash';
import { mexicoYearMonth, toMexicoTime } from '@/lib/utils/financial-rules';
import { EMPTY_VALUE, formatMXN, MONTH_NAMES } from '@/lib/utils/format';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Cobranza en Efectivo' };

const PAYMENT_COLUMNS: DataColumn[] = [
  { key: 'receipt', label: 'Folio', className: 'font-medium text-slate-600' },
  { key: 'date', label: 'Fecha', type: 'date' },
  { key: 'patient', label: 'Paciente', className: 'font-medium' },
  { key: 'recordedBy', label: 'Cobró', className: 'text-sm text-slate-600' },
  { key: 'amount', label: 'Monto', type: 'money', align: 'right', className: 'font-bold text-slate-800' },
];

const DAY_COLUMNS: DataColumn[] = [
  { key: 'day', label: 'Día', type: 'date' },
  { key: 'count', label: 'Cobros', type: 'number', align: 'right' },
  { key: 'total', label: 'Total en efectivo', type: 'money', align: 'right', className: 'font-bold text-slate-800' },
];

const dayKey = (date: Date) => format(toMexicoTime(date), 'yyyy-MM-dd');

export default async function CobranzaEfectivoPage({ searchParams }: { searchParams: Promise<{ m?: string; y?: string }> }) {
  await requirePageUser();
  const params = await searchParams;
  const current = currentMexicoMonth();
  const year = parseIntParam(params.y, FIRST_REPORT_YEAR, current.year) ?? current.year;
  const month = parseMonthFilter(params.m, current.month);
  const period = periodLabel(year, month);
  const { start, end } = periodRange(year, month);

  // solo cobros confirmados en efectivo: los anulados no son ingreso. Los donativos de padrinos
  // no son cobranza y no entran
  const payments = await prisma.payment.findMany({
    where: { status: 'COMPLETED', paymentMethod: 'CASH', paymentDate: { gte: start, lt: end } },
    orderBy: { paymentDate: 'desc' },
    select: {
      id: true,
      receiptNumber: true,
      paymentDate: true,
      finalAmountPaid: true,
      recordedBy: true,
      patientId: true,
      isQuickPayment: true,
      quickPaymentName: true,
      patient: { select: { fullName: true } },
      chargeAllocations: { select: { charge: { select: { concept: true } } } },
    },
  });

  const total = roundMoney(payments.reduce((acc, p) => acc + p.finalAmountPaid, 0));
  const days = cashTotalsByDay(payments, dayKey);

  // grafica: por dia si se ve un mes, por mes si se ve el año completo
  const chart = month
    ? Array.from({ length: new Date(year, month, 0).getDate() }, (_, i) => ({ periodo: String(i + 1), efectivo: 0 }))
    : MONTH_NAMES.map(name => ({ periodo: name.slice(0, 3), efectivo: 0 }));
  for (const p of payments) {
    const index = month ? toMexicoTime(p.paymentDate).getDate() - 1 : mexicoYearMonth(p.paymentDate).month - 1;
    const bucket = Math.min(Math.max(index, 0), chart.length - 1);
    chart[bucket].efectivo = roundMoney(chart[bucket].efectivo + p.finalAmountPaid);
  }

  // quien pago: el paciente; en una consulta medica, el nombre anotado al generarla
  const payer = (p: (typeof payments)[number]) => {
    if (p.isQuickPayment) return p.quickPaymentName || 'Sin nombre';
    if (p.patientId === CONSULTATION_PATIENT_ID) {
      const names = p.chargeAllocations.map(a => consultationNameFromConcept(a.charge.concept)).filter(Boolean);
      return names.length > 0 ? `Consulta médica: ${names.join(' · ')}` : 'Consulta médica';
    }
    return p.patient?.fullName ?? EMPTY_VALUE;
  };

  const paymentRows: DataRow[] = payments.map(p => ({
    id: p.id,
    values: {
      receipt: p.receiptNumber ?? EMPTY_VALUE,
      date: p.paymentDate.getTime(),
      patient: payer(p),
      recordedBy: p.recordedBy || 'Sistema',
      amount: p.finalAmountPaid,
    },
    searchExtra: format(toMexicoTime(p.paymentDate), "d MMMM yyyy", { locale: es }),
    display: {
      date: format(toMexicoTime(p.paymentDate), "d 'de' MMMM, yyyy HH:mm", { locale: es }),
      amount: formatMXN(p.finalAmountPaid),
    },
  }));

  const dayRows: DataRow[] = days.map(d => {
    // el dia ya viene en hora de Mexico: se arma a mediodia para que ninguna zona lo mueva de fecha
    const date = new Date(`${d.day}T12:00:00`);
    return {
      id: d.day,
      values: { day: date.getTime(), count: d.count, total: d.total },
      searchExtra: format(date, "d MMMM yyyy", { locale: es }),
      display: {
        day: format(date, "EEEE d 'de' MMMM", { locale: es }),
        total: formatMXN(d.total),
      },
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cobranza en Efectivo"
        subtitle={`Cobros confirmados en efectivo de ${period}, con el total de cada día para cuadrar la caja.`}
        backHref="/dashboard/reportes"
      >
        <MonthYearPicker year={year} month={month} years={reportYears(current.year)} />
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label={`Efectivo de ${period}`} value={formatMXN(total)} tone="green" />
        <StatCard label="Cobros en efectivo" value={payments.length.toLocaleString('es-MX')} detail={`${days.length} ${days.length === 1 ? 'día con cobros' : 'días con cobros'}`} tone="slate" />
      </div>

      {payments.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-2">
          <h2 className="text-lg font-bold text-slate-800">{month ? 'Efectivo por día' : 'Efectivo por mes'}</h2>
          <BarChartView
            data={chart}
            categoryKey="periodo"
            valueFormat="currency"
            ariaLabel={`Gráfica de barras: cobranza en efectivo ${month ? 'por día' : 'por mes'} en ${period}`}
            series={[{ key: 'efectivo', name: 'Efectivo', color: SERIES_COLORS.blue }]}
          />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-1 bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <h2 className="px-6 pt-5 text-lg font-bold text-slate-800">Total por día</h2>
          <DataTable
            columns={DAY_COLUMNS}
            rows={dayRows}
            searchPlaceholder="Buscar un día"
            emptyMessage="No hubo cobros en efectivo."
            initialSort={{ key: 'day', dir: 'desc' }}
          />
        </div>
        <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-xl shadow-blue-900/5 overflow-x-auto">
          <DataTable
            columns={PAYMENT_COLUMNS}
            rows={paymentRows}
            className="min-w-[640px]"
            searchPlaceholder="Buscar por folio, paciente, quien cobró o fecha"
            emptyMessage="No hubo cobros en efectivo en este periodo."
            initialSort={{ key: 'date', dir: 'desc' }}
          />
        </div>
      </div>
    </div>
  );
}
