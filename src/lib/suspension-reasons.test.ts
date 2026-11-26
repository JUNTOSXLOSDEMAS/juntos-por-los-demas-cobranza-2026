import { describe, expect, it } from 'vitest';
import {
  currentReason,
  joinReason,
  LEGACY_REASONS,
  normalizeReason,
  NO_REASON,
  OTHER_REASON,
  splitReason,
  SUSPENSION_REASONS,
} from './suspension-reasons';

describe('motivos de baja', () => {
  it('la lista del cronograma tiene los motivos pedidos, "Falta de pago" y "Otro" al final', () => {
    expect(SUSPENSION_REASONS).toEqual([
      'Terminó su bloque',
      'Suspensión por recomendación médica',
      'Precios altos',
      'Complicación por distancia',
      'Horarios no se acomodan',
      'Vacaciones',
      'Falta de pago',
      OTHER_REASON,
    ]);
  });

  it('splitReason separa la opcion del select del texto libre', () => {
    expect(splitReason(null)).toEqual({ option: '', otherText: '' });
    expect(splitReason('')).toEqual({ option: '', otherText: '' });
    expect(splitReason('Vacaciones')).toEqual({ option: 'Vacaciones', otherText: '' });
    expect(splitReason('Prefirió otro centro')).toEqual({ option: OTHER_REASON, otherText: 'Prefirió otro centro' });
  });

  it('joinReason arma el motivo final y recorta el texto libre', () => {
    expect(joinReason('Vacaciones', 'ignorado')).toBe('Vacaciones');
    expect(joinReason(OTHER_REASON, '  Prefirió otro centro  ')).toBe('Prefirió otro centro');
    expect(joinReason(OTHER_REASON, '   ')).toBe('');
  });

  it('normalizeReason agrupa los motivos de los reportes', () => {
    expect(normalizeReason(null)).toBe(NO_REASON);
    expect(normalizeReason(undefined)).toBe(NO_REASON);
    expect(normalizeReason('   ')).toBe(NO_REASON);
    expect(normalizeReason('Precios altos')).toBe('Precios altos');
    expect(normalizeReason('Prefirió otro centro de terapia')).toBe(OTHER_REASON);
  });

  it('una baja guardada como "Recomendación médica" se muestra y se cuenta con el nombre nuevo', () => {
    const nuevo = 'Suspensión por recomendación médica';
    expect(normalizeReason('Recomendación médica')).toBe(nuevo);
    expect(normalizeReason(nuevo)).toBe(nuevo);
    expect(splitReason('Recomendación médica')).toEqual({ option: nuevo, otherText: '' });
    expect(splitReason(nuevo)).toEqual({ option: nuevo, otherText: '' });
    // el nombre viejo ya no se ofrece al dar de baja
    expect(SUSPENSION_REASONS).not.toContain('Recomendación médica');
  });

  it('currentReason cambia solo los nombres renombrados y no confunde un texto libre con propiedades de objeto', () => {
    expect(currentReason('Recomendación médica')).toBe('Suspensión por recomendación médica');
    expect(currentReason('Precios altos')).toBe('Precios altos');
    for (const libre of ['constructor', 'toString', '__proto__']) expect(currentReason(libre)).toBe(libre);
  });

  it('las bajas anteriores a noviembre siguen contandose por separado y no se mandan a "Otro"', () => {
    for (const legacy of LEGACY_REASONS) expect(normalizeReason(legacy)).toBe(legacy);
    expect(normalizeReason('Problemas de salud')).toBe('Problemas de salud');
  });
});
