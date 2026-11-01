"use client";

import { useMemo } from 'react';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';
import { SortableHead } from '@/components/table/SortableHead';
import { TableSearch } from '@/components/table/TableSearch';
import { useTableControls } from '@/components/table/useTableControls';
import { EMPTY_VALUE, formatMXN, monthLabel } from '@/lib/utils/format';

// la pagina arma estas filas con la fecha ya en hora de Mexico, para no depender de la zona del navegador
export type BajaRow = {
  id: string;
  folio: string | null;
  fullName: string;
  serviceName: string;
  isOneTime: boolean;
  reason: string;
  deactivatedAt: number; // milisegundos
  dateLabel: string;
  month: number;
  monthlyLoss: number;
  debt: number;
};

const sorters = {
  folio: (r: BajaRow) => r.folio,
  fullName: (r: BajaRow) => r.fullName,
  serviceName: (r: BajaRow) => r.serviceName,
  deactivatedAt: (r: BajaRow) => r.deactivatedAt,
  reason: (r: BajaRow) => r.reason,
  // los servicios de pago unico no tienen mensualidad: quedan al final
  monthlyLoss: (r: BajaRow) => (r.isOneTime ? null : r.monthlyLoss),
  debt: (r: BajaRow) => r.debt,
};

const searchText = (r: BajaRow) =>
  [r.folio ?? '', r.fullName, r.serviceName, r.reason, r.dateLabel, r.isOneTime ? 'pago unico' : ''].join(' ');

// las bajas se agrupan por mes (el mas reciente primero) y el orden elegido se aplica dentro de cada mes
export function BajasTable({ rows, year, periodLabel }: { rows: BajaRow[]; year: number; periodLabel: string }) {
  const { visible, query, setQuery, sort, toggleSort, total } = useTableControls({
    rows,
    searchText,
    sorters,
    initialSort: { key: 'deactivatedAt', dir: 'desc' },
  });

  const groups = useMemo(() => {
    const byMonth = new Map<number, BajaRow[]>();
    for (const row of visible) byMonth.set(row.month, [...(byMonth.get(row.month) ?? []), row]);
    return [...byMonth.entries()].sort((a, b) => b[0] - a[0]);
  }, [visible]);

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-xl shadow-blue-900/5 overflow-x-auto">
      <TableSearch value={query} onChange={setQuery} shown={visible.length} total={total} placeholder="Buscar por folio, nombre, servicio o motivo" />
      <Table className="min-w-225">
        <TableHeader>
          <TableRow>
            <SortableHead label="Folio" sortKey="folio" sort={sort} onSort={toggleSort} />
            <SortableHead label="Nombre del Paciente" sortKey="fullName" sort={sort} onSort={toggleSort} />
            <SortableHead label="Servicio" sortKey="serviceName" sort={sort} onSort={toggleSort} />
            <SortableHead label="Fecha de Baja" sortKey="deactivatedAt" sort={sort} onSort={toggleSort} />
            <SortableHead label="Motivo" sortKey="reason" sort={sort} onSort={toggleSort} />
            <SortableHead label="Monto mensual" sortKey="monthlyLoss" sort={sort} onSort={toggleSort} align="right" />
            <SortableHead label="Deuda (sin mora)" sortKey="debt" sort={sort} onSort={toggleSort} align="right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="text-center py-6 text-slate-500">
                {total === 0 ? `No hay bajas registradas en ${periodLabel}.` : 'Ninguna baja coincide con la búsqueda.'}
              </TableCell>
            </TableRow>
          ) : groups.flatMap(([month, monthRows]) => {
            const monthLoss = monthRows.reduce((acc, r) => acc + r.monthlyLoss, 0);
            return [
              <TableRow key={`m-${month}`} className="bg-slate-50 hover:bg-slate-50">
                <TableCell colSpan={5} className="font-semibold text-slate-700">
                  {monthLabel(year, month)} · {monthRows.length} {monthRows.length === 1 ? 'baja' : 'bajas'}
                </TableCell>
                <TableCell className="text-right font-semibold text-slate-700 tabular-nums">{formatMXN(monthLoss)}</TableCell>
                <TableCell />
              </TableRow>,
              ...monthRows.map(r => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.folio || EMPTY_VALUE}</TableCell>
                  <TableCell>{r.fullName}</TableCell>
                  <TableCell className="text-slate-600">{r.serviceName}</TableCell>
                  <TableCell className="text-slate-600">{r.dateLabel}</TableCell>
                  <TableCell className="max-w-xs truncate text-slate-600" title={r.reason}>{r.reason}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.isOneTime ? <span className="text-slate-400">Pago único</span> : formatMXN(r.monthlyLoss)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-semibold text-red-600">{formatMXN(r.debt)}</TableCell>
                </TableRow>
              )),
            ];
          })}
        </TableBody>
      </Table>
    </div>
  );
}
