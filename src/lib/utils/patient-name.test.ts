import { describe, expect, it } from 'vitest';
import { buildFullName, needsNameOrder, normalizeNamePart } from './patient-name';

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

  it('un paciente sin apellidos por separado tiene el nombre por ordenar', () => {
    expect(needsNameOrder({ lastName1: null, firstNames: null })).toBe(true);
    expect(needsNameOrder({ lastName1: 'PÉREZ', firstNames: null })).toBe(true);
    expect(needsNameOrder({ lastName1: 'PÉREZ', firstNames: 'JUAN' })).toBe(false);
  });
});
