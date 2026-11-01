# Cobranza - Juntos por los demás

Sistema de cobranza para la fundación Juntos por los demás (Todos Santos, BCS). Lleva el directorio de pacientes, los cobros mensuales, las bajas, la conciliación de transferencias y los reportes.

## Qué hace

- **Cobranza:** estado de pago de cada paciente por color, cobro en efectivo, tarjeta o transferencia, cargos extra, historial de pagos y ticket imprimible. Aplica recargo por mora, descuento trimestral y perdón de mora (solo administrador).
- **Pacientes:** alta, edición y baja definitiva con motivo obligatorio.
- **Servicios de pago único:** Fisioterapia a domicilio se vende por sesiones, no por mensualidad. Cada paciente tiene un saldo de sesiones con botón azul en Pacientes:
  - **+** compra sesiones al precio pactado y abre el cobro.
  - **−** registra una sesión tomada.
  - Las sesiones solo cuentan cuando el cargo está pagado y, en transferencias, aprobado.
  - Un administrador puede ajustar el saldo con motivo.
- **Conciliación:** aprobar o rechazar transferencias pendientes.
- **Reportes:** comercial, bajas, auditoría (con exportación CSV), valoraciones y clientes atrasados.
- **Configuración** (solo administrador): catálogo de servicios y precios, reglas de mora y descuentos, usuarios.
- **Cron mensual:** genera las mensualidades el día 1 de cada mes.

## Roles

| Rol | Permisos |
|---|---|
| ADMIN | Todo, incluido perdonar mora, anular pagos, ajustar sesiones y configuración. |
| STAFF | Cobrar, dar de alta y editar pacientes, vender sesiones. |
| CONTABILIDAD | Solo lectura. |

Los permisos se validan en el servidor en cada acción ([src/lib/auth-guards.ts](src/lib/auth-guards.ts)), no solo en la interfaz.

## Tecnología

Next.js 16 (App Router), React 19, TypeScript, Prisma 5 con PostgreSQL (Supabase), NextAuth v5, Tailwind CSS 4, componentes de base-ui/shadcn y Recharts para las gráficas.

> Esta versión de Next.js tiene cambios respecto a lo habitual. Antes de tocar su API, lee la guía correspondiente en `node_modules/next/dist/docs/` (ver [AGENTS.md](AGENTS.md)).

## Puesta en marcha

Requisitos: Node.js y una base PostgreSQL.

```bash
npm install          # también corre prisma generate
```

Crea `.env.local` en la raíz (nunca lo subas a Git):

| Variable | Para qué |
|---|---|
| `DATABASE_URL` | Conexión a la base (pooler de Supabase). |
| `DIRECT_URL` | Conexión directa, la que usa Prisma para el esquema. |
| `AUTH_SECRET` | Firma de sesiones (`npx auth secret` genera uno). |
| `CRON_SECRET` | Protege el endpoint del cron. Sin él, el cron queda cerrado. |
| `DEMO_MODE` | Opcional, solo en local: salta el login en páginas de ejemplo. Se ignora en producción. |

```bash
npm run dev          # http://localhost:3000
```

### Primer usuario administrador

```bash
npx tsx --env-file=.env.local prisma/create-admin.ts          # lo crea en la base
npx tsx --env-file=.env.local prisma/create-admin.ts --sql    # imprime el INSERT para el SQL Editor
```

### Catálogo inicial

```bash
npx prisma db seed   # servicios y precios (prisma/seed.ts)
```

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo. |
| `npm run build` | Build de producción. |
| `npm run start` | Sirve el build. |
| `npm run lint` | ESLint. |
| `npm test` | Pruebas automáticas (Vitest) de la lógica de dinero, fechas, reportes, tablas y la matriz de permisos de las acciones. No usan la base de datos. |

En cada cambio, GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) corre `lint`, `tsc`, `npm test` y `build`. Antes de fusionar un PR, el check **verificar** debe estar en verde.

## Cambios de base de datos

La base se actualiza con scripts SQL incrementales y idempotentes en [prisma/sql/](prisma/sql/), que se pegan en Supabase → SQL Editor, bloque por bloque con "Run selected". Cada archivo explica en su encabezado qué bloque va antes y cuál después de desplegar.

Corren **en orden**. Cuando el nombre dice "antes de desplegar", ese bloque debe estar corrido **antes** de que se publique el código que lo usa; si no, esa parte del sistema falla.

