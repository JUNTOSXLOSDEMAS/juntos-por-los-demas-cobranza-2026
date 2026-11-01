import { describe, expect, it } from 'vitest';
import { areIds, isId } from './ids';

describe('isId', () => {
  it('acepta un texto no vacio', () => {
    expect(isId('cmabc123')).toBe(true);
    expect(isId('0b9d3f2e-6c1a-4f0e-9a43-7c2f1d8e5b10')).toBe(true);
  });

  it('rechaza objetos que Prisma tomaria como filtro', () => {
    for (const bad of [{ not: 'x' }, { contains: '' }, { in: ['a'] }, { gt: '' }, ['a'], null, undefined, 5, true, NaN]) {
      expect(isId(bad)).toBe(false);
    }
  });

  it('rechaza el texto vacio y el demasiado largo', () => {
    expect(isId('')).toBe(false);
    expect(isId('x'.repeat(101))).toBe(false);
    expect(isId('x'.repeat(100))).toBe(true);
  });
});

describe('areIds', () => {
  it('acepta una lista de ids', () => {
    expect(areIds(['a', 'b'])).toBe(true);
    expect(areIds([])).toBe(true);
  });

  it('rechaza lo que no es lista o trae un elemento invalido', () => {
    expect(areIds({ not: 'x' })).toBe(false);
    expect(areIds(['a', { not: 'x' }])).toBe(false);
    expect(areIds(['a', ''])).toBe(false);
    expect(areIds('a')).toBe(false);
  });

  it('pone tope al tamano de la lista', () => {
    expect(areIds(Array.from({ length: 501 }, (_, i) => `id${i}`))).toBe(false);
    expect(areIds(Array.from({ length: 500 }, (_, i) => `id${i}`))).toBe(true);
  });
});
