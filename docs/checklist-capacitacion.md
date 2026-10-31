# Lista de verificación para la capacitación (23 al 27 de noviembre)

Para recorrer con la fundación antes de dar por entregado el sistema. Úsala con una base de **datos de prueba** (ver [Datos de prueba](../README.md#datos-de-prueba)) y marca cada punto cuando funcione. Si algo falla, anota el paso y el mensaje que apareció.

Cada prueba indica el rol con el que se hace: **A** = Administrador, **S** = Staff, **C** = Contabilidad.

## Antes de empezar

- [ ] Los SQL 004 a 008 ya se corrieron en la base real, en el orden de [README → Cambios de base de datos](../README.md#cambios-de-base-de-datos).
- [ ] Hay una cuenta de cada rol: una Administrador (mejor dos), una Staff y una Contabilidad.
- [ ] El despliegue en producción corresponde al último cambio (ver que en Vercel el último despliegue de producción esté en verde).
- [ ] Una impresora con papel carta lista para probar el recibo.

## Inicio de sesión (A, S, C)

- [ ] Entra con usuario y contraseña correctos.
- [ ] Con la contraseña mal aparece "Credenciales incorrectas" (sin decir si el usuario existe).
- [ ] Después de 5 intentos con la contraseña mal, la cuenta se bloquea 15 minutos y ni con la contraseña correcta entra. *(A)* En Configuración → Cuentas de Personal aparece "Bloqueado hasta…" y el botón Desbloquear funciona.
- [ ] La contraseña nueva tiene mínimo 10 caracteres (con menos, el sistema la rechaza).
- [ ] "Cerrar Sesión" regresa al login.

## Cobranza (S)

- [ ] El buscador encuentra por nombre sin acentos (`jose` → José), por folio y por servicio.
- [ ] Al hacer clic en un título de columna, ordena; el segundo clic invierte; el tercero regresa al orden original.
- [ ] Un paciente con adeudo: **Cobrar** → se marcan los cargos → **Guardar Pago** → se abre el recibo.
- [ ] Cobro con mora: el total incluye el recargo del 10% de la mensualidad vencida.
- [ ] Cobro de tres mensualidades juntas: aparece el descuento trimestral.
- [ ] Cobro con **Descuento Extra**: pide un motivo, el total baja y la mora se sigue cobrando (solo un administrador la perdona). *(S)* El descuento no puede pasar del 50% de lo que se cobra sin la mora; un administrador no tiene ese tope.
- [ ] A un paciente **suspendido por adeudo** también se le puede cobrar su deuda desde Cobranza.
- [ ] Cobro por **transferencia**: el pago queda pendiente y aparece en Conciliación.
- [ ] **Cargo Extra** crea un cargo suelto y se puede cobrar.
- [ ] La columna **Mes en que se factura** muestra el mes del cobro; con el lápiz se cambia y queda guardado.
- [ ] El historial de pagos (reloj) muestra el mes de facturación y, si se cambió a mano, quién lo hizo.

## Recibo (S)

- [ ] El recibo se imprime en **media hoja carta**, completo y en una sola hoja.
- [ ] Con 1 concepto y con 3 conceptos sigue cabiendo en la mitad de la hoja.
- [ ] Reimprimir desde el historial de pagos funciona.

## Pacientes (S)

- [ ] Alta de un paciente de servicio mensual: elige frecuencia y horario, se genera la inscripción.
- [ ] **Natación** (individual y grupal): la inscripción es de **$400**.
- [ ] **Fisioterapia**: ofrece los 5 paquetes (1 sesión $525, Bloque 5 $2,625, Bloque 5 convenio $2,400, Bloque 10 $5,250, Bloque 10 convenio $4,800), no cobra inscripción y no genera mensualidad.
- [ ] En el catálogo ya no aparece la "Natación" genérica.
- [ ] Editar un paciente (nombre, servicio) funciona desde el lápiz de Cobranza.
- [ ] **Baja definitiva:** pide motivo (la lista del cronograma) y deja de generar cargos.
- [ ] **Revisar Bajas** (Cobranza) lista a quienes pasaron las semanas de adeudo y permite suspenderlos.

## Sesiones (S y A)

- [ ] El saldo de sesiones se ve en el botón azul de Pacientes.
- [ ] **Comprar sesiones** con otro paquete: el total sale del catálogo y se abre el cobro.
- [ ] Las sesiones no cuentan hasta que se paga (y, en transferencias, hasta que se aprueba).
- [ ] **Registrar sesión** resta una; no baja de cero. *(A)* **Ajustar saldo** pide motivo.

## Conciliación (S)

- [ ] **Transferencias pendientes:** Aprobar y Rechazar funcionan; al rechazar, las mensualidades regresan a pendientes.
- [ ] **Hoja del CRM:** pegar un rango copiado de Excel (con acentos y celdas vacías) llena la hoja desde la celda activa; **Guardar** y recargar la conserva.
- [ ] "Primera fila = encabezados" y su deshacer funcionan.
- [ ] Cada mes tiene su propia hoja.
- [ ] Si dos personas editan la misma hoja, la segunda al guardar recibe el aviso de que otra persona guardó antes.

## Reportes (A y C)

- [ ] **Ingresos** por mes y "Todo el año"; las gráficas por semana y por método coinciden con la tabla.
- [ ] El total de Ingresos no incluye transferencias pendientes ni pagos anulados.
- [ ] **Área Comercial:** el balance es (nuevos con mensualidad) menos (perdido por bajas).
- [ ] **Bajas:** filtro por mes y por año; los motivos del cronograma aparecen en la gráfica.
- [ ] **Clientes Atrasados:** lista a quien tiene una mensualidad vencida, de mayor a menor deuda.
- [ ] **Auditoría:** cambia de mes, muestra la columna "Mes de facturación" y **Exportar CSV** abre bien en Excel.
- [ ] Un nombre que empieza con `=` no se ejecuta como fórmula en el CSV.

## Contabilidad (C)

- [ ] Ve Cobranza, Pacientes, Conciliación y Reportes.
- [ ] No ve botones de cobrar, editar, aprobar, guardar la hoja ni la Configuración.
- [ ] La hoja del CRM se ve completa pero no se puede escribir.
- [ ] Si abre la dirección de Configuración a mano, lo regresa a Cobranza.

## Configuración (A)

- [ ] Cambiar una tarifa afecta solo altas nuevas, no a los pacientes que ya existen.
- [ ] Una **inscripción propia** de un servicio se respeta; con `0` no cobra inscripción.
- [ ] Alta de una cuenta nueva, cambio de rol, desactivar y reactivar.
- [ ] No se puede quitar uno mismo el rol de administrador ni desactivar su propia cuenta.

## En el celular

- [ ] Entrar, buscar un paciente y cobrar desde el teléfono.
- [ ] La tabla de Cobranza se desliza y se llega al botón Cobrar.
- [ ] Las pestañas de Configuración se leen completas.

## Al terminar

- [ ] Pasar las tareas del cronograma a "Completado" con la fundación.
- [ ] Revisar con ellos [pendientes-fundacion.md](pendientes-fundacion.md): hay preguntas que solo la fundación puede responder.
- [ ] Respaldo reciente de la base en Supabase (Database → Backups) antes de empezar a usar el sistema con datos reales.
