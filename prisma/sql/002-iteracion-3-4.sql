-- Iteracion 3-4: servicios de pago unico, paquetes y fecha de baja.
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   BLOQUE 1 antes de desplegar el codigo nuevo (el codigo actual sigue funcionando).
--   BLOQUE 2 justo despues del despliegue. Si se corre antes, el codigo viejo trataria
--   los servicios de pago unico como mensuales y el cron les generaria mensualidad.
--   Despues del despliegue, volver a correr el BLOQUE 1: le pone fecha a las bajas que se
--   hayan dado con el codigo viejo entre ambos pasos. Esta consulta debe dar 0:
--   SELECT count(*) FROM "Patient" WHERE status <> 'ACTIVE' AND "deactivatedAt" IS NULL;
--
-- Revision previa (solo lectura). Debe regresar solo DOMICILIO; si aparece otro
-- servicio con FISIO en el nombre, revisarlo antes de correr el bloque 2.
-- SELECT id, name, "exemptFromLateFee" FROM "Service"
-- WHERE name ILIKE '%FISIO%' OR id = 'cmrtujuo6002tdwkd7l91f1b1';
--
-- Pacientes activos de DOMICILIO: con el bloque 2 dejan de recibir mensualidad y su
-- precio pactado pasa a ser precio por sesion. Revisar con coordinacion como se les cobra
-- (p. ej. "Vender paquete" desde Cargo Extra) antes de correr el bloque 2.
-- SELECT p.folio, p."fullName", ps."agreedPrice", ps.frequency
-- FROM "Patient" p JOIN "PatientService" ps ON ps."patientId" = p.id
-- WHERE ps."serviceId" = 'cmrtujuo6002tdwkd7l91f1b1' AND p.status = 'ACTIVE'
-- ORDER BY p."fullName";


-- ===== BLOQUE 1: columnas nuevas =====
BEGIN;

ALTER TABLE "Service"        ADD COLUMN IF NOT EXISTS "isOneTime"     BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ServicePrice"   ADD COLUMN IF NOT EXISTS "label"         TEXT;
ALTER TABLE "PatientService" ADD COLUMN IF NOT EXISTS "quantity"      INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Patient"        ADD COLUMN IF NOT EXISTS "deactivatedAt" TIMESTAMP(3);

-- fecha de baja aproximada para las bajas que ya existian (no hay historial; se usa updatedAt)
UPDATE "Patient"
SET "deactivatedAt" = "updatedAt"
WHERE "status" <> 'ACTIVE' AND "deactivatedAt" IS NULL;

COMMIT;


-- ===== BLOQUE 2: catalogo (despues de desplegar) =====
BEGIN;

UPDATE "Service"
SET "name" = 'FISIOTERAPIA A DOMICILIO', "isOneTime" = true, "exemptFromLateFee" = true
WHERE "id" = 'cmrtujuo6002tdwkd7l91f1b1';

UPDATE "ServicePrice"
SET "label" = '1 sesión'
WHERE "serviceId" = 'cmrtujuo6002tdwkd7l91f1b1' AND "frequency" = 1 AND "label" IS NULL;

INSERT INTO "Service" ("id", "name", "exemptFromLateFee", "isOneTime")
VALUES ('svc-fisioterapia', 'FISIOTERAPIA', true, true)
ON CONFLICT ("name") DO UPDATE SET "isOneTime" = true, "exemptFromLateFee" = true;

INSERT INTO "ServicePrice" ("id", "serviceId", "frequency", "scheduleType", "monthlyPrice", "label", "effectiveDate", "isActive")
SELECT v.id, s.id, v.frequency, 'A', v.price, v.label, CURRENT_TIMESTAMP, true
FROM "Service" s
CROSS JOIN (VALUES
  ('sp-fisio-1',        1,  525.0::double precision, '1 sesión'),
  ('sp-fisio-5',        5, 2625.0, 'Bloque 5 sesiones'),
  ('sp-fisio-5-conv',   5, 2400.0, 'Bloque 5 sesiones (convenio)'),
  ('sp-fisio-10',      10, 5250.0, 'Bloque 10 sesiones'),
  ('sp-fisio-10-conv', 10, 4800.0, 'Bloque 10 sesiones (convenio)')
) AS v(id, frequency, price, label)
WHERE s."name" = 'FISIOTERAPIA'
ON CONFLICT ("id") DO NOTHING;

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- SELECT table_name, column_name, data_type, is_nullable, column_default
-- FROM information_schema.columns
-- WHERE table_schema = 'public' AND (table_name, column_name) IN
--   (('Service', 'isOneTime'), ('ServicePrice', 'label'), ('PatientService', 'quantity'), ('Patient', 'deactivatedAt'));
--
-- SELECT s.name, s."isOneTime", s."exemptFromLateFee", p.label, p.frequency, p."monthlyPrice"
-- FROM "Service" s JOIN "ServicePrice" p ON p."serviceId" = s.id
-- WHERE s."isOneTime" ORDER BY s.name, p."monthlyPrice";
--
-- No hay tablas nuevas, asi que RLS no cambia.
