-- Dos endurecimientos de seguridad de la auditoria (docs-local/seguridad/, solo local):
--   1. Version de sesion: cambiar la contraseña o desactivar una cuenta cierra las sesiones abiertas.
--   2. Cerrar los permisos de los roles "anon" y "authenticated" de Supabase sobre las tablas.
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   BLOQUE 1 ANTES de desplegar el codigo nuevo. El codigo nuevo lee la columna "sessionVersion" de "User"
--   en CADA inicio de sesion y en cada peticion: sin ella, nadie puede entrar al sistema.
--   BLOQUE 2 en cualquier momento (no depende del codigo). La app entra con el rol "postgres" de la base,
--   que no se toca; solo se quita acceso a la API publica de Supabase (Data API), que esta app no usa.
--   No hay migracion de datos.
--
-- Si despues de correr el bloque 2 algo dejara de funcionar (no deberia), se regresa con:
--   GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
--   (no se recomienda: ese permiso solo lo frena Row Level Security)


-- ===== BLOQUE 1: version de sesion (antes de desplegar) =====
BEGIN;

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "sessionVersion" INTEGER NOT NULL DEFAULT 0;

COMMIT;


-- ===== BLOQUE 2: cerrar los permisos de anon y authenticated =====
-- Row Level Security ya esta encendido en todas las tablas y bloquea lectura y escritura, pero no cubre
-- TRUNCATE ni REFERENCES, y un solo ALTER TABLE ... DISABLE ROW LEVEL SECURITY dejaria las tablas abiertas
-- a la API publica. Se quitan tambien los permisos que Supabase da por defecto a las tablas nuevas.
BEGIN;

DO $$
DECLARE
  rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', rol);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', rol);
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM %I', rol);
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', rol);
    END IF;
  END LOOP;
END $$;

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- columna_sesion = 1; permisos_publicos = 0 (anon y authenticated sin permisos en tablas);
-- tablas_sin_rls = 0 (todas las tablas con Row Level Security).
SELECT
  (SELECT count(*) FROM information_schema.columns
     WHERE table_name = 'User' AND column_name = 'sessionVersion') AS columna_sesion,
  (SELECT count(*) FROM information_schema.role_table_grants
     WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')) AS permisos_publicos,
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity) AS tablas_sin_rls;
