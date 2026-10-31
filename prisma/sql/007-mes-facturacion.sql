-- Mes en que se factura cada pago (columna "Mes en que se factura" de Cobranza).
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   BLOQUE 1 ANTES de desplegar el codigo nuevo. El codigo nuevo lee las columnas "billingMonth" y
--   "billingYear" de "Payment" en cada consulta de pagos: sin ellas, Cobranza, Reportes y los recibos truenan.
--   BLOQUE 2 puede correr antes o despues del despliegue: solo llena los pagos que no tienen mes. Mientras
--   no se corra, el sistema usa el mes de la fecha de pago (en hora de Mexico) para esos pagos.
--
-- El mes se guarda por pago: al cobrar queda el mes actual de Mexico y se puede cambiar a mano.


-- ===== BLOQUE 1: columnas nuevas (antes de desplegar) =====
BEGIN;

ALTER TABLE "Payment"
  ADD COLUMN IF NOT EXISTS "billingMonth" INTEGER,
  ADD COLUMN IF NOT EXISTS "billingYear" INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Payment_billing_period_check') THEN
    ALTER TABLE "Payment"
      ADD CONSTRAINT "Payment_billing_period_check" CHECK (
        ("billingMonth" IS NULL AND "billingYear" IS NULL)
        OR ("billingMonth" BETWEEN 1 AND 12 AND "billingYear" BETWEEN 2025 AND 2100)
      );
  END IF;
END $$;

COMMIT;


-- ===== BLOQUE 2: mes de los pagos anteriores =====
-- La fecha de pago se guarda en UTC; Mexico (Ciudad de Mexico) es UTC-6 todo el año, igual que en la app.
-- Solo toca pagos sin mes: no pisa uno que ya se haya cambiado a mano.
BEGIN;

UPDATE "Payment"
SET "billingMonth" = EXTRACT(MONTH FROM ("paymentDate" - INTERVAL '6 hours'))::INTEGER,
    "billingYear"  = EXTRACT(YEAR  FROM ("paymentDate" - INTERVAL '6 hours'))::INTEGER
WHERE "billingMonth" IS NULL AND "billingYear" IS NULL;

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- Despues del bloque 2, "sin_mes" debe ser 0.
SELECT count(*) AS pagos,
       count(*) FILTER (WHERE "billingMonth" IS NULL) AS sin_mes,
       min("billingYear") AS desde_anio,
       max("billingYear") AS hasta_anio
FROM "Payment";
