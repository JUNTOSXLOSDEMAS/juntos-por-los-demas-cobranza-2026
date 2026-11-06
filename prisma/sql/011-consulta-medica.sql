-- Consulta Medica: servicio de pago unico a $700 y el paciente fijo "Juntos por un Caminar".
--   Cada consulta que se cobre es un cargo de $700 a ese paciente fijo, con una nota para el nombre real
--   de quien la recibio. No se crea un paciente por consulta y no se gastan folios PAC-.
-- Fuente: Cronograma del 11 de noviembre ("Crear el servicio Consulta Medica ... nombre de paciente
-- Juntos por un Caminar ... precio de 700").
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   REVISION PREVIA (solo lectura): no debe regresar filas.
--   BLOQUE 1: crea el servicio, su precio y el paciente fijo.
--   Se puede correr antes o despues de desplegar el codigo: mientras no se corra, el boton de
--   consulta medica avisa que falta el servicio y no cobra nada.
--
-- Una nota sobre el precio: si el precio ya existe, el bloque NO lo vuelve a poner en 700. Para
-- cambiarlo despues se usa Configuracion > Catalogo de Tarifas.
--
-- Los ids fijos de abajo ('svc-consulta-medica', 'sp-consulta-medica', 'pac-juntos-por-un-caminar',
-- 'ps-juntos-por-un-caminar') los usa el codigo; no cambiarlos.
--
-- Para deshacerlo (solo si todavia no hay consultas cobradas):
--   DELETE FROM "PatientService" WHERE "id" = 'ps-juntos-por-un-caminar';
--   DELETE FROM "Patient" WHERE "id" = 'pac-juntos-por-un-caminar';
--   DELETE FROM "ServicePrice" WHERE "id" = 'sp-consulta-medica';
--   DELETE FROM "Service" WHERE "id" = 'svc-consulta-medica';


-- ===== REVISION PREVIA (solo lectura) =====
-- La primera vez debe regresar 0 filas: un paciente o un servicio con el mismo nombre o folio que los de
-- abajo. Si el bloque ya se corrio antes, aqui salen justo los 2 que creo (el paciente fijo y el servicio).
SELECT 'paciente' AS tipo, "id", "fullName" AS nombre, "folio" FROM "Patient"
WHERE "folio" = 'CONSULTAS' OR lower("fullName") = 'juntos por un caminar'
UNION ALL
SELECT 'servicio', "id", "name", NULL FROM "Service"
WHERE upper("name") IN ('CONSULTA MÉDICA', 'CONSULTA MEDICA');


-- ===== BLOQUE 1: servicio, precio y paciente fijo =====
BEGIN;

-- pago unico, sin mora y sin inscripcion
INSERT INTO "Service" ("id", "name", "exemptFromLateFee", "isOneTime", "inscriptionFee")
VALUES ('svc-consulta-medica', 'CONSULTA MÉDICA', true, true, 0)
ON CONFLICT ("name") DO UPDATE SET "exemptFromLateFee" = true, "isOneTime" = true,
  "inscriptionFee" = COALESCE("Service"."inscriptionFee", 0);

-- frequency = 1 consulta; monthlyPrice = precio de la consulta (no es mensual)
INSERT INTO "ServicePrice" ("id", "serviceId", "frequency", "scheduleType", "monthlyPrice", "label", "effectiveDate", "isActive")
VALUES ('sp-consulta-medica', (SELECT "id" FROM "Service" WHERE "name" = 'CONSULTA MÉDICA'), 1, 'A', 700, 'Consulta médica', CURRENT_TIMESTAMP, true)
ON CONFLICT ("id") DO NOTHING;

-- el paciente fijo: queda con el servicio de consulta y su folio no usa el consecutivo PAC-
INSERT INTO "Patient" ("id", "folio", "fullName", "category", "createdAt", "updatedAt")
VALUES ('pac-juntos-por-un-caminar', 'CONSULTAS', 'Juntos por un Caminar', 'PARTICULAR', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "PatientService" ("id", "patientId", "serviceId", "frequency", "scheduleType", "agreedPrice", "quantity", "listPrice", "startDate")
VALUES ('ps-juntos-por-un-caminar', 'pac-juntos-por-un-caminar', (SELECT "id" FROM "Service" WHERE "name" = 'CONSULTA MÉDICA'), 1, 'A', 700, 1, 700, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- Debe salir 1 fila por cada tabla, con el servicio en pago unico y sin mora, y el precio en 700.
--
-- SELECT s."name", s."isOneTime", s."exemptFromLateFee", s."inscriptionFee", sp."monthlyPrice", sp."isActive"
-- FROM "Service" s JOIN "ServicePrice" sp ON sp."serviceId" = s."id"
-- WHERE s."id" = 'svc-consulta-medica';
--
-- SELECT p."folio", p."fullName", p."status", ps."agreedPrice"
-- FROM "Patient" p JOIN "PatientService" ps ON ps."patientId" = p."id"
-- WHERE p."id" = 'pac-juntos-por-un-caminar';
--
-- No hay tablas nuevas, asi que RLS no cambia.
