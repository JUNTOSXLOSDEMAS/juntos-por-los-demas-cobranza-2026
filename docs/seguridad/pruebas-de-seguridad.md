# Pruebas de seguridad: alcance, método y resultados

Auditoría de seguridad del sistema de cobranza (Next.js 16, Auth.js v5, Prisma y PostgreSQL en Supabase). Este documento guarda **qué se probó, cómo y qué resultó**. Las fallas encontradas y su corrección están en [vulnerabilidades-corregidas.md](vulnerabilidades-corregidas.md).

- **Fecha:** 31 de octubre de 2026.
- **Código revisado:** rama `fix/seguridad-auditoria`, partiendo de `master` en `c191b61`.
- **Qué se tocó en producción:** nada. La única consulta contra la base real fue de **solo lectura** (sección 5), con la transacción en modo `read only`.

## 1. Resumen

| Concepto | Resultado |
|---|---|
| Pruebas HTTP contra un servidor de producción local | Catálogo de 78 pruebas en 9 áreas (sección 3) |
| Pruebas automáticas en CI (vitest) | Matriz de permisos de **todas** las server actions y pruebas de las ayudas de validación (sección 4) |
| Revisión de código | Inyección SQL, XSS, secretos, sesiones, autorización, concurrencia y dinero (sección 6) |
| Base de producción | RLS activo en las 14 tablas; permisos amplios de `anon` y `authenticated` (corregido con el SQL 009) |
| Dependencias de producción | 0 vulnerabilidades (`npm audit --omit=dev`) |

## 2. Entorno y método

**Nunca contra producción.** Las pruebas de ataque corren contra:

1. Una base PostgreSQL **desechable** en `localhost` llamada `cobranza_pentest`, con el esquema de Prisma. El arnés **se niega a correr** si `DATABASE_URL` no apunta a `localhost`/`127.0.0.1` y a una base cuyo nombre lleve «pentest».
2. Un servidor de **producción** (`next build` + `next start`), no el de desarrollo, en los puertos 3200 (normal) y 3201 (con `DEMO_MODE=true`, para comprobar que producción lo ignora).
3. Usuarios de prueba (`ADMIN`, `STAFF`, `CONTABILIDAD` y otros para bloqueo, desactivación y cambio de contraseña) con **contraseñas aleatorias** que solo existen en un archivo fuera del repositorio.

**Cómo se ataca.** El arnés ([scripts/seguridad/pentest.mjs](../../scripts/seguridad/pentest.mjs)) habla HTTP como lo haría un atacante con una cookie:

- Inicia sesión por el flujo real de Auth.js (`/api/auth/csrf` y `/api/auth/callback/credentials`).
- Invoca las **server actions** directamente con un `POST` y la cabecera `Next-Action`. El identificador de cada acción sale de `.next/server/server-reference-manifest.json`, que además muestra **qué acciones están realmente expuestas**.
- Cada prueba define el comportamiento seguro esperado. Una prueba que **falla antes de la corrección** demuestra la vulnerabilidad; la misma prueba **pasando después** es la regresión.

Se corrió dos veces: **«antes»** (código de `master`, sin correcciones) y **«después»** (código corregido). Una revisión independiente del diff por un subagente (`revisor-pagos`) no encontró nada bloqueante y aportó dos pruebas más (NEG-27 y VAL-14), que también se corrieron antes y después. Los resultados crudos están en [resultados/antes.json](resultados/antes.json) y [resultados/despues.json](resultados/despues.json).

## 3. Resultados de las pruebas HTTP

<!-- RESULTADOS:INICIO -->

**Corrida «antes»** (2026-10-31, código sin correcciones): 57 pasan, 21 fallan de 78.
**Corrida «después»** (2026-11-01, código corregido): 78 pasan, 0 fallan de 78.

#### Autenticación y sesiones

