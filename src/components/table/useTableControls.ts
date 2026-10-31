"use client";

import { useCallback, useMemo, useState } from 'react';

export type SortDir = 'asc' | 'desc';
export type SortState = { key: string; dir: SortDir } | null;
export type SortValue = string | number | boolean | Date | null | undefined;

// quita acentos y mayusculas para que "jose" encuentre "José"
export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// numeric: "PAC-2" va antes que "PAC-10"; base: ignora acentos y mayusculas al ordenar
const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

function isEmpty(value: SortValue): boolean {
  return value === null || value === undefined || value === '';
}

function toComparable(value: SortValue): string | number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value as string | number;
}

function compareValues(a: SortValue, b: SortValue): number {
  const x = toComparable(a);
  const y = toComparable(b);
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  return collator.compare(String(x), String(y));
}

type Options<T> = {
  rows: T[];
  // texto donde busca el cuadro de busqueda
  searchText: (row: T) => string;
  // una funcion por columna ordenable
  sorters: Record<string, (row: T) => SortValue>;
  initialSort?: SortState;
};

export function useTableControls<T>({ rows, searchText, sorters, initialSort = null }: Options<T>) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortState>(initialSort);

  // click en la columna: ascendente, luego descendente, luego vuelve al orden original.
  // La columna del orden inicial solo alterna entre los dos sentidos: asi el primer clic siempre cambia algo
  const toggleSort = useCallback((key: string) => {
    setSort(current => {
      if (!current || current.key !== key) return { key, dir: 'asc' };
      if (initialSort?.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
      if (current.dir === 'asc') return { key, dir: 'desc' };
      return initialSort;
    });
  }, [initialSort]);

  const visible = useMemo(() => {
    const needle = normalizeText(query);
    // cada palabra debe aparecer en la fila, sin importar el orden
    const words = needle ? needle.split(/\s+/) : [];
    const filtered = words.length === 0
      ? rows
      : rows.filter(row => {
          const haystack = normalizeText(searchText(row));
          return words.every(word => haystack.includes(word));
        });

    const getValue = sort ? sorters[sort.key] : undefined;
    if (!sort || !getValue) return filtered;

    const direction = sort.dir === 'asc' ? 1 : -1;
    // los vacios siempre al final, en cualquier direccion
    return [...filtered].sort((a, b) => {
      const x = getValue(a);
      const y = getValue(b);
      if (isEmpty(x) && isEmpty(y)) return 0;
      if (isEmpty(x)) return 1;
      if (isEmpty(y)) return -1;
      return compareValues(x, y) * direction;
    });
  }, [rows, query, sort, searchText, sorters]);

  return { visible, query, setQuery, sort, toggleSort, total: rows.length };
}
