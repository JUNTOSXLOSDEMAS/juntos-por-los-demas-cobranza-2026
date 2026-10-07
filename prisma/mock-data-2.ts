import { runMockCli } from './mock-data/cli';
import { buildMockData2, MOCK2_PREFIX } from './mock-data/lote2';

// Lote 2 de datos de prueba: 28 pacientes de un mes "lleno" (10 bajas, 7 altas y 11 regulares).
//   npx tsx prisma/mock-data-2.ts                      carga
//   npx tsx prisma/mock-data-2.ts --dry-run            muestra que haria
//   npx tsx prisma/mock-data-2.ts --revert [--dry-run] quita este lote
// Todo lleva el prefijo "mock2-" en el id y folios MOCK2-xxx. No toca el lote 1.
runMockCli({
  label: 'lote 2',
  command: 'npx tsx prisma/mock-data-2.ts',
  idPrefix: MOCK2_PREFIX,
  build: buildMockData2,
});
