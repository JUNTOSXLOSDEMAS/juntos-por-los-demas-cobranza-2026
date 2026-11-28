import { format } from 'date-fns';
import { roundMoney } from '@/lib/billing/packages';
import { toMexicoTime } from '@/lib/utils/financial-rules';

// dia de un cobro en hora de Mexico ("aaaa-mm-dd"), sin importar la zona del servidor
export function mexicoDayKey(date: Date): string {
  return format(toMexicoTime(date), 'yyyy-MM-dd');
}

export type CashDay = { day: string; count: number; total: number };

// Totales de efectivo por dia, para cuadrar la caja. dayKey convierte la fecha del cobro en su dia
// (en hora de Mexico, "aaaa-mm-dd"); se recibe como funcion para no depender aqui de la zona horaria.
// Los dias salen del mas reciente al mas antiguo, solo los que tuvieron cobros.
export function cashTotalsByDay<T extends { paymentDate: Date; finalAmountPaid: number }>(
  payments: T[],
  dayKey: (date: Date) => string
): CashDay[] {
  const byDay = new Map<string, CashDay>();
  for (const p of payments) {
    const day = dayKey(p.paymentDate);
    const entry = byDay.get(day) ?? { day, count: 0, total: 0 };
    entry.count += 1;
    entry.total = roundMoney(entry.total + p.finalAmountPaid);
    byDay.set(day, entry);
  }
  return [...byDay.values()].sort((a, b) => b.day.localeCompare(a.day));
}
