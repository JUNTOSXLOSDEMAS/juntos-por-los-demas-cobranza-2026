"use client";

import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SortableHead } from '@/components/table/SortableHead';
import { TableSearch } from '@/components/table/TableSearch';
import { useTableControls } from '@/components/table/useTableControls';
import { ConciliationActions } from './ConciliationActions';
import { formatMXN } from '@/lib/utils/format';

// forma plana que arma la pagina: asi la tabla no depende de las relaciones de Prisma
export type TransferRow = {
  id: string;
  type: 'PATIENT' | 'SPONSOR';
  createdAt: number; // milisegundos, para ordenar
  dateLabel: string; // ya en hora de Mexico, para que servidor y navegador pinten lo mismo
  name: string;
  folio: string;
  amount: number;
  period: string;
  recordedBy: string;
};

const sorters = {
  createdAt: (r: TransferRow) => r.createdAt,
  name: (r: TransferRow) => r.name,
  amount: (r: TransferRow) => r.amount,
  period: (r: TransferRow) => r.period,
  recordedBy: (r: TransferRow) => r.recordedBy,
};

const searchText = (r: TransferRow) =>
  [r.name, r.folio, r.dateLabel, r.type === 'PATIENT' ? 'paciente' : 'padrino', r.amount.toFixed(2), r.period, r.recordedBy].join(' ');

export function TransfersTable({ rows, canEdit }: { rows: TransferRow[]; canEdit: boolean }) {
  const { visible, query, setQuery, sort, toggleSort, total } = useTableControls({ rows, searchText, sorters });

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-xl shadow-blue-900/5 overflow-hidden">
      <TableSearch value={query} onChange={setQuery} shown={visible.length} total={total} placeholder="Buscar por nombre, folio, monto o mes" />
      <Table>
        <TableHeader>
          <TableRow>
            <SortableHead label="Fecha Registro" sortKey="createdAt" sort={sort} onSort={toggleSort} />
            <SortableHead label="Paciente (Folio)" sortKey="name" sort={sort} onSort={toggleSort} />
            <SortableHead label="Monto (Total)" sortKey="amount" sort={sort} onSort={toggleSort} />
            <SortableHead label="Mes de Pago" sortKey="period" sort={sort} onSort={toggleSort} />
            <SortableHead label="Registrado por" sortKey="recordedBy" sort={sort} onSort={toggleSort} />
            <TableHead className="text-right">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((payment) => (
            <TableRow key={payment.id}>
              <TableCell>{payment.dateLabel}</TableCell>
              <TableCell>
                <span className="font-medium">{payment.name}</span>
                {payment.type === 'PATIENT' ? (
                  <Badge variant="outline" className="ml-2">Paciente</Badge>
                ) : (
                  <Badge variant="secondary" className="ml-2 bg-blue-100 text-blue-700">Padrino</Badge>
                )}
                <span className="text-xs text-muted-foreground block">Folio: {payment.folio}</span>
              </TableCell>
              <TableCell className="font-bold text-green-600">{formatMXN(payment.amount)}</TableCell>
              <TableCell>{payment.period}</TableCell>
              <TableCell>{payment.recordedBy}</TableCell>
              <TableCell className="text-right">
                {canEdit ? (
                  <ConciliationActions paymentId={payment.id} type={payment.type} />
                ) : (
                  <span className="text-xs text-slate-400">Solo lectura</span>
                )}
              </TableCell>
            </TableRow>
          ))}
          {visible.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                {total === 0 ? 'No hay transferencias pendientes por conciliar.' : 'Ninguna transferencia coincide con la búsqueda.'}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
