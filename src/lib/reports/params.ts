import { nowInMexico } from '@/lib/utils/financial-rules';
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
