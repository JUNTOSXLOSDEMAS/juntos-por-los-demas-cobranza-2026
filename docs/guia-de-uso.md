# Guía de uso del Sistema de Cobranza

Para el personal de la fundación Juntos por los demás. Las capturas son de una base de **datos ficticios** (pacientes que empiezan con `MOCK-`), no de pacientes reales.

**Índice**

1. [Antes de empezar](#1-antes-de-empezar)
2. [Para recepción y caja (rol Staff)](#2-recepción-y-caja-rol-staff)
3. [Para administración (rol Administrador)](#3-administración-rol-administrador)
4. [Para contabilidad (solo lectura)](#4-contabilidad-solo-lectura)
5. [Preguntas frecuentes](#5-preguntas-frecuentes)

---

## 1. Antes de empezar

### Entrar al sistema

Escribe tu usuario y contraseña y pulsa **Iniciar Sesión**. La sesión dura una jornada (12 horas): al día siguiente hay que volver a entrar.

![Pantalla de inicio de sesión](capturas/01-login.png)

- Las contraseñas tienen **mínimo 10 caracteres**.
- Si olvidas tu contraseña, pide a un administrador que te ponga una nueva (Configuración → Cuentas de Personal → lápiz).
- **Después de 5 intentos con la contraseña mal la cuenta se bloquea 15 minutos**. Un administrador puede desbloquearla antes desde Configuración → Cuentas de Personal.

### Qué puede hacer cada rol

| Rol | Qué hace |
|---|---|
| **Administrador** | Todo: cobrar, perdonar mora, anular pagos, ajustar sesiones y la configuración (precios, reglas, usuarios). |
| **Staff** (recepción y caja) | Cobrar, dar de alta y editar pacientes, vender sesiones, aprobar transferencias y llenar la hoja de conciliación. |
| **Contabilidad** | Solo consulta: ve cobranza, conciliación y reportes, pero no puede cambiar nada. |

Si un botón no aparece, es porque tu rol no tiene ese permiso.

### El menú

A la izquierda: **Cobranza**, **Reportes**, **Conciliación** y **Pacientes**. **Configuración** solo aparece para administradores. En el celular, el menú está en el botón de las tres rayas.

### Buscar y ordenar (en todas las tablas)

- **Buscador** arriba de cada tabla: escribe parte del nombre, folio, servicio o monto. No importan los acentos ni las mayúsculas (`jose` encuentra `José`). Si escribes varias palabras, la fila debe tener todas.
- **Ordenar:** haz clic en el nombre de una columna. Un clic ordena de menor a mayor, el segundo de mayor a menor y el tercero regresa al orden original.

---

## 2. Recepción y caja (rol Staff)

### 2.1 Control de Cobranza

La pantalla principal. Cada fila es un paciente.

![Control de Cobranza](capturas/02-cobranza.png)

**El color de "Estado de Pago" te dice cómo va cada paciente:**

| Color | Significa |
|---|---|
| Verde: *Pagado (Mes Anterior)* | Pagó antes de que empezara el mes. |
| Amarillo, rosa, azul, morado: *Pagado (1ra a 4ta Sem)* | Pagó este mes, en esa semana. |
| Rojo: *Atraso (Mes Actual)* | Debe la mensualidad de este mes. |
| Naranja: *Atraso (>4 Semanas)* | Tiene adeudos de meses anteriores. |
| Verde azulado: *Al Corriente (Pago Único)* | Servicio por sesiones sin adeudo. |
| Gris: *Sin Registro / Al Corriente* | Todavía no tiene cargos. |
| Rojo claro: *Suspendido (Adeudo)* | Se dio de baja por falta de pago. |

**Botones de cada fila:**

- **Reloj:** historial de pagos del paciente.
- **Cobrar:** abre el cobro (se apaga si el paciente no debe nada).
- **+ (Cargo Extra):** agrega un cargo suelto (material, evaluación, etc.). Al pasar el cursor sobre el botón aparece su nombre.
- **Lápiz:** edita los datos del paciente.

> En una pantalla chica la tabla se desliza hacia los lados: usa el dedo o la barra de abajo. La columna **Acciones** se queda fija a la derecha para que el botón Cobrar siempre esté a la mano.

<img src="capturas/20-cobranza-celular.png" alt="Control de Cobranza en el celular" width="320">

### 2.2 Cobrar a un paciente

1. En la fila del paciente, pulsa **Cobrar**.
2. Marca los cargos que va a pagar. Si hay mora, se suma a la mensualidad vencida. **Si paga tres mensualidades juntas, el sistema aplica el descuento trimestral.**
3. Elige el **método de pago**: efectivo, tarjeta o transferencia.
4. Si la dirección autorizó un descuento, escríbelo en **Descuento Extra** y anota el **motivo** (es obligatorio). Recepción puede dar hasta el 50% de lo que se cobra sin la mora; un descuento mayor lo autoriza un administrador. El descuento no quita la mora: para eso un administrador la perdona.
5. Revisa el **Total a Cobrar** y pulsa **Guardar Pago**.
6. Pulsa **Imprimir recibo** (ver 2.6).

![Cobro de un paciente](capturas/03-cobrar.png)

- Una **transferencia** queda pendiente hasta que se aprueba en Conciliación; el dinero todavía no cuenta como ingreso.
- Si te equivocaste al capturar un cargo extra, el icono de basura lo elimina antes de cobrarlo.
- Solo un administrador puede **perdonar la mora** de un cargo.
- A un paciente **suspendido por adeudo** también se le puede cobrar lo que debe; sigue suspendido hasta que alguien lo reactive.

### 2.3 Mes en que se factura

La columna **Mes en que se factura** muestra el mes del último pago del paciente. Al cobrar queda guardado **el mes actual**. Si ese pago se debe facturar en otro mes (por ejemplo, un pago de fin de mes que se factura en el siguiente), cámbialo:

1. Pulsa el **lápiz** junto al mes.
2. Elige el mes y el año.
3. Pulsa la palomita verde para guardar (o la X para cancelar).

![Cambiar el mes en que se factura](capturas/05-mes-facturacion.png)

El cambio queda registrado con tu nombre y la fecha, y se ve en el historial de pagos. No modifica montos ni el estado de pago: solo el mes con el que se factura.

### 2.4 Historial de pagos

El botón del reloj muestra los últimos pagos del paciente: monto, método, fecha, folio, los meses que cubrió y el mes en que se factura. Desde ahí se puede **reimprimir** el recibo. Solo un administrador puede **anular** un pago; al anularlo, los cargos regresan a pendientes.

![Historial de pagos](capturas/04-historial-pagos.png)

### 2.5 Pacientes: altas, ediciones y bajas

**Directorio de Pacientes** lista a los pacientes activos.

![Directorio de pacientes](capturas/06-pacientes.png)

**Dar de alta a un paciente:**

1. Pulsa **Nuevo Paciente**.
2. Escribe el nombre. El folio se genera solo.
3. Elige el **servicio**.
   - En los servicios mensuales elige la **frecuencia y el horario** (por ejemplo, 2x por semana, horario A).
   - En los servicios por sesiones (**Fisioterapia** y **Fisioterapia a domicilio**) elige el **paquete**: *1 sesión*, *Bloque 5*, *Bloque 5 (convenio)*, *Bloque 10* o *Bloque 10 (convenio)*. No se repiten cada mes: es un pago único.
4. Si el servicio tiene inscripción, aparece la casilla **Generar cobro de inscripción inicial** con el monto (Natación cobra $400; Fisioterapia no tiene inscripción).
5. Pulsa **Registrar Paciente**.

![Alta de paciente con fisioterapia](capturas/07-alta-fisioterapia.png)

> El precio sale del catálogo. Solo escribe un **precio especial** cuando la dirección autorizó un descuento.

**Dar de baja a un paciente:** en el directorio, pulsa el icono de basura de su fila, elige el **motivo** (es obligatorio; si ninguno aplica, elige *Otro* y escríbelo) y confirma. Deja de generar cargos y entra a los reportes de bajas. Los motivos disponibles son: *Terminó su bloque, Recomendación médica, Precios altos, Complicación por distancia, Horarios no se acomodan, Vacaciones, Falta de pago y Otro*.

**Revisar bajas por falta de pago:** el botón rojo **Revisar Bajas** de Cobranza lista a quienes pasaron las semanas de adeudo que marca la configuración. Marca a quién suspender y pulsa **Suspender**.

### 2.6 Sesiones (fisioterapia)

En **Pacientes**, los servicios por sesiones tienen un botón azul con el saldo (por ejemplo "3 sesiones"). Ábrelo para:

- **Registrar sesión:** resta una sesión tomada (con una nota opcional).
- **Comprar sesiones:** elige el **paquete** y la cantidad, y pulsa **Comprar y cobrar** para cobrarlo en el momento. Las sesiones se suman al saldo cuando el cargo está pagado (si fue transferencia, cuando se aprueba).

![Saldo de sesiones y compra de paquetes](capturas/08-sesiones.png)

Un administrador puede **ajustar el saldo** (para capturar el saldo inicial o corregir un error), siempre con un motivo que queda en el historial.

### 2.7 Recibo

Después de cobrar (o desde el historial) se abre el recibo en otra pestaña. Está hecho para imprimirse en **media hoja carta**: usa **Imprimir** del navegador, tamaño **Carta**. El texto de cada concepto se puede ajustar directamente en la pantalla antes de imprimir; el cambio solo afecta esa impresión y no se guarda en el sistema.

![Recibo](capturas/19-recibo.png)

### 2.8 Conciliación

Tiene dos pestañas.

**Transferencias pendientes.** Aquí aparecen los cobros por transferencia que todavía no se confirman. Cuando verifiques que el dinero llegó al banco, pulsa **Aprobar**. Si no llegó, **Rechazar**: el cobro se cancela y las mensualidades del paciente regresan a pendientes.

![Transferencias pendientes](capturas/09-conciliacion-transferencias.png)

**Hoja del CRM.** Una hoja tipo Excel, **una por mes**, para pegar lo que sale del CRM y cruzarlo con las transferencias.

1. Elige el mes y pulsa **Ver**.
2. En Excel, selecciona el rango y cópialo (Ctrl+C).
3. En la hoja del sistema, haz clic en la celda donde debe empezar y pega (Ctrl+V). La hoja crece sola.
4. Si la primera fila trae los títulos, pulsa **Primera fila = encabezados**.
5. Pulsa **Guardar**. Si cierras la página con cambios sin guardar, el navegador te avisa.

![Hoja del CRM](capturas/10-conciliacion-hoja.png)

- **Fila**, **Columna** y la **X** de cada fila o columna agregan o quitan; **Limpiar** vacía la hoja (no se pierde lo ya guardado hasta que guardes).
- Una celda con varios renglones se guarda en uno solo. Límites: 30 columnas, 2,000 filas y 300 caracteres por celda.
- Si **otra persona guardó antes**, el sistema avisa y no sobrescribe lo suyo: recarga la página para ver su versión.

---

## 3. Administración (rol Administrador)

Todo lo anterior, más lo siguiente.

### 3.1 Reportes

El menú **Reportes** abre el **Reporte de Ingresos** y desde ahí los demás. Casi todos tienen un selector de **mes y año** (pulsa **Ver** para aplicarlo).

| Reporte | Para qué sirve |
|---|---|
| **Ingresos** | Dinero cobrado del mes (o de todo el año), con gráficas por semana y por método de pago. Solo cuenta cobros confirmados: las transferencias sin aprobar y los pagos anulados no suman, y lo pagado en especie no entra al total. |
| **Área Comercial** | Bajas contra clientes nuevos del mes y su balance, con gráfica de los últimos 6 meses. |
| **Bajas** | Bajas por mes y por motivo. Elige **Todo el año** o un mes. |
| **Clientes Atrasados** | Pacientes con una mensualidad vencida, de mayor a menor deuda, con la antigüedad de la deuda. |
| **Auditoría** | Bitácora de cobranza del mes con semana de pago, mes de facturación, descuentos y recargos. Se puede **exportar a CSV** para Excel. |
| **Valoraciones** | Pagos de primera vez de caja rápida. |

![Reporte de Ingresos](capturas/11-reporte-ingresos.png)
![Reporte Área Comercial](capturas/12-reporte-comercial.png)
![Reporte de Bajas](capturas/13-reporte-bajas.png)
![Clientes Atrasados](capturas/14-clientes-atrasados.png)
![Auditoría](capturas/15-auditoria.png)

> Los reportes cuentan los pagos en el mes (hora de la Ciudad de México) en que se cobraron. El **mes en que se factura** es otro dato: aparece en Cobranza, en el historial y en Auditoría.

### 3.2 Configuración

Solo para administradores. Tiene tres pestañas.

**Catálogo de Tarifas.** Cada servicio con sus frecuencias, horarios y precios.

![Catálogo de tarifas](capturas/16-configuracion-tarifas.png)

- **Agregar Tarifa** crea una frecuencia y horario nuevos; el lápiz y la basura de cada tarifa la editan o eliminan.
- **Sin mora:** el servicio nunca cobra recargo (por ejemplo, domicilio).
- **Pago único:** el servicio se cobra por paquete de sesiones y no genera mensualidad.
- **Inscripción $:** inscripción propia del servicio. Vacío usa la cuota general de Reglas Operativas; con `0`, el servicio no cobra inscripción.
- **Cambiar un precio no modifica lo que ya paga cada paciente**: cada paciente conserva su precio pactado. Solo cambia el catálogo para altas nuevas.

**Reglas Operativas.** El recargo por mora (%), los días hábiles de gracia, las semanas de adeudo para dar de baja, el descuento trimestral y la cuota general de inscripción.

![Reglas operativas](capturas/17-configuracion-reglas.png)

**Cuentas de Personal.** Altas, cambios de rol, activar o desactivar cuentas y contraseñas nuevas.

![Cuentas de personal](capturas/18-configuracion-usuarios.png)

- Roles: Administrador, Staff y Contabilidad (solo lectura).
- Una cuenta desactivada ya no puede entrar. No puedes quitarte a ti mismo el rol de administrador ni desactivar tu propia cuenta.
- Una cuenta bloqueada por intentos fallidos muestra **Bloqueado hasta HH:MM** (como en la captura) y un candado naranja para **Desbloquear**. Ponerle una contraseña nueva a alguien también lo desbloquea.
- Conviene tener **dos administradores**, por si uno olvida su contraseña.

### 3.3 Cada mes

El día 1 de cada mes el sistema genera automáticamente las mensualidades de los pacientes activos (los servicios por sesiones no generan mensualidad). No hay que hacer nada.

---

## 4. Contabilidad (solo lectura)

Con este rol puedes ver **Cobranza**, **Pacientes**, **Conciliación** (las transferencias y la hoja del CRM) y todos los **Reportes**, con buscador, orden y filtros de mes. No aparecen los botones para cobrar, editar, aprobar, guardar la hoja ni la Configuración.

Para exportar la bitácora, entra a **Reportes → Auditoría**, elige el mes y pulsa **Exportar CSV**.

---

## 5. Preguntas frecuentes

**¿Por qué un paciente tiene el Cobrar apagado?** Porque no tiene cargos pendientes.

**Cobré a la persona equivocada.** Un administrador puede **anular el pago** desde el historial de pagos del paciente; los cargos vuelven a quedar pendientes y se cobran de nuevo a quien corresponde.

**La transferencia ya llegó al banco, pero el paciente sigue como "pendiente".** Falta aprobarla en **Conciliación → Transferencias pendientes**.

**Un paciente ya no debe mora porque tiene descuento.** Si el precio pactado del paciente es menor al del catálogo, el sistema entiende que tiene un descuento de dirección y no le cobra mora (regla que se activa o apaga en Reglas Operativas).

**Pegué en la hoja y se cortó un texto.** Cada celda admite hasta 300 caracteres.

**El recibo no cabe o se imprime en dos hojas.** En la ventana de impresión, elige tamaño **Carta**, márgenes **Predeterminados** y desactiva "Encabezados y pies de página". Si sigue mal, avisa al administrador.

**¿Cuándo cambia el mes en los reportes?** A la medianoche, hora de la Ciudad de México. Ver [zona-horaria.md](zona-horaria.md) para un caso especial entre las 23:00 y las 24:00.
