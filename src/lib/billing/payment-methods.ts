// Metodos de pago que se pueden elegir al cobrar. "CARD" (Tarjeta) ya no se ofrece: quedan los pagos
// anteriores, que se siguen mostrando como "Tarjeta" porque no se sabe de que tipo de tarjeta fueron.
// Sin dependencias de servidor: las usan la ventana de cobro, la accion del servidor y las pruebas.

export const CAPTURE_PAYMENT_METHODS = ['CASH', 'DEBIT', 'CREDIT', 'AMEX', 'TRANSFER'] as const;
export type CapturePaymentMethod = (typeof CAPTURE_PAYMENT_METHODS)[number];

export function isCapturablePaymentMethod(value: unknown): value is CapturePaymentMethod {
  return typeof value === 'string' && (CAPTURE_PAYMENT_METHODS as readonly string[]).includes(value);
}