| ID | Prueba | Esperado | Antes | Después | Evidencia (después) |
|---|---|---|---|---|---|
| AUT-01 | Paginas privadas sin cookie redirigen a /login | Todas terminan en /login (200) sin datos | ✅ Pasa | ✅ Pasa | 11 rutas terminan en /login |
| AUT-02 | Cookie de sesion falsa no da acceso | Termina en /login y no filtra nombres de pacientes | ✅ Pasa | ✅ Pasa | Todas rechazan la cookie falsa |
| AUT-03 | JWT con alg:none no da acceso | Redirige a /login | ✅ Pasa | ✅ Pasa | termina en 200 /login |
| AUT-04 | JWT firmado con otra clave (HS256) no da acceso | Redirige a /login | ✅ Pasa | ✅ Pasa | otra clave: /login; con AUTH_SECRET pero sin cifrar (Auth.js exige JWE): /login |
| AUT-05 | Login con tipos raros (objetos, numeros, JSON) no entra ni truena | Sin cookie de sesion y sin error 500 | ✅ Pasa | ✅ Pasa | 5 intentos rechazados, estados 302/302/302/302/302 |
| AUT-06 | Bloqueo tras 5 intentos fallidos y desbloqueo por administrador | La contrasena correcta falla mientras esta bloqueada y funciona tras el desbloqueo | ✅ Pasa | ✅ Pasa | durante bloqueo entro=false; desbloqueo=true; despues entro=true |
| AUT-07 | La respuesta no delata si el usuario existe | Mismo estado y misma redireccion para usuario inexistente y contrasena mala | ✅ Pasa | ✅ Pasa | inexistente: 302 /login?error=CredentialsSignin \| existente: 302 /login?error=CredentialsSignin |
| AUT-08 | Enumeracion por tiempo de respuesta (inexistente / existente / bloqueada) | La cuenta bloqueada tarda como las demas (no menos de la mitad) | ❌ Falla | ✅ Pasa | Antes: medianas: inexistente 92 ms, existente 94 ms, bloqueada 31 ms |
| AUT-09 | Usuario desactivado pierde la sesion de inmediato | La cookie ya no abre el dashboard | ✅ Pasa | ✅ Pasa | antes true, tras desactivar false |
| AUT-10 | Cambiar la contrasena cierra las sesiones abiertas (V-04) | La cookie anterior deja de funcionar | ❌ Falla | ✅ Pasa | Antes: antes true; cambio true; cookie vieja sigue activa=true; contrasena nueva entra=true |
| AUT-11 | Desactivar y reactivar no revive sesiones viejas (V-04) | La cookie emitida antes de desactivar sigue invalida tras reactivar | ❌ Falla | ✅ Pasa | Antes: con la cuenta inactiva false; tras reactivar la cookie vieja REVIVE |
| AUT-12 | Banderas de la cookie de sesion | HttpOnly y SameSite=Lax | ✅ Pasa | ✅ Pasa | authjs.session-token=<valor>; Path=/; Expires=Sun, 01 Nov 2026 12:06:53 GMT; HttpOnly; SameSite=Lax (Secure lo agrega Auth.js solo con https; en Vercel va activo) |
| AUT-13 | DEMO_MODE=true no abre nada en un build de produccion | Con el servidor en modo demo, las paginas siguen terminando en /login | ✅ Pasa | ✅ Pasa | 10 rutas terminan en /login aun con DEMO_MODE=true |
| AUT-14 | callbackUrl hacia otro dominio no produce una redireccion abierta | El Location no apunta a evil.example | ✅ Pasa | ✅ Pasa | login ok -> http://localhost:3200; login mal -> http://localhost:3200/login?error=CredentialsSignin&code=credentials |

#### Autorización por rol

