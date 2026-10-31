import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PaymentStatusBadge } from '@/components/cobranza/PaymentStatusBadge';
import { StatCard } from '@/components/reports/StatCard';
import { getPatientsWithPaymentStatus } from '@/lib/actions/patient.actions';
import { requirePageUser } from '@/lib/auth-guards';
import { roundMoney } from '@/lib/billing/packages';
import { formatMXN, monthLabel } from '@/lib/utils/format';

export const dynamic = 'force-dynamic';

export default async function ClientesAtrasadosPage() {
  await requirePageUser();
  const now = new Date();
  const patients = await getPatientsWithPaymentStatus();

  // atrasado = tiene una mensualidad pendiente cuya fecha limite ya paso. Las bajas definitivas
  // quedan fuera (su deuda se ve en el Reporte de Bajas); los cargos sin concepto son las mensualidades
  const late = patients
    .filter(p => p.status !== 'INACTIVE')
    .map(p => {
      const overdue = p.pendingCharges.filter(c => c.concept === null && c.dueDate < now);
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

      <div className="bg-white rounded-2xl border border-slate-100 shadow-xl shadow-blue-900/5 overflow-x-auto">
        <Table className="min-w-225 whitespace-nowrap tabular-nums">
          <TableHeader>
            <TableRow>
              <TableHead>Folio</TableHead>
              <TableHead>Nombre del Paciente</TableHead>
              <TableHead>Servicio</TableHead>
              <TableHead className="text-center">Mensualidades vencidas</TableHead>
              <TableHead>Atrasado desde</TableHead>
              <TableHead className="text-right">Mora</TableHead>
              <TableHead className="text-right">Deuda</TableHead>
              <TableHead>Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {late.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-6 text-slate-500">
                  No hay clientes atrasados.
                </TableCell>
              </TableRow>
            ) : late.map(p => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.folio || 'N/A'}</TableCell>
                <TableCell>{p.fullName}</TableCell>
                <TableCell className="text-slate-600">{p.serviceName}</TableCell>
                <TableCell className="text-center">{p.overdueCount}</TableCell>
                <TableCell className="text-slate-600">{p.oldest ? monthLabel(p.oldest.year, p.oldest.month) : '—'}</TableCell>
                <TableCell className="text-right">{p.lateFee > 0 ? formatMXN(p.lateFee) : <span className="text-slate-400">—</span>}</TableCell>
                <TableCell className="text-right font-semibold text-red-600">{formatMXN(p.debt)}</TableCell>
                <TableCell>
                  <PaymentStatusBadge
                    status={p.status}
                    hasPendingTransfer={false}
                    hasLateFee={p.lateFee > 0}
                    isSuspended={p.status === 'SUSPENDED'}
                    paymentColor={p.paymentColor}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
