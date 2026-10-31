-- Bloqueo temporal de la cuenta por intentos fallidos de inicio de sesion:
-- despues de 5 intentos con la contraseña mal, la cuenta se bloquea 15 minutos.
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   BLOQUE 1 ANTES de desplegar el codigo nuevo. El codigo nuevo lee las columnas "failedLogins" y
--   "lockedUntil" de "User" en CADA inicio de sesion: sin ellas, nadie puede entrar al sistema.
--   No hay bloque 2: no se migran ni se borran datos.
--
-- Si alguien se bloquea, un administrador lo desbloquea desde Configuracion > Usuarios. Tambien se
-- puede desbloquear a mano con este UPDATE (cambiar el usuario):
--   UPDATE "User" SET "failedLogins" = 0, "lockedUntil" = NULL WHERE "username" = 'usuario';


-- ===== BLOQUE 1: columnas nuevas (antes de desplegar) =====
BEGIN;

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "failedLogins" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP(3);

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- Debe regresar las dos columnas. Despues de unos dias, "bloqueados_ahora" casi siempre es 0.
SELECT
  (SELECT count(*) FROM information_schema.columns
     WHERE table_name = 'User' AND column_name IN ('failedLogins', 'lockedUntil')) AS columnas,
  count(*) AS usuarios,
  count(*) FILTER (WHERE "lockedUntil" > now()) AS bloqueados_ahora
FROM "User";
