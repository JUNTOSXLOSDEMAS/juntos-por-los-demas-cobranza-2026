-- Roles de la matriz "Permisos Cobranza Web" y bitacora de acciones sensibles.
--   Los roles ADMIN, STAFF y CONTABILIDAD se reemplazan por ATENCION (Atn. a Clientes), FINANZAS,
--   COMERCIAL, DIRECCION y SISTEMAS. La tabla "AuditLog" guarda quien hizo que (cambios de rol y,
--   en entregas siguientes, autorizaciones y reversiones).
-- Fuente: Permisos Cobranza Web.xlsx y Cronograma del 20 de noviembre de 2026.
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   REVISION PREVIA (solo lectura): lista las cuentas y su rol actual.
--   BLOQUE 1 ANTES de desplegar el codigo nuevo: crea la bitacora. El codigo nuevo la escribe al crear
--   una cuenta, cambiarle el rol o la contraseña, activarla o desactivarla, desbloquearla, guardar las
--   reglas operativas y marcar un servicio sin mora; sin la tabla, todas esas acciones fallan.
--   BLOQUE 2 DESPUES de desplegar, y solo cuando Vercel confirme que el despliegue de produccion salio
--   ("Deployment has completed"). El codigo viejo solo entiende ADMIN, STAFF y CONTABILIDAD: si este
--   bloque se corre antes, nadie puede cobrar ni configurar. El codigo nuevo funciona con los dos: trata
--   ADMIN como Direccion, STAFF como Atn. a Clientes y CONTABILIDAD como Finanzas.
--   Despues del bloque 2, en Configuracion > Cuentas de Personal: cambiar a Sistemas a quien corresponda
--   (los administradores quedan como Direccion) y crear las cuentas de Finanzas y Comercial.
--
-- Respaldo antes del bloque 2: exportar la tabla "User" (Table Editor > User > Export to CSV).
-- El bloque 2 se puede deshacer con el bloque comentado del final (solo si se regresa al codigo anterior).


-- ===== REVISION PREVIA (solo lectura) =====
-- Cuentas y rol actual. Tras el bloque 2, ADMIN pasa a DIRECCION, STAFF a ATENCION y CONTABILIDAD a FINANZAS.
SELECT "username", "name", "role", "isActive"
FROM "User"
ORDER BY "role", "username";

-- Debe regresar solo ADMIN, STAFF y CONTABILIDAD (o los roles nuevos, si ya se corrio el bloque 2).
-- Cualquier otro valor hay que revisarlo: el codigo nuevo no le da ningun permiso.
SELECT "role", count(*) AS cuentas
FROM "User"
GROUP BY "role"
ORDER BY "role";


-- ===== BLOQUE 1: bitacora (antes de desplegar) =====
BEGIN;

CREATE TABLE IF NOT EXISTS "AuditLog" (
    "id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- igual que las demas tablas: cerrada a la API publica de Supabase (la app entra como postgres)
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol) THEN
      EXECUTE format('REVOKE ALL ON TABLE "AuditLog" FROM %I', rol);
    END IF;
  END LOOP;
END $$;

COMMIT;


-- ===== BLOQUE 2: pasar las cuentas a los roles nuevos (despues de desplegar) =====
BEGIN;

-- cada cuenta con un rol anterior pasa a su equivalente, y el cambio queda en la bitacora
WITH cambio AS (
  UPDATE "User" u
  SET "role" = m.nuevo
  FROM (VALUES ('ADMIN', 'DIRECCION'), ('STAFF', 'ATENCION'), ('CONTABILIDAD', 'FINANZAS')) AS m(anterior, nuevo)
  WHERE u."role" = m.anterior
  RETURNING u."id", m.anterior, m.nuevo
)
INSERT INTO "AuditLog" ("id", "entity", "entityId", "action", "actorId", "actorName", "data")
SELECT gen_random_uuid()::text, 'User', c."id", 'ROLE_CHANGED', NULL, 'SQL 014',
       jsonb_build_object('from', c.anterior, 'to', c.nuevo)
FROM cambio c;

ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'ATENCION';

-- desde aqui la base solo acepta los cinco roles nuevos
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_role_check') THEN
    ALTER TABLE "User" ADD CONSTRAINT "User_role_check"
      CHECK ("role" IN ('ATENCION', 'FINANZAS', 'COMERCIAL', 'DIRECCION', 'SISTEMAS'));
  END IF;
END $$;

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- Tras el bloque 1: bitacora = 1 y tablas_sin_rls = 0; permisos_publicos_bitacora = 0.
-- Tras el bloque 2: roles_anteriores = 0 y restriccion_roles = 1.
--
-- SELECT
--   (SELECT count(*) FROM information_schema.tables WHERE table_name = 'AuditLog') AS bitacora,
--   (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
--      WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity) AS tablas_sin_rls,
--   (SELECT count(*) FROM information_schema.role_table_grants
--      WHERE table_name = 'AuditLog' AND grantee IN ('anon', 'authenticated')) AS permisos_publicos_bitacora,
--   (SELECT count(*) FROM "User" WHERE "role" IN ('ADMIN', 'STAFF', 'CONTABILIDAD')) AS roles_anteriores,
--   (SELECT count(*) FROM pg_constraint WHERE conname = 'User_role_check') AS restriccion_roles;
--
-- Cambios de rol registrados:
-- SELECT "createdAt", "actorName", "data" FROM "AuditLog" WHERE "action" = 'ROLE_CHANGED' ORDER BY "createdAt";


-- ===== Deshacer el bloque 2 (solo si se regresa al codigo anterior) =====
-- El codigo anterior no conoce Comercial ni Sistemas: esas cuentas regresan como STAFF y ADMIN.
-- La bitacora se conserva.
--
-- BEGIN;
-- ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_role_check";
-- WITH regreso AS (
--   UPDATE "User" u SET "role" = m.anterior
--   FROM (VALUES ('DIRECCION', 'ADMIN'), ('SISTEMAS', 'ADMIN'), ('ATENCION', 'STAFF'), ('COMERCIAL', 'STAFF'), ('FINANZAS', 'CONTABILIDAD')) AS m(nuevo, anterior)
--   WHERE u."role" = m.nuevo
--   RETURNING u."id", m.nuevo, m.anterior
-- )
-- INSERT INTO "AuditLog" ("id", "entity", "entityId", "action", "actorId", "actorName", "data")
-- SELECT gen_random_uuid()::text, 'User', r."id", 'ROLE_CHANGED', NULL, 'SQL 014 (deshacer)',
--        jsonb_build_object('from', r.nuevo, 'to', r.anterior)
-- FROM regreso r;
-- ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'STAFF';
-- COMMIT;
