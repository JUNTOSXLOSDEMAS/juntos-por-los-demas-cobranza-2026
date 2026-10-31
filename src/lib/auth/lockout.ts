// Bloqueo temporal por intentos fallidos de inicio de sesion. Sin dependencias de servidor.
//
// El intento se cuenta ANTES de comparar la contraseña, de forma atomica en la base de datos:
// aunque lleguen muchas peticiones a la vez, cada una recibe un numero de intento distinto y solo
// los primeros MAX_FAILED_LOGINS llegan a comparar la contraseña.

export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

// hash de relleno: cuando el usuario no existe se compara contra este para que la respuesta tarde
// lo mismo que con un usuario real y no se pueda saber que usuarios existen. No es una contraseña real.
export const DUMMY_PASSWORD_HASH = '$2b$10$l7z9b/8426wVKEGS0yVoduYLZkCbBv4FTIKuFMdih.YrC0LDX1s2q';

export function lockExpiry(now: Date): Date {
  return new Date(now.getTime() + LOCK_MINUTES * 60_000);
}

export function isLocked(lockedUntil: Date | null | undefined, now: Date): boolean {
  return !!lockedUntil && lockedUntil.getTime() > now.getTime();
}

// el intento numero `attempt` (ya contado) todavia puede comparar la contraseña
export function isAttemptAllowed(attempt: number): boolean {
  return attempt <= MAX_FAILED_LOGINS;
}

// si este intento fallo y era el ultimo permitido, la cuenta se bloquea
export function shouldLockAfterFailure(attempt: number): boolean {
  return attempt >= MAX_FAILED_LOGINS;
}
