-- Nombre del paciente por apellidos y en mayusculas.
--   El alta y la edicion piden apellido paterno, apellido materno (opcional) y nombre(s), y guardan
--   "PATERNO MATERNO NOMBRES" en mayusculas. Los pacientes anteriores no tienen los apellidos por
--   separado: aqui solo se pasa su nombre a mayusculas; el orden por apellidos se corrige a mano
--   (Pacientes > "nombre por ordenar" > editarlos desde Cobranza).
-- Fuente: Cronograma del 20 de noviembre de 2026.
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   REVISION PREVIA (solo lectura): la primera consulta debe dar 'JOSÉ ÑUÑEZ'. Si da 'JOSé ñUñEZ', la
--   base no pasa a mayusculas los acentos ni la ñ: NO corras el bloque 2 y avisa. Habria que cambiar
--   TODAS las apariciones de upper("fullName") (revision, WHERE y SET del bloque 2 y verificacion) por
--   upper("fullName" COLLATE "und-x-icu"); si solo se cambia el SET, el WHERE no encuentra los nombres.
--   BLOQUE 1 ANTES de desplegar el codigo nuevo: agrega las tres columnas. El codigo nuevo lee pacientes
--   con todas sus columnas en casi todo el sistema (Cobranza, Pacientes, cobros, conciliacion, sesiones,
--   reportes, altas y la generacion mensual): sin ellas, todo eso falla.
--   BLOQUE 2 DESPUES de desplegar (si se corre antes, las altas que entren mientras tanto quedan en
--   minusculas; se puede volver a correr). No toca al paciente fijo de consultas.
--
-- Respaldo antes del bloque 2: exportar la tabla "Patient". Pasar a mayusculas no se puede deshacer.


-- ===== REVISION PREVIA (solo lectura) =====
-- Debe dar JOSÉ ÑUÑEZ.
SELECT upper('josé ñuñez') AS prueba_mayusculas;

-- Nombres que el bloque 2 cambia (los que no estan ya en mayusculas).
SELECT "folio", "fullName", upper("fullName") AS queda_asi
FROM "Patient"
WHERE "fullName" <> upper("fullName")
  AND "id" <> 'pac-juntos-por-un-caminar'
ORDER BY "fullName";


-- ===== BLOQUE 1: columnas de apellidos y nombre (antes de desplegar) =====
BEGIN;

ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "lastName1" TEXT;
ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "lastName2" TEXT;
ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "firstNames" TEXT;

COMMIT;


-- ===== BLOQUE 2: nombres anteriores a mayusculas (despues de desplegar) =====
BEGIN;

UPDATE "Patient"
SET "fullName" = upper("fullName")
WHERE "fullName" <> upper("fullName")
  AND "id" <> 'pac-juntos-por-un-caminar';

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- columnas = 3; en_minusculas = 0; por_ordenar = pacientes que falta capturar por apellidos (incluye las
-- bajas definitivas, que Pacientes no muestra; esas se ordenan desde Cobranza).
--
-- SELECT
--   (SELECT count(*) FROM information_schema.columns
--      WHERE table_name = 'Patient' AND column_name IN ('lastName1', 'lastName2', 'firstNames')) AS columnas,
--   (SELECT count(*) FROM "Patient" WHERE "fullName" <> upper("fullName") AND "id" <> 'pac-juntos-por-un-caminar') AS en_minusculas,
--   (SELECT count(*) FROM "Patient" WHERE ("lastName1" IS NULL OR "firstNames" IS NULL) AND "id" <> 'pac-juntos-por-un-caminar') AS por_ordenar;
--
-- No hay tablas nuevas, asi que RLS no cambia.
