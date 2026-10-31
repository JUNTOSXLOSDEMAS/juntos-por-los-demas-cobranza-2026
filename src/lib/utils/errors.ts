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

// El mensaje de un error de Prisma trae la consulta y los datos (nombres, montos): no se manda al
// navegador. Para el usuario se traducen los codigos conocidos y lo demas queda en `fallback`.
export function safeErrorMessage(error: unknown, fallback: string): string {
  switch (errorCode(error)) {
    case 'P2002': return 'Ya existe un registro con ese valor.';
    case 'P2003': return 'No se pudo completar: hay registros relacionados.';
    case 'P2025': return 'El registro ya no existe. Recarga la página.';
    default: return fallback;
  }
}

// al registro del servidor solo el nombre y el codigo del error: el mensaje de Prisma puede traer datos
export function logActionError(context: string, error: unknown): void {
  const { name, code } = (error ?? {}) as { name?: string; code?: string };
  console.error(`${context}:`, name ?? 'Error', code ?? '');
}