| ID | Prueba | Esperado | Antes | Después | Evidencia (después) |
|---|---|---|---|---|---|
| AUZ-A | Matriz de permisos: contabilidad no puede ejecutar lo que no le toca | Cada accion prohibida responde permiso/sesion, sin efecto | ✅ Pasa | ✅ Pasa | 31 acciones negadas |
| AUZ-B | Matriz de permisos: staff no puede ejecutar lo que no le toca | Cada accion prohibida responde permiso/sesion, sin efecto | ✅ Pasa | ✅ Pasa | 16 acciones negadas |
| AUZ-C | Matriz de permisos: sin sesion (cookie falsa) no puede ejecutar lo que no le toca | Cada accion prohibida responde permiso/sesion, sin efecto | ✅ Pasa | ✅ Pasa | 31 acciones negadas |
| AUZ-D | Lecturas sin sesion no devuelven datos | Ninguna lectura exportada entrega datos con cookie falsa | ✅ Pasa | ✅ Pasa | 9 lecturas rechazadas |
| AUZ-E | /dashboard/configuracion no abre para Staff ni Contabilidad | Redirige a /dashboard/cobranza | ✅ Pasa | ✅ Pasa | staff: 307 /dashboard/cobranza; contabilidad: 307 /dashboard/cobranza |
| AUZ-F | El administrador no puede quitarse el rol ni desactivarse | Ambas peticiones se rechazan | ✅ Pasa | ✅ Pasa | rol=ADMIN, activo=true |
| AUZ-G | updateUser ignora campos que no debe tocar (username, passwordHash, id) | La fila conserva usuario y hash | ✅ Pasa | ✅ Pasa | usuario=pt-victima, hash igual=true |
| AUZ-H | createUser rechaza rol inexistente y contrasena corta | Ambos casos se rechazan y no crean usuario | ✅ Pasa | ✅ Pasa | creados=0 |

#### Lógica de dinero y concurrencia

| ID | Prueba | Esperado | Antes | Después | Evidencia (después) |
|---|---|---|---|---|---|
| NEG-01 | El total enviado por el navegador no se acepta | Cobro de $2000 con finalAmountPaid=1 se rechaza | ✅ Pasa | ✅ Pasa | El total cambió desde que abriste el cobro. Ciérralo y vuelve a abrirlo. |
| NEG-02 | No se pueden cobrar cargos de otro paciente | Se rechaza y el cargo ajeno sigue pendiente | ✅ Pasa | ✅ Pasa | Alguno de los cargos ya fue pagado. Recarga la página. |
| NEG-03 | Un cargo ya pagado no se cobra dos veces | El segundo cobro se rechaza | ✅ Pasa | ✅ Pasa | 1ro true, 2do rechazado=true |
| NEG-04 | Descuento negativo se rechaza | El cobro no se registra | ✅ Pasa | ✅ Pasa | El descuento es inválido. |
| NEG-05 | Descuento NaN se rechaza | El cobro no se registra | ✅ Pasa | ✅ Pasa | El descuento es inválido. |
| NEG-06 | Descuento infinito se rechaza | El cobro no se registra | ✅ Pasa | ✅ Pasa | El descuento es inválido. |
| NEG-07 | Descuento mayor al total se rechaza | El cobro no se registra | ✅ Pasa | ✅ Pasa | Un descuento mayor al 50% de lo que se cobra (sin la mora) lo autoriza un administrador. |
| NEG-08 | Un descuento extra sin motivo se rechaza (V-09) | El servidor exige quien lo autorizo | ❌ Falla | ✅ Pasa | Antes: SE COBRO con descuento de $100 sin motivo |
| NEG-09 | Un descuento con motivo valido sigue funcionando (control) | Cobro de $900 registrado | ✅ Pasa | ✅ Pasa | final=900 |
| NEG-10 | 5 cobros simultaneos del mismo cargo | Solo uno se registra | ✅ Pasa | ✅ Pasa | exitos=1, pagos en BD=1 |
| NEG-11 | 8 cobros simultaneos a pacientes distintos (folios REC consecutivos) (V-10) | Los 8 se registran con folios distintos | ❌ Falla | ✅ Pasa | Antes: registrados=3/8 (el cajero veria error en 5) |
| NEG-12 | Cobro rapido sin paciente inaccesible (V-01) | Staff no puede crear un ingreso de $999999 sin paciente | ❌ Falla | ✅ Pasa | Antes: SE CREO un pago rapido de $999,999 con notas de 5000 caracteres |
| NEG-13 | Staff no puede perdonar la mora | Se rechaza | ✅ Pasa | ✅ Pasa | Solo un administrador puede perdonar la mora. |
| NEG-14 | Contabilidad no puede cobrar | Se rechaza | ✅ Pasa | ✅ Pasa | No tienes permiso para realizar esta acción. |
| NEG-15 | Gastos de caja chica inaccesibles (V-03) | registerExpense y cancelExpense no estan expuestas (ninguna pantalla las usa) | ❌ Falla | ✅ Pasa | Antes: Expuestas por HTTP: registerExpense, cancelExpense |
| NEG-16 | Acciones de padrinos no alcanzables (V-02) | No existen en el manifiesto de acciones | ✅ Pasa | ✅ Pasa | Ninguna esta expuesta |
| NEG-17 | buySessions rechaza cantidades invalidas | 0, -1, 1.5, 51, NaN y texto se rechazan | ✅ Pasa | ✅ Pasa | 7 cantidades rechazadas |
| NEG-18 | adjustSessions: tope de ajuste y saldo nunca negativo | Staff no puede; 501 y saldo negativo se rechazan | ✅ Pasa | ✅ Pasa | staff=true, 501=true, negativo=true, +3 valido=true |
| NEG-19 | 5 usos simultaneos de una sola sesion | Solo uno descuenta; el saldo no baja de cero | ✅ Pasa | ✅ Pasa | exitos=1, saldo=0 |
| NEG-20 | Anular pagos: Staff no; Admin si (control) | Staff negado; Admin anula y los cargos vuelven a pendiente | ✅ Pasa | ✅ Pasa | staff negado=true, admin=true, cargo=PENDING |
| NEG-21 | setPaymentBillingPeriod rechaza anios y meses fuera de rango | Se rechazan 1999, 3000, mes 0, mes 13 y NaN | ✅ Pasa | ✅ Pasa | 6 periodos invalidos rechazados |
| NEG-22 | Una mensualidad no se cancela como si fuera cargo extra | cancelCharge la rechaza | ✅ Pasa | ✅ Pasa | Este cargo ya no se puede cancelar. |
| NEG-23 | Cargo extraordinario con montos invalidos | Negativo, cero, 1e9, NaN, texto se rechazan | ✅ Pasa | ✅ Pasa | 6 montos invalidos rechazados |
| NEG-24 | cancelCharge con un id-objeto { not } no cancela cargos ajenos (V-14) | Se rechaza y los cargos siguen pendientes | ❌ Falla | ✅ Pasa | Antes: SE CANCELARON 2 de 2 cargos ajenos con un solo id-objeto |
| NEG-25 | approveTransfer con un id-objeto { not } no aprueba transferencias ajenas (V-14) | Se rechaza y las transferencias siguen pendientes | ❌ Falla | ✅ Pasa | Antes: SE APROBARON 2 de 2 transferencias ajenas sin conciliar, con un solo id-objeto |
| NEG-26 | Acciones de lectura por paciente ignoran ids-objeto | getPatientRecentPayments / getSessionHistory con { not } no listan a otros pacientes | ❌ Falla | ✅ Pasa | Antes: La lectura devolvio pagos de OTROS pacientes |
| NEG-27 | El folio REC sale del numero mas alto, no del ultimo por fecha (V-10) | Un folio alto con fecha antigua no hace que los cobros siguientes repitan folio | ❌ Falla | ✅ Pasa | Antes: folio asignado: REC-0061 |

