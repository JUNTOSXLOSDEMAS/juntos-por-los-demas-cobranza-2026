import { PageHeader } from '@/components/layout/PageHeader';
import prisma from '@/lib/prisma';
import { DataTable, type DataColumn, type DataRow } from '@/components/table/DataTable';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

import { requirePageUser } from '@/lib/auth-guards';
import { toMexicoTime } from '@/lib/utils/financial-rules';
import { formatMXN } from '@/lib/utils/format';
import { currentMexicoMonth, FIRST_REPORT_YEAR, parseIntParam, parseMonthFilter, periodLabel, periodRange, reportYears } from '@/lib/reports/params';
import { MonthYearPicker } from '@/components/reports/MonthYearPicker';
import { CONSULTATION_PATIENT_ID, consultationNameFromConcept } from '@/lib/billing/consultation';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Consultas Médicas' };



const COLUMNS: DataColumn[] = [
  { key: 'receipt', label: 'Nota / Folio', className: 'font-medium text-slate-600' },
  { key: 'date', label: 'Fecha', type: 'date' },
  { key: 'name', label: 'Nombre', className: 'font-medium' },
  { key: 'notes', label: 'Notas Adicionales', className: 'text-sm text-slate-600' },
  { key: 'amount', label: 'Importe', type: 'money', align: 'right', className: 'font-bold text-slate-800' },
];

export default async function ConsultasMedicasPage({ searchParams }: { searchParams: Promise<{ m?: string; y?: string }> }) {
  await requirePageUser();
  const params = await searchParams;
  const current = currentMexicoMonth();
  const year = parseIntParam(params.y, FIRST_REPORT_YEAR, current.year) ?? current.year;
  const month = parseMonthFilter(params.m, current.month);
  const { start, end } = periodRange(year, month);

  // solo cobros confirmados: los cancelados y las transferencias sin conciliar no son ingreso.
  // Son las consultas cobradas al paciente fijo y los cobros historicos de caja rapida (valoraciones)
  const consultations = await prisma.payment.findMany({
    where: {
      status: 'COMPLETED',
      paymentDate: { gte: start, lt: end },
      OR: [{ patientId: CONSULTATION_PATIENT_ID }, { isQuickPayment: true }],
    },
    include: { chargeAllocations: { select: { charge: { select: { concept: true } } } } },
    orderBy: { paymentDate: 'desc' }
  });

  const totalConsultations = consultations.reduce((acc, p) => acc + p.finalAmountPaid, 0);

  // el nombre de una consulta nueva sale de la nota con la que se genero el cargo
  const consultationNames = (payment: (typeof consultations)[number]) => {
    if (payment.isQuickPayment) return payment.quickPaymentName || 'Sin nombre';
    const names = payment.chargeAllocations.map(a => consultationNameFromConcept(a.charge.concept) ?? 'Sin nombre');
    return names.length > 0 ? names.join(' · ') : 'Sin nombre';
  };

  const rows: DataRow[] = consultations.map(val => ({
    id: val.id,
    values: {
      receipt: val.receiptNumber,
      date: val.paymentDate.getTime(),
      name: consultationNames(val),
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
      <PageHeader
        title="Consultas Médicas"
        subtitle={`Consultas médicas cobradas en ${periodLabel(year, month)}, con los cobros anteriores de valoraciones de caja rápida.`}
        backHref="/dashboard/reportes"
      >
        <MonthYearPicker year={year} month={month} years={reportYears(current.year)} />
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm border-l-4 border-l-blue-500">
          <p className="text-sm font-medium text-slate-500">Total Ingresos Consultas Médicas</p>
          <h2 className="text-3xl font-extrabold mt-2 text-blue-600">{formatMXN(totalConsultations)}</h2>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-xl shadow-blue-900/5 overflow-hidden">
        <DataTable
          columns={COLUMNS}
          rows={rows}
          searchPlaceholder="Buscar por nota, nombre o fecha"
          emptyMessage="No hay consultas médicas registradas."
          initialSort={{ key: 'date', dir: 'desc' }}
        />
      </div>
    </div>
  );
}
