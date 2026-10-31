-- Saldo de sesiones para fisioterapia a domicilio y baja de fisioterapia por bloques.
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   BLOQUE 1 antes de desplegar el codigo nuevo (el codigo actual sigue funcionando).
--   BLOQUE 2 justo despues del despliegue.
--
-- Despues del despliegue, un ADMIN debe capturar el saldo inicial de cada paciente de
-- domicilio con el boton de sesiones en /dashboard/pacientes (ajuste con motivo).
--
-- Revision previa (solo lectura): pacientes que usan fisioterapia por bloques.
-- Si regresa filas, el bloque 2 solo desactiva sus precios y no borra el servicio.
-- SELECT p.folio, p."fullName", ps.frequency, ps.quantity
-- FROM "PatientService" ps
-- JOIN "Patient" p ON p.id = ps."patientId"
-- JOIN "Service" s ON s.id = ps."serviceId"
-- WHERE s."name" = 'FISIOTERAPIA';


-- ===== BLOQUE 1: tabla de movimientos de sesiones =====
BEGIN;

CREATE TABLE IF NOT EXISTS "SessionMovement" (
  "id"         TEXT NOT NULL,
  "patientId"  TEXT NOT NULL,
  "type"       TEXT NOT NULL,
  "sessions"   INTEGER NOT NULL,
  "chargeId"   TEXT,
  "notes"      TEXT,
  "recordedBy" TEXT NOT NULL,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SessionMovement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SessionMovement_type_check" CHECK ("type" IN ('PURCHASE', 'USE', 'ADJUSTMENT')),
  CONSTRAINT "SessionMovement_sessions_check" CHECK ("sessions" <> 0),
  CONSTRAINT "SessionMovement_purchase_check" CHECK ("type" <> 'PURCHASE' OR "chargeId" IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS "SessionMovement_chargeId_key" ON "SessionMovement"("chargeId");
CREATE INDEX IF NOT EXISTS "SessionMovement_patientId_idx" ON "SessionMovement"("patientId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SessionMovement_patientId_fkey') THEN
    ALTER TABLE "SessionMovement"
      ADD CONSTRAINT "SessionMovement_patientId_fkey"
      FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SessionMovement_chargeId_fkey') THEN
    ALTER TABLE "SessionMovement"
      ADD CONSTRAINT "SessionMovement_chargeId_fkey"
      FOREIGN KEY ("chargeId") REFERENCES "Charge"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- tabla nueva: se protege igual que las demas (la app entra con el rol de la base, no por la API publica)
ALTER TABLE "SessionMovement" ENABLE ROW LEVEL SECURITY;

COMMIT;


-- ===== BLOQUE 2: quitar fisioterapia por bloques y ligar compras anteriores (despues de desplegar) =====
-- Desde el SQL 006 la fisioterapia por paquetes (ids sp-fisio-*) vuelve a existir: los tres pasos
-- que tocan el servicio FISIOTERAPIA se saltan si ya tiene esos paquetes, para no borrarlos.
BEGIN;

-- compras de domicilio hechas antes de esta version (cargos con concepto "... - N sesion(es)") no tienen
-- movimiento: sin esto, un cargo pendiente se pagaria sin sumar sesiones. Las ya pagadas cuentan como
-- disponibles; si el paciente ya tomo sesiones, un ADMIN las resta con un ajuste.
INSERT INTO "SessionMovement" ("id", "patientId", "type", "sessions", "chargeId", "notes", "recordedBy", "createdAt")
SELECT 'bf-' || c."id", c."patientId", 'PURCHASE',
       (substring(c."concept" from ' - ([0-9]+) sesi'))::int,
       c."id", 'Compra anterior a esta versión', 'Sistema', c."createdAt"
FROM "Charge" c
WHERE c."concept" ~ '^FISIOTERAPIA A DOMICILIO - [0-9]+ sesi'
  AND c."status" <> 'CANCELLED'
  AND NOT EXISTS (SELECT 1 FROM "SessionMovement" m WHERE m."chargeId" = c."id")
ON CONFLICT ("id") DO NOTHING;

-- sin pacientes: se borran sus precios y el servicio
DELETE FROM "ServicePrice"
WHERE "serviceId" IN (
  SELECT s.id FROM "Service" s
  WHERE s."name" = 'FISIOTERAPIA'
    AND NOT EXISTS (SELECT 1 FROM "PatientService" ps WHERE ps."serviceId" = s.id)
    AND NOT EXISTS (SELECT 1 FROM "ServicePrice" sp WHERE sp."serviceId" = s.id AND sp."id" LIKE 'sp-fisio-%')
);

DELETE FROM "Service" s
WHERE s."name" = 'FISIOTERAPIA'
  AND NOT EXISTS (SELECT 1 FROM "PatientService" ps WHERE ps."serviceId" = s.id)
  AND NOT EXISTS (SELECT 1 FROM "ServicePrice" sp WHERE sp."serviceId" = s.id AND sp."id" LIKE 'sp-fisio-%');

-- con pacientes: se conserva el servicio para el historial y solo se apagan sus precios
UPDATE "ServicePrice"
SET "isActive" = false
WHERE "serviceId" IN (SELECT id FROM "Service" WHERE "name" = 'FISIOTERAPIA')
  AND "id" NOT LIKE 'sp-fisio-%';

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- SELECT column_name, data_type FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'SessionMovement' ORDER BY ordinal_position;
--
-- SELECT s.name, s."isOneTime", p.label, p.frequency, p."monthlyPrice", p."isActive"
-- FROM "Service" s JOIN "ServicePrice" p ON p."serviceId" = s.id
-- WHERE s."isOneTime" ORDER BY s.name;
--   Debe quedar FISIOTERAPIA A DOMICILIO y, desde el SQL 006, FISIOTERAPIA (paquetes de pago unico).
