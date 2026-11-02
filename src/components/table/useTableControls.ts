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

// Siguiente orden al hacer clic en una columna: ascendente, luego descendente, luego vuelve al orden
// original. La columna del orden inicial solo alterna entre los dos sentidos: asi el primer clic
// siempre cambia algo.
export function nextSort(current: SortState, key: string, initialSort: SortState): SortState {
  if (!current || current.key !== key) return { key, dir: 'asc' };
  if (initialSort?.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  if (current.dir === 'asc') return { key, dir: 'desc' };
  return initialSort;
}

// cada palabra de la busqueda debe aparecer en la fila, sin importar el orden ni los acentos
export function filterRows<T>(rows: T[], query: string, searchText: (row: T) => string): T[] {
  const needle = normalizeText(query);
  if (!needle) return rows;
  const words = needle.split(/\s+/);
  return rows.filter(row => {
    const haystack = normalizeText(searchText(row));
    return words.every(word => haystack.includes(word));
  });
}

// ordena sin tocar la lista original; los vacios van siempre al final, en cualquier direccion
export function sortRows<T>(rows: T[], sort: SortState, sorters: Record<string, (row: T) => SortValue>): T[] {
  const getValue = sort ? sorters[sort.key] : undefined;
  if (!sort || !getValue) return rows;

  const direction = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = getValue(a);
    const y = getValue(b);
    if (isEmpty(x) && isEmpty(y)) return 0;
    if (isEmpty(x)) return 1;
    if (isEmpty(y)) return -1;
    return compareValues(x, y) * direction;
  });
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

  const toggleSort = useCallback((key: string) => {
    setSort(current => nextSort(current, key, initialSort));
  }, [initialSort]);

  const visible = useMemo(
    () => sortRows(filterRows(rows, query, searchText), sort, sorters),
    [rows, query, sort, searchText, sorters]
  );

  return { visible, query, setQuery, sort, setSort, toggleSort, total: rows.length };
}
