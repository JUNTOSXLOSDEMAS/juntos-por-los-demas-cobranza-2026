// Escenas de la guia de uso: cada una recorre un caso de practica (ver prisma/mock-data/capacitacion.ts)
// y toma las capturas de sus pasos. El orden importa: algunas usan lo que dejo la anterior.

const COBRANZA = '/dashboard/cobranza';
const PACIENTES = '/dashboard/pacientes';
const CONCILIACION = '/dashboard/conciliacion';
const CONFIGURACION = '/dashboard/configuracion';

const DIALOGO = { css: '[role=dialog]' };
const BUSCAR_COBRANZA = { placeholder: 'Buscar por folio, nombre, servicio, mes o estado' };
const BUSCAR_PACIENTES = { placeholder: 'Buscar por folio, nombre o servicio' };

// fila de la tabla (escritorio) o tarjeta (celular) de un paciente: la mas chica que contiene su nombre
const fila = (nombre) => ({ css: 'tr, article', textHas: nombre, exact: true });

async function buscar(page, texto, campo = BUSCAR_COBRANZA) {
  await page.type(campo, texto);
  await page.settle(500);
}

// abre una lista desplegable y elige la opcion
async function elegir(page, lista, opcion) {
  await page.click(lista);
  await page.click({ css: '[role=option]', ...opcion });
}

// marca todos los cargos de la ventana de cobro (los que aun no vencen vienen sin marcar)
const SIN_MARCAR = '[role=dialog] [role=checkbox]:not([aria-checked=true]):not([data-checked])';
async function marcarCargos(page) {
  for (let i = 0; i < 10; i++) {
    if (!(await page.eval(`!!document.querySelector(${JSON.stringify(SIN_MARCAR)})`))) return;
    await page.click({ css: SIN_MARCAR });
  }
}

async function abrirCobro(page, nombre) {
  await page.goto(COBRANZA);
  await buscar(page, nombre.replace('PRUEBA ', ''));
  await page.click({ text: 'Cobrar', within: fila(nombre) });
  await page.waitText(`Registrar Pago - ${nombre}`);
}

async function guardarPago(page) {
  await page.click({ text: 'Guardar Pago' });
  await page.waitText('¡Cobro Registrado!');
  await page.click({ text: 'Cerrar', within: DIALOGO });
  await page.settle(600);
}

// intentos de entrada con contraseña equivocada, como haria alguien que la olvido
async function intentosFallidos(base, username, veces) {
  for (let i = 0; i < veces; i++) {
    const r = await fetch(`${base}/api/auth/csrf`);
    const { csrfToken } = await r.json();
    const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    await fetch(`${base}/api/auth/callback/credentials`, {
      method: 'POST', redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
      body: new URLSearchParams({ csrfToken, username, password: `equivocada-${i}` }),
    });
  }
}

const TSV_CRM = [
  'Fecha\tPaciente\tConcepto\tMonto',
  '03/01/2025\tPRUEBA Ana Torres\tMensualidad enero\t2825',
  '05/01/2025\tPRUEBA Bruno Díaz\tMensualidad enero\t3470',
  '10/01/2025\tPRUEBA Carla Ruiz\tInscripción\t1700',
].join('\n');

