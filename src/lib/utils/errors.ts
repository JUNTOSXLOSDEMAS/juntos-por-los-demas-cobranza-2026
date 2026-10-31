// Ayudas para leer un error capturado sin usar `any`: en un catch el error llega como `unknown`.

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado.';
}

// codigo de un error de Prisma, p. ej. P2002 (valor repetido) o P2003 (llave foranea)
export function errorCode(error: unknown): string | undefined {
  return (error as { code?: string } | null | undefined)?.code;
}

// true si el error es un valor repetido (P2002) en el campo indicado, p. ej. 'folio'
export function isUniqueViolation(error: unknown, field: string): boolean {
  if (errorCode(error) !== 'P2002') return false;
  const target = (error as { meta?: { target?: unknown } }).meta?.target;
  if (typeof target === 'string') return target.includes(field);
  return Array.isArray(target) && target.includes(field);
}