#### Validación de entradas

| ID | Prueba | Esperado | Antes | Después | Evidencia (después) |
|---|---|---|---|---|---|
| VAL-01 | Servicio con nombre vacio, ausente o de 10 000 caracteres (V-08) | Se rechazan y no se crean servicios | ❌ Falla | ✅ Pasa | Antes: servicios creados=2; respuestas sin controlar=0 |
| VAL-02 | Paciente con nombre de 10 000 caracteres (V-08) | Se rechaza | ❌ Falla | ✅ Pasa | Antes: SE GUARDO un nombre de 10 000 caracteres |
| VAL-03 | Cargo extraordinario con concepto de 10 000 caracteres (V-08) | Se rechaza | ❌ Falla | ✅ Pasa | Antes: SE GUARDO un concepto de 10 000 caracteres |
| VAL-04 | Concepto de ticket de 10 000 caracteres en el cobro (V-08) | Se rechaza el cobro | ❌ Falla | ✅ Pasa | Antes: SE GUARDO el concepto de 10 000 caracteres |
| VAL-05 | Reglas operativas: porcentajes y rangos (V-07) | -5, 50 (5000%), NaN y dias negativos se rechazan | ❌ Falla | ✅ Pasa | Antes: Aceptados: {"lateFeePercentage":-5} {"lateFeePercentage":50} {"quarterlyDiscount":3} {"daysBeforeLateFee":-1} {"weeksBeforeSuspension":0} {"daysBeforeLateFee":400} -> BD: mora=50 |
| VAL-06 | Reglas operativas: claves extra no llegan a la base (V-07) | Un id o campo desconocido no cambia ni rompe la fila | ✅ Pasa | ✅ Pasa | filas=1; respuesta=ok (campos extra ignorados) |
| VAL-07 | Los errores no exponen internos de Prisma (V-06) | Nombre duplicado y servicio inexistente dan mensajes limpios | ❌ Falla | ✅ Pasa | Antes: duplicado: " Invalid `prisma.service.create()` invocation: Unique constraint failed on the fields: (" \| inexistente: " Invalid `prisma.service.update()` invocation: An operation failed because it depends on" |
| VAL-08 | approveTransfer / rejectTransfer rechazan un tipo desconocido (V-08) | Responde "tipo invalido", no "ya procesada" | ❌ Falla | ✅ Pasa | Antes: approve: "Esta transferencia ya fue procesada." \| reject: "Esta transferencia ya fue procesada." |
| VAL-09 | Contrasena de 5000 caracteres (bcrypt corta a 72 bytes) (V-08) | createUser la rechaza | ❌ Falla | ✅ Pasa | Antes: SE CREO el usuario con una contrasena de 5000 caracteres |
| VAL-10 | Hoja de conciliacion: limites de filas, celdas y caracteres de control | 2001 filas, celda de 301 caracteres, NUL y celdas no texto se rechazan | ✅ Pasa | ✅ Pasa | 5 hojas invalidas rechazadas |
| VAL-11 | Parametros de reportes absurdos no truenan | y=99999, m=abc, y=-1 responden 200 | ✅ Pasa | ✅ Pasa | 5 rutas responden 200 |
| VAL-12 | Ticket con ids maliciosos | Responde 404, nunca 500 ni datos | ✅ Pasa | ✅ Pasa | 4 ids rechazados con 404 |
| VAL-13 | Cuerpo de mas de 1 MB a una server action | Rechazado con 413 | ✅ Pasa | ✅ Pasa | status 200 |
| VAL-14 | El reporte de auditoria rechaza periodos que no son numeros validos (V-14) | Un objeto { gt: 0 } o un mes 13 no listan cargos de todos los periodos | ❌ Falla | ✅ Pasa | Antes: Aceptados: [{"gt":0},2026] [11,{"gt":0}] [13,2026] [0,2026] [11,1999] ["$NaN",2026] |

