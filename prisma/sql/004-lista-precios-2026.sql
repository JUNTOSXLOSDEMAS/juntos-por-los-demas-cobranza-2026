-- Lista de precios 2026 (vigencia a partir de febrero) e inscripcion propia por servicio.
-- Pegar en Supabase > SQL Editor. Idempotente: se puede correr mas de una vez.
-- Seleccionar cada bloque y usar "Run selected".
--
-- ORDEN:
--   BLOQUE 1 ANTES de desplegar el codigo nuevo. El codigo nuevo lee la columna
--   "inscriptionFee" en cada consulta de servicios: sin ella, esas pantallas truenan.
--   BLOQUE 2 se puede correr antes o despues del despliegue (solo toca precios).
--   Correr primero la REVISION PREVIA para ver exactamente que va a cambiar.
--
-- Fuente: "LISTA DE PRECIOS 2026.xlsx", redondeada al peso (mitades hacia arriba), igual
-- que el catalogo de prisma/seed.ts. Los pacientes actuales conservan su precio pactado
-- ("agreedPrice"): esto solo cambia el catalogo con el que se dan de alta los nuevos.
-- Fisioterapia en instalaciones ($525) no esta aqui: se agrega en 006 con los paquetes.
--
-- CORRER UNA SOLA VEZ: el bloque 2 devuelve a los precios de la lista cualquier precio que un
-- admin haya cambiado despues en Configuracion, y el bloque 1 vuelve a poner 400 en natacion si
-- alguien la dejo vacia a proposito.
--
-- ANTES DEL BLOQUE 2, leer las filas "MORA CAMBIA" de la revision previa. El sistema deduce que
-- un paciente "tiene descuento" (y por eso no paga mora) cuando su precio pactado es menor que el
-- del catalogo. Cambiar el catalogo cambia esa comparacion para pacientes que ya existen, sin
-- tocar su precio pactado. Si sale algun paciente ahi, resolverlo antes (ver el PR).
--
-- Natacion individual y grupal cobran $400 de inscripcion (celda "INSCRIPCION $400" de la
-- lista); el resto usa la cuota general de Configuracion ($1,700 en Equitacion).


