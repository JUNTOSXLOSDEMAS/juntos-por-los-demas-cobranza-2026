"use client";

import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SortState } from './useTableControls';

type Props = {
  options: { key: string; label: string }[];
  sort: SortState;
  onChange: (sort: SortState) => void;
};

const selectClass = 'h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-sm';

// En el celular no hay encabezados de columna: este selector hace lo mismo que hacer clic en uno
export function MobileSort({ options, sort, onChange }: Props) {
  const dir = sort?.dir ?? 'asc';
  return (
    <div className="flex items-center gap-2 px-3 pb-3 sm:px-4">
      <label htmlFor="ordenar-por" className="shrink-0 text-xs font-medium text-slate-500">Ordenar por</label>
      <select
        id="ordenar-por"
        className={selectClass}
        value={sort?.key ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : { key: e.target.value, dir })}
      >
        <option value="">Orden original</option>
        {options.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        disabled={!sort}
        aria-label={dir === 'asc' ? 'Orden ascendente: cambiar a descendente' : 'Orden descendente: cambiar a ascendente'}
        onClick={() => sort && onChange({ key: sort.key, dir: dir === 'asc' ? 'desc' : 'asc' })}
      >
        {dir === 'asc' ? <ArrowUp className="size-4" aria-hidden="true" /> : <ArrowDown className="size-4" aria-hidden="true" />}
      </Button>
    </div>
  );
}
