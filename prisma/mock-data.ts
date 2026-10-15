import { buildMockData, MOCK_PREFIX } from './mock-data/build';
import { runMockCli } from './mock-data/cli';

// Lote 1 de datos de prueba: 17 pacientes, un caso de cada tipo (colores, mora, bajas, transferencia).
//   npx tsx prisma/mock-data.ts                      carga
//   npx tsx prisma/mock-data.ts --dry-run            muestra que haria
//   npx tsx prisma/mock-data.ts --revert [--dry-run] quita este lote
// Todo lleva el prefijo "mock-" en el id y folios MOCK-xxx.
runMockCli({
  label: 'lote 1',
  command: 'npx tsx prisma/mock-data.ts',
  idPrefix: MOCK_PREFIX,
  build: buildMockData,
});