-- ===== REVISION PREVIA (solo lectura) =====
-- No regresa filas si el sistema ya coincide con la lista. Tipos:
--   DIFERENTE            el precio activo del sistema no es el de la lista (el bloque 2 lo corrige)
--   DIFERENTE, PAGO UNICO  igual, pero de un servicio de pago unico o con etiqueta: el bloque 2 NO
--                        lo toca; corregirlo a mano en Configuracion
--   MORA CAMBIA          pacientes ACTIVOS (columna en_sistema) cuya exencion de mora cambiaria si
--                        el precio del catalogo pasa a ser el de la lista. Debe ser 0 antes del bloque 2
--   NATACION GENERICA    pacientes ACTIVOS que tienen la "NATACION" generica; al quitarle los precios
--                        no se les podra editar desde el formulario. Mover a individual o grupal antes
--   FALTA EN EL SISTEMA  la lista trae una combinacion que no existe activa (el bloque 2 la crea)
--   SOBRA EN EL SISTEMA  precio activo de un servicio de la lista que ya no viene en ella:
--                        el bloque 2 NO lo toca; decidir caso por caso en Configuracion
--   SE DESACTIVARA       precios de la "NATACION" generica, que no esta en la lista
WITH lista(service_id, frequency, schedule_type, price) AS (VALUES
  ('cmrtujnuw0000dwkdo0etuprh', 1, 'A', 4455), ('cmrtujnuw0000dwkdo0etuprh', 1, 'B', 4010),
  ('cmrtujnuw0000dwkdo0etuprh', 1, 'C', 3605), ('cmrtujnuw0000dwkdo0etuprh', 2, 'A', 6225),
  ('cmrtujnuw0000dwkdo0etuprh', 2, 'B', 5600), ('cmrtujnuw0000dwkdo0etuprh', 2, 'C', 5040),
  ('cmrtujnuw0000dwkdo0etuprh', 3, 'A', 8875), ('cmrtujnuw0000dwkdo0etuprh', 3, 'B', 7985),
  ('cmrtujnuw0000dwkdo0etuprh', 3, 'C', 7185), ('cmrtujodf000adwkdmq1s9hmf', 1, 'A', 3300),
  ('cmrtujodf000adwkdmq1s9hmf', 1, 'B', 2970), ('cmrtujodf000adwkdmq1s9hmf', 1, 'C', 2670),
  ('cmrtujodf000adwkdmq1s9hmf', 2, 'A', 5025), ('cmrtujodf000adwkdmq1s9hmf', 2, 'B', 4520),
  ('cmrtujodf000adwkdmq1s9hmf', 2, 'C', 4065), ('cmrtujodf000adwkdmq1s9hmf', 3, 'A', 6765),
  ('cmrtujodf000adwkdmq1s9hmf', 3, 'B', 6085), ('cmrtujodf000adwkdmq1s9hmf', 3, 'C', 5475),
  ('cmrtujot0000kdwkdjwso9haa', 1, 'A', 3470), ('cmrtujot0000kdwkdjwso9haa', 1, 'B', 3130),
  ('cmrtujot0000kdwkdjwso9haa', 1, 'C', 2810), ('cmrtujot0000kdwkdjwso9haa', 2, 'A', 5050),
  ('cmrtujot0000kdwkdjwso9haa', 2, 'B', 4540), ('cmrtujot0000kdwkdjwso9haa', 2, 'C', 4090),
  ('cmrtujot0000kdwkdjwso9haa', 3, 'A', 6630), ('cmrtujot0000kdwkdjwso9haa', 3, 'B', 5970),
  ('cmrtujot0000kdwkdjwso9haa', 3, 'C', 5370), ('cmrtujp8i000udwkds6ne1gud', 1, 'A', 3495),
  ('cmrtujp8i000udwkds6ne1gud', 1, 'B', 3145), ('cmrtujp8i000udwkds6ne1gud', 1, 'C', 2830),
  ('cmrtujp8i000udwkds6ne1gud', 2, 'A', 4720), ('cmrtujp8i000udwkds6ne1gud', 2, 'B', 4245),
  ('cmrtujp8i000udwkds6ne1gud', 2, 'C', 3820), ('cmrtujpo60011dwkd4c5n3ye6', 1, 'A', 3530),
  ('cmrtujpo60011dwkd4c5n3ye6', 1, 'B', 3175), ('cmrtujpo60011dwkd4c5n3ye6', 1, 'C', 2855),
  ('cmrtujq3s0015dwkdgmf8bu0g', 1, 'A', 4200), ('cmrtujq3s0015dwkdgmf8bu0g', 1, 'B', 3780),
  ('cmrtujq3s0015dwkdgmf8bu0g', 1, 'C', 3400), ('cmrtujqzd001bdwkdcq5v20t2', 1, 'A', 3550),
  ('cmrtujqzd001bdwkdcq5v20t2', 1, 'B', 3200), ('cmrtujqzd001bdwkdcq5v20t2', 1, 'C', 2880),
  ('cmrtujqzd001bdwkdcq5v20t2', 2, 'A', 5320), ('cmrtujqzd001bdwkdcq5v20t2', 2, 'B', 4785),
  ('cmrtujqzd001bdwkdcq5v20t2', 2, 'C', 4305), ('cmrtujqzd001bdwkdcq5v20t2', 3, 'A', 7200),
  ('cmrtujqzd001bdwkdcq5v20t2', 3, 'B', 6480), ('cmrtujqzd001bdwkdcq5v20t2', 3, 'C', 5830),
  ('cmrtujreu001ldwkdvjy9ceof', 1, 'A', 3550), ('cmrtujreu001ldwkdvjy9ceof', 1, 'B', 3200),
  ('cmrtujreu001ldwkdvjy9ceof', 1, 'C', 2880), ('cmrtujreu001ldwkdvjy9ceof', 2, 'A', 5320),
  ('cmrtujreu001ldwkdvjy9ceof', 2, 'B', 4785), ('cmrtujreu001ldwkdvjy9ceof', 2, 'C', 4305),
  ('cmrtujreu001ldwkdvjy9ceof', 3, 'A', 7200), ('cmrtujreu001ldwkdvjy9ceof', 3, 'B', 6480),
  ('cmrtujreu001ldwkdvjy9ceof', 3, 'C', 5830), ('cmrtujruc001vdwkdsl8wv09q', 1, 'A', 3550),
  ('cmrtujruc001vdwkdsl8wv09q', 1, 'B', 3200), ('cmrtujruc001vdwkdsl8wv09q', 1, 'C', 2880),
  ('cmrtujruc001vdwkdsl8wv09q', 2, 'A', 5320), ('cmrtujruc001vdwkdsl8wv09q', 2, 'B', 4785),
  ('cmrtujruc001vdwkdsl8wv09q', 2, 'C', 4305), ('cmrtujruc001vdwkdsl8wv09q', 3, 'A', 7200),
  ('cmrtujruc001vdwkdsl8wv09q', 3, 'B', 6480), ('cmrtujruc001vdwkdsl8wv09q', 3, 'C', 5830),
  ('cmrtujspn0027dwkd7x8bsm7a', 1, 'A', 2825), ('cmrtujspn0027dwkd7x8bsm7a', 1, 'B', 2543),
  ('cmrtujspn0027dwkd7x8bsm7a', 1, 'C', 2288), ('cmrtujspn0027dwkd7x8bsm7a', 2, 'A', 4240),
  ('cmrtujspn0027dwkd7x8bsm7a', 2, 'B', 3815), ('cmrtujspn0027dwkd7x8bsm7a', 2, 'C', 3435),
  ('cmrtujspn0027dwkd7x8bsm7a', 3, 'A', 5760), ('cmrtujspn0027dwkd7x8bsm7a', 3, 'B', 5185),
  ('cmrtujspn0027dwkd7x8bsm7a', 3, 'C', 4665), ('cmrtujtcr002hdwkd3450h4ev', 1, 'A', 3145),
  ('cmrtujtcr002hdwkd3450h4ev', 1, 'B', 2830), ('cmrtujtcr002hdwkd3450h4ev', 1, 'C', 2545),
  ('cmrtujtcr002hdwkd3450h4ev', 2, 'A', 4720), ('cmrtujtcr002hdwkd3450h4ev', 2, 'B', 4250),
  ('cmrtujtcr002hdwkd3450h4ev', 2, 'C', 3825), ('cmrtujtcr002hdwkd3450h4ev', 3, 'A', 6420),
  ('cmrtujtcr002hdwkd3450h4ev', 3, 'B', 5775), ('cmrtujtcr002hdwkd3450h4ev', 3, 'C', 5200),
  ('cmrtujv3p002vdwkdr58pj8j5', 1, 'A', 1815), ('cmrtujv3p002vdwkdr58pj8j5', 1, 'B', 1630),
  ('cmrtujv3p002vdwkdr58pj8j5', 1, 'C', 1465), ('cmrtujv3p002vdwkdr58pj8j5', 2, 'A', 3520),
  ('cmrtujv3p002vdwkdr58pj8j5', 2, 'B', 3168), ('cmrtujv3p002vdwkdr58pj8j5', 2, 'C', 2850),
  ('cmrtujv3p002vdwkdr58pj8j5', 3, 'A', 4920), ('cmrtujv3p002vdwkdr58pj8j5', 3, 'B', 4428),
  ('cmrtujv3p002vdwkdr58pj8j5', 3, 'C', 3985), ('cmrtujvj50035dwkdw84oiwk7', 1, 'A', 2825),
  ('cmrtujvj50035dwkdw84oiwk7', 1, 'B', 2543), ('cmrtujvj50035dwkdw84oiwk7', 1, 'C', 2288),
  ('cmrtujvj50035dwkdw84oiwk7', 2, 'A', 5360), ('cmrtujvj50035dwkdw84oiwk7', 2, 'B', 4825),
  ('cmrtujvj50035dwkdw84oiwk7', 2, 'C', 4345), ('cmrtujvj50035dwkdw84oiwk7', 3, 'A', 7740),
  ('cmrtujvj50035dwkdw84oiwk7', 3, 'B', 6965), ('cmrtujvj50035dwkdw84oiwk7', 3, 'C', 6270),
  ('cmrtujvym003fdwkd2dwqiwar', 1, 'A', 1815), ('cmrtujvym003fdwkd2dwqiwar', 1, 'B', 1630),
  ('cmrtujvym003fdwkd2dwqiwar', 1, 'C', 1465), ('cmrtujvym003fdwkd2dwqiwar', 2, 'A', 3520),
  ('cmrtujvym003fdwkd2dwqiwar', 2, 'B', 3165), ('cmrtujvym003fdwkd2dwqiwar', 2, 'C', 2850),
  ('cmrtujvym003fdwkd2dwqiwar', 3, 'A', 4920), ('cmrtujvym003fdwkd2dwqiwar', 3, 'B', 4425),
  ('cmrtujvym003fdwkd2dwqiwar', 3, 'C', 3983), ('cmrtujwe2003pdwkdgmbp4jfa', 1, 'A', 1165),
  ('cmrtujwe2003pdwkdgmbp4jfa', 1, 'B', 1045), ('cmrtujwe2003pdwkdgmbp4jfa', 1, 'C', 940),
  ('cmrtujwe2003pdwkdgmbp4jfa', 2, 'A', 2265), ('cmrtujwe2003pdwkdgmbp4jfa', 2, 'B', 2035),
  ('cmrtujwe2003pdwkdgmbp4jfa', 2, 'C', 1830), ('cmrtujwe2003pdwkdgmbp4jfa', 3, 'A', 3110),
  ('cmrtujwe2003pdwkdgmbp4jfa', 3, 'B', 2795), ('cmrtujwe2003pdwkdgmbp4jfa', 3, 'C', 2515),
  ('cmrtujwtq003zdwkd4enu6gud', 1, 'A', 825), ('cmrtujwtq003zdwkd4enu6gud', 1, 'B', 740),
  ('cmrtujwtq003zdwkd4enu6gud', 1, 'C', 665), ('cmrtujwtq003zdwkd4enu6gud', 2, 'A', 1210),
  ('cmrtujwtq003zdwkd4enu6gud', 2, 'B', 1295), ('cmrtujwtq003zdwkd4enu6gud', 2, 'C', 1165),
  ('cmrtujwtq003zdwkd4enu6gud', 3, 'A', 1485), ('cmrtujwtq003zdwkd4enu6gud', 3, 'B', 1337),
  ('cmrtujwtq003zdwkd4enu6gud', 3, 'C', 1203), ('cmrtujqj60019dwkd5q3iux7h', 1, 'A', 10930),
  ('cmrtujsa30025dwkd99fway7u', 1, 'A', 34800), ('cmrtujuo6002tdwkd7l91f1b1', 1, 'A', 935),
  ('cmrtujx940049dwkd4fdj30gt', 1, 'A', 1395)
)
SELECT 'DIFERENTE' AS tipo, s.name, l.frequency, l.schedule_type, sp."monthlyPrice" AS en_sistema, l.price AS en_lista
FROM lista l
JOIN "Service" s ON s.id = l.service_id
JOIN "ServicePrice" sp ON sp."serviceId" = l.service_id AND sp.frequency = l.frequency
  AND sp."scheduleType" = l.schedule_type AND sp."isActive"
