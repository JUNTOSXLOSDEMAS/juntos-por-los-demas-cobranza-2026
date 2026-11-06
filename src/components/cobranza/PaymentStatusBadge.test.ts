import { describe, expect, it } from 'vitest';
import { paymentStatusLabel, paymentStatusUrgency } from './PaymentStatusBadge';

const base = { status: 'ACTIVE' as 'ACTIVE' | 'SUSPENDED' | 'INACTIVE', hasPendingTransfer: false, hasLateFee: false, isSuspended: false };

describe('paymentStatusLabel', () => {
  it('el adeudo calculado se muestra como Suspendido (Adeudo)', () => {
    expect(paymentStatusLabel({ ...base, paymentColor: 'suspended' })).toBe('Suspendido (Adeudo)');
  });

  it('una transferencia por validar va antes que el adeudo calculado', () => {
    expect(paymentStatusLabel({ ...base, hasPendingTransfer: true, paymentColor: 'suspended' })).toBe('Pendiente Validar');
  });

  it('una baja real va antes que la transferencia por validar', () => {
    expect(paymentStatusLabel({ ...base, status: 'SUSPENDED', hasPendingTransfer: true, paymentColor: 'green' })).toBe(
      'Suspendido (Adeudo)'
    );
  });

  it('los atrasos del mes se distinguen de los pagados por el texto', () => {
    expect(paymentStatusLabel({ ...base, paymentColor: 'yellow' })).toBe('Pagado (1ra Sem)');
    expect(paymentStatusLabel({ ...base, paymentColor: 'lateYellow' })).toBe('Atraso (1ra Sem)');
    expect(paymentStatusLabel({ ...base, paymentColor: 'lateOrange' })).toBe('Atraso (>4 Semanas)');
  });

  it('una baja definitiva con adeudo viejo no se muestra como suspendida', () => {
    expect(paymentStatusLabel({ ...base, status: 'INACTIVE', paymentColor: 'suspended' })).toBe('Baja Definitiva');
    expect(paymentStatusLabel({ ...base, status: 'INACTIVE', paymentColor: 'lateOrange' })).toBe('Baja Definitiva');
  });

  it('una baja definitiva con una transferencia por validar la sigue mostrando', () => {
    expect(paymentStatusLabel({ ...base, status: 'INACTIVE', hasPendingTransfer: true, paymentColor: 'green' })).toBe(
      'Pendiente Validar'
    );
  });

  it('un color desconocido cae en Sin Registro', () => {
    expect(paymentStatusLabel({ ...base, paymentColor: 'red' })).toBe('Sin Registro / Al Corriente');
  });
});

describe('paymentStatusUrgency', () => {
  it('ordena de lo mas urgente a lo menos', () => {
    const order = ['suspended', 'pending', 'lateOrange', 'latePurple', 'lateBlue', 'latePink', 'lateYellow', 'purple', 'yellow', 'green', 'oneTime', 'gray', 'inactive'];
    const urgencies = order.map(color =>
      paymentStatusUrgency({
        ...base,
        status: color === 'inactive' ? 'INACTIVE' : 'ACTIVE',
        hasPendingTransfer: color === 'pending',
        paymentColor: color === 'pending' || color === 'inactive' ? 'green' : color,
      })
    );
    expect(urgencies).toEqual([...urgencies].sort((a, b) => a - b));
    expect(new Set(urgencies).size).toBe(order.length);
  });
});
