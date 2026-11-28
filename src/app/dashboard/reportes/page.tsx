import prisma from '@/lib/prisma';
import { DataTable, type DataColumn, type DataRow } from '@/components/table/DataTable';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Banknote, ChevronDown, FileText, UserX, AlertTriangle, Stethoscope, TrendingUp } from 'lucide-react';

import { requirePageUser } from '@/lib/auth-guards';
import { currentMexicoMonth, FIRST_REPORT_YEAR, parseIntParam, parseMonthFilter, periodLabel, periodRange, reportYears } from '@/lib/reports/params';
import { MonthYearPicker } from '@/components/reports/MonthYearPicker';
import { BarChartView } from '@/components/reports/charts/BarChartView';
import { SERIES_COLORS } from '@/components/reports/charts/colors';
import { roundMoney } from '@/lib/billing/packages';
import { mexicoYearMonth, toMexicoTime } from '@/lib/utils/financial-rules';
import { formatMXN, MONTH_NAMES } from '@/lib/utils/format';
import { paymentMethodLabel } from '@/lib/utils/labels';
import { CONSULTATION_PATIENT_ID, consultationNameFromConcept } from '@/lib/billing/consultation';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Reporte de Ingresos' };

const COLUMNS: DataColumn[] = [
  { key: 'date', label: 'Fecha', type: 'date' },
  { key: 'concept', label: 'Concepto / Paciente' },
  { key: 'method', label: 'Método' },
  { key: 'recordedBy', label: 'Registrado Por', className: 'text-xs' },
  { key: 'amount', label: 'Monto', type: 'money', align: 'right' },
];