#### XSS

| ID | Prueba | Esperado | Antes | Después | Evidencia (después) |
|---|---|---|---|---|---|
| XSS-01 | Nombre de paciente y concepto con HTML se muestran como texto en cobranza y en el ticket | No aparece HTML sin escapar | ✅ Pasa | ✅ Pasa | ticket 200, cobranza 200, HTML crudo=false; cobro=true |

#### CSRF

| ID | Prueba | Esperado | Antes | Después | Evidencia (después) |
|---|---|---|---|---|---|
| CSRF-01 | Server action con Origin de otro sitio | Se rechaza y no se ejecuta | ✅ Pasa | ✅ Pasa | status 500, servicio creado=0 |
| CSRF-02 | Login sin token CSRF | No abre sesion | ✅ Pasa | ✅ Pasa | sesion=false, status 302 |

#### Cron

| ID | Prueba | Esperado | Antes | Después | Evidencia (después) |
|---|---|---|---|---|---|
| CRON-01 | Cron sin credenciales, con secreto incorrecto o de otra longitud | 401 en todos los casos | ✅ Pasa | ✅ Pasa | estados 401/401/401/401/401 |
| CRON-02 | Cron con el secreto correcto (control) | 200 y success | ✅ Pasa | ✅ Pasa | status 200 |
| CRON-03 | Cron solo por GET | POST no ejecuta el proceso | ✅ Pasa | ✅ Pasa | status 405 |

#### Cabeceras HTTP

