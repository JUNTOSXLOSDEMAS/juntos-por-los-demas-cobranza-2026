# Vulnerabilidades que existieron y se corrigieron

Resultado de la auditoría del 31 de octubre de 2026. Cada hallazgo se **demostró primero** con una prueba que falló contra el código sin corregir, se corrigió y la misma prueba pasó después. Cómo se probó cada uno, y las 76 pruebas completas, están en [pruebas-de-seguridad.md](pruebas-de-seguridad.md).

## Resumen

| ID | Gravedad | Hallazgo | Estado |
|---|---|---|---|
| [V-14](#v-14) | **Media-alta** | Un id enviado como objeto aprobaba todas las transferencias o cancelaba todos los cargos | Corregida |
| [V-01](#v-01) | Media | Cobro rápido sin paciente abierto a Staff por HTTP | Corregida |
| [V-04](#v-04) | Media | Las sesiones abiertas seguían valiendo tras cambiar la contraseña o desactivar a un usuario | Corregida (requiere SQL 009, bloque 1) |
| [V-03](#v-03) | Media-baja | Gastos de caja chica expuestos a Staff, que podía borrarlos sin rastro | Corregida |
| [V-07](#v-07) | Media-baja | Las reglas operativas aceptaban cualquier valor (mora de 5000 %) | Corregida (PR #31) |
| [V-10](#v-10) | Baja | Cobros simultáneos fallaban por un folio repetido | Corregida |
| [V-13](#v-13) | Baja | `anon` y `authenticated` conservaban todos los permisos sobre las tablas | Corrección entregada: **falta correr el SQL 009, bloque 2** |
| [V-05](#v-05) | Baja | El tiempo de respuesta delataba una cuenta bloqueada | Corregida |
| [V-06](#v-06) | Baja | Mensajes internos de Prisma llegaban al navegador | Corregida |
| [V-08](#v-08) | Baja | Textos sin tope de largo ni de tipo; contraseñas sin tope | Corregida |
| [V-09](#v-09) | Baja | Un descuento extra se aplicaba sin motivo | Corregida (PR #31) |
| [V-11](#v-11) | Baja | Los registros del servidor podían guardar datos de pacientes | Corregida |
| [V-02](#v-02) | Baja (latente) | Acciones de padrinos sin validación | Corregida (código eliminado) |
| [V-12](#v-12) | Informativa | La cabecera `X-Powered-By` anunciaba la tecnología | Corregida |

**Resultado de las pruebas HTTP:** antes, 57 de 78 pasaban (21 fallas = estos hallazgos); después, **78 de 78**. Las pruebas de cobros simultáneos se repitieron 5 veces seguidas sin una sola falla.

> **Acciones tuyas antes de fusionar a `master`** (fusionar publica a producción en Vercel):
> 1. **SQL 009, bloque 1** en Supabase → SQL Editor, **antes** de desplegar. El inicio de sesión lee la columna `sessionVersion` en cada petición: sin ella, **nadie podría entrar** (igual que pasó con el SQL 008).
> 2. SQL 009, bloque 2 y su consulta de verificación, cuando quieras (no depende del código).
> 3. Opcional: apagar la *Data API* de Supabase (Settings → API), que la app no usa.

---

## V-14
**Un id enviado como objeto actuaba como filtro de Prisma.** Gravedad **media-alta**. *Hallazgo nuevo, no estaba en el plan inicial: apareció al revisar `updateMany` con ids del navegador.*

- **Dónde:** `approveTransfer` y `rejectTransfer` (`payment.actions.ts`), `cancelCharge` y `suspendPatients` (`patient.actions.ts`), `getPatientRecentPayments`, `getSessionHistory`, `getAuditReportData` (periodo) y las acciones de sesiones, servicios y usuarios.
- **Qué pasaba:** las acciones recibían `paymentId` o `chargeId` y los metían tal cual en `where: { id }`. Si el navegador mandaba `{ "not": "x" }` en lugar de un texto, Prisma lo tomaba como un filtro («todos los ids distintos de x»).
- **Impacto:** con **una sola petición**, un usuario Staff con sesión podía **aprobar todas las transferencias pendientes sin conciliarlas** contra el banco, o **cancelar todos los cargos extra pendientes**. También podía leer los pagos de otros pacientes (esto último ya lo podía ver en pantalla).
- **Prueba que lo demostró:** NEG-24 («se cancelaron 2 de 2 cargos ajenos con un solo id-objeto»), NEG-25 («se aprobaron 2 de 2 transferencias ajenas sin conciliar»), NEG-26 (lectura de pagos de otros pacientes) y VAL-14 (el reporte de auditoría aceptaba `{ gt: 0 }` como mes o año y listaba cargos de todos los periodos; lo encontró la revisión del subagente).
- **Corrección:** `isId`/`areIds` ([ids.ts](../../src/lib/utils/ids.ts)) exigen un texto no vacío de hasta 100 caracteres antes de usar cualquier id en una consulta; `suspendPatients` exige una lista de ids. Ahora responde «La transferencia no es válida», «El cargo no es válido», etc.
- **Commits:** `386759a` (cobros), `63b5b1e` (pacientes), `5f05c66` (servicios), `2360dad` (usuarios), `e6830af` (sesiones), `6b77478` (ayuda `isId`).
- **Regresión:** NEG-24/25/26 en el arnés y [ids.test.ts](../../src/lib/utils/ids.test.ts).

## V-01
**Cobro rápido sin paciente abierto por HTTP.** Gravedad **media**.

- **Dónde:** `registerPayment`, rama `isQuickPayment` (`payment.actions.ts`).
- **Qué pasaba:** ninguna pantalla lo usa desde que se quitó la «caja rápida», pero la rama seguía ahí. Un Staff con sesión podía registrar un ingreso **sin paciente**, de cualquier monto, con textos de cualquier largo y un folio `N#####` aleatorio que podía chocar con otro.
- **Impacto:** ingresos inventados en los reportes de ingresos y valoraciones, sin cargo ni paciente que los respalde.
- **Prueba que lo demostró:** NEG-12 («se creó un pago rápido de $999,999 con notas de 5000 caracteres»).
- **Corrección:** se eliminó la rama y los campos `isQuickPayment`, `quickPaymentName` y `quickPaymentNotes` de la acción. Los reportes y el ticket siguen leyendo los pagos rápidos **históricos**.
- **Commit:** `386759a`. **Regresión:** NEG-12.

## V-04
**Las sesiones no se cerraban al cambiar la contraseña o desactivar a un usuario.** Gravedad **media**.

- **Dónde:** [auth.ts](../../src/auth.ts) y [user.actions.ts](../../src/lib/actions/user.actions.ts).
- **Qué pasaba:** la sesión es un JWT de 12 horas. Un administrador que cambiaba la contraseña de alguien cuya cuenta había sido comprometida **no cerraba** esa sesión. Peor: desactivar y luego reactivar a un usuario **revivía** los tokens viejos.
- **Impacto:** quien robó una sesión conservaba el acceso hasta 12 horas aunque se restableciera la contraseña.
- **Prueba que lo demostró:** AUT-10 («cookie vieja sigue activa = true») y AUT-11 («tras reactivar la cookie vieja REVIVE»).
- **Corrección:** columna `User.sessionVersion`. El token la lleva (`sv`); en cada petición se compara con la base y, si no coincide, la sesión se cierra. Cambiar la contraseña o desactivar la cuenta la incrementa. Un token emitido antes de la corrección cuenta como versión 0, igual que la columna recién creada: **nadie pierde su sesión al desplegar**.
- **Commits:** `c18bbdc` (esquema y SQL 009), `2360dad` (código). **Regresión:** AUT-10 y AUT-11.
- **Efecto a tener en cuenta:** un administrador que cambia **su propia** contraseña cierra su sesión y tiene que entrar de nuevo.
- **Acción manual:** SQL 009, bloque 1, **antes de desplegar**.

## V-03
**Gastos de caja chica expuestos.** Gravedad **media-baja**.

- **Dónde:** `registerExpense` y `cancelExpense` (`payment.actions.ts`).
- **Qué pasaba:** sin pantalla desde que se quitó la «caja rápida», pero Next las dejaba como endpoints (estaban en el manifiesto de acciones). Staff podía registrar gastos con cualquier texto o borrarlos **sin dejar rastro**.
- **Prueba que lo demostró:** NEG-15 («expuestas por HTTP: registerExpense, cancelExpense»).
- **Corrección:** se eliminaron. La tabla `Expense` se conserva con sus datos.
- **Commit:** `386759a`. **Regresión:** NEG-15 y la meta-prueba de la matriz de permisos.

## V-07
**Las reglas operativas aceptaban cualquier valor.** Gravedad **media-baja**. *Corregida por otra sesión de trabajo en el PR #31; se verificó con el arnés.*

- **Dónde:** `updateSystemSettings` (`settings.actions.ts`).
- **Qué pasaba:** solo un administrador puede llamarla, pero el objeto llegaba completo a Prisma, sin rangos: una mora de **-5** o de **50 (5000 %)**, un descuento trimestral de 3, días de gracia negativos. La prueba dejó `lateFeePercentage = 50` en la base.
- **Impacto:** un error de captura (o una cuenta de administrador comprometida) cobraría de más o de menos a todos los pacientes.
- **Prueba que lo demostró:** VAL-05 («aceptados: mora -5, mora 50, descuento 3, días -1, semanas 0, días 400»).
- **Corrección:** lista blanca de campos y rangos ([settings-validation.ts](../../src/lib/settings-validation.ts)), en el PR #31 (`9cf4c2e`). **Regresión:** VAL-05, VAL-06 y su prueba unitaria.

## V-10
**Cobros simultáneos fallaban por un folio repetido.** Gravedad **baja** (disponibilidad y exactitud).

- **Dónde:** `registerPayment`, número de recibo `REC-####`.
- **Qué pasaba:** el folio se calcula leyendo el último cobro. Dos cobros a la vez calculaban el mismo folio; el segundo chocaba con la llave única y a quien cobraba le salía «Ocurrió un error al registrar el pago» **aunque el cliente ya había pagado**. Con 8 cobros simultáneos, solo 3 se registraban.
- **Prueba que lo demostró:** NEG-11 («registrados = 3/8; el cajero vería error en 5»).
- **Corrección:** `withReceiptNumber` reintenta con el siguiente folio (hasta 10 veces, con una pausa corta al azar) **solo** cuando el error es el folio repetido; la transacción del intento fallido se revierte completa, así que no queda un cobro a medias. Además, el folio ahora sale del **número más alto** y no del último cobro por fecha: la revisión del subagente señaló que un cobro confirmado fuera de orden dejaría a todos los siguientes calculando un folio que ya existe, y el reintento no lo habría resuelto (NEG-27: con `REC-0900` en la base, el siguiente cobro recibía `REC-0061`).
- **Commits:** `386759a` y el de la revisión (folio por número más alto). **Regresión:** NEG-11 (8 de 8, cinco corridas seguidas), NEG-27 y NEG-10 (5 cobros del mismo cargo siguen dando un solo pago).

## V-13
**Permisos de `anon` y `authenticated` sobre las tablas.** Gravedad **baja** (defensa en profundidad).

- **Dónde:** base de producción en Supabase (consulta de solo lectura, [sección 5](pruebas-de-seguridad.md#5-base-de-datos-de-producción-solo-lectura)).
- **Qué pasaba:** Row Level Security está activo en las 14 tablas y bloquea lectura y escritura de filas, pero `anon` y `authenticated` tenían **todos los privilegios** (incluido `TRUNCATE`, que RLS no cubre) y los privilegios por defecto los daban a toda tabla nueva. Un solo `DISABLE ROW LEVEL SECURITY`, o una tabla creada sin RLS, dejaría los datos abiertos a la API pública de Supabase.
- **Corrección:** [SQL 009, bloque 2](../../prisma/sql/009-sesiones-y-privilegios.sql): revoca los permisos y los privilegios por defecto. Idempotente y con la consulta de verificación al final. Se probó en una base local (196 permisos → 0; `postgres` conserva los suyos; segunda corrida sin error; sin roles residuales).
- **Commit:** `c18bbdc`.
- **Acción manual pendiente:** correrlo en Supabase. La app entra como `postgres`, que no se toca.

## V-05
**El tiempo de respuesta delataba una cuenta bloqueada.** Gravedad **baja**.

- **Dónde:** `authorize` en [auth.ts](../../src/auth.ts).
- **Qué pasaba:** una cuenta bloqueada, o con los intentos agotados, respondía **sin** comparar la contraseña. Un atacante veía que tardaba ~31 ms contra ~92 ms de una cuenta normal y sabía que **la cuenta existe y está bloqueada** (probablemente porque alguien la está atacando).
- **Prueba que lo demostró:** AUT-08 (medianas: inexistente 92 ms, existente 94 ms, bloqueada **31 ms**).
- **Corrección:** esas dos salidas hacen un `bcrypt.compare` de relleno. Medianas después: 91, 85 y **87 ms**.
- **Commit:** `2360dad`. **Regresión:** AUT-08.

## V-06
**Mensajes internos de Prisma llegaban al navegador.** Gravedad **baja**.

- **Dónde:** `service.actions.ts` y `settings.actions.ts` (devolvían `errorMessage(error)`).
- **Qué pasaba:** ante un error se mandaba el mensaje de Prisma, que incluye la consulta, el modelo y los argumentos (por ejemplo `Invalid prisma.service.create() invocation: Unique constraint failed…`).
- **Prueba que lo demostró:** VAL-07.
- **Corrección:** `safeErrorMessage` traduce los códigos conocidos (nombre repetido, registro ya inexistente, registros relacionados) y lo demás da un mensaje genérico en español; el detalle técnico queda solo en el registro del servidor. Se eliminó `errorMessage`.
- **Commits:** `5f05c66`, `8173c5b`, `6b77478`. **Regresión:** VAL-07.

## V-08
**Textos sin tope de largo ni de tipo; contraseñas sin tope.** Gravedad **baja**.

- **Dónde:** pacientes, cobros, servicios, usuarios y transferencias.
- **Qué pasaba:** se guardaba un nombre de paciente, un concepto de cargo o de ticket de **10 000 caracteres**; `createService('')` creaba un servicio sin nombre; un valor que no era texto hacía tronar `name.trim()` con un error interno; `approveTransfer` aceptaba un tipo inventado y respondía «ya procesada»; una contraseña de 5000 caracteres se aceptaba aunque bcrypt solo lee los primeros 72 bytes (dos contraseñas distintas con el mismo comienzo habrían entrado igual).
- **Pruebas que lo demostraron:** VAL-01, VAL-02, VAL-03, VAL-04, VAL-08 y VAL-09.
- **Corrección:** `cleanText` (tipo, tope de largo, obligatoriedad y caracteres de control) en nombre, folio, concepto, servicio, tipo de horario, etiqueta y usuario; `validatePassword` (10 caracteres a 72 bytes); el estatus del paciente y el tipo de transferencia se validan.
- **Commits:** `386759a`, `63b5b1e`, `5f05c66`, `2360dad`, `6b77478`. **Regresión:** VAL-01…04, 08, 09 y [text.test.ts](../../src/lib/utils/text.test.ts) y [password.test.ts](../../src/lib/auth/password.test.ts).

## V-09
**Un descuento extra se aplicaba sin motivo.** Gravedad **baja**. *Corregida por otra sesión de trabajo en el PR #31; se verificó con el arnés.*

- **Dónde:** `registerPayment` y `PaymentModal.tsx`.
- **Qué pasaba:** Staff podía aplicar un «Descuento Extra» de cualquier monto sin dejar quién lo autorizó. La guía de uso dice que lo autoriza la dirección, pero el sistema no lo exigía ni lo registraba.
- **Prueba que lo demostró:** NEG-08 («se cobró con descuento de $100 sin motivo»).
- **Corrección:** el servidor exige un motivo de 3 a 200 caracteres y pone un tope al descuento de recepción (`payment-totals.ts`, PR #31, `0dcc3cd`). **Regresión:** NEG-08, NEG-09 (el descuento con motivo sigue funcionando) y NEG-04…07.

## V-11
**Los registros del servidor podían guardar datos de pacientes.** Gravedad **baja**.

- **Dónde:** `console.error(…, error)` en cobros, pacientes y sesiones.
- **Qué pasaba:** el error completo de Prisma incluye los datos de la consulta (nombres, montos). Esos registros quedan en Vercel.
- **Corrección:** `logActionError` registra **solo el nombre y el código** del error. También en el refresco de sesión (`auth.ts`) y en el cron de mensualidades, donde la revisión del subagente encontró `console.error` con el error completo.
- **Commits:** `386759a`, `63b5b1e`, `e6830af`, `5f05c66`, `8173c5b`, `6b77478`. *No hay prueba HTTP: se verifica por revisión de código.*

## V-02
**Acciones de padrinos sin validación.** Gravedad **baja (latente)**.

- **Dónde:** `sponsor.actions.ts` y `sponsor-helpers.actions.ts` (eliminados).
- **Qué había:** `upsertSponsor` pasaba el objeto recibido tal cual a Prisma (asignación masiva: se podían mandar escrituras anidadas) y `deleteSponsor` borraba los donativos del padrino, ambas con rol Staff.
- **Por qué era latente:** ninguna pantalla las importa, y Next las deja fuera del manifiesto de acciones por no usarse (la prueba NEG-16 pasaba **antes** de la corrección). Un cambio futuro que las importara las habría expuesto sin validación.
- **Corrección:** se eliminaron. La validación de donativos (`lib/billing/sponsor-payments.ts`, con sus pruebas) se conserva como base para cuando regresen los padrinos.
- **Consecuencia que conviene saber:** los donativos de padrinos que ya estén `PENDING` se pueden aprobar o rechazar en Conciliación, pero uno `COMPLETED` ya no se puede anular desde ninguna parte hasta que regrese esa sección.
- **Commit:** `cf8f1bc`. **Regresión:** NEG-16 y la meta-prueba de la matriz de permisos.

## V-12
**`X-Powered-By: Next.js`.** Gravedad **informativa**.

- **Qué pasaba:** cada respuesta anunciaba la tecnología, lo que facilita buscar vulnerabilidades conocidas.
- **Corrección:** `poweredByHeader: false` en [next.config.ts](../../next.config.ts).
- **Commit:** `9d7110f`. **Regresión:** CAB-02.

---

## Lo que no se corrigió y por qué

Riesgos aceptados con su recomendación (CSP con `'unsafe-inline'`, ausencia de límite por IP, JWT no revocable al cerrar sesión, HSTS sin `preload`, *Data API* de Supabase, dependencias de desarrollo): ver la [sección 8 de las pruebas](pruebas-de-seguridad.md#8-riesgos-aceptados-y-recomendaciones).

## Protección para que no vuelva a pasar

- **Matriz de permisos en CI** ([authorization.test.ts](../../src/lib/actions/authorization.test.ts)): falla si una server action nueva no declara qué roles pueden usarla, o si una acción deja de negarse sin sesión.
- **`isId` y `cleanText`**: usarlos en toda acción nueva que reciba un id o un texto.
- **Arnés HTTP** ([scripts/seguridad/](../../scripts/seguridad/)): repetible con una base local desechable, antes de cada despliegue grande.
