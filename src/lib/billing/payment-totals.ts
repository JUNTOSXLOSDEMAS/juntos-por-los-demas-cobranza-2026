import { roundMoney } from '@/lib/billing/packages';

// El mismo calculo lo usan la ventana de cobro (para mostrar el total) y el servidor (para cobrar):
// asi no pueden diferir ni en un centavo.

export type TotalsCharge = {
  id: string;
  baseAmount: number;
  concept: string | null; // las mensualidades no llevan concepto
  lateFee: number; // mora ya calculada de este cargo, antes de perdonarla
};

export type PaymentTotalsInput = {
  charges: TotalsCharge[];
  waivedIds?: string[]; // cargos a los que Direccion les perdona la mora (temporal)
  quarterlyPct: number; // 0.10 = 10%
  customDiscount?: number;
};

export type PaymentTotals = {
  totalBaseAmount: number;
  totalLateFee: number; // mora que se cobra (sin la perdonada)
  lateFeeWaived: number;
  quarterlyDiscount: number;
  customDiscount: number;
  subtotal: number; // cargos menos descuento trimestral, sin mora
  finalAmountPaid: number;
};

// 3 o mas mensualidades en el mismo pago llevan descuento trimestral
export const QUARTERLY_MIN_MONTHS = 3;

export function computePaymentTotals(input: PaymentTotalsInput): PaymentTotals {
  const waived = new Set(input.waivedIds ?? []);
  const totalBaseAmount = roundMoney(input.charges.reduce((acc, c) => acc + c.baseAmount, 0));
  const totalLateFee = roundMoney(input.charges.reduce((acc, c) => acc + (waived.has(c.id) ? 0 : c.lateFee), 0));
  const lateFeeWaived = roundMoney(input.charges.reduce((acc, c) => acc + (waived.has(c.id) ? c.lateFee : 0), 0));

  const regular = input.charges.filter(c => c.concept === null);
  const quarterlyDiscount = regular.length >= QUARTERLY_MIN_MONTHS
    ? roundMoney(regular.reduce((acc, c) => acc + c.baseAmount, 0) * input.quarterlyPct)
    : 0;

  const subtotal = roundMoney(totalBaseAmount - quarterlyDiscount);
  const customDiscount = roundMoney(input.customDiscount ?? 0);
  const finalAmountPaid = Math.max(roundMoney(subtotal + totalLateFee - customDiscount), 0);

  return { totalBaseAmount, totalLateFee, lateFeeWaived, quarterlyDiscount, customDiscount, subtotal, finalAmountPaid };
}

// El descuento extra llega hasta la mitad de lo que se cobra sin la mora; Direccion (uncapped) puede
// descontar todo lo que se cobra sin la mora. La mora nunca se cubre con un descuento: solo se quita
// con la autorizacion que corresponde.
export const STAFF_DISCOUNT_MAX_PCT = 0.5;
export const DISCOUNT_REASON_MIN = 3;
export const DISCOUNT_REASON_MAX = 200;

export function maxCustomDiscount(uncapped: boolean, totals: Pick<PaymentTotals, 'subtotal'>): number {
  return uncapped
    ? roundMoney(totals.subtotal)
    : roundMoney(totals.subtotal * STAFF_DISCOUNT_MAX_PCT);
}

// Devuelve el mensaje de error, o null si el descuento es valido
export function validateCustomDiscount(args: {
  customDiscount: number;
  reason: string | undefined;
  uncapped: boolean;
  totals: Pick<PaymentTotals, 'subtotal'>;
}): string | null {
  const { customDiscount, reason, uncapped, totals } = args;
  if (typeof customDiscount !== 'number' || !Number.isFinite(customDiscount) || customDiscount < 0) {
    return 'El descuento es inválido.';
  }
  if (customDiscount === 0) return null;

  const text = (reason ?? '').trim();
  if (text.length < DISCOUNT_REASON_MIN || text.length > DISCOUNT_REASON_MAX) {
    return `Escribe el motivo del descuento (de ${DISCOUNT_REASON_MIN} a ${DISCOUNT_REASON_MAX} caracteres).`;
  }

  if (customDiscount > maxCustomDiscount(uncapped, totals) + 0.001) {
    return uncapped
      ? 'El descuento no puede ser mayor a lo que se cobra sin la mora.'
      : 'Un descuento mayor al 50% de lo que se cobra (sin la mora) lo autoriza Dirección.';
  }
  return null;
}

// Los descuentos (trimestral y extra) son del pago completo. Para el reporte de Auditoria, que va
// cargo por cargo, se reparten en proporcion a lo que cada cargo aporto al pago.
export function allocationDiscount(
  allocated: number,
  payment: { totalBaseAmount: number; totalLateFee: number; quarterlyDiscount: number; customDiscount: number }
): number {
  const gross = payment.totalBaseAmount + payment.totalLateFee;
  const discount = payment.quarterlyDiscount + payment.customDiscount;
  if (gross <= 0 || discount <= 0) return 0;
  return roundMoney(Math.min(allocated / gross, 1) * discount);
}