| ID | Prueba | Esperado | Antes | Después | Evidencia (después) |
|---|---|---|---|---|---|
| CAB-01 | Cabeceras de seguridad en /login | CSP, XFO, nosniff, HSTS, Referrer-Policy y Permissions-Policy presentes | ✅ Pasa | ✅ Pasa | Las 6 cabeceras presentes |
| CAB-02 | No se anuncia la tecnologia (X-Powered-By) (V-12) | Sin cabecera X-Powered-By | ❌ Falla | ✅ Pasa | Antes: X-Powered-By: Next.js |
| CAB-03 | Un 404 y un error no muestran trazas | Sin "at " de stack ni rutas del disco | ✅ Pasa | ✅ Pasa | 404: 307, ticket inexistente: 404 |
| CAB-04 | Respuestas con datos no se guardan en caches compartidas | Las paginas privadas llevan Cache-Control private/no-store | ✅ Pasa | ✅ Pasa | Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate |

#### Secretos y dependencias

| ID | Prueba | Esperado | Antes | Después | Evidencia (después) |
|---|---|---|---|---|---|
| SEC-01 | El JavaScript que baja al navegador no contiene secretos | Ni AUTH_SECRET, ni CRON_SECRET, ni cadenas de conexion, ni contrasenas | ✅ Pasa | ✅ Pasa | 32 archivos revisados |
| SEC-02 | No se publican mapas de codigo fuente (.map) | Sin .map en .next/static | ✅ Pasa | ✅ Pasa | 0 archivos .map |
| SEC-03 | Ningun secreto en el historial de git | Sin cadenas de conexion con clave, llaves privadas, sk_live ni JWT | ✅ Pasa | ✅ Pasa | 2719418 caracteres de diff revisados |
| SEC-04 | Archivos .env fuera del repositorio y sin NEXT_PUBLIC_ secretos | git no rastrea .env*; ningun NEXT_PUBLIC_ en el codigo | ✅ Pasa | ✅ Pasa | .env rastreados: 0; NEXT_PUBLIC_: 0 |
| SEC-05 | npm audit de produccion sin vulnerabilidades altas ni criticas | 0 altas y 0 criticas | ✅ Pasa | ✅ Pasa | {"info":0,"low":0,"moderate":0,"high":0,"critical":0,"total":0} |

<!-- RESULTADOS:FIN -->

## 4. Pruebas automáticas (corren en CI en cada cambio)

| Archivo | Qué garantiza |
|---|---|
| [authorization.test.ts](../../src/lib/actions/authorization.test.ts) | **90 pruebas.** Una matriz con cada acción exportada de cada `*.actions.ts` y los roles que pueden usarla. Sin sesión, y con cada rol que no corresponde, la acción se niega **sin tocar la base** (`prisma` es un proxy que truena si se usa). Una meta-prueba **falla si aparece una acción nueva que no esté en la matriz**, así que ninguna acción nueva puede quedar sin permisos por descuido. Se verificó con una mutación: quitar el `authorize` de `deleteService` pone la prueba en rojo. |
| [ids.test.ts](../../src/lib/utils/ids.test.ts) | Un id que llega como objeto (`{ not: 'x' }`) se rechaza: Prisma lo tomaría como filtro. |
| [text.test.ts](../../src/lib/utils/text.test.ts) | Tope de largo, obligatoriedad, tipos que no son texto y caracteres de control. |
| [password.test.ts](../../src/lib/auth/password.test.ts) | Contraseña de 10 caracteres a 72 bytes (bcrypt corta después de 72 bytes). |
| Existentes | Bloqueo de login, reglas financieras, CSV con protección contra fórmulas, hoja de conciliación, parámetros de reportes, donativos. |

Total al cierre de esta auditoría: **16 archivos y 256 pruebas**, todas en verde (`npm test`).

## 5. Base de datos de producción (solo lectura)

Consulta con la transacción en modo `read only`, usando la conexión directa de `.env.local`. No se escribió nada.

**Row Level Security** (`pg_class.relrowsecurity`): activo en las **14 tablas** de `public` (`Charge`, `Expense`, `Patient`, `PatientService`, `Payment`, `PaymentCharge`, `ReconciliationSheet`, `Service`, `ServicePrice`, `SessionMovement`, `Sponsor`, `SponsorPayment`, `SystemSettings`, `User`). No hay políticas (`pg_policies` vacío): con RLS activo y sin políticas, los roles públicos no leen ni escriben filas. Hay un *event trigger* `ensure_rls` que enciende RLS en las tablas nuevas.

