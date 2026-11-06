import { describe, expect, it } from 'vitest';
import { sessionMovementLabel } from './sessions';

describe('sessionMovementLabel', () => {
  it('en Fisioterapia a domicilio la sesion restada se llama Imposibilidad de Pago', () => {
    expect(sessionMovementLabel('USE', 'FISIOTERAPIA A DOMICILIO')).toBe('Imposibilidad de Pago');
  });

  it('no distingue mayusculas del nombre del servicio', () => {
    expect(sessionMovementLabel('USE', 'Fisioterapia a Domicilio')).toBe('Imposibilidad de Pago');
  });

  it('en los demas servicios sigue diciendo Sesión tomada', () => {
    expect(sessionMovementLabel('USE', 'FISIOTERAPIA')).toBe('Sesión tomada');
    expect(sessionMovementLabel('USE')).toBe('Sesión tomada');
  });

  it('las compras y los ajustes de domicilio conservan su nombre', () => {
    expect(sessionMovementLabel('PURCHASE', 'FISIOTERAPIA A DOMICILIO')).toBe('Compra');
    expect(sessionMovementLabel('ADJUSTMENT', 'FISIOTERAPIA A DOMICILIO')).toBe('Ajuste');
  });

  it('un tipo desconocido se muestra tal cual', () => {
    expect(sessionMovementLabel('OTRO', 'FISIOTERAPIA A DOMICILIO')).toBe('OTRO');
  });
});
