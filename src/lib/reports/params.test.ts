import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  currentMexicoMonth,
  parseIntParam,
  parseMonthFilter,
  periodLabel,
  periodRange,
  reportYears,
} from './params';

afterEach(() => {
  vi.useRealTimers();
});

describe('parseIntParam (parametros de la URL)', () => {
  it('acepta enteros de hasta 4 digitos dentro del rango', () => {
    expect(parseIntParam('2026', 2025, 2026)).toBe(2026);
    expect(parseIntParam('1', 1, 12)).toBe(1);
    expect(parseIntParam('12', 1, 12)).toBe(12);
  });

  it('rechaza fuera de rango, texto, signos, decimales y vacios', () => {
    expect(parseIntParam('13', 1, 12)).toBeNull();
    expect(parseIntParam('0', 1, 12)).toBeNull();
    expect(parseIntParam('2024', 2025, 2026)).toBeNull();
    expect(parseIntParam('abc', 1, 12)).toBeNull();
    expect(parseIntParam('-1', 1, 12)).toBeNull();
    expect(parseIntParam('1.5', 1, 12)).toBeNull();
    expect(parseIntParam('1e2', 1, 120)).toBeNull();
    expect(parseIntParam('12345', 1, 99999)).toBeNull();
    expect(parseIntParam('', 1, 12)).toBeNull();
    expect(parseIntParam(undefined, 1, 12)).toBeNull();
  });

  it('un parametro repetido (arreglo) no se acepta', () => {
    expect(parseIntParam(['1', '2'], 1, 12)).toBeNull();
  });
});

describe('parseMonthFilter', () => {
  it('sin parametro usa el valor por defecto', () => {
    expect(parseMonthFilter(undefined, 5)).toBe(5);
    expect(parseMonthFilter(undefined, null)).toBeNull();
  });

  it('un mes valido se respeta', () => {
    expect(parseMonthFilter('3', 9)).toBe(3);
  });

  it('vacio o invalido significa todo el año', () => {
    expect(parseMonthFilter('', 9)).toBeNull();
    expect(parseMonthFilter('13', 9)).toBeNull();
    expect(parseMonthFilter('abc', 9)).toBeNull();
  });
});

describe('periodRange y periodLabel', () => {
  it('un mes va de las 06:00 UTC del dia 1 a las del mes siguiente', () => {
    const { start, end } = periodRange(2026, 10);
    expect(start.toISOString()).toBe('2026-10-01T06:00:00.000Z');
    expect(end.toISOString()).toBe('2026-11-01T06:00:00.000Z');
  });

  it('sin mes abarca todo el año, del 1 de enero al 31 de diciembre', () => {
    const { start, end } = periodRange(2026, null);
    expect(start.toISOString()).toBe('2026-01-01T06:00:00.000Z');
    expect(end.toISOString()).toBe('2027-01-01T06:00:00.000Z');
  });

  it('el rango del año es la union de los doce meses', () => {
    expect(periodRange(2026, null).start.getTime()).toBe(periodRange(2026, 1).start.getTime());
    expect(periodRange(2026, null).end.getTime()).toBe(periodRange(2026, 12).end.getTime());
  });

  it('la etiqueta es el mes o solo el año', () => {
    expect(periodLabel(2026, 10)).toBe('Octubre 2026');
    expect(periodLabel(2026, null)).toBe('2026');
  });
});

describe('mes actual y años de los reportes', () => {
  it('currentMexicoMonth usa la hora de Mexico, no la del servidor', () => {
    vi.useFakeTimers();
    // 05:30 UTC del 1 de noviembre: en Mexico todavia es octubre
    vi.setSystemTime(new Date('2026-11-01T05:30:00Z'));
    expect(currentMexicoMonth()).toEqual({ year: 2026, month: 10 });
    vi.setSystemTime(new Date('2026-11-01T06:00:00Z'));
    expect(currentMexicoMonth()).toEqual({ year: 2026, month: 11 });
  });

  it('reportYears va del año actual hacia atras hasta 2025', () => {
    expect(reportYears(2026)).toEqual([2026, 2025]);
    expect(reportYears(2028)).toEqual([2028, 2027, 2026, 2025]);
  });
});