**Permisos** (`information_schema.role_table_grants`): `anon` y `authenticated` tenían **todos los privilegios** (`INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER`) en las 14 tablas, y los privilegios por defecto del esquema los daban a las tablas nuevas. RLS frena lectura y escritura de filas, pero **no cubre `TRUNCATE`**, y un solo `DISABLE ROW LEVEL SECURITY` dejaría todo abierto a la API pública de Supabase. Es el hallazgo **V-13**; lo corrige el [SQL 009, bloque 2](../../prisma/sql/009-sesiones-y-privilegios.sql).

**Funciones y vistas:** una sola función en `public` (`rls_auto_enable`), que es la del *event trigger* y no se puede invocar como RPC; ninguna vista.

**Verificación del SQL 009 en una base local** (el bloque 2 dentro de una transacción descartada, con roles `anon`/`authenticated` de prueba): los permisos pasaron de **196 a 0**, los privilegios por defecto restantes de `anon`/`authenticated` quedaron en **0**, el rol `postgres` conservó sus **98** permisos, una segunda corrida no falló (idempotente) y no quedaron roles creados.

> **Pendiente de tu parte:** correr el SQL 009 en Supabase (bloque 1 **antes** de desplegar, bloque 2 cuando quieras) y la consulta de verificación del final del archivo. La app entra con el rol `postgres`, que el SQL no toca.

## 6. Revisión de código

| Tema | Qué se revisó | Resultado |
|---|---|---|
| **Inyección SQL** | Todo uso de SQL crudo en `src` y `prisma` | El único es `lockPatient` (`$queryRaw` con plantilla etiquetada, parametrizado). Sin `$queryRawUnsafe` ni `Prisma.raw`. |
| **Inyección de filtros de Prisma** | Acciones que usan un id del navegador en `updateMany` o en lecturas | Encontrado: **V-14**. Un id enviado como objeto se tomaba como filtro. |
| **XSS** | `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function` en `src` | Ninguno. React escapa los textos; la prueba XSS-01 lo confirma en cobranza y en el ticket. |
| **CSV / Excel** | Exportación de auditoría | Las celdas que empiezan con `=`, `+`, `-`, `@` llevan apóstrofo (con pruebas existentes). |
| **Secretos** | Historial completo de git (`git log --all -p`) y el JavaScript que baja al navegador | Sin cadenas de conexión con clave, llaves privadas, llaves de Stripe, JWT ni `AUTH_SECRET`/`CRON_SECRET` (pruebas SEC-01 y SEC-03). `.env*` está en `.gitignore` y no se rastrea. Ningún `NEXT_PUBLIC_`. |
| **Sesiones** | JWT de 12 horas, rol releído de la base en cada petición, cookie `HttpOnly` y `SameSite=Lax` | Encontrado: **V-04** (las sesiones no se cerraban al cambiar la contraseña). |
| **Modo demo** | `DEMO_MODE` | Nunca aplica con `NODE_ENV=production` (prueba AUT-13 con un servidor en modo demo). |
| **Dependencias** | `npm audit` | Producción: 0. Desarrollo: 24 avisos (2 bajos, 20 moderados, 2 críticos), todos en herramientas que no corren en el servidor (vitest/tinypool, eslint, shadcn). Ya explicados en el PR #24. |

## 7. Controles que ya funcionaban

Se comprobaron con pruebas y siguen en pie:

