import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // mismo alias que tsconfig.json
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'prisma/**/*.test.ts'],
    // el servidor (Vercel) corre en UTC; asi las pruebas dan lo mismo en cualquier computadora
    env: { TZ: 'UTC' },
    // la prueba de permisos carga todas las acciones del servidor (y Prisma); con la computadora ocupada
    // tarda mas de los 5 s por defecto y fallaba al azar
    testTimeout: 30_000,
  },
});
