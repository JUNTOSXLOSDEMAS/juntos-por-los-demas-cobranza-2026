import prisma from '@/lib/prisma';
import { DataTable, type DataColumn, type DataRow } from '@/components/table/DataTable';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

import { requirePageUser } from '@/lib/auth-guards';
import { toMexicoTime } from '@/lib/utils/financial-rules';
import { formatMXN } from '@/lib/utils/format';
import { currentMexicoMonth, FIRST_REPORT_YEAR, parseIntParam, parseMonthFilter, periodLabel, periodRange, reportYears } from '@/lib/reports/params';
import { MonthYearPicker } from '@/components/reports/MonthYearPicker';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Valoraciones' };



const COLUMNS: DataColumn[] = [
  { key: 'receipt', label: 'Nota / Folio', className: 'font-medium text-slate-600' },
  { key: 'date', label: 'Fecha', type: 'date' },
  { key: 'name', label: 'Nombre', className: 'font-medium' },
  { key: 'notes', label: 'Notas Adicionales', className: 'text-sm text-slate-600' },
  { key: 'amount', label: 'Importe', type: 'money', align: 'right', className: 'font-bold text-slate-800' },
];

export default async function ValoracionesPage({ searchParams }: { searchParams: Promise<{ m?: string; y?: string }> }) {
  await requirePageUser();
  const params = await searchParams;
  const current = currentMexicoMonth();
  const year = parseIntParam(params.y, FIRST_REPORT_YEAR, current.year) ?? current.year;
  const month = parseMonthFilter(params.m, current.month);
  const { start, end } = periodRange(year, month);

  // solo cobros confirmados: los cancelados y las transferencias sin conciliar no son ingreso
  const valuations = await prisma.payment.findMany({
    where: { isQuickPayment: true, status: 'COMPLETED', paymentDate: { gte: start, lt: end } },
    orderBy: { paymentDate: 'desc' }
  });

  const totalValuations = valuations.reduce((acc, p) => acc + p.finalAmountPaid, 0);

  const rows: DataRow[] = valuations.map(val => ({
    id: val.id,
    values: {
      receipt: val.receiptNumber,
      date: val.paymentDate.getTime(),
      name: val.quickPaymentName,
      notes: val.quickPaymentNotes || '-',
      amount: val.finalAmountPaid,
    },
    searchExtra: format(toMexicoTime(val.paymentDate), "d MMMM yyyy", { locale: es }),
    display: {
      date: format(toMexicoTime(val.paymentDate), "d 'de' MMMM, yyyy", { locale: es }),
      amount: formatMXN(val.finalAmountPaid),
    },
  }));

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm border border-slate-100 mb-6">
        <div className="flex items-center gap-4">
          <Link href="/dashboard/reportes">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-800">Reporte de Valoraciones (Caja Rápida)</h1>
            <p className="text-slate-500 mt-1">Pagos de primera vez / valoraciones médicas de {periodLabel(year, month)}.</p>
          </div>
        </div>
        <MonthYearPicker year={year} month={month} years={reportYears(current.year)} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm border-l-4 border-l-blue-500">
          <p className="text-sm font-medium text-slate-500">Total Ingresos Valoraciones</p>
          <h2 className="text-3xl font-extrabold mt-2 text-blue-600">{formatMXN(totalValuations)}</h2>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-xl shadow-blue-900/5 overflow-hidden">
        <DataTable
          columns={COLUMNS}
          rows={rows}
          searchPlaceholder="Buscar por nota, nombre o fecha"
          emptyMessage="No hay valoraciones registradas."
          initialSort={{ key: 'date', dir: 'desc' }}
        />
      </div>
    </div>
  );
}
