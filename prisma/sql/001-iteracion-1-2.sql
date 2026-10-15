-- Iteracion 1-2: columnas agregadas en la rama feature/cronograma-iteracion-1-2.
-- Pegar en Supabase > SQL Editor ANTES de desplegar el codigo de esa rama.
-- Idempotente: se puede correr mas de una vez. Una base instalada con el script
-- de instalacion completo ya tiene estas columnas y no cambia nada.

BEGIN;

ALTER TABLE "Service" ADD COLUMN IF NOT EXISTS "exemptFromLateFee" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "lateFeeWaived" DOUBLE PRECISION NOT NULL DEFAULT 0;

COMMIT;

-- Verificacion (solo lectura)
-- SELECT table_name, column_name, data_type, column_default
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND (table_name, column_name) IN (('Service', 'exemptFromLateFee'), ('Payment', 'lateFeeWaived'));
