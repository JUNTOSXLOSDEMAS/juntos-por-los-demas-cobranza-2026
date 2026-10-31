// Mes en que se factura un pago. Por defecto es el mes de Mexico en que se cobra, y se puede cambiar
// a mano (por ejemplo un pago de fin de mes que se factura en el siguiente). Sin dependencias de
// servidor: lo usan las pantallas y las server actions.
import { FIRST_REPORT_YEAR } from '@/lib/reports/params';
import { mexicoYearMonth } from '@/lib/utils/financial-rules';
import { monthLabel } from '@/lib/utils/format';

export type BillingPeriod = { year: number; month: number };

// se permite un año mas que el actual para facturar por adelantado
export function maxBillingYear(currentYear: number): number {
  return currentYear + 1;
}

export function isValidBillingPeriod(year: unknown, month: unknown, currentYear: number): boolean {
  return (
    Number.isInteger(year) && Number.isInteger(month) &&
    (month as number) >= 1 && (month as number) <= 12 &&
    (year as number) >= FIRST_REPORT_YEAR && (year as number) <= maxBillingYear(currentYear)
  );
}

export function billingYears(currentYear: number): number[] {
  const years: number[] = [];
  for (let y = maxBillingYear(currentYear); y >= FIRST_REPORT_YEAR; y--) years.push(y);
  return years;
}

// los pagos anteriores a la columna nueva no la tienen: se usa el mes de Mexico de su fecha de pago
export function paymentBillingPeriod(payment: {
  billingMonth: number | null;
  billingYear: number | null;
  paymentDate: Date;
}): BillingPeriod {
  if (payment.billingMonth !== null && payment.billingYear !== null) {
    return { year: payment.billingYear, month: payment.billingMonth };
  }
  return mexicoYearMonth(payment.paymentDate);
}

export function billingPeriodLabel(period: BillingPeriod | null): string {
  return period ? monthLabel(period.year, period.month) : '';
}