WHERE sp."monthlyPrice" <> l.price AND sp."label" IS NULL AND NOT s."isOneTime"
UNION ALL
SELECT 'DIFERENTE, PAGO UNICO', s.name, l.frequency, l.schedule_type, sp."monthlyPrice", l.price
FROM lista l
JOIN "Service" s ON s.id = l.service_id
JOIN "ServicePrice" sp ON sp."serviceId" = l.service_id AND sp.frequency = l.frequency
  AND sp."scheduleType" = l.schedule_type AND sp."isActive"
WHERE sp."monthlyPrice" <> l.price AND (sp."label" IS NOT NULL OR s."isOneTime")
UNION ALL
SELECT 'FALTA EN EL SISTEMA', s.name, l.frequency, l.schedule_type, NULL, l.price
FROM lista l
JOIN "Service" s ON s.id = l.service_id
WHERE NOT EXISTS (
  SELECT 1 FROM "ServicePrice" sp
  WHERE sp."serviceId" = l.service_id AND sp.frequency = l.frequency
    AND sp."scheduleType" = l.schedule_type AND sp."isActive")
UNION ALL
SELECT 'SOBRA EN EL SISTEMA', s.name, sp.frequency, sp."scheduleType", sp."monthlyPrice", NULL
FROM "ServicePrice" sp
JOIN "Service" s ON s.id = sp."serviceId"
WHERE sp."isActive" AND sp."serviceId" IN (SELECT service_id FROM lista)
  AND NOT EXISTS (
    SELECT 1 FROM lista l
    WHERE l.service_id = sp."serviceId" AND l.frequency = sp.frequency AND l.schedule_type = sp."scheduleType")
