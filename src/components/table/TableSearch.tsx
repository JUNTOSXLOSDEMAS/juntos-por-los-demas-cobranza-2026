"use client";

import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

type Props = {
  value: string;
  onChange: (value: string) => void;
  shown: number;
  total: number;
  placeholder?: string;
};

// cuadro de busqueda con el conteo "N de M" para saber cuando hay filtro activo
export function TableSearch({ value, onChange, shown, total, placeholder = 'Buscar...' }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
      <div className="relative w-full sm:max-w-sm">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <Input
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="pl-8"
        />
      </div>
      <p className="text-xs text-slate-500" aria-live="polite">
        {value.trim() ? `${shown} de ${total}` : `${total} ${total === 1 ? 'registro' : 'registros'}`}
      </p>
    </div>
  );
}
