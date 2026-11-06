-- Retirar el servicio "NATACION" a secas. Quedan NATACION INDIVIDUAL, GRUPAL y ESPECIAL.
--   SQL 004 solo le desactivo los precios (no estaba en la lista 2026) y lo conservo por si algun
--   paciente lo tenia. Este archivo lo borra, pero SOLO si ningun paciente lo tiene.
-- Fuente: Cronograma del 20 de noviembre ("Eliminar el servicio Natacion a secas").
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   REVISION PREVIA (solo lectura): la primera consulta debe dar 0 filas (pacientes con NATACION a secas).
--   Si trae filas, NO corras el bloque 1: el bloque no borra nada mientras haya pacientes, pero hay que
--   decidir con la fundacion a que servicio pasa cada uno (editar al paciente en Cobranza) y repetir la
--   revision. Los pacientes dados de baja tambien cuentan: conservan su historial con ese servicio.
--   No importa si se corre antes o despues de desplegar el codigo.
--
-- No se puede deshacer. Si hubiera que volver a crearlo: Configuracion > Servicios > Nuevo servicio.


-- ===== REVISION PREVIA (solo lectura) =====
-- Debe regresar 0 filas.
SELECT p."folio", p."fullName", p."status", s."name" AS servicio
FROM "PatientService" ps
JOIN "Service" s ON s."id" = ps."serviceId"
JOIN "Patient" p ON p."id" = ps."patientId"
WHERE upper(s."name") IN ('NATACIÓN', 'NATACION')
ORDER BY p."fullName";

-- Informativa: el servicio y sus tarifas (se espera 1 servicio y todas las tarifas inactivas).
-- Si "tarifas_activas" sale mayor a 0, revisalas antes de correr el bloque 1: tambien se borran.
SELECT s."id", s."name", count(sp."id") AS tarifas, count(sp."id") FILTER (WHERE sp."isActive") AS tarifas_activas
FROM "Service" s
LEFT JOIN "ServicePrice" sp ON sp."serviceId" = s."id"
WHERE upper(s."name") IN ('NATACIÓN', 'NATACION')
GROUP BY s."id", s."name";


-- ===== BLOQUE 1: borrar el servicio y sus tarifas (solo si ningun paciente lo tiene) =====
BEGIN;

DELETE FROM "ServicePrice" sp
USING "Service" s
WHERE sp."serviceId" = s."id"
  AND upper(s."name") IN ('NATACIÓN', 'NATACION')
  AND NOT EXISTS (SELECT 1 FROM "PatientService" ps WHERE ps."serviceId" = s."id");

DELETE FROM "Service" s
WHERE upper(s."name") IN ('NATACIÓN', 'NATACION')
  AND NOT EXISTS (SELECT 1 FROM "PatientService" ps WHERE ps."serviceId" = s."id")
  AND NOT EXISTS (SELECT 1 FROM "ServicePrice" sp WHERE sp."serviceId" = s."id");

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- Ya no debe salir "NATACION" a secas; si, NATACION INDIVIDUAL, GRUPAL y ESPECIAL.
--
-- SELECT "name" FROM "Service" WHERE "name" ILIKE 'NATACI%' ORDER BY 1;
--
-- No hay tablas nuevas, asi que RLS no cambia.