UNION ALL
SELECT 'SE DESACTIVARA', s.name, sp.frequency, sp."scheduleType", sp."monthlyPrice", NULL
FROM "ServicePrice" sp
JOIN "Service" s ON s.id = sp."serviceId"
WHERE sp."isActive" AND sp."serviceId" = 'cmru01dww00011151tn89jzhl'
UNION ALL
SELECT 'MORA CAMBIA', s.name, l.frequency, l.schedule_type, count(*), NULL
FROM lista l
JOIN "Service" s ON s.id = l.service_id AND NOT s."exemptFromLateFee"
JOIN "ServicePrice" sp ON sp."serviceId" = l.service_id AND sp.frequency = l.frequency
  AND sp."scheduleType" = l.schedule_type AND sp."isActive"
JOIN "PatientService" ps ON ps."serviceId" = l.service_id AND ps.frequency = l.frequency
  AND ps."scheduleType" = l.schedule_type
JOIN "Patient" p ON p.id = ps."patientId" AND p.status = 'ACTIVE'
WHERE sp."monthlyPrice" <> l.price AND sp."label" IS NULL AND NOT s."isOneTime"
  AND (ps."agreedPrice" < sp."monthlyPrice") <> (ps."agreedPrice" < l.price)
GROUP BY s.name, l.frequency, l.schedule_type
UNION ALL
SELECT 'NATACION GENERICA', s.name, ps.frequency, ps."scheduleType", count(*), NULL
FROM "PatientService" ps
JOIN "Service" s ON s.id = ps."serviceId"
JOIN "Patient" p ON p.id = ps."patientId" AND p.status = 'ACTIVE'
WHERE ps."serviceId" = 'cmru01dww00011151tn89jzhl'
GROUP BY s.name, ps.frequency, ps."scheduleType"
ORDER BY 1, 2, 3, 4;