export default async function ReportesPage({ searchParams }: { searchParams: Promise<{ m?: string; y?: string }> }) {
  await requirePageUser();
  const params = await searchParams;
  const current = currentMexicoMonth();
  const year = parseIntParam(params.y, FIRST_REPORT_YEAR, current.year) ?? current.year;
  const month = parseMonthFilter(params.m, current.month);
  const period = periodLabel(year, month);
  const { start, end } = periodRange(year, month);

  // solo cobros confirmados: los cancelados y las transferencias sin conciliar no son ingreso todavia
  const payments = await prisma.payment.findMany({
    where: { status: 'COMPLETED', paymentDate: { gte: start, lt: end } },
    orderBy: { paymentDate: 'desc' },
    include: {
      patient: true,
      chargeAllocations: { include: { charge: true } }
    }
  });

  const sponsorPayments = await prisma.sponsorPayment.findMany({
    where: { status: 'COMPLETED', paymentDate: { gte: start, lt: end } },
    orderBy: { paymentDate: 'desc' },
    include: { sponsor: true }
  });

  const allPayments = [
    ...payments.map(p => ({ ...p, type: 'PATIENT' as const })),
    ...sponsorPayments.map(p => ({ ...p, type: 'SPONSOR' as const, finalAmountPaid: p.amount }))
  ].sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());

  // Sumamos el dinero real y omitimos los pagos en especie
  const totalIngresos = allPayments.reduce((acc, p) => {
    if (p.paymentMethod === 'ESPECIE') return acc;
    return acc + p.finalAmountPaid;
  }, 0);

  // graficas: solo dinero real, igual que el total (lo pagado en especie no entra)
  const realPayments = allPayments.filter(p => p.paymentMethod !== 'ESPECIE');
  const timeChart = month
    ? Array.from({ length: Math.ceil(new Date(year, month, 0).getDate() / 7) }, (_, i) => ({ periodo: `Semana ${i + 1}`, ingresos: 0 }))
    : MONTH_NAMES.map(name => ({ periodo: name.slice(0, 3), ingresos: 0 }));
  // "Cobranza" son los cobros a pacientes: los donativos de padrinos suman en el total de ingresos, no aqui
  for (const p of realPayments.filter(p => p.type === 'PATIENT')) {
    const index = month
      ? Math.ceil(toMexicoTime(p.paymentDate).getDate() / 7) - 1
      : mexicoYearMonth(p.paymentDate).month - 1;
    // por si el calculo de la zona horaria diera un dia fuera del mes
    const bucket = Math.min(Math.max(index, 0), timeChart.length - 1);
    timeChart[bucket].ingresos = roundMoney(timeChart[bucket].ingresos + p.finalAmountPaid);
  }
  const byMethod = new Map<string, number>();
  for (const p of realPayments) {
    const label = paymentMethodLabel(p.paymentMethod);
    byMethod.set(label, roundMoney((byMethod.get(label) ?? 0) + p.finalAmountPaid));
  }
  const methodChart = [...byMethod.entries()].sort((a, b) => b[1] - a[1]).map(([metodo, ingresos]) => ({ metodo, ingresos }));

  // la tabla es un componente cliente: se le pasan valores simples y el JSX ya armado de cada celda
  const rows: DataRow[] = allPayments.map(payment => {
    const method = paymentMethodLabel(payment.paymentMethod);
    let title: string;
    let subtitle: string;
    // los donativos de padrinos no guardan quien los registro
    let recordedBy = 'Sistema';
    if (payment.type === 'SPONSOR') {
      title = `Padrino: ${payment.sponsor?.name}`;
      subtitle = `Donativo ${payment.periodCovered || ''}`;
    } else {
      recordedBy = payment.recordedBy || 'Sistema';
      if (payment.isQuickPayment) {
        title = `Caja Rápida: ${payment.quickPaymentName}`;
        subtitle = payment.quickPaymentNotes ? `Nota: ${payment.quickPaymentNotes}` : '';
      } else {
        if (payment.patientId === CONSULTATION_PATIENT_ID) {
          // las consultas medicas se cobran a un paciente fijo: lo que importa es el nombre anotado
          const names = payment.chargeAllocations.map(a => consultationNameFromConcept(a.charge.concept)).filter(Boolean);
          title = names.length > 0 ? `Consulta médica: ${names.join(' · ')}` : 'Consulta médica';
          subtitle = '';
        } else {
          title = `Paciente: ${payment.patient?.fullName}`;
          subtitle = `Cubrió ${payment.chargeAllocations?.length} mes(es)`;
        }
      }
    }
    return {
      id: payment.id,
      values: {
        date: payment.paymentDate.getTime(),
        concept: title,
        method,
        recordedBy,
        amount: payment.finalAmountPaid,
      },
      searchExtra: `${subtitle} ${format(toMexicoTime(payment.paymentDate), "d MMMM yyyy", { locale: es })}`,
      display: {
        date: format(toMexicoTime(payment.paymentDate), "d 'de' MMMM, yyyy", { locale: es }),
        concept: (
          <div className="flex flex-col">
            <span className="font-medium">{title}</span>
            {subtitle && <span className="text-xs text-slate-500">{subtitle}</span>}
          </div>
        ),
        method: (
          <>
            {method}
            {payment.paymentMethod === 'ESPECIE' && <span className="block text-[10px] text-orange-500">(No suma al total)</span>}
          </>
        ),
        amount: <span className="font-bold text-green-600">{formatMXN(payment.finalAmountPaid)}</span>,
      },
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100 mb-6 gap-4 xl:gap-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-800">Reporte de Ingresos</h1>
          <p className="text-slate-500 mt-1">Cobros confirmados de {period}.</p>
        </div>
        
        {/* el menu que sale cuando lo ves en celular */}
        <div className="xl:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" className="w-full sm:w-auto font-semibold shadow-sm" />}>
              <FileText className="w-4 h-4 mr-2" />
              Más Reportes
              <ChevronDown className="w-4 h-4 ml-2 opacity-50" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 font-outfit">
              <Link href="/dashboard/reportes/comercial">
                <DropdownMenuItem className="cursor-pointer">
                  <TrendingUp className="w-4 h-4 mr-2" />
                  Reporte Área Comercial
                </DropdownMenuItem>
              </Link>
              <Link href="/dashboard/reportes/efectivo">
                <DropdownMenuItem className="cursor-pointer">
                  <Banknote className="w-4 h-4 mr-2" />
                  Cobranza en Efectivo
                </DropdownMenuItem>
              </Link>
              <Link href="/dashboard/reportes/consultas-medicas">
                <DropdownMenuItem className="cursor-pointer">
                  <Stethoscope className="w-4 h-4 mr-2" />
                  Consultas Médicas
                </DropdownMenuItem>
              </Link>
              <Link href="/dashboard/reportes/bajas">
                <DropdownMenuItem className="cursor-pointer">
                  <UserX className="w-4 h-4 mr-2" />
                  Reporte de Bajas
                </DropdownMenuItem>
              </Link>
              <Link href="/dashboard/reportes/clientes-atrasados">
                <DropdownMenuItem className="cursor-pointer text-red-600 focus:text-red-600 focus:bg-red-50">
                  <AlertTriangle className="w-4 h-4 mr-2" />
                  Clientes Atrasados
                </DropdownMenuItem>
              </Link>
              <Link href="/dashboard/reportes/auditoria">
                <DropdownMenuItem className="cursor-pointer text-emerald-700 focus:text-emerald-700 focus:bg-emerald-50">
                  <FileText className="w-4 h-4 mr-2" />
                  Auditoría
                </DropdownMenuItem>
              </Link>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* los botones grandotes para la compu */}
        <div className="hidden xl:flex flex-wrap justify-end gap-3">
          <Link href="/dashboard/reportes/comercial">
            <Button variant="outline">Reporte Área Comercial</Button>
          </Link>
          <Link href="/dashboard/reportes/efectivo">
            <Button variant="outline">Cobranza en Efectivo</Button>
          </Link>
          <Link href="/dashboard/reportes/consultas-medicas">
            <Button variant="outline">Ver Consultas Médicas</Button>
          </Link>
          <Link href="/dashboard/reportes/bajas">
            <Button variant="outline">Ver Reporte de Bajas</Button>
          </Link>
          <Link href="/dashboard/reportes/clientes-atrasados">
            <Button variant="outline" className="text-red-600 border-red-200 hover:bg-red-50">Clientes Atrasados</Button>
          </Link>
          <Link href="/dashboard/reportes/auditoria">
            <Button variant="outline" className="text-emerald-700 border-emerald-200 hover:bg-emerald-50">Auditoría (Particulares)</Button>
          </Link>
        </div>
      </div>

      <div className="grid items-start gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Ingresos de {period}</p>
          <h2 className="text-3xl font-extrabold mt-2 text-green-600">{formatMXN(totalIngresos)}</h2>
        </div>
        <div className="flex justify-start md:col-span-2 md:justify-end">
          <MonthYearPicker year={year} month={month} years={reportYears(current.year)} />
        </div>
      </div>

      {realPayments.length > 0 && (
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-2">
            <h2 className="text-lg font-bold text-slate-800">{month ? 'Cobranza por semana' : 'Cobranza por mes'}</h2>
            <BarChartView
              data={timeChart}
              categoryKey="periodo"
              valueFormat="currency"
              ariaLabel={`Gráfica de barras: cobranza ${month ? 'por semana' : 'por mes'} en ${period}, sin donativos de padrinos`}
              series={[{ key: 'ingresos', name: 'Cobranza', color: SERIES_COLORS.blue }]}
            />
          </div>
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-2">
            <h2 className="text-lg font-bold text-slate-800">Ingresos por método de pago</h2>
            <BarChartView
              data={methodChart}
              categoryKey="metodo"
              orientation="bars"
              valueFormat="currency"
              showValueLabels
              height={Math.max(160, methodChart.length * 40 + 40)}
              ariaLabel={`Gráfica de barras: ingresos por método de pago en ${period}`}
              series={[{ key: 'ingresos', name: 'Ingresos', color: SERIES_COLORS.blue }]}
            />
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-100 shadow-xl shadow-blue-900/5 overflow-x-auto">
        <DataTable
          columns={COLUMNS}
          rows={rows}
          className="min-w-[800px]"
          searchPlaceholder="Buscar por paciente, método, monto o fecha"
          emptyMessage="No hay pagos registrados aún."
          initialSort={{ key: 'date', dir: 'desc' }}
        />
      </div>
    </div>
  );
}
