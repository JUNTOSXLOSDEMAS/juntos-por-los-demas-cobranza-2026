-- Fisioterapia (en instalaciones) por paquetes de pago unico: 1 sesion, Bloque 5 y Bloque 10,
-- con y sin convenio. No se repite cada mes.
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   No hay cambios de esquema: el codigo nuevo funciona con o sin estos datos. Se puede correr
--   antes o despues del despliegue; hasta que se corra, el servicio FISIOTERAPIA no aparece en el alta.
--
-- Fuente: Cronograma del 11 de noviembre ("1 sesion - 525, Bloque 5 - 2625, Bloque 5 (convenio) - 2400,
-- Bloque 10 - 5250 y Bloque 10 (convenio) - 4800"). El precio de 1 sesion coincide con
-- "FISIOTERAPIA (instalaciones)" de la lista de precios 2026.
--
-- CORRER UNA SOLA VEZ: cada corrida devuelve los 5 paquetes a estos precios y los reactiva, asi que
-- pisa cualquier precio que un admin haya cambiado despues en Configuracion o un paquete que haya apagado.
--
-- Sin inscripcion: el servicio queda con inscripcion en 0 (no se cobra la anual de $1,700), igual que
-- cualquier servicio de pago unico. Un admin puede cambiarla en Configuracion.
--
-- ATENCION: si ya habia un servicio llamado FISIOTERAPIA (se conservo porque tenia pacientes) se reutiliza
-- y se le cambian las reglas de golpe: sus pacientes dejan de recibir mensualidad, sus cargos pendientes
-- dejan de generar mora y su saldo de sesiones arranca en 0 (un ADMIN lo captura con el boton de sesiones
-- en /dashboard/pacientes, con un ajuste y su motivo). Correr primero la revision previa de abajo: si
-- regresa pacientes, revisar con coordinacion antes de seguir.
--
-- Revision previa (solo lectura): regresa el servicio si ya existe y cuantos pacientes tiene.
-- SELECT s.id, s.name, s."isOneTime", s."exemptFromLateFee",
--        (SELECT count(*) FROM "PatientService" ps WHERE ps."serviceId" = s.id) AS pacientes
-- FROM "Service" s WHERE s.name = 'FISIOTERAPIA';


-- ===== BLOQUE 1: servicio y paquetes =====
BEGIN;

INSERT INTO "Service" ("id", "name", "exemptFromLateFee", "isOneTime", "inscriptionFee")
VALUES ('svc-fisioterapia', 'FISIOTERAPIA', true, true, 0)
-- una inscripcion que un admin ya haya puesto se respeta; solo se llena si estaba vacia
ON CONFLICT ("name") DO UPDATE SET "exemptFromLateFee" = true, "isOneTime" = true,
  "inscriptionFee" = COALESCE("Service"."inscriptionFee", 0);

-- frequency = sesiones del paquete; monthlyPrice = precio del paquete (no es mensual)
CREATE TEMP TABLE fisio_paquetes ("id" TEXT, "frequency" INTEGER, "price" DOUBLE PRECISION, "label" TEXT) ON COMMIT DROP;
INSERT INTO fisio_paquetes VALUES
  ('sp-fisio-1',       1,  525,  '1 sesión'),
  ('sp-fisio-5',       5,  2625, 'Bloque 5 sesiones'),
  ('sp-fisio-5-conv',  5,  2400, 'Bloque 5 sesiones (convenio)'),
  ('sp-fisio-10',      10, 5250, 'Bloque 10 sesiones'),
  ('sp-fisio-10-conv', 10, 4800, 'Bloque 10 sesiones (convenio)');

INSERT INTO "ServicePrice" ("id", "serviceId", "frequency", "scheduleType", "monthlyPrice", "label", "effectiveDate", "isActive")
SELECT p."id", (SELECT s."id" FROM "Service" s WHERE s."name" = 'FISIOTERAPIA'), p."frequency", 'A', p."price", p."label", CURRENT_TIMESTAMP, true
FROM fisio_paquetes p
ON CONFLICT ("id") DO UPDATE
SET "serviceId" = EXCLUDED."serviceId", "frequency" = EXCLUDED."frequency", "scheduleType" = 'A',
    "monthlyPrice" = EXCLUDED."monthlyPrice", "label" = EXCLUDED."label", "isActive" = true;

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- Debe regresar 5 filas, todas activas, con el servicio de pago unico, sin mora y con inscripcion 0.
SELECT s."name", s."isOneTime", s."exemptFromLateFee", s."inscriptionFee", p."label", p."frequency", p."monthlyPrice", p."isActive"
FROM "Service" s
JOIN "ServicePrice" p ON p."serviceId" = s."id"
WHERE s."name" = 'FISIOTERAPIA'
ORDER BY p."frequency", p."monthlyPrice" DESC;
