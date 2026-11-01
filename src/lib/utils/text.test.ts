import { describe, expect, it } from 'vitest';
import { cleanText } from './text';

describe('cleanText', () => {
  it('recorta espacios y regresa el texto', () => {
    expect(cleanText('  Hola  ', 'El nombre', { max: 10 })).toEqual({ ok: true, value: 'Hola' });
  });

  it('obligatorio: vacio, espacios, null y undefined se rechazan', () => {
    for (const v of ['', '   ', null, undefined]) {
      expect(cleanText(v, 'El nombre', { max: 10, required: true })).toEqual({ ok: false, error: 'El nombre es obligatorio.' });
    }
  });

  it('opcional: vacio, null y undefined dan null', () => {
    for (const v of ['', '  ', null, undefined]) {
      expect(cleanText(v, 'La nota', { max: 10 })).toEqual({ ok: true, value: null });
    }
  });

  it('rechaza lo que no es texto', () => {
    for (const v of [123, {}, [], true, { toString: () => 'x' }]) {
      expect(cleanText(v, 'El nombre', { max: 10, required: true }).ok).toBe(false);
    }
  });

  it('respeta el tope de largo despues de recortar', () => {
    expect(cleanText('x'.repeat(10), 'El nombre', { max: 10 }).ok).toBe(true);
    expect(cleanText(`  ${'x'.repeat(10)}  `, 'El nombre', { max: 10 }).ok).toBe(true);
    expect(cleanText('x'.repeat(11), 'El nombre', { max: 10 })).toEqual({ ok: false, error: 'El nombre no puede pasar de 10 caracteres.' });
  });

  it('rechaza caracteres de control y sustitutos sueltos, pero deja acentos, enes y emojis', () => {
    expect(cleanText('a\u0000b', 'El nombre', { max: 10 }).ok).toBe(false);
    expect(cleanText('a\u001Fb', 'El nombre', { max: 10 }).ok).toBe(false);
    expect(cleanText('\uD800', 'El nombre', { max: 10 }).ok).toBe(false);
    expect(cleanText('Niño Pérez 😀', 'El nombre', { max: 20 })).toEqual({ ok: true, value: 'Niño Pérez 😀' });
  });
});
