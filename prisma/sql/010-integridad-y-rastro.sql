-- Integridad de los cargos mensuales y rastro de quien anula o aprueba un pago:
--   1. Indice unico: un paciente no puede tener dos mensualidades del mismo mes (el cron del dia 1 y el
--      boton "Forzar" ya no pueden duplicar cargos aunque corran al mismo tiempo).
--   2. Indices para que las pantallas y reportes sigan rapidos cuando crezca el historial.
--   3. Quien y cuando anulo / rechazo / aprobo un pago ("cancelledBy", "approvedBy"...).
--   4. "listPrice" en el servicio del paciente: el precio de lista con el que se dio de alta, para que
--      subir los precios del catalogo no deje a todos sin mora (la exencion compara contra este precio).
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   REVISION PREVIA (solo lectura): "mensualidades_duplicadas" debe dar 0 filas. Si trae filas, NO sigas:
--   mandale la captura a quien mantiene el sistema (hay que decidir cual cargo se conserva).
--   BLOQUE 1 ANTES de desplegar el codigo nuevo. El codigo nuevo lee las columnas nuevas de "Payment" y
--   "PatientService" en cada pantalla de cobranza: sin ellas, esas pantallas fallan.
--   No hay migracion destructiva: las columnas nuevas aceptan NULL y no se borra ni se cambia ningun dato
--   (solo se llena "listPrice" con el precio de lista actual del catalogo).
--
-- Si hiciera falta quitar el indice unico: DROP INDEX IF EXISTS "Charge_mensualidad_unica";


-- ===== REVISION PREVIA (solo lectura) =====
-- Debe regresar 0 filas.
SELECT "patientId", "periodYear", "periodMonth", count(*) AS mensualidades_duplicadas
FROM "Charge"
WHERE "concept" IS NULL
GROUP BY "patientId", "periodYear", "periodMonth"
HAVING count(*) > 1;


-- Informativa (solo lectura): pacientes que hoy NO pagan mora por pagar menos que el precio de lista actual.
-- El bloque 1 guarda ese precio de lista como "listPrice", asi que estos pacientes siguen igual que hoy.
-- Si alguno solo paga la lista VIEJA (no es un descuento real) y debe pagar mora, se corrige despues con:
--   UPDATE "PatientService" SET "listPrice" = "agreedPrice" WHERE "patientId" = '...';
SELECT p."folio", p."fullName", ps."agreedPrice" AS precio_pactado, sp."monthlyPrice" AS lista_actual
FROM "PatientService" ps
JOIN "Patient" p ON p."id" = ps."patientId"
JOIN "ServicePrice" sp ON sp."serviceId" = ps."serviceId" AND sp."frequency" = ps."frequency"
  AND sp."scheduleType" = ps."scheduleType" AND sp."isActive" = true
WHERE ps."agreedPrice" < sp."monthlyPrice" AND ps."agreedPrice" > 0
ORDER BY p."fullName";


-- ===== BLOQUE 1: columnas, indices y precio de lista (antes de desplegar) =====
BEGIN;

ALTER TABLE "Payment"
  ADD COLUMN IF NOT EXISTS "cancelledBy" TEXT,
  ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "approvedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3);

ALTER TABLE "PatientService"
  ADD COLUMN IF NOT EXISTS "listPrice" DOUBLE PRECISION;

-- precio de lista actual del catalogo para los servicios que ya existen (no toca los que ya lo tienen)
UPDATE "PatientService" ps
SET "listPrice" = (
  SELECT sp."monthlyPrice"
  FROM "ServicePrice" sp
  WHERE sp."serviceId" = ps."serviceId"
    AND sp."frequency" = ps."frequency"
    AND sp."scheduleType" = ps."scheduleType"
    AND sp."isActive" = true
  ORDER BY sp."effectiveDate" DESC
  LIMIT 1
)
WHERE ps."listPrice" IS NULL;

-- una sola mensualidad (cargo sin concepto) por paciente y mes
CREATE UNIQUE INDEX IF NOT EXISTS "Charge_mensualidad_unica"
  ON "Charge" ("patientId", "periodYear", "periodMonth")
  WHERE "concept" IS NULL;

CREATE INDEX IF NOT EXISTS "Charge_patientId_status_idx" ON "Charge" ("patientId", "status");
CREATE INDEX IF NOT EXISTS "Charge_periodYear_periodMonth_idx" ON "Charge" ("periodYear", "periodMonth");
CREATE INDEX IF NOT EXISTS "Charge_status_dueDate_idx" ON "Charge" ("status", "dueDate");
CREATE INDEX IF NOT EXISTS "PaymentCharge_paymentId_idx" ON "PaymentCharge" ("paymentId");
CREATE INDEX IF NOT EXISTS "PaymentCharge_chargeId_idx" ON "PaymentCharge" ("chargeId");
CREATE INDEX IF NOT EXISTS "PatientService_patientId_idx" ON "PatientService" ("patientId");
CREATE INDEX IF NOT EXISTS "Payment_status_paymentDate_idx" ON "Payment" ("status", "paymentDate");
CREATE INDEX IF NOT EXISTS "Patient_status_idx" ON "Patient" ("status");

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- columnas = 5, indices = 9 y servicios_sin_precio_de_lista = 0 (o solo los que ya no estan en el catalogo).
SELECT
  (SELECT count(*) FROM information_schema.columns
     WHERE (table_name = 'Payment' AND column_name IN ('cancelledBy', 'cancelledAt', 'approvedBy', 'approvedAt'))
        OR (table_name = 'PatientService' AND column_name = 'listPrice')) AS columnas,
  (SELECT count(*) FROM pg_indexes
     WHERE schemaname = 'public' AND indexname IN (
       'Charge_mensualidad_unica', 'Charge_patientId_status_idx', 'Charge_periodYear_periodMonth_idx',
       'Charge_status_dueDate_idx', 'PaymentCharge_paymentId_idx', 'PaymentCharge_chargeId_idx',
       'PatientService_patientId_idx', 'Payment_status_paymentDate_idx', 'Patient_status_idx')) AS indices,
  (SELECT count(*) FROM "PatientService" WHERE "listPrice" IS NULL) AS servicios_sin_precio_de_lista;
