// Reglas de la contraseña de un usuario. Sin dependencias de servidor.
//
// bcrypt solo lee los primeros 72 bytes: una contraseña más larga se corta sin avisar, y dos
// contraseñas distintas que coinciden en esos 72 bytes entrarían igual. Se rechaza en lugar de cortarla.

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_BYTES = 72;

export function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    return `La contraseña no puede pasar de ${MAX_PASSWORD_BYTES} bytes (unos ${MAX_PASSWORD_BYTES} caracteres).`;
  }
  return null;
}
