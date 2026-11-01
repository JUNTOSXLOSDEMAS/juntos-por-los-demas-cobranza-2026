import Link from 'next/link';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { requirePageUser } from '@/lib/auth-guards';
import { getChurn, type ChurnRow } from '@/lib/reports/churn';
import { currentMexicoMonth, FIRST_REPORT_YEAR, parseIntParam, parseMonthFilter, periodLabel, periodRange, reportYears } from '@/lib/reports/params';
import { mexicoYearMonth, toMexicoTime } from '@/lib/utils/financial-rules';
import { formatMXN, MONTH_NAMES } from '@/lib/utils/format';
import { StatCard } from '@/components/reports/StatCard';
import { MonthYearPicker } from '@/components/reports/MonthYearPicker';
import { BarChartView } from '@/components/reports/charts/BarChartView';
import { SERIES_COLORS } from '@/components/reports/charts/colors';
import { BajasTable, type BajaRow } from './BajasTable';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Reporte de Bajas' };

export default async function BajasPage({ searchParams }: { searchParams: Promise<{ m?: string; y?: string }> }) {
  await requirePageUser();
  const params = await searchParams;
  const current = currentMexicoMonth();
  const year = parseIntParam(params.y, FIRST_REPORT_YEAR, current.year) ?? current.year;

  // sin mes se ve el año completo
  const month = parseMonthFilter(params.m, null);
  const period = periodLabel(year, month);
  const { start, end } = periodRange(year, month);
  const churn = await getChurn(start, end);

  const totalLoss = churn.reduce((acc, r) => acc + r.monthlyLoss, 0);
  const totalDebt = churn.reduce((acc, r) => acc + r.debt, 0);

  // meses del año (hasta el actual si es el año en curso), del mas reciente al mas antiguo
  const lastMonth = year === current.year ? current.month : 12;
  const byMonth = new Map<number, ChurnRow[]>();
  for (const row of churn) {
    const { month } = mexicoYearMonth(row.deactivatedAt);
    byMonth.set(month, [...(byMonth.get(month) ?? []), row]);
  }

  const tableRows: BajaRow[] = churn.map(r => ({
    id: r.id,
    folio: r.folio,
    fullName: r.fullName,
    serviceName: r.serviceName,
    isOneTime: r.isOneTime,
    reason: r.reason,
    deactivatedAt: r.deactivatedAt.getTime(),
    dateLabel: format(toMexicoTime(r.deactivatedAt), "d 'de' MMMM, yyyy", { locale: es }),
    month: mexicoYearMonth(r.deactivatedAt).month,
    monthlyLoss: r.monthlyLoss,
    debt: r.debt,
  }));

  const monthlyChart = Array.from({ length: lastMonth }, (_, i) => ({
    mes: MONTH_NAMES[i].slice(0, 3),
    bajas: byMonth.get(i + 1)?.length ?? 0,
  }));

  const reasonCounts = new Map<string, number>();
  for (const row of churn) reasonCounts.set(row.reasonGroup, (reasonCounts.get(row.reasonGroup) ?? 0) + 1);
  const reasonChart = [...reasonCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([motivo, bajas]) => ({ motivo, bajas }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100 gap-4">
        <div className="flex items-center gap-4">
          <Link href="/dashboard/reportes">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-800">Reporte de Bajas</h1>
            <p className="text-slate-500 mt-1">Pacientes suspendidos o dados de baja en {period}, {month ? 'por motivo' : 'por mes y por motivo'}.</p>
          </div>
        </div>
        <MonthYearPicker year={year} month={month} years={reportYears(current.year)} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label={month ? 'Bajas del mes' : 'Bajas del año'} value={churn.length.toLocaleString('es-MX')} tone="orange" />
        <StatCard
          label="Ingreso mensual que se dejó de percibir"
          value={formatMXN(totalLoss)}
          detail="Suma de las mensualidades de quienes se dieron de baja"
          tone="red"
        />
        <StatCard label="Deuda pendiente de las bajas" value={formatMXN(totalDebt)} detail="Cargos pendientes, sin mora" tone="slate" />
      </div>

      {churn.length > 0 && (
        <div className="grid gap-6 xl:grid-cols-2">
          {!month && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-2">
            <h2 className="text-lg font-bold text-slate-800">Bajas por mes</h2>
            <BarChartView
              data={monthlyChart}
              categoryKey="mes"
              valueFormat="count"
              ariaLabel={`Gráfica de barras: número de bajas por mes en ${year}`}
              series={[{ key: 'bajas', name: 'Bajas', color: SERIES_COLORS.blue }]}
            />
          </div>
          )}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-2">
            <h2 className="text-lg font-bold text-slate-800">Bajas por motivo</h2>
            <BarChartView
              data={reasonChart}
              categoryKey="motivo"
              orientation="bars"
              valueFormat="count"
              showValueLabels
              height={Math.max(160, reasonChart.length * 40 + 40)}
              ariaLabel={`Gráfica de barras: número de bajas por motivo en ${period}`}
              series={[{ key: 'bajas', name: 'Bajas', color: SERIES_COLORS.blue }]}
            />
          </div>
        </div>
      )}

      <BajasTable rows={tableRows} year={year} periodLabel={period} />
    </div>
  );
}