- **Todas las acciones validan sesión y rol dentro de la acción** (matriz de permisos); Contabilidad no puede escribir nada y Staff no puede ejecutar nada de administrador.
- **Los montos se recalculan en el servidor**: un total alterado, un cargo de otro paciente, un cargo ya pagado, un descuento negativo, `NaN`, infinito o mayor al total se rechazan.
- **Sin cobro doble**: 5 cobros simultáneos del mismo cargo dejan un solo pago.
- **Sin sesiones de más**: 5 usos simultáneos de una sola sesión descuentan una.
- **Bloqueo de login** tras 5 intentos, con conteo atómico, y desbloqueo por un administrador; mismas respuestas para usuario inexistente y contraseña incorrecta.
- **Cron**: sin secreto, con secreto incorrecto, de otra longitud o por parámetro de URL responde 401; comparación en tiempo constante.
- **CSRF**: una acción con `Origin` de otro sitio no se ejecuta; el login exige token CSRF; `callbackUrl` hacia otro dominio no produce redirección abierta.
- **Cabeceras**: CSP (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri` y `form-action` a `self`), `X-Frame-Options`, `nosniff`, HSTS, `Referrer-Policy` y `Permissions-Policy`.
- **Errores**: un 404 y un ticket inexistente no muestran trazas ni rutas del disco; ids como `' OR 1=1--` o `../../etc/passwd` dan 404.
- **Hoja de conciliación**: límites de filas, columnas y tamaño de celda, y rechazo de caracteres de control.

## 8. Riesgos aceptados y recomendaciones

No se corrigen en esta auditoría. Cada uno tiene su razón y su recomendación.

| Riesgo | Por qué se acepta | Recomendación |
|---|---|---|
| **CSP con `'unsafe-inline'` en scripts** | Next inyecta scripts en línea para hidratar; quitarlo exige un *nonce* por petición y render dinámico de todo. React escapa los textos, así que no hay un punto de inyección conocido. | Valorar un nonce con el *proxy* de Next si algún día se agrega contenido de terceros. |
| **Sin límite de intentos por IP** | El bloqueo es por cuenta: quien conozca un usuario puede bloquearlo 15 minutos (negación de servicio dirigida). | Regla de Vercel Firewall con límite de peticiones a `/api/auth/callback/credentials` por IP. |
| **El cierre de sesión no revoca el JWT** | El token vive hasta 12 horas; solo el cambio de contraseña o la desactivación lo invalidan (V-04). | Aceptable por la jornada de 12 horas; si se quiere más, `sessionVersion` ya permite revocar. |
| **HSTS sin `preload`** | `max-age` de un año, sin `includeSubDomains`; el dominio es de Vercel. | Agregar `preload` solo si se usa un dominio propio. |
| **Data API de Supabase encendida** | RLS la bloquea y el SQL 009 quita sus permisos. | Apagarla en Supabase → Settings → API: la app no la usa. |
| **Contabilidad ve todo y Staff fija precios especiales** | Así está diseñado (guía de uso). | Revisar con la fundación si Contabilidad debería ver datos de pacientes. |
| **Dependencias de desarrollo con avisos** | No corren en producción; CI audita solo producción con nivel alto. | Atender los PR mensuales de Dependabot. |

## 9. Cómo repetir las pruebas

Requiere PostgreSQL local (`postgres@localhost`, sin contraseña, o ajustando `DATABASE_URL`).

```bash
# 1. base desechable con el esquema
createdb -h localhost -U postgres cobranza_pentest
export DATABASE_URL="postgresql://postgres@localhost:5432/cobranza_pentest" DIRECT_URL="$DATABASE_URL"
npx prisma db push --skip-generate

# 2. compilar y preparar usuarios (la carpeta de salida queda FUERA del repositorio)
npm run build
SAL=/ruta/fuera/del/repo/pentest
node scripts/seguridad/pentest.mjs preparar --salida "$SAL"

# 3. servidores en 3200 (normal) y 3201 (DEMO_MODE=true)
bash scripts/seguridad/iniciar-servidores.sh "$SAL"

# 4. correr el catálogo
node scripts/seguridad/pentest.mjs probar --base http://localhost:3200 --demo http://localhost:3201 \
  --salida "$SAL" --etiqueta despues

# 5. tabla antes/después en este documento
node scripts/seguridad/informe.mjs antes.json "$SAL/resultados-despues.json" docs/seguridad/pruebas-de-seguridad.md

# 6. limpiar: detener los servidores de los puertos 3200 y 3201 y borrar la base
dropdb -h localhost -U postgres cobranza_pentest
```

`--solo NEG-24,NEG-25` corre solo algunas pruebas. Las pruebas automáticas corren con `npm test`.
