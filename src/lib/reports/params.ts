import { mexicoMonthRange, nowInMexico } from '@/lib/utils/financial-rules';
import { monthLabel } from '@/lib/utils/format';
import type { MonthKey } from '@/lib/reports/churn';

export function currentMexicoMonth(): MonthKey {
  const now = nowInMexico();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

// los parametros de la URL los escribe cualquiera: solo enteros dentro del rango
export function parseIntParam(value: string | string[] | undefined, min: number, max: number): number | null {
  if (typeof value !== 'string' || !/^\d{1,4}$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

export const FIRST_REPORT_YEAR = 2025;

export function reportYears(currentYear: number): number[] {
  const years: number[] = [];
  for (let y = currentYear; y >= FIRST_REPORT_YEAR; y--) years.push(y);
  return years;
}

// mes opcional de la URL: sin parametro usa `fallback`; vacio o invalido significa "todo el año"
export function parseMonthFilter(value: string | string[] | undefined, fallback: number | null): number | null {
  if (value === undefined) return fallback;
  return parseIntParam(value, 1, 12);
}

// inicio y fin (exclusivo) del mes elegido o, sin mes, del año completo, en hora de Mexico
export function periodRange(year: number, month: number | null): { start: Date; end: Date } {
  if (month) return mexicoMonthRange(year, month);
  return { start: mexicoMonthRange(year, 1).start, end: mexicoMonthRange(year, 12).end };
}

export function periodLabel(year: number, month: number | null): string {
  return month ? monthLabel(year, month) : String(year);
}
