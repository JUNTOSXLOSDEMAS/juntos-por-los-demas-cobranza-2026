-- Hoja editable de conciliacion (una por mes) para pegar lo que sale del CRM.
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
--
-- ORDEN:
--   BLOQUE 1 antes de desplegar el codigo nuevo. Solo crea una tabla nueva: el codigo actual
--   sigue funcionando sin ella, pero la pestana "Hoja del CRM" de Conciliacion truena si falta.
--
-- No hay bloque 2: no se migran ni se borran datos.


-- ===== BLOQUE 1: tabla de la hoja de conciliacion =====
BEGIN;

CREATE TABLE IF NOT EXISTS "ReconciliationSheet" (
  "id"          TEXT NOT NULL,
  "periodYear"  INTEGER NOT NULL,
  "periodMonth" INTEGER NOT NULL,
  "headers"     TEXT[],
  "rows"        JSONB NOT NULL,
  "updatedBy"   TEXT NOT NULL,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ReconciliationSheet_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReconciliationSheet_month_check" CHECK ("periodMonth" BETWEEN 1 AND 12),
  CONSTRAINT "ReconciliationSheet_rows_check" CHECK (jsonb_typeof("rows") = 'array')
);

CREATE UNIQUE INDEX IF NOT EXISTS "ReconciliationSheet_periodYear_periodMonth_key"
  ON "ReconciliationSheet"("periodYear", "periodMonth");

-- tabla nueva: se protege igual que las demas (la app entra con el rol de la base, no por la API publica)
ALTER TABLE "ReconciliationSheet" ENABLE ROW LEVEL SECURITY;

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- Debe regresar 1 fila con rls = true.
SELECT c.relname AS tabla, c.relrowsecurity AS rls,
       (SELECT count(*) FROM information_schema.columns WHERE table_name = 'ReconciliationSheet') AS columnas
FROM pg_class c
WHERE c.relname = 'ReconciliationSheet';
