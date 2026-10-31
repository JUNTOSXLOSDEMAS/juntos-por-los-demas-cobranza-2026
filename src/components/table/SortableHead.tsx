"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { TableHead } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { SortState } from './useTableControls';

type Props = {
  label: string;
  sortKey: string;
  sort: SortState;
  onSort: (key: string) => void;
  align?: 'left' | 'center' | 'right';
  className?: string;
};

const ALIGN = { left: 'justify-start', center: 'justify-center', right: 'justify-end' } as const;

// encabezado de columna que ordena al hacer clic; aria-sort lo anuncia a lectores de pantalla
export function SortableHead({ label, sortKey, sort, onSort, align = 'left', className }: Props) {
  const dir = sort?.key === sortKey ? sort.dir : null;
  const active = dir !== null;
  const Icon = dir === 'asc' ? ArrowUp : dir === 'desc' ? ArrowDown : ArrowUpDown;
  const ariaSort = dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none';

  return (
    <TableHead aria-sort={ariaSort} className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={`Ordenar por ${label}`}
        className={cn(
          'flex w-full items-center gap-1 rounded px-1 py-1 -mx-1 font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-ring',
          ALIGN[align],
          active ? 'text-slate-900' : 'text-foreground'
        )}
      >
        {label}
        <Icon className={cn('size-3.5 shrink-0', active ? 'opacity-100' : 'opacity-30')} aria-hidden="true" />
      </button>
    </TableHead>
  );
}
