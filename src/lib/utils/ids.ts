// Los ids llegan del navegador. Un objeto como { not: 'x' } en lugar de un texto lo toma Prisma como un
// filtro: en un updateMany afectaria todas las filas y en una lectura listaria las de otros. Toda accion
// que reciba un id lo valida con esto antes de usarlo en una consulta.

const MAX_ID_LENGTH = 100;

export function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH;
}

export function areIds(value: unknown, maxItems = 500): value is string[] {
  return Array.isArray(value) && value.length <= maxItems && value.every(isId);
}
