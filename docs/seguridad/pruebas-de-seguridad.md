# Pruebas de seguridad: alcance, método y resultados

Auditoría de seguridad del sistema de cobranza (Next.js 16, Auth.js v5, Prisma y PostgreSQL en Supabase). Este documento guarda **qué se probó, cómo y qué resultó**. Las fallas encontradas y su corrección están en [vulnerabilidades-corregidas.md](vulnerabilidades-corregidas.md).

- **Fecha:** 31 de octubre de 2026.
- **Código revisado:** rama `fix/seguridad-auditoria`, partiendo de `master` en `c191b61`.
- **Qué se tocó en producción:** nada. La única consulta contra la base real fue de **solo lectura** (sección 5), con la transacción en modo `read only`.

## 1. Resumen

| Concepto | Resultado |
|---|---|
| Pruebas HTTP contra un servidor de producción local | Catálogo de 76 pruebas en 9 áreas (sección 3) |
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

Se corrió dos veces: **«antes»** (código de `master`, sin correcciones) y **«después»** (código corregido). Los resultados crudos están en [resultados/antes.json](resultados/antes.json) y [resultados/despues.json](resultados/despues.json).

## 3. Resultados de las pruebas HTTP

<!-- RESULTADOS:INICIO -->
<!-- RESULTADOS:FIN -->

## 4. Pruebas automáticas (corren en CI en cada cambio)

| Archivo | Qué garantiza |
|---|---|
| [authorization.test.ts](../../src/lib/actions/authorization.test.ts) | **90 pruebas.** Una matriz con cada acción exportada de cada `*.actions.ts` y los roles que pueden usarla. Sin sesión, y con cada rol que no corresponde, la acción se niega **sin tocar la base** (`prisma` es un proxy que truena si se usa). Una meta-prueba **falla si aparece una acción nueva que no esté en la matriz**, así que ninguna acción nueva puede quedar sin permisos por descuido. Se verificó con una mutación: quitar el `authorize` de `deleteService` pone la prueba en rojo. |
| [ids.test.ts](../../src/lib/utils/ids.test.ts) | Un id que llega como objeto (`{ not: 'x' }`) se rechaza: Prisma lo tomaría como filtro. |
| [text.test.ts](../../src/lib/utils/text.test.ts) | Tope de largo, obligatoriedad, tipos que no son texto y caracteres de control. |
| [password.test.ts](../../src/lib/auth/password.test.ts) | Contraseña de 10 caracteres a 72 bytes (bcrypt corta después de 72 bytes). |
| Existentes | Bloqueo de login, reglas financieras, CSV con protección contra fórmulas, hoja de conciliación, parámetros de reportes, donativos. |

Total al cierre de esta auditoría: ver la salida de `npm test` en la sección 8.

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