| Archivo | Contenido | Cuándo |
|---|---|---|
| `001-iteracion-1-2.sql` | Exención de mora por servicio y mora perdonada. | Ver el encabezado del archivo. |
| `002-iteracion-3-4.sql` | Servicios de pago único, paquetes y fecha de baja. | Ver el encabezado del archivo. |
| `003-sesiones-domicilio.sql` | Tabla del saldo de sesiones y baja de Fisioterapia por bloques. | Bloque 1 antes de desplegar. |
| `004-lista-precios-2026.sql` | Lista de precios 2026 e inscripción propia por servicio (Natación $400). Trae una **revisión previa** de solo lectura. | Bloque 1 antes de desplegar; bloque 2 una sola vez. |
| `005-hoja-conciliacion.sql` | Tabla de la hoja editable de Conciliación. | Antes de desplegar. |
| `006-fisioterapia-paquetes.sql` | Servicio Fisioterapia con sus 5 paquetes (pago único). | Cuando se quiera ofrecer; una sola vez. |
| `007-mes-facturacion.sql` | Mes en que se factura cada pago, con quién y cuándo lo cambió. | Bloque 1 antes de desplegar; bloque 2 llena los pagos anteriores. |
| `008-bloqueo-login.sql` | Bloqueo de la cuenta tras 5 intentos fallidos. | **Antes de desplegar**: el inicio de sesión lee esas columnas siempre. |
| `009-sesiones-y-privilegios.sql` | Versión de sesión (cambiar la contraseña cierra las sesiones abiertas) y permisos de `anon`/`authenticated` cerrados. | Bloque 1 **antes de desplegar**: el inicio de sesión lee `sessionVersion` siempre. Bloque 2 cuando quieras. |

Los archivos son idempotentes (se pueden volver a correr), salvo los que dicen "correr una sola vez" en su encabezado.

Si cambias [prisma/schema.prisma](prisma/schema.prisma), agrega también el SQL correspondiente y corre `npx prisma generate`.

## Datos de prueba

Pacientes ficticios con cargos y pagos, para probar colores, mora, bajas y sesiones. Llevan el prefijo `mock-` y se pueden quitar sin tocar datos reales.

```bash
npx tsx prisma/mock-data.ts                      # lote 1
npx tsx prisma/mock-data-2.ts                    # lote 2
npx tsx prisma/mock-data.ts --dry-run            # muestra qué haría, sin escribir
npx tsx prisma/mock-data.ts --revert             # quita el lote
```

No se cargan si ya hay pacientes reales, salvo con `--force`. Úsalos solo en una base de desarrollo.

## Despliegue en Vercel

1. Corre en Supabase los bloques SQL que marque cada archivo como "antes de desplegar".
2. Importa el repositorio en Vercel (Next.js se detecta solo).
3. Carga `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET` y `CRON_SECRET`. No crees `DEMO_MODE`.
4. Despliega y corre los bloques SQL "después de desplegar".

El cron está en [vercel.json](vercel.json): `/api/cron/generate-charges`, el día 1 de cada mes a las 7:00 UTC. Vercel manda `CRON_SECRET` en el encabezado `Authorization`.

## Documentación

- [docs/guia-de-uso.md](docs/guia-de-uso.md): guía de uso por rol (recepción, administración y contabilidad), con capturas.
- [docs/checklist-capacitacion.md](docs/checklist-capacitacion.md): lista de verificación para la capacitación.
- [docs/pendientes-fundacion.md](docs/pendientes-fundacion.md): preguntas que solo la fundación puede responder.
- [docs/zona-horaria.md](docs/zona-horaria.md): Ciudad de México y Todos Santos, y qué cambiaría.
- [docs/seguridad/pruebas-de-seguridad.md](docs/seguridad/pruebas-de-seguridad.md): auditoría de seguridad: pruebas, resultados, riesgos aceptados y cómo repetirlas.
- [docs/seguridad/vulnerabilidades-corregidas.md](docs/seguridad/vulnerabilidades-corregidas.md): las vulnerabilidades que existieron y se corrigieron.

## Estructura

```
src/app/dashboard/      pantallas: cobranza, pacientes, conciliación, reportes, configuración
src/app/api/            auth y cron de mensualidades
src/lib/actions/        server actions (pacientes, pagos, sesiones, servicios, usuarios)
src/lib/billing/        reglas de cobro: mensualidades, paquetes y saldo de sesiones
src/lib/reports/        consultas y parámetros de los reportes
src/lib/reconciliation/ lector de lo que se pega desde Excel y límites de la hoja
src/lib/auth/           reglas del bloqueo por intentos fallidos
src/components/table/   buscador y orden de columnas de las tablas
src/components/         componentes compartidos
prisma/                 esquema, seed, SQL incremental y datos de prueba
```

## Convenciones

- Comentarios, commits y textos de la interfaz en español; código e identificadores en inglés.
- Commits con el formato `tipo: descripción corta` (`feat`, `fix`, `docs`, `chore`).
- Cada rama nueva sale de `master`, con un commit por cambio y un PR que se fusiona con merge commit.
- Ninguna clave real en archivos del repositorio: van en `.env.local` y se leen con `process.env`.