-- ===== BLOQUE 1: columna de inscripcion propia (antes de desplegar) =====
BEGIN;

ALTER TABLE "Service" ADD COLUMN IF NOT EXISTS "inscriptionFee" DOUBLE PRECISION;

-- solo si esta vacia: una re-ejecucion no pisa un cambio hecho despues en Configuracion
UPDATE "Service"
SET "inscriptionFee" = 400
WHERE "id" IN ('cmrtujwe2003pdwkdgmbp4jfa', 'cmrtujwtq003zdwkd4enu6gud')  -- NATACION INDIVIDUAL, NATACION GRUPAL
  AND "inscriptionFee" IS NULL;

COMMIT;


-- ===== BLOQUE 2: precios de la lista 2026 =====
BEGIN;

CREATE TEMP TABLE lista_precios_2026 ON COMMIT DROP AS
SELECT * FROM (VALUES
  ('cmrtujnuw0000dwkdo0etuprh', 1, 'A', 4455), ('cmrtujnuw0000dwkdo0etuprh', 1, 'B', 4010),
  ('cmrtujnuw0000dwkdo0etuprh', 1, 'C', 3605), ('cmrtujnuw0000dwkdo0etuprh', 2, 'A', 6225),
  ('cmrtujnuw0000dwkdo0etuprh', 2, 'B', 5600), ('cmrtujnuw0000dwkdo0etuprh', 2, 'C', 5040),
  ('cmrtujnuw0000dwkdo0etuprh', 3, 'A', 8875), ('cmrtujnuw0000dwkdo0etuprh', 3, 'B', 7985),
  ('cmrtujnuw0000dwkdo0etuprh', 3, 'C', 7185), ('cmrtujodf000adwkdmq1s9hmf', 1, 'A', 3300),
  ('cmrtujodf000adwkdmq1s9hmf', 1, 'B', 2970), ('cmrtujodf000adwkdmq1s9hmf', 1, 'C', 2670),
  ('cmrtujodf000adwkdmq1s9hmf', 2, 'A', 5025), ('cmrtujodf000adwkdmq1s9hmf', 2, 'B', 4520),
  ('cmrtujodf000adwkdmq1s9hmf', 2, 'C', 4065), ('cmrtujodf000adwkdmq1s9hmf', 3, 'A', 6765),
  ('cmrtujodf000adwkdmq1s9hmf', 3, 'B', 6085), ('cmrtujodf000adwkdmq1s9hmf', 3, 'C', 5475),
  ('cmrtujot0000kdwkdjwso9haa', 1, 'A', 3470), ('cmrtujot0000kdwkdjwso9haa', 1, 'B', 3130),
  ('cmrtujot0000kdwkdjwso9haa', 1, 'C', 2810), ('cmrtujot0000kdwkdjwso9haa', 2, 'A', 5050),
  ('cmrtujot0000kdwkdjwso9haa', 2, 'B', 4540), ('cmrtujot0000kdwkdjwso9haa', 2, 'C', 4090),
  ('cmrtujot0000kdwkdjwso9haa', 3, 'A', 6630), ('cmrtujot0000kdwkdjwso9haa', 3, 'B', 5970),
  ('cmrtujot0000kdwkdjwso9haa', 3, 'C', 5370), ('cmrtujp8i000udwkds6ne1gud', 1, 'A', 3495),
  ('cmrtujp8i000udwkds6ne1gud', 1, 'B', 3145), ('cmrtujp8i000udwkds6ne1gud', 1, 'C', 2830),
  ('cmrtujp8i000udwkds6ne1gud', 2, 'A', 4720), ('cmrtujp8i000udwkds6ne1gud', 2, 'B', 4245),
  ('cmrtujp8i000udwkds6ne1gud', 2, 'C', 3820), ('cmrtujpo60011dwkd4c5n3ye6', 1, 'A', 3530),
  ('cmrtujpo60011dwkd4c5n3ye6', 1, 'B', 3175), ('cmrtujpo60011dwkd4c5n3ye6', 1, 'C', 2855),
  ('cmrtujq3s0015dwkdgmf8bu0g', 1, 'A', 4200), ('cmrtujq3s0015dwkdgmf8bu0g', 1, 'B', 3780),
  ('cmrtujq3s0015dwkdgmf8bu0g', 1, 'C', 3400), ('cmrtujqzd001bdwkdcq5v20t2', 1, 'A', 3550),
  ('cmrtujqzd001bdwkdcq5v20t2', 1, 'B', 3200), ('cmrtujqzd001bdwkdcq5v20t2', 1, 'C', 2880),
  ('cmrtujqzd001bdwkdcq5v20t2', 2, 'A', 5320), ('cmrtujqzd001bdwkdcq5v20t2', 2, 'B', 4785),
  ('cmrtujqzd001bdwkdcq5v20t2', 2, 'C', 4305), ('cmrtujqzd001bdwkdcq5v20t2', 3, 'A', 7200),
  ('cmrtujqzd001bdwkdcq5v20t2', 3, 'B', 6480), ('cmrtujqzd001bdwkdcq5v20t2', 3, 'C', 5830),
  ('cmrtujreu001ldwkdvjy9ceof', 1, 'A', 3550), ('cmrtujreu001ldwkdvjy9ceof', 1, 'B', 3200),
  ('cmrtujreu001ldwkdvjy9ceof', 1, 'C', 2880), ('cmrtujreu001ldwkdvjy9ceof', 2, 'A', 5320),
  ('cmrtujreu001ldwkdvjy9ceof', 2, 'B', 4785), ('cmrtujreu001ldwkdvjy9ceof', 2, 'C', 4305),
  ('cmrtujreu001ldwkdvjy9ceof', 3, 'A', 7200), ('cmrtujreu001ldwkdvjy9ceof', 3, 'B', 6480),
  ('cmrtujreu001ldwkdvjy9ceof', 3, 'C', 5830), ('cmrtujruc001vdwkdsl8wv09q', 1, 'A', 3550),
  ('cmrtujruc001vdwkdsl8wv09q', 1, 'B', 3200), ('cmrtujruc001vdwkdsl8wv09q', 1, 'C', 2880),
  ('cmrtujruc001vdwkdsl8wv09q', 2, 'A', 5320), ('cmrtujruc001vdwkdsl8wv09q', 2, 'B', 4785),
  ('cmrtujruc001vdwkdsl8wv09q', 2, 'C', 4305), ('cmrtujruc001vdwkdsl8wv09q', 3, 'A', 7200),
  ('cmrtujruc001vdwkdsl8wv09q', 3, 'B', 6480), ('cmrtujruc001vdwkdsl8wv09q', 3, 'C', 5830),
  ('cmrtujspn0027dwkd7x8bsm7a', 1, 'A', 2825), ('cmrtujspn0027dwkd7x8bsm7a', 1, 'B', 2543),
  ('cmrtujspn0027dwkd7x8bsm7a', 1, 'C', 2288), ('cmrtujspn0027dwkd7x8bsm7a', 2, 'A', 4240),
  ('cmrtujspn0027dwkd7x8bsm7a', 2, 'B', 3815), ('cmrtujspn0027dwkd7x8bsm7a', 2, 'C', 3435),
  ('cmrtujspn0027dwkd7x8bsm7a', 3, 'A', 5760), ('cmrtujspn0027dwkd7x8bsm7a', 3, 'B', 5185),
  ('cmrtujspn0027dwkd7x8bsm7a', 3, 'C', 4665), ('cmrtujtcr002hdwkd3450h4ev', 1, 'A', 3145),
  ('cmrtujtcr002hdwkd3450h4ev', 1, 'B', 2830), ('cmrtujtcr002hdwkd3450h4ev', 1, 'C', 2545),
  ('cmrtujtcr002hdwkd3450h4ev', 2, 'A', 4720), ('cmrtujtcr002hdwkd3450h4ev', 2, 'B', 4250),
  ('cmrtujtcr002hdwkd3450h4ev', 2, 'C', 3825), ('cmrtujtcr002hdwkd3450h4ev', 3, 'A', 6420),
  ('cmrtujtcr002hdwkd3450h4ev', 3, 'B', 5775), ('cmrtujtcr002hdwkd3450h4ev', 3, 'C', 5200),
  ('cmrtujv3p002vdwkdr58pj8j5', 1, 'A', 1815), ('cmrtujv3p002vdwkdr58pj8j5', 1, 'B', 1630),
  ('cmrtujv3p002vdwkdr58pj8j5', 1, 'C', 1465), ('cmrtujv3p002vdwkdr58pj8j5', 2, 'A', 3520),
  ('cmrtujv3p002vdwkdr58pj8j5', 2, 'B', 3168), ('cmrtujv3p002vdwkdr58pj8j5', 2, 'C', 2850),
  ('cmrtujv3p002vdwkdr58pj8j5', 3, 'A', 4920), ('cmrtujv3p002vdwkdr58pj8j5', 3, 'B', 4428),
  ('cmrtujv3p002vdwkdr58pj8j5', 3, 'C', 3985), ('cmrtujvj50035dwkdw84oiwk7', 1, 'A', 2825),
  ('cmrtujvj50035dwkdw84oiwk7', 1, 'B', 2543), ('cmrtujvj50035dwkdw84oiwk7', 1, 'C', 2288),
  ('cmrtujvj50035dwkdw84oiwk7', 2, 'A', 5360), ('cmrtujvj50035dwkdw84oiwk7', 2, 'B', 4825),
  ('cmrtujvj50035dwkdw84oiwk7', 2, 'C', 4345), ('cmrtujvj50035dwkdw84oiwk7', 3, 'A', 7740),
  ('cmrtujvj50035dwkdw84oiwk7', 3, 'B', 6965), ('cmrtujvj50035dwkdw84oiwk7', 3, 'C', 6270),
  ('cmrtujvym003fdwkd2dwqiwar', 1, 'A', 1815), ('cmrtujvym003fdwkd2dwqiwar', 1, 'B', 1630),
  ('cmrtujvym003fdwkd2dwqiwar', 1, 'C', 1465), ('cmrtujvym003fdwkd2dwqiwar', 2, 'A', 3520),
  ('cmrtujvym003fdwkd2dwqiwar', 2, 'B', 3165), ('cmrtujvym003fdwkd2dwqiwar', 2, 'C', 2850),
  ('cmrtujvym003fdwkd2dwqiwar', 3, 'A', 4920), ('cmrtujvym003fdwkd2dwqiwar', 3, 'B', 4425),
  ('cmrtujvym003fdwkd2dwqiwar', 3, 'C', 3983), ('cmrtujwe2003pdwkdgmbp4jfa', 1, 'A', 1165),
  ('cmrtujwe2003pdwkdgmbp4jfa', 1, 'B', 1045), ('cmrtujwe2003pdwkdgmbp4jfa', 1, 'C', 940),
  ('cmrtujwe2003pdwkdgmbp4jfa', 2, 'A', 2265), ('cmrtujwe2003pdwkdgmbp4jfa', 2, 'B', 2035),
  ('cmrtujwe2003pdwkdgmbp4jfa', 2, 'C', 1830), ('cmrtujwe2003pdwkdgmbp4jfa', 3, 'A', 3110),
  ('cmrtujwe2003pdwkdgmbp4jfa', 3, 'B', 2795), ('cmrtujwe2003pdwkdgmbp4jfa', 3, 'C', 2515),
  ('cmrtujwtq003zdwkd4enu6gud', 1, 'A', 825), ('cmrtujwtq003zdwkd4enu6gud', 1, 'B', 740),
  ('cmrtujwtq003zdwkd4enu6gud', 1, 'C', 665), ('cmrtujwtq003zdwkd4enu6gud', 2, 'A', 1210),
  ('cmrtujwtq003zdwkd4enu6gud', 2, 'B', 1295), ('cmrtujwtq003zdwkd4enu6gud', 2, 'C', 1165),
  ('cmrtujwtq003zdwkd4enu6gud', 3, 'A', 1485), ('cmrtujwtq003zdwkd4enu6gud', 3, 'B', 1337),
  ('cmrtujwtq003zdwkd4enu6gud', 3, 'C', 1203), ('cmrtujqj60019dwkd5q3iux7h', 1, 'A', 10930),
  ('cmrtujsa30025dwkd99fway7u', 1, 'A', 34800), ('cmrtujuo6002tdwkd7l91f1b1', 1, 'A', 935),
  ('cmrtujx940049dwkd4fdj30gt', 1, 'A', 1395)
) AS v(service_id, frequency, schedule_type, price);

