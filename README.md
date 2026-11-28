# Sistema de Cobranza · Juntos por los Demás

Sistema para administrar pacientes, mensualidades y pagos de la fundación Juntos por los Demás, en Todos Santos, Baja California Sur. Reúne la atención de recepción, la conciliación de transferencias y los reportes de administración y contabilidad.

<img src="public/juntosxlosdemas_cuadrado_fondo_blanco.png" alt="Juntos por los Demás, Sistema de Cobranza" width="160">


## Contenido

- [Funciones](#funciones)
- [Roles y acceso](#roles-y-acceso)
- [Tecnología y requisitos](#tecnología-y-requisitos)
- [Instalación](#instalación)
- [Variables de entorno](#variables-de-entorno)
- [Cambios de base de datos](#cambios-de-base-de-datos)
- [Datos de prueba](#datos-de-prueba)
- [Comprobaciones](#comprobaciones)
- [Despliegue y operación](#despliegue-y-operación)
- [Estructura](#estructura)
- [Flujo de trabajo](#flujo-de-trabajo)
- [Solución de problemas](#solución-de-problemas)

## Funciones

| Área | Qué permite hacer |
|---|---|
| Cobranza | Consultar adeudos y estados, cobrar en efectivo, débito, crédito, American Express o transferencia, agregar cargos, consultar pagos y generar recibos imprimibles. El botón Consulta Médica cobra la consulta al paciente fijo «Juntos por un Caminar», con el nombre de quien la recibe como nota. |
| Pacientes | Dar de alta, editar y registrar bajas con motivo. Los servicios pueden tener tarifas pactadas por paciente. |
| Sesiones | Vender paquetes de pago único, registrar sesiones tomadas y consultar el saldo. Las compras por transferencia cuentan al aprobarse. |
| Conciliación | Aprobar o rechazar transferencias y trabajar con una hoja mensual donde se pueden pegar datos del CRM. |
| Reportes | Consultar ingresos, área comercial, bajas, clientes atrasados, consultas médicas (con los cobros históricos de caja rápida) y auditoría; esta última permite exportar CSV. |
| Configuración | Administrar tarifas, reglas operativas, días inhábiles y cuentas de personal; generar mensualidades faltantes. |

El sistema calcula mora y descuentos de acuerdo con sus reglas configuradas. Los cobros nuevos ya no ofrecen «Tarjeta»; los pagos anteriores se siguen mostrando como «Tarjeta». Los pagos anulados conservan su historial y devuelven los cargos correspondientes a pendientes. Una transferencia queda pendiente hasta que se concilia.

**Estado de pago en Cobranza:** verde si pagó en un mes anterior; si pagó este mes, amarillo, rosa, azul o morado según la semana (1–7, 8–14, 15–21 y 22 en adelante). Con la mensualidad del mes sin pagar, el atraso usa la misma escala por día del mes y pasa a naranja del día 29. «Suspendido (Adeudo)» aparece cuando queda una mensualidad vencida de un mes anterior: es solo la insignia, el paciente sigue activo hasta que se le da de baja. «Pendiente Validar» (cian) es una transferencia sin conciliar.

**Nombre del paciente:** el alta pide apellido paterno, apellido materno (opcional) y nombre(s), y guarda «PATERNO MATERNO NOMBRES» en mayúsculas, así que todas las pantallas, el comprobante y los reportes lo muestran por apellidos. Los pacientes anteriores aparecen en Pacientes con «Nombre por ordenar» hasta que se editen; «Guardar solo el nombre» los ordena sin volver a guardar tarifa, precio ni estado. Cada cambio de nombre queda en la bitácora.

**Límites actuales:** el proceso mensual toma el primer servicio del paciente; los servicios de pago único y las becas de $0 no generan mensualidad. La captura de caja rápida fue retirada: el reporte de Consultas Médicas conserva sus cobros históricos y suma las consultas nuevas. El paciente fijo de las consultas solo se ve en Cobranza y no se puede editar, dar de baja ni inscribir en otros servicios. Las decisiones de tarifas, los recorridos de capacitación y la aceptación de la fundación deben validarse antes de dar por concluida una entrega.

## Roles y acceso

Los roles salen de la hoja «Permisos Cobranza Web» (noviembre de 2026). La matriz completa vive en [src/lib/permissions.ts](src/lib/permissions.ts) y es el único lugar donde se decide un permiso.

| Rol | Acceso principal |
|---|---|
| `ATENCION` (Atn. a Clientes) | Cobra, da de alta y corrige pacientes, vende y registra sesiones y da de baja. No concilia ni configura. |
| `FINANZAS` | Los mismos permisos que tenía Contabilidad: consulta todo y no cobra, no edita pacientes ni configura. Además concilia transferencias y la hoja del CRM y da de alta pacientes. |
| `COMERCIAL` | Cobra y corrige pacientes. No da de baja, no concilia ni configura. |
| `DIRECCION` | Cobra, concilia, da de baja y configura (tarifas, reglas y cuentas). Único con descuento sin el tope de 50 % y, mientras llegan los candados, perdón de mora directo. |
| `SISTEMAS` | Configura (tarifas, reglas y cuentas), corrige pacientes y da de baja. No cobra ni concilia. |

Un precio por debajo del de lista solo lo ponen Dirección y Sistemas. Ningún descuento cubre la mora. El folio del paciente lo genera el sistema y nadie lo edita. Mientras no se corra el bloque 2 del SQL 014, las cuentas con rol anterior funcionan como su equivalente: `ADMIN` como Dirección, `STAFF` como Atn. a Clientes y `CONTABILIDAD` como Finanzas.

Los permisos se comprueban en el servidor. Las sesiones usan credenciales de la aplicación; tras cinco intentos fallidos la cuenta se bloquea temporalmente y Dirección o Sistemas pueden desbloquearla. El cambio de contraseña o la desactivación de una cuenta invalida sus sesiones anteriores.

## Tecnología y requisitos

- **Aplicación:** Next.js 16 con App Router, React 19 y TypeScript.
- **Datos y acceso:** PostgreSQL, Prisma 5 y Auth.js / NextAuth v5.
- **Interfaz:** Tailwind CSS 4, componentes basados en Base UI y gráficas con Recharts.
- **Entorno de desarrollo:** Node.js 22 y npm, versiones usadas por CI; PostgreSQL accesible.
- **Servicios de producción actuales:** base PostgreSQL en Supabase y despliegue en Vercel.

La versión de Next.js de este proyecto tiene convenciones y cambios propios. Antes de modificar sus APIs o estructura, consulta la guía correspondiente en `node_modules/next/dist/docs/` y sus avisos de deprecación.

## Instalación

Ejecuta los comandos desde la raíz del repositorio. Necesitas acceso autorizado a una base de desarrollo; usa una base independiente para no mezclar datos reales y de prueba.

### 1. Instalar dependencias

```bash
git clone https://github.com/JUNTOSXLOSDEMAS/juntos-por-los-demas-cobranza-2026.git
cd juntos-por-los-demas-cobranza-2026
npm ci
```

El repositorio es privado. `npm ci` usa el lockfile y ejecuta `prisma generate` mediante `postinstall`.

### 2. Configurar el entorno

Crea `.env.local` en la raíz. Estos valores son **ejemplos ficticios** para una base PostgreSQL local; sustitúyelos por los de tu entorno:

```dotenv
DATABASE_URL="postgresql://usuario:contrasena@localhost:5432/cobranza_dev?schema=public"
DIRECT_URL="postgresql://usuario:contrasena@localhost:5432/cobranza_dev?schema=public"
AUTH_SECRET="reemplazar-por-un-secreto-aleatorio"
CRON_SECRET="reemplazar-por-otro-secreto-aleatorio"
```

Puedes generar cada secreto por separado con `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. No compartas los resultados ni subas archivos `.env*` a Git.

### 3. Preparar la base de desarrollo

**Base PostgreSQL local y vacía:** después de confirmar que ambas URL apuntan a esa base desechable, crea las tablas a partir del esquema Prisma:

```bash
node --env-file=.env.local node_modules/prisma/build/index.js db push
```

Este comando modifica la base indicada; no lo uses como procedimiento de actualización de producción. Para una base existente, revisa su estado y sigue los archivos SQL incrementales descritos en [Cambios de base de datos](#cambios-de-base-de-datos). El repositorio no incluye una cadena de migraciones Prisma para crear una instalación histórica.

`db push` y el seed no preparan por sí solos una instalación de Supabase para producción: revisa configuración, permisos, RLS, respaldos y los requisitos operativos del entorno antes de usar datos reales.

### 4. Cargar catálogo y crear la cuenta de Sistemas

Con el esquema preparado y la conexión de desarrollo confirmada:

```bash
npx tsx --env-file=.env.local prisma/seed.ts
npx tsx --env-file=.env.local prisma/create-admin.ts
```

El seed crea registros iniciales faltantes y conserva valores existentes; no es una actualización general de precios. La cuenta de Sistemas se solicita por terminal: el script crea la cuenta o actualiza la que tenga el mismo nombre de usuario. Sistemas configura y crea las demás cuentas, pero no cobra. Para cambios posteriores de contraseña o rol utiliza Configuración.

Si necesitas generar el SQL de esa cuenta para el editor de Supabase, usa `npx tsx --env-file=.env.local prisma/create-admin.ts --sql` y revisa el resultado antes de ejecutarlo.

Next.js carga `.env.local` al arrancar, pero los scripts ejecutados fuera de Next.js necesitan recibir explícitamente el entorno, como en los comandos anteriores. `npx prisma db seed` por sí solo no garantiza la carga de `.env.local`.

### 5. Iniciar la aplicación

```bash
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000) e inicia sesión con la cuenta creada. Para servir una compilación de producción en una máquina local usa `npm run build` seguido de `npm run start`.

## Variables de entorno

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Conexión PostgreSQL usada por Prisma durante la operación. En Supabase puede ser la conexión del pooler para la aplicación. |
| `DIRECT_URL` | Conexión sin pooler de transacciones para operaciones de esquema de Prisma; puede ser directa o de sesión según la red. |
| `AUTH_SECRET` | Secreto para firmar las sesiones de autenticación. |
| `CRON_SECRET` | Autoriza el endpoint de generación mensual. Si falta, el endpoint queda cerrado. |
| `DEMO_MODE` | Opcional: `true` omite la autenticación en páginas de demostración durante desarrollo; se ignora en producción. No sustituye una base de datos ni las validaciones de las acciones del servidor. |

Para Supabase, obtiene las cadenas desde el panel de conexión y revisa la [guía oficial de conexiones](https://supabase.com/docs/guides/database/connecting-to-postgres). Mantén las credenciales en el servidor; no uses el prefijo `NEXT_PUBLIC_` para secretos.

## Cambios de base de datos

Los archivos de [prisma/sql/](prisma/sql/) son actualizaciones incrementales para instalaciones existentes; no sustituyen la creación inicial de todas las tablas. Lee los encabezados, las consultas de revisión previa y el orden antes de ejecutar cada bloque. En Supabase se pueden seleccionar los bloques correspondientes en el SQL Editor.

| Archivo | Propósito y consideración |
|---|---|
| [`001`](prisma/sql/001-iteracion-1-2.sql) | Exención de mora por servicio y registro de mora perdonada. |
| [`002`](prisma/sql/002-iteracion-3-4.sql) | Pago único, paquetes y fecha de baja; hay bloques antes y después del despliegue. |
| [`003`](prisma/sql/003-sesiones-domicilio.sql) | Movimientos de sesiones y transición de fisioterapia; revisar saldos iniciales. |
| [`004`](prisma/sql/004-lista-precios-2026.sql) | Inscripción por servicio y catálogo 2026; ejecutar la revisión previa. Sus cambios de catálogo pueden sobrescribir precios acordados y están marcados para una sola ejecución. |
| [`005`](prisma/sql/005-hoja-conciliacion.sql) | Tabla de la hoja mensual de conciliación. |
| [`006`](prisma/sql/006-fisioterapia-paquetes.sql) | Catálogo de paquetes de Fisioterapia; revisar pacientes existentes y ejecutar la actualización de precios una sola vez. |
| [`007`](prisma/sql/007-mes-facturacion.sql) | Mes de facturación por pago y llenado de pagos anteriores. |
| [`008`](prisma/sql/008-bloqueo-login.sql) | Columnas del bloqueo de inicio de sesión; el bloque de esquema va antes del código que las consulta. |
| [`009`](prisma/sql/009-sesiones-y-privilegios.sql) | Versión de sesión y revocación de privilegios públicos; el bloque de esquema va antes del código que consulta `sessionVersion`. |
| [`010`](prisma/sql/010-integridad-y-rastro.sql) | Índice único de mensualidades (sin duplicados), índices, rastro de quién anula o aprueba un pago y precio de lista del alta; el bloque 1 va antes del código que lee las columnas nuevas. Prisma no declara el índice único parcial: una base creada con `db push` no lo trae. |
| [`011`](prisma/sql/011-consulta-medica.sql) | Servicio CONSULTA MÉDICA a $700 (pago único, sin mora) y el paciente fijo «Juntos por un Caminar» con folio CONSULTAS. Idempotente; no cambia el precio si ya existe. Puede correrse antes o después del código: sin él, el botón avisa que falta. |
| [`012`](prisma/sql/012-metodos-de-pago.sql) | Agrega los métodos de pago Débito, Crédito y American Express al tipo `PaymentMethod`; correr cada `ALTER TYPE` por separado y sin transacción. Va **antes** de desplegar el código: sin ellos, esos cobros fallan. Conserva Tarjeta para los pagos anteriores. |
| [`013`](prisma/sql/013-retirar-natacion.sql) | Borra el servicio «NATACIÓN» a secas (quedan individual, grupal y especial) y sus tarifas, solo si ningún paciente lo tiene. Correr primero la revisión previa: debe dar 0 filas. No se puede deshacer. |
| [`014`](prisma/sql/014-roles-nuevos.sql) | Roles de la matriz de permisos y bitácora `AuditLog`. El bloque 1 (bitácora) va **antes** del código: sin ella fallan crear, editar, activar y desbloquear cuentas, guardar las reglas y marcar un servicio sin mora. El bloque 2 (pasar ADMIN, STAFF y CONTABILIDAD a sus roles nuevos y restringir los valores) va **después**, solo cuando Vercel confirme el despliegue de producción. Trae un bloque comentado para deshacer el bloque 2. |
| [`015`](prisma/sql/015-nombre-por-apellidos.sql) | Columnas de apellido paterno, materno y nombre(s) del paciente; el bloque 1 va **antes** del código: sin las columnas falla casi todo lo que lee pacientes (Cobranza, Pacientes, cobros, conciliación, sesiones, reportes y la generación mensual). El bloque 2, **después**, pasa a mayúsculas los nombres anteriores (no toca al paciente fijo de consultas). Correr primero la revisión previa: `upper('josé ñuñez')` debe dar `JOSÉ ÑUÑEZ`. No se puede deshacer; el orden por apellidos de los pacientes anteriores se corrige a mano. |

No ejecutes indiscriminadamente todos los bloques sobre una base ya operativa: algunos modifican datos o vuelven a fijar precios. Verifica respaldos, estado actual y orden de despliegue. El SQL 009 incluye una consulta de comprobación de columna, permisos y RLS; su bloque de permisos no activa RLS por sí mismo.

Al modificar [prisma/schema.prisma](prisma/schema.prisma), prepara el SQL incremental correspondiente para instalaciones existentes y regenera el cliente con `npx prisma generate`.

## Datos de prueba

Los lotes generan pacientes, cargos y pagos ficticios. **Úsalos solo en una base de desarrollo** y confirma siempre el destino antes de ejecutarlos. Cada carga sustituye los datos anteriores del mismo lote; `--revert` elimina ese lote y sus datos relacionados.

```bash
npx tsx prisma/mock-data.ts --dry-run        # revisar lote 1, sin escribir
npx tsx prisma/mock-data.ts                  # cargar lote 1
npx tsx prisma/mock-data-2.ts                # cargar lote 2
npx tsx prisma/mock-data.ts --revert --dry-run
npx tsx prisma/mock-data.ts --revert         # retirar lote 1
```

Los scripts intentan cargar `.env.local` y muestran el servidor de base de datos al iniciar. Se niegan a cargar si detectan pacientes reales, salvo con `--force`; esa opción no convierte una base real en entorno de pruebas.

## Práctica para la capacitación

[prisma/capacitacion.ts](prisma/capacitacion.ts) carga pacientes ficticios para que el personal practique **en la base real** sin mezclarse con los datos de la fundación. Todo lo de práctica se reconoce por tres marcas: el id del paciente empieza con `cap-`, el nombre empieza con `PRUEBA ` (con espacio), y los usuarios y servicios que se creen al practicar empiezan con `practica-` (con guion) y `PRUEBA ` (con espacio), para no confundirlos con algo real que se llame `practicante` o `Pruebas de lenguaje`. El borrado quita exactamente eso, con sus cargos, pagos y sesiones, y la hoja del CRM de enero de 2025. Los pacientes `PRUEBA` que **creó el personal** solo se borran si se indica desde cuándo empezó la práctica (`--desde`), para no llevarse a un paciente "Prueba…" anterior que tenga pagos reales.

A diferencia de los lotes anteriores, **no lee `.env.local`**: `DATABASE_URL` se pasa a mano para que el destino sea siempre una decisión explícita. En una base que no es local, escribir exige `--confirmar-produccion=<servidor>` con el servidor exacto que el script muestra al iniciar, y cualquier opción desconocida (`--reverts`, `--dryrun`) aborta en lugar de cargar.

```bash
export DATABASE_URL="..."                              # la base destino; nunca la dejes puesta
npx tsx prisma/capacitacion.ts --dry-run               # qué cargaría, sin escribir
npx tsx prisma/capacitacion.ts --confirmar-produccion=<servidor>  # cargar; imprime "Inicio de la práctica: <fecha>"
npx tsx prisma/capacitacion.ts --resumen               # los casos y su resultado esperado, con los precios de esa base
npx tsx prisma/capacitacion.ts --verificar --desde <fecha>   # cambios a datos reales desde que empezó la práctica
npx tsx prisma/capacitacion.ts --revert --desde <fecha> --dry-run  # qué borraría: nombres, folios, pagos y sumas
npx tsx prisma/capacitacion.ts --revert --desde <fecha> --confirmar-produccion=<servidor>  # borrar lo de práctica
```

Mientras existan, los cobros de práctica **suman en el Reporte de Ingresos** y usan folios `REC-` reales. Al borrarlos esos folios quedan sin usar, y si eran los últimos el siguiente cobro real vuelve a usar uno que ya se imprimió en un recibo de práctica: los recibos de práctica se tiran. **Bórralos antes del día 1 del mes siguiente**, cuando el cron genera mensualidades también a los pacientes de práctica.

`--revert` se niega si uno de los usuarios que borraría es de Dirección o Sistemas. `--verificar` lista lo que cambió en pacientes reales, los pagos sin paciente, los gastos y los padrinos, para revisar con quien practicó que fue trabajo real.

**Consultas médicas de práctica.** Una Consulta Médica se cobra siempre a «Juntos por un Caminar», el paciente fijo **real** que crea el SQL 011; este script no lo crea ni lo borra. Por eso la práctica de ese caso (C17) funciona así: quien practica anota un nombre que empiece con `PRUEBA ` (con espacio) y el cargo queda con el concepto «Consulta médica - PRUEBA …». Con `--desde`, `--revert` borra esos cargos y sus pagos, los lista uno por uno con su monto, y **se niega** si un mismo pago vigente cubre una consulta de práctica junto con otro cargo (una consulta real, por ejemplo), porque se llevaría dinero real: en ese caso hay que anular ese pago desde el historial del paciente fijo y volver a correrlo. El pago anulado se conserva con su historial y deja de bloquear; solo se le quita la asignación a la consulta de práctica. El borrado se hace en una transacción que vuelve a leer las consultas y no borra nada si alguien cobró mientras se preparaba. Una consulta cuyo nombre no empieza con `PRUEBA ` nunca se borra y `--verificar` la lista como cambio real, sin imprimir el nombre de la persona atendida (dato de salud) y marcando como MIXTO el pago que mezcla una consulta de práctica con otra. Sin `--desde` no se borra ninguna consulta. Si una consulta de práctica queda sin cobrar, hay que borrar el cargo desde la ventana de cobro de «Juntos por un Caminar»: no cobrarlo junto con una consulta real.

`--desde` exige la fecha ISO completa **con zona horaria** (la que imprime la carga, en UTC), rechaza fechas futuras y las de más de 14 días salvo que se agregue `--aceptar-desde-antiguo`; antes de seguir muestra esa fecha en hora de la Ciudad de México.

Los casos y sus resultados esperados salen de las mismas funciones que usa la app (`computePaymentTotals`, `computeLateFee`) y se comprueban en [prisma/mock-data/capacitacion.test.ts](prisma/mock-data/capacitacion.test.ts).

### Capturas de la guía

[scripts/capturas/](scripts/capturas/) recorre los casos de práctica con el Chrome o Edge instalado, sin dependencias nuevas, y toma una captura por paso con el botón marcado en rojo, en computadora (1440×900), tablet (820×1180) y celular (390×844). Hace cobros, altas y bajas de verdad: **solo corre contra un servidor local**, exige `--base-desechable` para confirmar que ese servidor usa la base local de la guía (un servidor en `localhost` puede estar conectado a la base real por `.env.local`) y se detiene si la lista de pacientes trae folios que no son `MOCK-` ni `CAP-`.

```bash
# base local con el catálogo (npx tsx prisma/seed.ts), el SQL 011 (paciente fijo de las consultas), los casos cargados
# y un servidor de producción local (con AUTH_TRUST_HOST=true en su .env.local: sin él Auth.js no acepta localhost)
node scripts/capturas/capturar.mjs --base http://localhost:3200 --base-desechable --usuarios <entorno.json> --salida <carpeta>
```

`entorno.json` trae las contraseñas de tres usuarios locales (`direccion`, `recepcion` y `contabilidad`); sale de tu computadora, no se sube al repositorio. Antes de cada corrida completa hay que recargar los casos con `--revert` y la carga, porque un paciente cobrado ya no se puede cobrar de nuevo.

## Comprobaciones

El flujo de GitHub Actions usa Node 22 y ejecuta las siguientes verificaciones para cada PR y cada push a `master`:

```bash
npm ci
npm audit --omit=dev --audit-level=high
npm run lint
npx tsc --noEmit
npm test
npm run build
```

Vitest cubre reglas financieras, fechas, tablas, reportes, conciliación y permisos de acciones. Las pruebas automatizadas no sustituyen los recorridos con los tres roles, la impresión física ni la aceptación de la fundación. El check `verificar` debe estar en verde antes de fusionar; esta es la convención del equipo y no debe asumirse que la rama esté protegida automáticamente.

## Despliegue y operación

1. Confirma el proyecto, el entorno y el commit que se publicará; revisa el estado de CI y los bloques SQL necesarios.
2. Verifica un respaldo utilizable. Aplica solo los bloques de esquema requeridos antes del despliegue y sigue las instrucciones de cada archivo.
3. Configura en Vercel `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET` y `CRON_SECRET` para el entorno correcto. No configures `DEMO_MODE` en producción.
4. Fusiona el PR cuando corresponda. La integración actual publica `master` automáticamente; revisa el estado del despliegue y que corresponda al commit fusionado.
5. Ejecuta únicamente los bloques posteriores que correspondan y comprueba inicio de sesión, permisos y recorridos clave. Revisa el resultado y la recuperación de respaldos según el procedimiento del equipo.

### Generación mensual

[vercel.json](vercel.json) programa `GET /api/cron/generate-charges` con `0 7 1 * *`: el día 1 de cada mes a las **07:00 UTC**. Vercel envía `CRON_SECRET` en `Authorization`; no se debe publicar el secreto en la URL ni en registros.

La aplicación calcula periodos en hora de **Ciudad de México**, mientras que Todos Santos está una hora detrás. Alrededor de la medianoche local, la fecha o el mes que aplica el sistema puede diferir del reloj de recepción. Si falla la generación automática, Dirección o Sistemas pueden generar las mensualidades faltantes desde Configuración; verifica el entorno y el resultado antes de repetir cualquier operación.

## Estructura

```text
src/app/dashboard/       Pantallas de operación, conciliación y reportes
src/app/api/             Autenticación y endpoint del cron
src/app/ticket/          Recibos imprimibles
src/lib/actions/         Acciones de servidor y autorización
src/lib/billing/         Mensualidades, paquetes, sesiones y totales
src/lib/reconciliation/  Importación y límites de la hoja del CRM
src/lib/reports/         Consultas y parámetros de reportes
src/components/          Componentes compartidos, formularios y tablas
prisma/                  Esquema, catálogo inicial, scripts SQL y datos ficticios
scripts/seguridad/       Herramientas para pruebas en un entorno desechable
```

El diagnóstico, el cronograma, las guías operativas, las capturas y los informes de seguridad se conservan en `docs-local/` en las estaciones que los tengan disponibles. Esa carpeta está excluida de Git y no se distribuye al clonar el repositorio.

## Flujo de trabajo

1. Parte de un `master` actualizado y crea una rama por cambio, por ejemplo `feat/`, `fix/`, `docs/` o `chore/`.
2. Mantén cada commit enfocado en una funcionalidad o cambio coherente. Usa `tipo: descripción` en español y explica en el cuerpo el comportamiento y la validación cuando aporte contexto.
3. Ejecuta las comprobaciones pertinentes, abre un PR hacia `master` y describe el cambio, las pruebas y cualquier requisito de base de datos.
4. Revisa que `verificar` pase y fusiona mediante merge commit de acuerdo con el flujo del equipo. Confirma el despliegue asociado.

Los textos y commits se redactan en español; los identificadores de código se mantienen en inglés. No agregues firmas de herramientas ni trailers de coautoría de IA. El único Markdown versionado es este `README.md`; no subas guías, cronogramas, capturas de documentación ni archivos de configuración de agentes.

## Solución de problemas

| Síntoma | Qué revisar |
|---|---|
| Un script no encuentra `DATABASE_URL` | Ejecuta el script con `--env-file=.env.local` o carga las variables explícitamente; Next.js y los procesos independientes no cargan el entorno de la misma manera. |
| Prisma no conecta | Confirma host, puerto, credenciales, red y que `DATABASE_URL` / `DIRECT_URL` apunten al entorno esperado. No compartas las cadenas completas al pedir ayuda. |
| Nadie puede iniciar sesión tras desplegar | Revisa conectividad, `AUTH_SECRET` y las columnas de los SQL 008 y 009. Comprueba el despliegue y la base antes de modificarla. |
| Faltan mensualidades | Consulta el estado y los registros del cron, `CRON_SECRET`, servicios de pago único y pacientes activos. Dirección o Sistemas pueden ejecutar la recuperación desde Configuración. |
| Un cambio fusionado no aparece | Comprueba que el despliegue de producción esté listo y corresponda al commit de `master`; revisa los mensajes de Vercel y GitHub. |
| La impresión no cabe como se espera | Revisa papel carta, escala y márgenes del navegador. Prueba con los conceptos habituales y acepta el resultado con la impresora de operación. |