export const SCENES = [
  // ---------------- Entrar y Cobranza ----------------
  {
    id: 'login', titulo: 'Pantalla de inicio de sesión', medidas: ['escritorio', 'celular'],
    async run({ page, anonymous, shot }) {
      await anonymous();
      await page.goto('/login');
      await page.highlight({ text: 'Iniciar Sesión' });
      await shot('r01-login', 'Inicio de sesión');
    },
  },
  {
    id: 'cobranza', titulo: 'Control de Cobranza y buscador', medidas: ['escritorio', 'tablet', 'celular'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await shot('r02-cobranza', 'Control de Cobranza');
      await buscar(page, 'PRUEBA');
      await page.highlight(BUSCAR_COBRANZA);
      await shot('r02-cobranza-buscar', 'Buscar pacientes: escribe parte del nombre');
    },
  },
  {
    // va antes de los cobros: C02, C05 y C08 les cambian el estado a estos pacientes
    id: 'estados', titulo: 'C19 Leer los estados de pago (PRUEBA Hugo Mora, Bruno Díaz y Elena Soto)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await buscar(page, 'Hugo Mora');
      await page.highlight({ textStarts: 'Atraso', within: fila('PRUEBA Hugo Mora'), exact: true });
      await shot('r17-estado-atraso', 'Debe la mensualidad de este mes: el color cambia según el día del mes');
      await page.goto(COBRANZA);
      await buscar(page, 'Bruno Díaz');
      await page.highlight({ text: 'Suspendido (Adeudo)', within: fila('PRUEBA Bruno Díaz'), exact: true });
      await shot('r17-estado-suspendido', 'Mensualidad vencida de un mes anterior: sigue activo, solo la insignia lo avisa');
      await page.goto(COBRANZA);
      await buscar(page, 'Elena Soto');
      await page.highlight({ text: 'Pendiente Validar', within: fila('PRUEBA Elena Soto'), exact: true });
      await shot('r17-estado-pendiente', 'Transferencia sin conciliar: Pendiente Validar, en cian');
    },
  },
  {
    id: 'cobrar', titulo: 'C01 Cobrar una mensualidad sin mora (PRUEBA Ana Torres)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await buscar(page, 'Ana Torres');
      await page.highlight({ text: 'Cobrar', within: fila('PRUEBA Ana Torres') });
      await shot('r03-cobrar-boton', 'Pulsa Cobrar en la fila del paciente');
      await page.click({ text: 'Cobrar', within: fila('PRUEBA Ana Torres') });
      await page.waitText('Registrar Pago - PRUEBA Ana Torres');
      await page.highlight({ css: '[role=checkbox]', within: DIALOGO });
      await shot('r03-cobrar-marcar', 'Marca los cargos que va a pagar');
      await marcarCargos(page);
      await page.highlight({ text: 'Guardar Pago' });
      await shot('r03-cobrar-ventana', 'Revisa el total y pulsa Guardar Pago');
      await page.captureWindowOpen();
      await page.click({ text: 'Guardar Pago' });
      await page.waitText('¡Cobro Registrado!');
      await page.highlight({ text: 'Imprimir Ticket' });
      await shot('r03-cobro-registrado', 'Cobro registrado: imprime el recibo');
      await page.click({ text: 'Imprimir Ticket' });
      const ticket = await page.lastWindowOpen();
      if (!ticket) throw new Error('No se abrió el recibo');
      await page.goto(new URL(ticket, 'http://x').pathname);
      await page.highlight({ text: 'Imprimir Comprobante' });
      await shot('r09-recibo', 'Comprobante de pago listo para imprimir en media hoja carta');
    },
  },
  {
    id: 'mora', titulo: 'C02 Cobrar con mora y elegir el método de pago (PRUEBA Bruno Díaz)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await abrirCobro(page, 'PRUEBA Bruno Díaz');
      await marcarCargos(page);
      await page.highlight({ textStarts: 'Recargos por mora', exact: true });
      await shot('r04-mora', 'La mora se suma sola a la mensualidad vencida');
      await page.click({ css: '[role=combobox]', within: DIALOGO });
      // Tarjeta ya no se ofrece: quedan Efectivo, Débito, Crédito, American Express y Transferencia
      await page.highlight({ css: '[role=option]', text: 'Débito' });
      await shot('r03-metodo', 'Elige el método de pago: efectivo, débito, crédito, American Express o transferencia');
      await page.click({ css: '[role=option]', text: 'Débito' });
      await guardarPago(page);
    },
  },
  {
    id: 'trimestral', titulo: 'C03 Tres mensualidades con descuento trimestral (PRUEBA Carla Ruiz)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await abrirCobro(page, 'PRUEBA Carla Ruiz');
      await marcarCargos(page);
      await page.highlight({ textStarts: 'Descuento Trimestral', exact: true });
      await shot('r05-trimestral', 'Con tres mensualidades aparece el descuento trimestral');
      await guardarPago(page);
    },
  },
  {
    id: 'descuento', titulo: 'C06 Descuento extra de hermanos (PRUEBA Fernanda Gil)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await abrirCobro(page, 'PRUEBA Fernanda Gil');
      await marcarCargos(page);
      await page.type({ placeholder: 'Descuento de dirección' }, '1500');
      await page.highlight({ textStarts: 'Máximo', exact: true });
      await shot('r06-descuento-tope', 'Recepción puede descontar hasta el 50% sin la mora');
      await page.type({ placeholder: 'Descuento de dirección' }, '282.50');
      await page.type({ placeholder: 'Razón del descuento' }, 'Descuento de hermanos autorizado por dirección');
      await page.highlight({ placeholder: 'Razón del descuento' });
      await shot('r06-descuento-motivo', 'Escribe el motivo: quién lo autorizó y por qué');
      await guardarPago(page);
    },
  },
  {
    id: 'transferencia', titulo: 'C04 Cobro por transferencia y aprobarlo (PRUEBA Diego Luna)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await abrirCobro(page, 'PRUEBA Diego Luna');
      await marcarCargos(page);
      await elegir(page, { css: '[role=combobox]', within: DIALOGO }, { text: 'Transferencia' });
      await page.highlight({ css: '[role=combobox]', within: DIALOGO });
      await shot('r07-transferencia', 'Cobro con método Transferencia');
      await guardarPago(page);
      await buscar(page, 'Diego Luna');
      await page.highlight({ text: 'Pendiente Validar', within: fila('PRUEBA Diego Luna'), exact: true });
      await shot('r07-pendiente', 'La transferencia queda Pendiente Validar');
      await page.goto(CONCILIACION);
      await page.highlight({ text: 'Aprobar', within: fila('PRUEBA Diego Luna') });
      await shot('r07-conciliacion', 'Conciliación: Aprobar cuando el dinero llegó al banco');
      await page.click({ text: 'Aprobar', within: fila('PRUEBA Diego Luna') });
      await page.highlight({ text: 'Sí, ya llegó' });
      await shot('r07-aprobar', 'Confirma que la transferencia ya llegó');
      await page.click({ text: 'Sí, ya llegó' });
      await page.waitGone('PRUEBA Diego Luna');
    },
  },
  {
    id: 'rechazar', titulo: 'C05 Rechazar una transferencia (PRUEBA Elena Soto)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(CONCILIACION);
      await page.click({ text: 'Rechazar', within: fila('PRUEBA Elena Soto') });
      await page.highlight({ text: 'Rechazar', within: DIALOGO });
      await shot('r07-rechazar', 'Rechazar: el cobro se cancela y la mensualidad vuelve a pendiente');
      await page.click({ text: 'Rechazar', within: DIALOGO });
      await page.waitGone('PRUEBA Elena Soto');
    },
  },
  {
    id: 'cargo-extra', titulo: 'C08 Cargo extra y borrar uno equivocado (PRUEBA Hugo Mora)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await buscar(page, 'Hugo Mora');
      await page.highlight({ label: 'Cargo extra para PRUEBA Hugo Mora' });
      await shot('r08-cargo-boton', 'El botón + agrega un cargo extra');
      await page.click({ label: 'Cargo extra para PRUEBA Hugo Mora' });
      await page.type({ placeholder: 'Inscripción 2026' }, 'Material didáctico');
      await page.type({ placeholder: '500' }, '350');
      await page.highlight({ text: 'Generar Cargo' });
      await shot('r08-cargo-extra', 'Concepto y monto del cargo extra');
      await page.click({ text: 'Generar Cargo' });
      await page.settle(1200);
      await page.click({ label: 'Cargo extra para PRUEBA Hugo Mora' });
      await page.type({ placeholder: 'Inscripción 2026' }, 'Cargo equivocado');
      await page.type({ placeholder: '500' }, '100');
      await page.click({ text: 'Generar Cargo' });
      await page.settle(1200);
      await page.click({ text: 'Cobrar', within: fila('PRUEBA Hugo Mora') });
      await page.waitText('Registrar Pago - PRUEBA Hugo Mora');
      const linea = { css: '[role=dialog] div', textHas: 'Cargo equivocado', has: '[title="Eliminar cargo extra"]', exact: true };
      await page.highlight({ label: 'Eliminar cargo extra', within: linea });
      await shot('r08-borrar', 'La basura borra un cargo extra capturado por error');
      await page.click({ label: 'Eliminar cargo extra', within: linea });
      await page.highlight({ css: '[role=dialog] button', text: 'Eliminar' });
      await shot('r08-borrar-confirmar', 'Confirma: la ventana de cobro se cierra y el cargo desaparece');
      await page.click({ css: '[role=dialog] button', text: 'Eliminar' });
      await page.settle(1500);
      // la ventana de cobro se cierra al borrar: se vuelve a abrir
      await page.click({ text: 'Cobrar', within: fila('PRUEBA Hugo Mora') });
      await page.waitText('Registrar Pago - PRUEBA Hugo Mora');
      await marcarCargos(page);
      await page.highlight({ textStarts: 'Total a Cobrar', exact: true });
      await shot('r08-total', 'Mensualidad y material en el mismo cobro');
      await guardarPago(page);
    },
  },
  {
    id: 'historial', titulo: 'C15 Historial, reimprimir y mes en que se factura (PRUEBA Ana Torres)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await buscar(page, 'Ana Torres');
      await page.highlight({ label: 'Cambiar el mes de facturación de PRUEBA Ana Torres' });
      await shot('r10-mes-boton', 'El lápiz junto al mes cambia el mes en que se factura');
      await page.click({ label: 'Cambiar el mes de facturación de PRUEBA Ana Torres' });
      await page.highlight({ label: 'Mes de facturación de PRUEBA Ana Torres' });
      await shot('r10-mes-editar', 'Elige el mes y el año, y guarda con la palomita');
      await page.click({ label: 'Guardar mes de facturación' });
      await page.settle(800);
      await page.click({ label: 'Historial de pagos de PRUEBA Ana Torres' });
      await page.waitText('Historial de Pagos - PRUEBA Ana Torres');
      await page.highlight({ text: 'Reimprimir' });
      await shot('r09-historial', 'Historial de pagos: reimprimir el recibo');
      await page.pressEscape();
    },
  },
  {
    id: 'revisar-bajas', titulo: 'C11 Revisar bajas por falta de pago (PRUEBA Karla Núñez)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await page.highlight({ textStarts: 'Revisar Bajas' });
      await shot('r14-bajas-boton', 'Revisar Bajas lista a quienes pasaron las semanas de adeudo');
      await page.click({ textStarts: 'Revisar Bajas' });
      await page.waitText('Revisar Bajas por Falta de Pago');
      await page.click({ css: '[role=checkbox]', within: { css: '[role=dialog] *', textHas: 'PRUEBA Karla Núñez', has: '[role=checkbox]', exact: true } });
      await elegir(page, { css: '[role=combobox]', within: DIALOGO }, { text: 'Falta de pago' });
      await page.highlight({ textStarts: 'Suspender (' });
      await shot('r14-bajas-modal', 'Marca SOLO al paciente que corresponde, elige el motivo y suspende');
      await page.click({ textStarts: 'Suspender (' });
      await page.settle(1500);
      await buscar(page, 'Karla Núñez');
      await page.highlight({ text: 'Suspendido (Adeudo)', within: fila('PRUEBA Karla Núñez'), exact: true });
      await shot('r14-suspendida', 'El paciente queda Suspendido (Adeudo); se le puede seguir cobrando');
    },
  },
  {
    id: 'reactivar', titulo: 'C11 Reactivar a un paciente (PRUEBA Karla Núñez)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await buscar(page, 'Karla Núñez');
      await page.click({ label: 'Editar a PRUEBA Karla Núñez' });
      await page.waitText('Editar Paciente');
      await elegir(page, { css: '[role=combobox]', within: { css: '[role=dialog] div', textHas: 'Estado del Paciente', exact: true } }, { text: 'Activo' });
      await page.highlight({ text: 'Guardar Cambios' });
      await shot('r14-reactivar', 'Editar paciente: Estado Activo para reactivarlo');
      await page.click({ text: 'Guardar Cambios' });
      await page.settle(1200);
    },
  },
  {
    id: 'pacientes', titulo: 'Directorio de pacientes', medidas: ['escritorio', 'tablet', 'celular'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(PACIENTES);
      await page.highlight({ text: 'Nuevo Paciente' });
      await shot('r11-pacientes', 'Directorio de pacientes');
    },
  },
  {
    id: 'alta', titulo: 'C14 Alta de un paciente de natación (PRUEBA Mariana Cruz)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(PACIENTES);
      await page.click({ text: 'Nuevo Paciente' });
      await page.waitText('Alta de Paciente');
      await page.type({ placeholder: 'Ej. Juan Pérez López' }, 'PRUEBA Mariana Cruz');
      await elegir(page, { css: '[role=combobox]', within: { css: '[role=dialog] div', textHas: 'Servicio a Inscribir', exact: true } }, { text: 'NATACIÓN INDIVIDUAL' });
      await page.click({ css: '[role=combobox]', within: { css: '[role=dialog] div', textHas: 'Frecuencia y Horario', exact: true } });
      await page.click({ css: '[role=option]' });
      await page.highlight({ text: 'Registrar Paciente' });
      await shot('r11-alta', 'Alta: nombre, servicio, modalidad e inscripción');
      await page.click({ text: 'Registrar Paciente' });
      await page.settle(1500);
      await page.goto(COBRANZA);
      await buscar(page, 'Mariana Cruz');
      await page.highlight({ css: 'tr, article', textHas: 'PRUEBA Mariana Cruz', exact: true });
      await shot('r11-alta-cobranza', 'El paciente nuevo aparece en Cobranza con su inscripción por cobrar');
    },
  },
  {
    id: 'sesiones', titulo: 'C09 Fisioterapia: comprar un paquete y registrar una sesión (PRUEBA Irene Vega)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(PACIENTES);
      await buscar(page, 'Irene Vega', BUSCAR_PACIENTES);
      await page.highlight({ textHas: 'sesiones', within: fila('PRUEBA Irene Vega') });
      await shot('r12-sesiones-boton', 'El botón azul muestra el saldo de sesiones');
      await page.click({ textHas: 'sesiones', within: fila('PRUEBA Irene Vega') });
      await page.waitText('Sesiones - PRUEBA Irene Vega');
      if (!(await page.eval(`!!document.querySelector('[role=dialog] select')`))) await page.click({ textHas: 'Comprar', within: DIALOGO });
      await page.selectNative({ css: '[role=dialog] select' }, 'Bloque 5', { notHas: 'convenio' });
      await page.highlight({ css: '[role=dialog] select' });
      await shot('r12-paquete', 'Elige el paquete en la lista');
      await page.highlight({ text: 'Comprar y cobrar' });
      await shot('r12-comprar', 'Elige el paquete y pulsa Comprar y cobrar');
      await page.click({ text: 'Comprar y cobrar' });
      await page.waitText('Registrar Pago');
      await marcarCargos(page);
      await guardarPago(page);
      await page.goto(PACIENTES);
      await buscar(page, 'Irene Vega', BUSCAR_PACIENTES);
      await page.click({ textHas: 'sesiones', within: fila('PRUEBA Irene Vega') });
      await page.waitText('Sesiones - PRUEBA Irene Vega');
      await page.click({ textHas: 'Registrar', within: DIALOGO });
      await page.type({ placeholder: 'Ej. visita del martes' }, 'Sesión de práctica');
      await page.highlight({ text: 'Confirmar', within: DIALOGO });
      await shot('r12-registrar', 'Registrar sesión resta una del saldo');
      await page.click({ text: 'Confirmar', within: DIALOGO });
      await page.settle(1200);
      await shot('r12-saldo', 'Saldo e historial de movimientos');
      await page.pressEscape();
    },
  },
  {
    id: 'beca-staff', titulo: 'C10 Recepción no puede poner una beca al 100% (PRUEBA Javier Ríos)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await buscar(page, 'Javier Ríos');
      await page.click({ label: 'Editar a PRUEBA Javier Ríos' });
      await page.waitText('Editar Paciente');
      await page.type({ css: '#customPrice' }, '0');
      await page.click({ text: 'Guardar Cambios' });
      await page.settle(1200);
      await shot('r11-beca-recepcion', 'Un precio menor a $1 solo lo pone un administrador');
      await page.pressEscape();
    },
  },
  {
    id: 'baja', titulo: 'C12 Baja definitiva con motivo (PRUEBA Nicolás Paz)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(PACIENTES);
      await buscar(page, 'Nicolás Paz', BUSCAR_PACIENTES);
      await page.highlight({ label: 'Dar de baja a PRUEBA Nicolás Paz' });
      await shot('r14-baja-boton', 'La basura da de baja al paciente');
      await page.click({ label: 'Dar de baja a PRUEBA Nicolás Paz' });
      await page.waitText('Baja definitiva');
      await elegir(page, { css: '[role=combobox]', within: DIALOGO }, { text: 'Vacaciones' });
      await page.highlight({ text: 'Dar de baja', within: DIALOGO });
      await shot('r14-baja-motivo', 'Elige el motivo de la baja (es obligatorio)');
      await page.click({ text: 'Dar de baja', within: DIALOGO });
      await page.settle(1200);
    },
  },
  {
    id: 'hoja-crm', titulo: 'C16 Hoja del CRM: pegar desde Excel (enero 2025)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(CONCILIACION);
      await page.click({ text: 'Hoja del CRM' });
      await page.settle(1200);
      await page.selectNative({ css: 'select[name=m]' }, 'Enero');
      await page.selectNative({ css: 'select[name=y]' }, '2025');
      await page.highlight({ text: 'Ver' });
      await shot('r15-mes', 'Elige el mes y pulsa Ver');
      await page.click({ text: 'Ver' });
      await page.settle(1500);
      await page.paste({ css: 'table tbody td input', nth: 0, exact: true }, TSV_CRM);
      await page.highlight({ text: 'Guardar' });
      await shot('r15-hoja', 'Pega lo copiado de Excel y pulsa Guardar');
      await page.click({ text: 'Guardar' });
      await page.settle(1500);
    },
  },

  {
    id: 'consulta', titulo: 'C17 Consulta Médica cobrada a «Juntos por un Caminar» (nombre PRUEBA Rosa Medina)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await page.highlight({ text: 'Consulta Médica' });
      await shot('r18-consulta-boton', 'El botón Consulta Médica está en el encabezado de Cobranza');
      await page.click({ text: 'Consulta Médica' });
      await page.waitText('Nueva Consulta Médica');
      // el nombre debe empezar con PRUEBA y un espacio: asi el borrado de la practica reconoce este cargo
      await page.type({ placeholder: 'Ej. María López' }, 'PRUEBA Rosa Medina');
      await page.highlight({ text: 'Generar y cobrar' });
      await shot('r18-consulta-nombre', 'Se anota el nombre y se genera el cargo con el precio del catálogo');
      await page.click({ text: 'Generar y cobrar' });
      await page.waitText('Registrar Pago - Juntos por un Caminar');
      await marcarCargos(page);
      await page.highlight({ text: 'Guardar Pago' });
      await shot('r18-consulta-cobro', 'La consulta se cobra en la ventana de siempre');
      await guardarPago(page);
      await page.goto('/dashboard/reportes/consultas-medicas');
      await page.settle(800);
      await shot('r18-consulta-reporte', 'El reporte Consultas Médicas muestra el cobro con el nombre anotado');
    },
  },
  {
    id: 'baja-cobranza', titulo: 'C18 Baja desde Cobranza con el bote de basura (PRUEBA Rosa Núñez)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await buscar(page, 'Rosa Núñez');
      await page.highlight({ label: 'Dar de baja a PRUEBA Rosa Núñez' });
      await shot('r19-baja-cobranza-boton', 'El bote de basura también está en Cobranza');
      await page.click({ label: 'Dar de baja a PRUEBA Rosa Núñez' });
      await page.waitText('Baja definitiva');
      await elegir(page, { css: '[role=combobox]', within: DIALOGO }, { text: 'Precios altos' });
      await page.highlight({ text: 'Dar de baja', within: DIALOGO });
      await shot('r19-baja-cobranza-motivo', 'Elige el motivo de la baja (es obligatorio)');
      await page.click({ text: 'Dar de baja', within: DIALOGO });
      await page.settle(1200);
      await page.highlight({ text: 'Baja Definitiva', within: fila('PRUEBA Rosa Núñez'), exact: true });
      await shot('r19-baja-cobranza-listo', 'El paciente queda en Baja Definitiva');
    },
  },
  {
    id: 'domicilio', titulo: 'C20 Fisioterapia a domicilio: Imposibilidad de Pago (PRUEBA Tomás Ruiz)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(PACIENTES);
      await buscar(page, 'Tomás Ruiz', BUSCAR_PACIENTES);
      await page.click({ textHas: 'sesiones', within: fila('PRUEBA Tomás Ruiz') });
      await page.waitText('Sesiones - PRUEBA Tomás Ruiz');
      // domicilio no tiene paquetes que elegir: se compra una sesion con la cantidad que ya trae
      await page.click({ text: 'Comprar sesiones' });
      await page.click({ text: 'Comprar y cobrar' });
      await page.waitText('Registrar Pago');
      await marcarCargos(page);
      await guardarPago(page);
      await page.goto(PACIENTES);
      await buscar(page, 'Tomás Ruiz', BUSCAR_PACIENTES);
      await page.click({ textHas: 'sesiones', within: fila('PRUEBA Tomás Ruiz') });
      await page.waitText('Sesiones - PRUEBA Tomás Ruiz');
      await page.click({ textHas: 'Registrar', within: DIALOGO });
      await page.type({ placeholder: 'Ej. visita del martes' }, 'Visita de práctica');
      await page.click({ text: 'Confirmar', within: DIALOGO });
      await page.settle(1200);
      await page.highlight({ text: 'Imposibilidad de Pago', within: DIALOGO, exact: true });
      await shot('r20-imposibilidad', 'En domicilio la sesión restada dice Imposibilidad de Pago, no Sesión tomada');
      await page.pressEscape();
    },
  },

  // ---------------- Administracion ----------------
  {
    id: 'perdonar', titulo: 'A01 Perdonar la mora (PRUEBA Olga Ramos)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('direccion');
      await abrirCobro(page, 'PRUEBA Olga Ramos');
      await marcarCargos(page);
      await page.highlight({ label: 'Perdonar la mora' });
      await shot('a01-perdonar-boton', 'El botón de porcentaje perdona la mora de ese cargo');
      await page.click({ label: 'Perdonar la mora' });
      await page.highlight({ textStarts: 'Mora perdonada', exact: true });
      await shot('a01-perdonada', 'La mora perdonada se resta del total');
      await guardarPago(page);
    },
  },
  {
    id: 'anular', titulo: 'A02 Anular un pago (PRUEBA Luis Ortega)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('direccion');
      await page.goto(COBRANZA);
      await buscar(page, 'Luis Ortega');
      await page.click({ label: 'Historial de pagos de PRUEBA Luis Ortega' });
      await page.waitText('Historial de Pagos - PRUEBA Luis Ortega');
      await page.highlight({ textStarts: 'Anular', within: DIALOGO });
      await shot('a02-historial', 'Solo un administrador ve el botón para anular un pago');
      await page.click({ textStarts: 'Anular', within: DIALOGO });
      await page.highlight({ css: 'button', text: 'Anular pago', nth: 0 });
      await shot('a02-confirmar', 'Confirma la anulación: los cargos vuelven a pendiente');
      await page.click({ css: 'button', text: 'Anular pago', nth: 0 });
      await page.settle(1500);
    },
  },
  {
    id: 'ajustar', titulo: 'A03 Ajustar el saldo de sesiones (PRUEBA Irene Vega)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('direccion');
      await page.goto(PACIENTES);
      await buscar(page, 'Irene Vega', BUSCAR_PACIENTES);
      await page.click({ textHas: 'sesiones', within: fila('PRUEBA Irene Vega') });
      await page.waitText('Sesiones - PRUEBA Irene Vega');
      await page.click({ textHas: 'Ajustar', within: DIALOGO });
      await page.type({ css: '#adjustDelta' }, '2');
      await page.type({ placeholder: 'Ej. saldo inicial' }, 'Saldo inicial de práctica');
      await page.highlight({ text: 'Aplicar ajuste' });
      await shot('a03-ajuste', 'Ajuste de saldo con motivo (solo administrador)');
      await page.click({ text: 'Aplicar ajuste' });
      await page.settle(1200);
      await page.pressEscape();
    },
  },
  {
    id: 'beca-admin', titulo: 'A04 Beca al 100% (PRUEBA Javier Ríos)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('direccion');
      await page.goto(COBRANZA);
      await buscar(page, 'Javier Ríos');
      await page.click({ label: 'Editar a PRUEBA Javier Ríos' });
      await page.waitText('Editar Paciente');
      await page.type({ css: '#customPrice' }, '0');
      await page.highlight({ css: '#customPrice' });
      await shot('a04-beca', 'Precio especial $0: beca completa, sin mensualidades');
      await page.click({ text: 'Guardar Cambios' });
      await page.settle(1200);
    },
  },
  {
    id: 'usuarios', titulo: 'A05 Usuario de práctica: alta, bloqueo y desbloqueo', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('direccion');
      await page.goto(CONFIGURACION);
      await page.click({ css: '[role=tab]', text: 'Cuentas de Personal' });
      await page.highlight({ text: 'Nuevo Usuario' });
      await shot('a05-usuarios', 'Cuentas de Personal');
      await page.click({ text: 'Nuevo Usuario' });
      await page.waitText('Nuevo Usuario');
      const inputs = await page.eval(`Array.from(document.querySelectorAll('[role=dialog] input:not([type=password])')).map(i => i.id)`);
      await page.type({ css: `[role=dialog] input#${inputs[0]}` }, 'Práctica Recepción');
      await page.type({ css: `[role=dialog] input#${inputs[1]}` }, 'practica-recepcion');
      await page.type({ css: '[role=dialog] input[type=password]' }, 'clave-de-practica-2026');
      await page.highlight({ text: 'Guardar', within: DIALOGO });
      await shot('a05-nuevo', 'Nuevo usuario: nombre, usuario, rol y contraseña');
      await page.click({ text: 'Guardar', within: DIALOGO });
      await page.settle(1500);
      await intentosFallidos(page.base, 'practica-recepcion', 5);
      await page.goto(CONFIGURACION);
      await page.click({ css: '[role=tab]', text: 'Cuentas de Personal' });
      await page.highlight({ labelStarts: 'Desbloquear la cuenta de' });
      await shot('a05-bloqueado', 'Cuenta bloqueada tras 5 intentos: el candado la desbloquea');
      await page.click({ labelStarts: 'Desbloquear la cuenta de' });
      await page.click({ text: 'Desbloquear', within: DIALOGO });
      await page.settle(1200);
    },
  },
  {
    id: 'tarifas', titulo: 'A06 Catálogo de tarifas y servicio de práctica', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('direccion');
      await page.goto(CONFIGURACION);
      await page.click({ css: '[role=tab]', text: 'Catálogo de Tarifas' });
      await page.highlight({ text: 'Nuevo Servicio' });
      await shot('a06-catalogo', 'Catálogo de Tarifas');
      await page.click({ text: 'Nuevo Servicio' });
      await page.type({ css: '[role=dialog] input', nth: 0 }, 'PRUEBA SERVICIO');
      await page.click({ css: '[role=dialog] button[type=submit]' });
      await page.settle(1500);
      await page.highlight({ text: 'Agregar Tarifa', within: { css: 'div', textHas: 'PRUEBA SERVICIO', exact: true } });
      await shot('a06-servicio', 'Servicio PRUEBA SERVICIO creado: Agregar Tarifa');
    },
  },
  {
    id: 'reglas', titulo: 'A06 Reglas operativas (solo revisar)', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('direccion');
      await page.goto(CONFIGURACION);
      await page.click({ css: '[role=tab]', text: 'Reglas Operativas' });
      await shot('a06-reglas', 'Reglas Operativas');
      if (await page.eval(`document.body.innerText.includes('Generar Cargos Faltantes')`)) {
        await page.highlight({ text: 'Generar Cargos Faltantes' });
        await shot('a07-generar', 'Generar Cargos Faltantes: mensualidades del mes a mano');
      }
    },
  },
  {
    id: 'reportes', titulo: 'A07 Reportes', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('direccion');
      const rep = [
        ['/dashboard/reportes', 'a08-ingresos', 'Reporte de Ingresos'],
        ['/dashboard/reportes/comercial', 'a08-comercial', 'Reporte Área Comercial'],
        ['/dashboard/reportes/bajas', 'a08-bajas', 'Reporte de Bajas'],
        ['/dashboard/reportes/clientes-atrasados', 'a08-atrasados', 'Clientes Atrasados'],
        ['/dashboard/reportes/consultas-medicas', 'a08-consultas', 'Consultas Médicas'],
      ];
      for (const [ruta, nombre, titulo] of rep) {
        await page.goto(ruta);
        await page.settle(800);
        await shot(nombre, titulo);
      }
      await page.goto('/dashboard/reportes/auditoria');
      await page.highlight({ text: 'Exportar CSV' });
      await shot('a08-auditoria', 'Auditoría: Exportar CSV para Excel');
    },
  },

  // ---------------- Contabilidad ----------------
  {
    id: 'contabilidad', titulo: 'K01 Contabilidad: solo consulta', medidas: ['escritorio'],
    async run({ page, as, shot }) {
      await as('contabilidad');
      await page.goto(COBRANZA);
      await shot('k01-cobranza', 'Contabilidad ve Cobranza sin botones para cambiar nada');
      await page.goto(CONCILIACION);
      await shot('k01-conciliacion', 'Conciliación en solo lectura');
    },
  },

  // ---------------- Tablet y celular ----------------
  {
    id: 'cobrar-movil', titulo: 'C13 Cobrar desde la tablet o el celular', medidas: ['tablet', 'celular'],
    async run({ page, as, shot }, medida) {
      const nombre = medida === 'celular' ? 'PRUEBA Pablo Ibarra' : 'PRUEBA Gerardo Gil';
      await as('recepcion');
      await page.goto(COBRANZA);
      await buscar(page, nombre.replace('PRUEBA ', ''));
      await page.highlight({ text: 'Cobrar', within: fila(nombre) });
      await shot('r16-cobrar-boton', 'Busca al paciente y pulsa Cobrar');
      await page.click({ text: 'Cobrar', within: fila(nombre) });
      await page.waitText(`Registrar Pago - ${nombre}`);
      await marcarCargos(page);
      await page.highlight({ text: 'Guardar Pago' });
      await shot('r16-cobrar-ventana', 'La ventana de cobro en pantalla chica');
      await guardarPago(page);
    },
  },
  {
    id: 'menu-movil', titulo: 'Menú en el celular', medidas: ['celular'],
    async run({ page, as, shot }) {
      await as('recepcion');
      await page.goto(COBRANZA);
      await page.click({ css: 'button', textHas: 'Abrir menú' });
      await shot('r16-menu', 'El menú está en el botón de las tres rayas');
      await page.pressEscape();
    },
  },
];
