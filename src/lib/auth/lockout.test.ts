import { describe, expect, it } from 'vitest';
import {
  DUMMY_PASSWORD_HASH,
  isAttemptAllowed,
  isLocked,
  LOCK_MINUTES,
  lockExpiry,
  MAX_FAILED_LOGINS,
  shouldLockAfterFailure,
} from './lockout';

describe('bloqueo de login', () => {
  const now = new Date('2026-10-31T12:00:00Z');

  it('son 5 intentos y 15 minutos', () => {
    expect(MAX_FAILED_LOGINS).toBe(5);
    expect(LOCK_MINUTES).toBe(15);
  });

  it('lockExpiry suma 15 minutos', () => {
    expect(lockExpiry(now).toISOString()).toBe('2026-10-31T12:15:00.000Z');
  });

  it('isLocked: bloqueada solo mientras la fecha de fin no llegue', () => {
    expect(isLocked(null, now)).toBe(false);
    expect(isLocked(undefined, now)).toBe(false);
    expect(isLocked(new Date('2026-10-31T12:00:01Z'), now)).toBe(true);
    expect(isLocked(new Date('2026-10-31T12:00:00Z'), now)).toBe(false); // justo al vencer ya entra
    expect(isLocked(new Date('2026-10-31T11:00:00Z'), now)).toBe(false);
  });

  it('del intento 1 al 5 se compara la contraseña; del 6 en adelante ya no', () => {
    for (const attempt of [1, 2, 3, 4, 5]) expect(isAttemptAllowed(attempt)).toBe(true);
    for (const attempt of [6, 7, 100]) expect(isAttemptAllowed(attempt)).toBe(false);
  });

  it('solo el quinto intento fallido bloquea la cuenta', () => {
    for (const attempt of [1, 2, 3, 4]) expect(shouldLockAfterFailure(attempt)).toBe(false);
    expect(shouldLockAfterFailure(5)).toBe(true);
    expect(shouldLockAfterFailure(6)).toBe(true);
  });

  it('con mil peticiones a la vez solo cinco llegan a comparar la contraseña', () => {
    // cada peticion recibe un numero de intento distinto del contador atomico
    const attempts = Array.from({ length: 1000 }, (_, i) => i + 1);
    expect(attempts.filter(isAttemptAllowed)).toHaveLength(5);
  });

  it('el hash de relleno tiene formato bcrypt con costo 10, igual que los reales', () => {
    expect(DUMMY_PASSWORD_HASH).toMatch(/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/);
  });
});
