import { describe, expect, it } from 'vitest';
import { buildFullName, checkNamePart, needsNameOrder, normalizeNamePart } from './patient-name';

describe('nombre del paciente por apellidos', () => {
  it('arma PATERNO MATERNO NOMBRES en mayusculas', () => {
    expect(buildFullName({ lastName1: 'Pérez', lastName2: 'López', firstNames: 'Juan Carlos' })).toBe('PÉREZ LÓPEZ JUAN CARLOS');
  });

  it('conserva acentos, ñ y dieresis', () => {
    expect(buildFullName({ lastName1: 'Núñez', lastName2: 'Güemes', firstNames: 'josé maría' })).toBe('NÚÑEZ GÜEMES JOSÉ MARÍA');
  });

  it('el apellido materno es opcional y no deja espacios dobles', () => {
    expect(buildFullName({ lastName1: 'Smith', lastName2: '', firstNames: 'Anna' })).toBe('SMITH ANNA');
    expect(buildFullName({ lastName1: 'Smith', lastName2: null, firstNames: 'Anna' })).toBe('SMITH ANNA');
    expect(buildFullName({ lastName1: 'Smith', lastName2: '   ', firstNames: 'Anna' })).toBe('SMITH ANNA');
  });

  it('respeta apellidos compuestos y quita espacios de mas', () => {
    expect(buildFullName({ lastName1: '  de la   Cruz ', lastName2: 'Ruiz', firstNames: ' Ana  Sofía ' })).toBe('DE LA CRUZ RUIZ ANA SOFÍA');
  });

  it('normalizeNamePart deja una parte lista para guardar', () => {
    expect(normalizeNamePart('  garcía  ')).toBe('GARCÍA');
    expect(normalizeNamePart(undefined)).toBe('');
  });

  it('checkNamePart acepta nombres reales y los deja en mayusculas', () => {
    expect(checkNamePart(' de la cruz ', 'X', { required: true })).toEqual({ ok: true, value: 'DE LA CRUZ' });
    expect(checkNamePart("O'Connor", 'X', { required: true })).toEqual({ ok: true, value: "O'CONNOR" });
    // el iPad escribe el apostrofo y el guion tipograficos
    expect(checkNamePart('O\u2019Connor', 'X', { required: true })).toEqual({ ok: true, value: "O'CONNOR" });
    expect(checkNamePart('Pérez\u2013Gómez', 'X', { required: true })).toEqual({ ok: true, value: 'PÉREZ-GÓMEZ' });
    expect(checkNamePart('Pérez-Gómez', 'X', { required: true })).toEqual({ ok: true, value: 'PÉREZ-GÓMEZ' });
    expect(checkNamePart('Ma. José', 'X', { required: true })).toEqual({ ok: true, value: 'MA. JOSÉ' });
    // el acento escrito como letra + tilde combinable se guarda en su forma compuesta
    expect(checkNamePart('José', 'X', { required: true })).toEqual({ ok: true, value: 'JOSÉ' });
  });

  it('checkNamePart exige las obligatorias y deja el materno vacio como null', () => {
    expect(checkNamePart(undefined, 'El apellido paterno', { required: true })).toEqual({ ok: false, error: 'El apellido paterno es obligatorio.' });
    expect(checkNamePart('   ', 'El nombre', { required: true }).ok).toBe(false);
    expect(checkNamePart('', 'El apellido materno', { required: false })).toEqual({ ok: true, value: null });
    expect(checkNamePart(null, 'El apellido materno', { required: false })).toEqual({ ok: true, value: null });
    expect(checkNamePart(42, 'X', { required: true }).ok).toBe(false);
  });

  it('checkNamePart rechaza caracteres invisibles, que invierten el texto o que no son letras', () => {
    for (const malo of ['‮ZEREP', '​', 'PE‍REZ', '.', '-', '123', 'PÉREZ<script>', 'A\u0007B']) {
      expect(checkNamePart(malo, 'X', { required: true }).ok, JSON.stringify(malo)).toBe(false);
    }
  });

  it('checkNamePart mide el largo ya en mayusculas', () => {
    // 'ß' pasa a 'SS': 31 letras se vuelven 62 caracteres
    expect(checkNamePart('ß'.repeat(31), 'X', { required: true }).ok).toBe(false);
    expect(checkNamePart('A'.repeat(60), 'X', { required: true }).ok).toBe(true);
    expect(checkNamePart('A'.repeat(61), 'X', { required: true }).ok).toBe(false);
  });

  it('un paciente sin apellidos por separado tiene el nombre por ordenar', () => {
    expect(needsNameOrder({ lastName1: null, firstNames: null })).toBe(true);
    expect(needsNameOrder({ lastName1: 'PÉREZ', firstNames: null })).toBe(true);
    expect(needsNameOrder({ lastName1: 'PÉREZ', firstNames: 'JUAN' })).toBe(false);
  });
});
