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
-- Cuando alguien lo cambia a mano se guarda quien y cuando (billingChangedBy / billingChangedAt).
--
-- Si el bloque 1 ya se corrio en una version anterior de este archivo, se puede volver a correr: solo agrega
-- lo que falta (las dos columnas del rastro y el indice) y reemplaza el CHECK por uno mas estricto.


-- ===== BLOQUE 1: columnas nuevas (antes de desplegar) =====
BEGIN;

ALTER TABLE "Payment"
  ADD COLUMN IF NOT EXISTS "billingMonth" INTEGER,
  ADD COLUMN IF NOT EXISTS "billingYear" INTEGER,
  ADD COLUMN IF NOT EXISTS "billingChangedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "billingChangedAt" TIMESTAMP(3);

-- mes y año van juntos: o los dos vacios, o los dos validos (un par a medias no pasa)
ALTER TABLE "Payment" DROP CONSTRAINT IF EXISTS "Payment_billing_period_check";
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_billing_period_check" CHECK (
    ("billingMonth" IS NULL AND "billingYear" IS NULL)
    OR ("billingMonth" IS NOT NULL AND "billingYear" IS NOT NULL
        AND "billingMonth" BETWEEN 1 AND 12 AND "billingYear" BETWEEN 2025 AND 2100)
  );

-- el ultimo pago de cada paciente se busca en cada carga de Cobranza
CREATE INDEX IF NOT EXISTS "Payment_patientId_paymentDate_idx" ON "Payment"("patientId", "paymentDate");

COMMIT;


-- ===== BLOQUE 2: mes de los pagos anteriores =====
-- La fecha de pago se guarda en UTC; Mexico (Ciudad de Mexico) es UTC-6 todo el año, igual que en la app.
-- Solo toca pagos sin mes: no pisa uno que ya se haya cambiado a mano.
-- Un pago de 2024 o anterior (si lo hubiera) queda como enero de 2025 para respetar el CHECK del bloque 1.
BEGIN;

UPDATE "Payment"
SET "billingYear"  = GREATEST(EXTRACT(YEAR FROM ("paymentDate" - INTERVAL '6 hours'))::INTEGER, 2025),
    "billingMonth" = CASE WHEN EXTRACT(YEAR FROM ("paymentDate" - INTERVAL '6 hours')) < 2025 THEN 1
                          ELSE EXTRACT(MONTH FROM ("paymentDate" - INTERVAL '6 hours'))::INTEGER END
WHERE "billingMonth" IS NULL AND "billingYear" IS NULL;

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- Despues del bloque 2, "sin_mes" debe ser 0.
SELECT count(*) AS pagos,
       count(*) FILTER (WHERE "billingMonth" IS NULL) AS sin_mes,
       min("billingYear") AS desde_anio,
       max("billingYear") AS hasta_anio
FROM "Payment";
