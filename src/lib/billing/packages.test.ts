import { describe, expect, it } from 'vitest';
import {
  buildPackageConcept,
  formatModality,
  isValidPrice,
  isValidQuantity,
  MAX_PACKAGE_QUANTITY,
  MAX_PRICE,
  packageLabel,
  packageTotal,
  roundMoney,
} from './packages';

describe('dinero', () => {
  it('roundMoney deja dos decimales y corrige el error de coma flotante', () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(1234.5)).toBe(1234.5);
    expect(roundMoney(10.1239)).toBe(10.12);
  });

  it('packageTotal multiplica precio por cantidad', () => {
    expect(packageTotal(2400, 2)).toBe(4800);
    expect(packageTotal(525.5, 3)).toBe(1576.5);
    expect(packageTotal(0.1, 3)).toBe(0.3);
  });

  it('isValidPrice acepta de 0 al tope y rechaza lo demas', () => {
    expect(isValidPrice(0)).toBe(true);
    expect(isValidPrice(525)).toBe(true);
    expect(isValidPrice(MAX_PRICE)).toBe(true);
    expect(isValidPrice(MAX_PRICE + 1)).toBe(false);
    expect(isValidPrice(-1)).toBe(false);
    expect(isValidPrice(Number.NaN)).toBe(false);
    expect(isValidPrice(Infinity)).toBe(false);
    expect(isValidPrice('500')).toBe(false);
    expect(isValidPrice(null)).toBe(false);
    expect(isValidPrice(undefined)).toBe(false);
  });

  it('isValidQuantity pide un entero entre 1 y el maximo', () => {
    expect(isValidQuantity(1)).toBe(true);
    expect(isValidQuantity(MAX_PACKAGE_QUANTITY)).toBe(true);
    expect(isValidQuantity(0)).toBe(false);
    expect(isValidQuantity(MAX_PACKAGE_QUANTITY + 1)).toBe(false);
    expect(isValidQuantity(1.5)).toBe(false);
    expect(isValidQuantity('2')).toBe(false);
    expect(isValidQuantity(Number.NaN)).toBe(false);
  });
});

describe('paquetes de sesiones', () => {
  it('packageLabel usa el nombre del paquete o, sin nombre, las sesiones', () => {
    expect(packageLabel({ frequency: 5, label: '  Bloque 5 sesiones  ' })).toBe('Bloque 5 sesiones');
    expect(packageLabel({ frequency: 5, label: null })).toBe('5 sesión(es)');
    expect(packageLabel({ frequency: 5, label: '   ' })).toBe('5 sesión(es)');
    expect(packageLabel({ frequency: 10 })).toBe('10 sesión(es)');
  });

  it('el concepto de una sesion suelta lleva la cantidad', () => {
    expect(buildPackageConcept('FISIOTERAPIA', { frequency: 1, label: '1 sesión' }, 3)).toBe('FISIOTERAPIA - 3 sesión(es)');
  });

  it('el concepto de un bloque lleva su nombre, y "xN" si se compran varios', () => {
    const convenio = { frequency: 5, label: 'Bloque 5 sesiones (convenio)' };
    expect(buildPackageConcept('FISIOTERAPIA', convenio, 1)).toBe('FISIOTERAPIA - Bloque 5 sesiones (convenio)');
    expect(buildPackageConcept('FISIOTERAPIA', convenio, 2)).toBe('FISIOTERAPIA - Bloque 5 sesiones (convenio) x2');
  });

  it('sin nombre de paquete el concepto cuenta las sesiones', () => {
    expect(buildPackageConcept('FISIOTERAPIA', { frequency: 5 }, 1)).toBe('FISIOTERAPIA - 5 sesión(es)');
    expect(buildPackageConcept('FISIOTERAPIA', { frequency: 5 }, 4)).toBe('FISIOTERAPIA - 5 sesión(es) x4');
  });

  it('formatModality distingue pago unico de mensualidad', () => {
    expect(formatModality({ isOneTime: true, frequency: 5, quantity: 2, scheduleType: 'A' })).toBe('Pago único · 10 sesión(es)');
    expect(formatModality({ isOneTime: true, frequency: 1, scheduleType: 'A' })).toBe('Pago único · 1 sesión(es)');
    expect(formatModality({ frequency: 2, scheduleType: 'B' })).toBe('2x - B');
  });
});
