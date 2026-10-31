import { describe, expect, it } from 'vitest';
import { filterRows, nextSort, normalizeText, sortRows, type SortState } from './useTableControls';

describe('normalizeText', () => {
  it('quita acentos, mayusculas y espacios de los lados', () => {
    expect(normalizeText('  José ÁNGEL Núñez ')).toBe('jose angel nunez');
  });
});

describe('filterRows (buscador)', () => {
  const rows = ['José Pérez', 'María Núñez', 'Ana Sofía Torres', 'PAC-10 Luis'];
  const text = (row: string) => row;

  it('sin busqueda deja todo', () => {
    expect(filterRows(rows, '', text)).toEqual(rows);
    expect(filterRows(rows, '   ', text)).toEqual(rows);
  });

  it('ignora acentos y mayusculas: "jose" encuentra "José"', () => {
    expect(filterRows(rows, 'jose', text)).toEqual(['José Pérez']);
    expect(filterRows(rows, 'SOFIA', text)).toEqual(['Ana Sofía Torres']);
    expect(filterRows(rows, 'nunez', text)).toEqual(['María Núñez']);
  });

  it('cada palabra debe aparecer, en cualquier orden', () => {
    expect(filterRows(rows, 'torres ana', text)).toEqual(['Ana Sofía Torres']);
    expect(filterRows(rows, 'ana luis', text)).toEqual([]);
  });

  it('sin coincidencias regresa una lista vacia', () => {
    expect(filterRows(rows, 'zzz', text)).toEqual([]);
  });
});

describe('sortRows (orden de columnas)', () => {
  type Row = { name: string | null; amount: number | null; folio: string };
  const rows: Row[] = [
    { name: 'beto', amount: 30, folio: 'PAC-10' },
    { name: null, amount: null, folio: 'PAC-2' },
    { name: 'Ana', amount: 5, folio: 'PAC-1' },
    { name: 'álvaro', amount: 100, folio: 'PAC-20' },
  ];
  const sorters = {
    name: (r: Row) => r.name,
    amount: (r: Row) => r.amount,
    folio: (r: Row) => r.folio,
  };
  const names = (sorted: Row[]) => sorted.map(r => r.name);

  it('sin orden deja la lista como viene', () => {
    expect(sortRows(rows, null, sorters)).toBe(rows);
  });

  it('ordena texto ignorando acentos y mayusculas', () => {
    expect(names(sortRows(rows, { key: 'name', dir: 'asc' }, sorters))).toEqual(['álvaro', 'Ana', 'beto', null]);
  });

  it('los vacios van siempre al final, tambien al reves', () => {
    expect(names(sortRows(rows, { key: 'name', dir: 'desc' }, sorters))).toEqual(['beto', 'Ana', 'álvaro', null]);
    expect(sortRows(rows, { key: 'amount', dir: 'asc' }, sorters).map(r => r.amount)).toEqual([5, 30, 100, null]);
    expect(sortRows(rows, { key: 'amount', dir: 'desc' }, sorters).map(r => r.amount)).toEqual([100, 30, 5, null]);
  });

  it('los numeros se ordenan como numeros y los folios por su numero (PAC-2 antes de PAC-10)', () => {
    expect(sortRows(rows, { key: 'folio', dir: 'asc' }, sorters).map(r => r.folio)).toEqual(['PAC-1', 'PAC-2', 'PAC-10', 'PAC-20']);
  });

  it('no modifica la lista original', () => {
    const copy = [...rows];
    sortRows(rows, { key: 'name', dir: 'asc' }, sorters);
    expect(rows).toEqual(copy);
  });

  it('una columna sin funcion de orden no cambia nada', () => {
    expect(sortRows(rows, { key: 'otra', dir: 'asc' }, sorters)).toBe(rows);
  });
});

describe('nextSort (clics en el encabezado)', () => {
  it('una tabla sin orden inicial: ascendente, descendente y vuelve al orden original', () => {
    let sort: SortState = null;
    sort = nextSort(sort, 'name', null);
    expect(sort).toEqual({ key: 'name', dir: 'asc' });
    sort = nextSort(sort, 'name', null);
    expect(sort).toEqual({ key: 'name', dir: 'desc' });
    sort = nextSort(sort, 'name', null);
    expect(sort).toBeNull();
  });

  it('cambiar de columna empieza en ascendente', () => {
    expect(nextSort({ key: 'name', dir: 'desc' }, 'amount', null)).toEqual({ key: 'amount', dir: 'asc' });
  });

  it('la columna del orden inicial alterna entre los dos sentidos: el primer clic siempre cambia algo', () => {
    const initial: SortState = { key: 'date', dir: 'desc' };
    let sort: SortState = initial;
    sort = nextSort(sort, 'date', initial);
    expect(sort).toEqual({ key: 'date', dir: 'asc' });
    sort = nextSort(sort, 'date', initial);
    expect(sort).toEqual({ key: 'date', dir: 'desc' });
  });

  it('otra columna, al terminar su ciclo, regresa al orden inicial', () => {
    const initial: SortState = { key: 'date', dir: 'desc' };
    let sort: SortState = nextSort(initial, 'name', initial);
    expect(sort).toEqual({ key: 'name', dir: 'asc' });
    sort = nextSort(sort, 'name', initial);
    expect(sort).toEqual({ key: 'name', dir: 'desc' });
    sort = nextSort(sort, 'name', initial);
    expect(sort).toEqual(initial);
  });
});
