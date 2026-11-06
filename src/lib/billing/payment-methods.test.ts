import { describe, expect, it } from 'vitest';
import { CAPTURE_PAYMENT_METHODS, isCapturablePaymentMethod } from './payment-methods';
import { paymentMethodLabel } from '@/lib/utils/labels';

describe('isCapturablePaymentMethod', () => {
  it('acepta los metodos de cobro vigentes', () => {
    for (const method of ['CASH', 'DEBIT', 'CREDIT', 'AMEX', 'TRANSFER']) {
      expect(isCapturablePaymentMethod(method)).toBe(true);
    }
  });

  it('ya no acepta Tarjeta en cobros nuevos', () => {
    expect(isCapturablePaymentMethod('CARD')).toBe(false);
  });

  it('rechaza valores que no son un metodo', () => {
    for (const value of ['', 'cash', 'TC', 'DEPOSITO', 'ESPECIE', 'OTRO', null, undefined, 1, {}, ['CASH']]) {
      expect(isCapturablePaymentMethod(value)).toBe(false);
    }
  });
});

describe('paymentMethodLabel', () => {
  it('cada metodo de cobro tiene su nombre en espanol', () => {
    expect(CAPTURE_PAYMENT_METHODS.map(paymentMethodLabel)).toEqual([
      'Efectivo',
      'Débito',
      'Crédito',
      'American Express',
      'Transferencia',
    ]);
  });

  it('los pagos anteriores con Tarjeta se siguen mostrando como Tarjeta', () => {
    expect(paymentMethodLabel('CARD')).toBe('Tarjeta');
  });
});
