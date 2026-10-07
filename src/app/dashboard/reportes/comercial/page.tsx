import Link from 'next/link';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { requirePageUser } from '@/lib/auth-guards';
import { getChurnForMonth, getCommercialTrend, getNewPatientsForMonth } from '@/lib/reports/churn';
import { currentMexicoMonth, FIRST_REPORT_YEAR, parseIntParam, reportYears } from '@/lib/reports/params';
import { toMexicoTime } from '@/lib/utils/financial-rules';
import { formatMXN, monthLabel, shortMonthLabel } from '@/lib/utils/format';
import { StatCard } from '@/components/reports/StatCard';
import { MonthYearPicker } from '@/components/reports/MonthYearPicker';
import { BarChartView } from '@/components/reports/charts/BarChartView';
import { SERIES_COLORS } from '@/components/reports/charts/colors';

export const dynamic = 'force-dynamic';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const day = (date: Date) => format(toMexicoTime(date), "d 'de' MMM", { locale: es });

export default async function ReporteComercialPage({ searchParams }: { searchParams: Promise<{ m?: string; y?: string }> }) {
  await requirePageUser();
  const params = await searchParams;
  const current = currentMexicoMonth();
  const year = parseIntParam(params.y, FIRST_REPORT_YEAR, current.year) ?? current.year;
  const month = parseIntParam(params.m, 1, 12) ?? current.month;
  const selected = { year, month };

  const [churn, newPatients, trend] = await Promise.all([
    getChurnForMonth(selected),
    getNewPatientsForMonth(selected),
    getCommercialTrend(selected, 6),
  ]);

  const lost = churn.reduce((acc, r) => acc + r.monthlyLoss, 0);
  const newMonthly = newPatients.reduce((acc, r) => acc + r.monthlyAmount, 0);
  const newPackages = newPatients.reduce((acc, r) => acc + r.packageAmount, 0);
  const monthlyCount = newPatients.filter(r => !r.isOneTime).length;
  const oneTimeCount = newPatients.length - monthlyCount;
  const balance = newMonthly - lost;

  const chartData = trend.map(p => ({
    mes: shortMonthLabel(p.year, p.month),
    lost: p.lost,
    newMonthly: p.newMonthly,
    newPackages: p.newPackages,
  }));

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
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-800">Reporte Área Comercial</h1>
            <p className="text-slate-500 mt-1">Bajas contra clientes nuevos de {monthLabel(year, month)}.</p>
          </div>
        </div>
        <MonthYearPicker year={year} month={month} years={reportYears(current.year)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Ingreso mensual perdido por bajas"
          value={formatMXN(lost)}
          detail={plural(churn.length, 'baja', 'bajas')}
          tone="orange"
        />
        <StatCard
          label="Ingreso mensual de clientes nuevos"
          value={formatMXN(newMonthly)}
          detail={plural(monthlyCount, 'alta con mensualidad', 'altas con mensualidad')}
          tone="blue"
        />
        <StatCard
          label="Paquetes de clientes nuevos"
          value={formatMXN(newPackages)}
          detail={plural(oneTimeCount, 'alta de pago único', 'altas de pago único')}
          tone="teal"
        />
        <StatCard
          label="Balance mensual"
          value={formatMXN(balance)}
          detail="Mensualidades nuevas menos las perdidas"
          tone={balance >= 0 ? 'green' : 'red'}
        />
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-800">Últimos 6 meses</h2>
          <p className="text-sm text-slate-500">Monto mensual perdido por bajas contra lo que suman los clientes nuevos.</p>
        </div>
        <BarChartView
          data={chartData}
          categoryKey="mes"
          valueFormat="currency"
          ariaLabel="Gráfica de barras: monto perdido por bajas contra monto de clientes nuevos por mes"
          series={[
            { key: 'lost', name: 'Perdido por bajas', color: SERIES_COLORS.orange },
            { key: 'newMonthly', name: 'Nuevos (mensualidad)', color: SERIES_COLORS.blue, stackId: 'nuevos' },
            { key: 'newPackages', name: 'Nuevos (pago único)', color: SERIES_COLORS.aqua, stackId: 'nuevos' },
          ]}
        />
        <details className="text-sm">
          <summary className="cursor-pointer text-slate-500 hover:text-slate-700">Ver datos de la gráfica</summary>
          <div className="overflow-x-auto mt-3">
            <Table className="tabular-nums">
              <TableHeader>
                <TableRow>
                  <TableHead>Mes</TableHead>
                  <TableHead className="text-right">Bajas</TableHead>
                  <TableHead className="text-right">Perdido</TableHead>
                  <TableHead className="text-right">Altas</TableHead>
                  <TableHead className="text-right">Nuevos (mensualidad)</TableHead>
                  <TableHead className="text-right">Nuevos (pago único)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trend.map(p => (
                  <TableRow key={`${p.year}-${p.month}`}>
                    <TableCell>{monthLabel(p.year, p.month)}</TableCell>
                    <TableCell className="text-right">{p.bajas}</TableCell>
                    <TableCell className="text-right">{formatMXN(p.lost)}</TableCell>
                    <TableCell className="text-right">{p.altas}</TableCell>
                    <TableCell className="text-right">{formatMXN(p.newMonthly)}</TableCell>
                    <TableCell className="text-right">{formatMXN(p.newPackages)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </details>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-6 pb-0">
            <h2 className="text-lg font-bold text-slate-800">Bajas del mes</h2>
            <p className="text-sm text-slate-500">Quiénes se fueron y cuánto se deja de cobrar cada mes.</p>
          </div>
          <div className="overflow-x-auto">
            <Table className="min-w-160">
              <TableHeader>
                <TableRow>
                  <TableHead>Paciente</TableHead>
                  <TableHead>Servicio</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead className="text-right">Monto mensual</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {churn.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-6 text-slate-500">No hubo bajas este mes.</TableCell>
                  </TableRow>
                ) : churn.map(r => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.fullName}</TableCell>
                    <TableCell className="text-slate-600">{r.serviceName}</TableCell>
                    <TableCell className="text-slate-600 max-w-48 truncate" title={r.reason}>{r.reason}</TableCell>
                    <TableCell className="text-slate-600">{day(r.deactivatedAt)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.isOneTime ? <span className="text-slate-400">Pago único</span> : formatMXN(r.monthlyLoss)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-6 pb-0">
            <h2 className="text-lg font-bold text-slate-800">Clientes nuevos del mes</h2>
            <p className="text-sm text-slate-500">Altas del mes con su mensualidad o el paquete que compraron.</p>
          </div>
          <div className="overflow-x-auto">
            <Table className="min-w-160">
              <TableHeader>
                <TableRow>
                  <TableHead>Paciente</TableHead>
                  <TableHead>Servicio</TableHead>
                  <TableHead>Alta</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {newPatients.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-6 text-slate-500">No hubo altas este mes.</TableCell>
                  </TableRow>
                ) : newPatients.map(r => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.fullName}</TableCell>
                    <TableCell className="text-slate-600">{r.serviceName}</TableCell>
                    <TableCell className="text-slate-600">{day(r.createdAt)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.isOneTime
                        ? <>{formatMXN(r.packageAmount)} <span className="text-xs text-slate-400">pago único</span></>
                        : <>{formatMXN(r.monthlyAmount)} <span className="text-xs text-slate-400">/ mes</span></>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>
    </div>
  );
}
