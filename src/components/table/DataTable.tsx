"use client";

import { useMemo, type ReactNode } from 'react';
import { Table, TableBody, TableCell, TableHeader, TableHead, TableRow } from '@/components/ui/table';
import { formatMXN } from '@/lib/utils/format';
import { cn } from '@/lib/utils';
import { SortableHead } from './SortableHead';
import { TableSearch } from './TableSearch';
import { useTableControls, type SortState } from './useTableControls';

// 'date' se ordena por su valor numerico (milisegundos); lo que se ve lo manda `display`
export type DataColumn = {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'money' | 'date';
  align?: 'left' | 'center' | 'right';
  className?: string;
  sortable?: boolean;
  // false = el valor es interno (indice, fecha en numero) y no debe entrar al buscador
  searchable?: boolean;
};

export type DataRow = {
  id: string;
  // valor para ordenar y buscar
  values: Record<string, string | number | null>;
  // lo que se pinta en la celda cuando es distinto del valor (insignias, dos lineas, etc.)
  display?: Record<string, ReactNode>;
  // texto extra donde tambien busca el buscador
  searchExtra?: string;
};

type Props = {
  columns: DataColumn[];
  rows: DataRow[];
  searchPlaceholder?: string;
  emptyMessage?: string;
  initialSort?: SortState;
  className?: string;
};

function defaultDisplay(column: DataColumn, value: string | number | null): ReactNode {
  if (value === null || value === '') return <span className="text-slate-400">—</span>;
  if (column.type === 'money' && typeof value === 'number') return formatMXN(value);
  if (column.type === 'number' && typeof value === 'number') return value.toLocaleString('es-MX');
  if (column.type === 'date' && typeof value === 'number') return new Date(value).toLocaleDateString('es-MX');
  return value;
}

// tabla de reportes con buscador y columnas ordenables; recibe datos serializables desde la pagina
export function DataTable({ columns, rows, searchPlaceholder = 'Buscar...', emptyMessage = 'No hay registros.', initialSort = null, className }: Props) {
  const sorters = useMemo(
    () => Object.fromEntries(columns.map(c => [c.key, (row: DataRow) => row.values[c.key]])),
    [columns]
  );
  // las fechas son milisegundos y algunos valores son indices de orden: para buscar ahi esta `searchExtra`
  const searchColumns = useMemo(() => columns.filter(c => c.type !== 'date' && c.searchable !== false), [columns]);
  const searchText = useMemo(
    () => (row: DataRow) => {
      const parts = searchColumns.flatMap(c => {
        const value = row.values[c.key];
        if (value === null || value === undefined) return [];
        // los montos se buscan como se escriben: 1500.50 o $1,500.50
        if (c.type === 'money' && typeof value === 'number') return [value.toFixed(2), formatMXN(value)];
        return [String(value)];
      });
      return [...parts, row.searchExtra ?? ''].join(' ');
    },
    [searchColumns]
  );
  const { visible, query, setQuery, sort, toggleSort, total } = useTableControls({ rows, searchText, sorters, initialSort });

  return (
    <div>
      <TableSearch value={query} onChange={setQuery} shown={visible.length} total={total} placeholder={searchPlaceholder} />
      <Table className={cn('whitespace-nowrap tabular-nums', className)}>
        <TableHeader>
          <TableRow>
            {columns.map(c => {
              const alignClass = c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : undefined;
              return c.sortable === false ? (
                <TableHead key={c.key} className={cn(alignClass, c.className)}>{c.label}</TableHead>
              ) : (
                <SortableHead key={c.key} label={c.label} sortKey={c.key} sort={sort} onSort={toggleSort} align={c.align} className={c.className} />
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.length === 0 ? (
            <TableRow>
              <TableCell colSpan={columns.length} className="text-center py-6 text-slate-500">
                {query.trim() ? 'Ningún registro coincide con la búsqueda.' : emptyMessage}
              </TableCell>
            </TableRow>
          ) : visible.map(row => (
            <TableRow key={row.id}>
              {columns.map(c => (
                <TableCell
                  key={c.key}
                  className={cn(c.align === 'right' && 'text-right', c.align === 'center' && 'text-center', c.className)}
                >
                  {row.display?.[c.key] ?? defaultDisplay(c, row.values[c.key] ?? null)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
