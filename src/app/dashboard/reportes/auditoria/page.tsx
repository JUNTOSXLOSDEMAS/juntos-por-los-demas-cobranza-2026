import { getAuditReportData } from '@/lib/actions/report.actions';
import { DataTable, type DataColumn, type DataRow } from '@/components/table/DataTable';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ExportCsvButton } from './ExportCsvButton';

import { requirePageUser } from '@/lib/auth-guards';
import { currentMexicoMonth, FIRST_REPORT_YEAR, parseIntParam, reportYears } from '@/lib/reports/params';
import { formatMXN, monthLabel } from '@/lib/utils/format';
import { chargeStatusText } from '@/lib/utils/labels';
import { MonthYearPicker } from '@/components/reports/MonthYearPicker';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Auditoría' };

const COLUMNS: DataColumn[] = [
  { key: 'week', label: 'Sem' },
  { key: 'billing', label: 'Mes de facturación' },
  { key: 'area', label: 'Área' },
  { key: 'folio', label: 'Folio' },
  { key: 'name', label: 'Nombre', className: 'font-medium' },
  { key: 'service', label: 'Servicio' },
  { key: 'vxs', label: 'VxS' },
  { key: 'paid', label: 'Pago', type: 'money' },
  { key: 'listPrice', label: 'Precio de Lista', type: 'money' },
  { key: 'extra', label: 'Insc. / Recargo' },
  { key: 'discount', label: 'Descuento', type: 'money' },
  { key: 'lateFees', label: 'Recargos', type: 'money' },
  { key: 'comments', label: 'Comentarios', className: 'text-xs max-w-[200px] truncate' },
  { key: 'status', label: 'Estado' },
];

export default async function AuditoriaPage({ searchParams }: { searchParams: Promise<{ m?: string; y?: string }> }) {
  await requirePageUser();
  const params = await searchParams;
  const current = currentMexicoMonth();
  const year = parseIntParam(params.y, FIRST_REPORT_YEAR, current.year) ?? current.year;
  const month = parseIntParam(params.m, 1, 12) ?? current.month;

  const reportData = await getAuditReportData(month, year);

  const rows: DataRow[] = reportData.map(row => ({
    id: row.id,
    values: {
      week: row.semanaDePago || '-',
      billing: row.mesFactura || '-',
      area: row.area,
      folio: row.folio,
      name: row.nombre,
      service: row.servicio,
      vxs: row.vxs,
      paid: row.pago,
      listPrice: row.precioDeLista,
      extra: row.inscripcionORecargo,
      discount: row.descuento,
      lateFees: row.recargos,
      comments: row.comentarios,
      status: chargeStatusText(row.estado),
    },
    display: {
      paid: <span className="font-bold text-green-600">{formatMXN(row.pago)}</span>,
      listPrice: formatMXN(row.precioDeLista),
      discount: formatMXN(row.descuento),
      lateFees: <span className="text-red-600">{formatMXN(row.recargos)}</span>,
      comments: <span title={row.comentarios}>{row.comentarios}</span>,
      status: (
        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${row.estado === 'PAID' ? 'bg-green-100 text-green-700' : row.estado === 'PENDING' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
          {chargeStatusText(row.estado)}
        </span>
      ),
    },
  }));

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm border border-slate-100 mb-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-800">Reporte de Auditoría (Particulares)</h1>
          <p className="text-slate-500 mt-1">
            Bitácora operativa de cobranza de {monthLabel(year, month)}.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <MonthYearPicker year={year} month={month} years={reportYears(current.year)} />
          <ExportCsvButton data={reportData} filename={`Auditoria_Cobranza_${year}_${month}.csv`} />
          <Link href="/dashboard/reportes">
            <Button variant="outline">Volver a Reportes</Button>
          </Link>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-xl shadow-blue-900/5 overflow-hidden overflow-x-auto">
        <DataTable
          columns={COLUMNS}
          rows={rows}
          className="min-w-[1200px]"
          searchPlaceholder="Buscar por folio, nombre, servicio o estado"
          emptyMessage="No hay cargos generados en este periodo."
        />
      </div>
    </div>
  );
}
