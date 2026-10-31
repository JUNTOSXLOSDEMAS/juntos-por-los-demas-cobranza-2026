// Validacion de los donativos de padrinos. Sin dependencias de servidor: la usa la server action,
// que es un endpoint publico aunque ninguna pantalla la llame hoy.
import { isValidPrice } from '@/lib/billing/packages';

export const SPONSOR_PAYMENT_METHODS = ['CASH', 'CARD', 'TRANSFER', 'TC', 'DEPOSITO', 'ESPECIE'] as const;

const MAX_TEXT = 200;
const MAX_NOTES = 1000;

export type SponsorPaymentInput = {
  sponsorId: string;
  amount: number;
  commission: number;
  paymentDate: Date;
  paymentMethod: string;
  receiptNumber?: string;
  authorizationCode?: string;
  periodCovered?: string;
  cfdiUse?: string;
  notes?: string;
};

export type ValidSponsorPayment = {
  sponsorId: string;
  amount: number;
  commission: number;
  paymentDate: Date;
  paymentMethod: (typeof SPONSOR_PAYMENT_METHODS)[number];
  receiptNumber?: string;
  authorizationCode?: string;
  periodCovered?: string;
  cfdiUse?: string;
  notes?: string;
};

// texto opcional: recortado y con largo maximo; undefined si viene vacio
function optionalText(value: unknown, max: number): { ok: true; value?: string } | { ok: false } {
  if (value === undefined || value === null || value === '') return { ok: true };
  if (typeof value !== 'string' || value.trim().length > max) return { ok: false };
  const clean = value.trim();
  return { ok: true, value: clean || undefined };
}

export function validateSponsorPayment(
  data: unknown,
  now: Date = new Date()
): { ok: true; value: ValidSponsorPayment } | { ok: false; error: string } {
  if (!data || typeof data !== 'object') return { ok: false, error: 'Los datos del donativo no son válidos.' };
  const input = data as Record<string, unknown>;

  if (typeof input.sponsorId !== 'string' || input.sponsorId === '') {
    return { ok: false, error: 'El padrino no es válido.' };
  }
  if (!isValidPrice(input.amount) || input.amount <= 0) {
    return { ok: false, error: 'El monto debe ser mayor a cero.' };
  }
  const commission = input.commission === undefined || input.commission === null ? 0 : input.commission;
  if (!isValidPrice(commission) || commission > input.amount) {
    return { ok: false, error: 'La comisión no es válida.' };
  }
  if (typeof input.paymentMethod !== 'string' || !(SPONSOR_PAYMENT_METHODS as readonly string[]).includes(input.paymentMethod)) {
    return { ok: false, error: 'El método de pago no es válido.' };
  }

  const paymentDate = input.paymentDate instanceof Date ? input.paymentDate : new Date(input.paymentDate as string);
  if (Number.isNaN(paymentDate.getTime())) return { ok: false, error: 'La fecha del pago no es válida.' };
  // un dia de margen por la diferencia entre la hora del navegador y la del servidor
  if (paymentDate.getTime() > now.getTime() + 24 * 3600 * 1000) {
    return { ok: false, error: 'La fecha del pago no puede ser futura.' };
  }
  if (paymentDate.getFullYear() < 2000) return { ok: false, error: 'La fecha del pago no es válida.' };

  const receiptNumber = optionalText(input.receiptNumber, MAX_TEXT);
  const authorizationCode = optionalText(input.authorizationCode, MAX_TEXT);
  const periodCovered = optionalText(input.periodCovered, MAX_TEXT);
  const cfdiUse = optionalText(input.cfdiUse, MAX_TEXT);
  const notes = optionalText(input.notes, MAX_NOTES);
  if (![receiptNumber, authorizationCode, periodCovered, cfdiUse, notes].every(t => t.ok)) {
    return { ok: false, error: 'Alguno de los textos es demasiado largo.' };
  }

  return {
    ok: true,
    value: {
      sponsorId: input.sponsorId,
      amount: input.amount,
      commission,
      paymentDate,
      paymentMethod: input.paymentMethod as ValidSponsorPayment['paymentMethod'],
      receiptNumber: receiptNumber.ok ? receiptNumber.value : undefined,
      authorizationCode: authorizationCode.ok ? authorizationCode.value : undefined,
      periodCovered: periodCovered.ok ? periodCovered.value : undefined,
      cfdiUse: cfdiUse.ok ? cfdiUse.value : undefined,
      notes: notes.ok ? notes.value : undefined,
    },
  };
}