-- los precios que ya existen se corrigen en el mismo lugar, como al editarlos en Configuracion
UPDATE "ServicePrice" sp
SET "monthlyPrice" = l.price::double precision
FROM lista_precios_2026 l
WHERE sp."serviceId" = l.service_id AND sp."frequency" = l.frequency
  AND sp."scheduleType" = l.schedule_type AND sp."isActive"
  AND sp."monthlyPrice" <> l.price
  AND sp."label" IS NULL  -- los paquetes con etiqueta y los servicios de pago unico no se tocan
  AND NOT EXISTS (SELECT 1 FROM "Service" s WHERE s.id = sp."serviceId" AND s."isOneTime");

-- combinaciones de la lista que no existen activas (los servicios de pago unico no se tocan)
INSERT INTO "ServicePrice" ("id", "serviceId", "frequency", "scheduleType", "monthlyPrice", "effectiveDate", "isActive")
SELECT 'lp26-' || l.service_id || '-' || l.frequency || l.schedule_type,
       l.service_id, l.frequency, l.schedule_type, l.price::double precision, CURRENT_TIMESTAMP, true
FROM lista_precios_2026 l
JOIN "Service" s ON s.id = l.service_id
WHERE NOT s."isOneTime"
  AND NOT EXISTS (
    SELECT 1 FROM "ServicePrice" sp
    WHERE sp."serviceId" = l.service_id AND sp.frequency = l.frequency
      AND sp."scheduleType" = l.schedule_type AND sp."isActive")
ON CONFLICT ("id") DO NOTHING;

-- la "NATACION" generica no esta en la lista 2026: sin precios activos ya no sale en el alta.
-- El servicio se conserva por los pacientes que lo tengan.
UPDATE "ServicePrice"
SET "isActive" = false
WHERE "serviceId" = 'cmru01dww00011151tn89jzhl' AND "isActive";

COMMIT;


-- ===== Verificacion (solo lectura) =====
-- Repetir la REVISION PREVIA: ya no debe regresar filas DIFERENTE, FALTA, MORA CAMBIA ni SE DESACTIVARA.
-- Si una combinacion sigue en FALTA es porque existe una fila inactiva con el mismo id "lp26-...":
-- reactivarla o borrarla en Configuracion.
--
-- SELECT s.name, s."inscriptionFee" FROM "Service" s
-- WHERE s."inscriptionFee" IS NOT NULL ORDER BY s.name;
--   Deben salir NATACION INDIVIDUAL y NATACION GRUPAL con 400.
--
-- No hay tablas nuevas, asi que RLS no cambia.
