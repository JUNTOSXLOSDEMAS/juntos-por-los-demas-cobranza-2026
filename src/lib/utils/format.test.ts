import { describe, expect, it } from 'vitest';
import { formatDateMX, formatDateTimeMX, formatMXN, monthLabel } from './format';
import { categoryLabel, chargeStatusText, paymentMethodLabel, paymentStatusText } from './labels';

describe('formatMXN y monthLabel', () => {
  it('montos con separador de miles y dos decimales', () => {
    expect(formatMXN(3470)).toBe('$3,470.00');
    expect(formatMXN(133.7)).toBe('$133.70');
    expect(formatMXN(0)).toBe('$0.00');
  });

  it('el periodo se escribe con el nombre del mes', () => {
    expect(monthLabel(2026, 9)).toBe('Septiembre 2026');
  });
});

describe('fechas en hora de Mexico (UTC-6)', () => {
  it('las 23:59 del 31 de octubre en Mexico siguen siendo octubre', () => {
    expect(formatDateTimeMX('2026-11-01T05:59:00Z')).toBe('31/10/2026 23:59');
    expect(formatDateMX('2026-11-01T05:59:00Z')).toBe('31/10/2026');
  });

  it('a las 00:00 de Mexico ya es el dia siguiente', () => {
    expect(formatDateTimeMX('2026-11-01T06:00:00Z')).toBe('01/11/2026 00:00');
  });

  it('usa 24 horas y dos digitos', () => {
    expect(formatDateTimeMX(new Date('2026-10-03T17:05:00Z'))).toBe('03/10/2026 11:05');
    expect(formatDateTimeMX(new Date('2026-10-03T23:30:00Z'))).toBe('03/10/2026 17:30');
  });

  it('el instante no cambia con la zona horaria del servidor', () => {
    const ms = Date.UTC(2026, 11, 31, 23, 0);
    expect(formatDateMX(ms)).toBe('31/12/2026');
  });
});

describe('etiquetas en espanol', () => {
  it('estado del pago', () => {
    expect(paymentStatusText('COMPLETED')).toBe('Pagado');
    expect(paymentStatusText('PENDING')).toBe('Pendiente de validar');
    expect(paymentStatusText('CANCELLED')).toBe('Anulado');
  });

  it('estado del cargo', () => {
    expect(chargeStatusText('PAID')).toBe('Pagado');
    expect(chargeStatusText('PENDING')).toBe('Pendiente');
    expect(chargeStatusText('CANCELLED')).toBe('Cancelado');
  });

  it('metodo de pago y categoria', () => {
    expect(paymentMethodLabel('CASH')).toBe('Efectivo');
    expect(paymentMethodLabel('TRANSFER')).toBe('Transferencia');
    expect(categoryLabel('FUNDACION')).toBe('Fundación');
  });

  it('un valor desconocido se muestra tal cual, sin esconderlo', () => {
    expect(paymentMethodLabel('BITCOIN')).toBe('BITCOIN');
    expect(categoryLabel('BECA 100%')).toBe('BECA 100%');
  });
});
