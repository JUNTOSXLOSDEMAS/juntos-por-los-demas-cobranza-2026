-- Metodos de pago nuevos: Debito, Credito y American Express.
--   Se agregan al tipo "PaymentMethod" (DEBIT, CREDIT, AMEX). "CARD" (Tarjeta) se conserva: los pagos
--   anteriores se quedan como estaban porque no se puede saber de que tipo de tarjeta fueron; en los
--   reportes salen como "Tarjeta". Los cobros nuevos ya no ofrecen "Tarjeta".
-- Fuente: Cronograma del 12 de noviembre ("Quitar el metodo de pago Tarjeta y agregar Debito,
-- Credito y American Express").
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
--
-- ORDEN:
--   BLOQUE 1 ANTES de desplegar el codigo nuevo. El codigo nuevo cobra con DEBIT, CREDIT y AMEX:
--   sin estos valores en la base, esos cobros fallan.
--   Correr cada ALTER TYPE por separado ("Run selected" de una linea a la vez) y SIN BEGIN/COMMIT:
--   un valor nuevo de un tipo no se puede usar dentro de la misma transaccion que lo crea.
--   No modifica ningun dato existente. Los valores de un tipo no se pueden quitar despues, y no hace
--   falta: no estorban.


-- ===== REVISION PREVIA (solo lectura) =====
-- Muestra los valores actuales del tipo y cuantos pagos hay con cada metodo.
-- Debe verse CASH, CARD, TRANSFER (y los que ya se hayan agregado).
SELECT e.enumlabel AS valor
FROM pg_type t
JOIN pg_enum e ON e.enumtypid = t.oid
WHERE t.typname = 'PaymentMethod'
ORDER BY e.enumsortorder;

SELECT "paymentMethod", count(*) AS pagos FROM "Payment" GROUP BY "paymentMethod" ORDER BY 1;


-- ===== BLOQUE 1: valores nuevos (una linea a la vez) =====
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'DEBIT';
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'CREDIT';
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'AMEX';


-- ===== Verificacion (solo lectura) =====
-- Repetir la consulta de valores de la REVISION PREVIA: deben aparecer CASH, CARD, TRANSFER, DEBIT,
-- CREDIT y AMEX.
--
-- No hay tablas nuevas, asi que RLS no cambia.
