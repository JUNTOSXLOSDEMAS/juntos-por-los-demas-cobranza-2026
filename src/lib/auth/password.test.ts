import { describe, expect, it } from 'vitest';
import { MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH, validatePassword } from './password';

describe('validatePassword', () => {
  it('acepta de 10 caracteres a 72 bytes', () => {
    expect(validatePassword('a'.repeat(MIN_PASSWORD_LENGTH))).toBeNull();
    expect(validatePassword('a'.repeat(MAX_PASSWORD_BYTES))).toBeNull();
  });

  it('rechaza las cortas y lo que no es texto', () => {
    expect(validatePassword('a'.repeat(9))).not.toBeNull();
    for (const v of [undefined, null, 1234567890, {}, ['aaaaaaaaaaaa']]) expect(validatePassword(v)).not.toBeNull();
  });

  it('rechaza mas de 72 bytes, contando los acentos como mas de un byte', () => {
    expect(validatePassword('a'.repeat(73))).not.toBeNull();
    expect(validatePassword('ñ'.repeat(37))).not.toBeNull(); // 74 bytes
    expect(validatePassword('ñ'.repeat(36))).toBeNull(); // 72 bytes
  });
});
