import { describe, expect, it } from 'vitest';
import { capabilitiesFor, hasPermission, isPermission, PERMISSIONS, type Permission } from './permissions';
import { normalizeRole, roleLabel, ROLES, isRole } from './roles';

// Copia a mano de la hoja "Permisos Cobranza Web.xlsx" (noviembre de 2026), en el mismo orden de
// columnas: Atn. a Clientes, Finanzas, Comercial, Direccion, Sistemas. No se importa de permissions.ts:
// si alguien cambia el mapa sin que cambie la hoja, esta prueba falla.
const COLUMNAS = ['ATENCION', 'FINANZAS', 'COMERCIAL', 'DIRECCION', 'SISTEMAS'] as const;
const HOJA: Array<[string, Permission, string]> = [
  ['Aplicar Cobro',                        'charge.apply',          'SI NO SI SI NO'],
  ['Inhabilitar Folio',                    'patient.disable',       'NO NO NO SI SI'],
  ['Solicitar eliminar un cobro',          'payment.voidRequest',   'SI NO NO SI SI'],
  ['Abrir candado para Eliminar Cobro',    'payment.voidKey',       'NO SI SI NO NO'],
  ['Nuevo Paciente',                       'patient.create',        'SI SI SI SI SI'],
  ['Solicitar Baja de Paciente',           'baja.request',          'SI NO NO SI SI'],
  ['Permiso para Consiliar',               'conciliation.manage',   'NO SI NO SI NO'],
  ['Rollback a consolidaciones',           'conciliation.rollback', 'NO NO NO NO SI'],
];

describe('matriz de la hoja de permisos', () => {
  it.each(HOJA)('%s', (_nombre, permiso, fila) => {
    const esperado = fila.split(' ').map(v => v === 'SI');
    const real = COLUMNAS.map(rol => hasPermission(rol, permiso));
    expect(real).toEqual(esperado);
  });

  it('"Abrir candado para Baja": Finanzas verifica el CRM y Comercial el Drive', () => {
    expect(COLUMNAS.filter(rol => hasPermission(rol, 'baja.verifyCrm'))).toEqual(['FINANZAS']);
    expect(COLUMNAS.filter(rol => hasPermission(rol, 'baja.verifyDrive'))).toEqual(['COMERCIAL']);
  });

  it('"Edición de Folio" no la tiene nadie: no existe un permiso para editar el folio', () => {
    expect(Object.keys(PERMISSIONS).some(p => p.toLowerCase().includes('folio'))).toBe(false);
  });

  it('la mora solo la autorizan Finanzas y Comercial (cronograma del 26 de noviembre)', () => {
    expect(COLUMNAS.filter(rol => hasPermission(rol, 'lateFee.key'))).toEqual(['FINANZAS', 'COMERCIAL']);
  });
});

describe('Finanzas tiene los mismos permisos que Contabilidad', () => {
  // Contabilidad solo consultaba: no cobraba, no editaba pacientes ni cargos y no configuraba
  it('no cobra, no edita pacientes, no da de baja ni configura', () => {
    for (const permiso of ['charge.apply', 'patient.edit', 'patient.specialPrice', 'baja.request', 'patient.reactivate', 'settings.manage', 'discount.uncapped', 'lateFee.waiveDirect', 'payment.voidDirect'] as Permission[]) {
      expect(hasPermission('FINANZAS', permiso), permiso).toBe(false);
    }
  });

  it('solo suma lo que la hoja y el cronograma le dan', () => {
    const suyos = (Object.keys(PERMISSIONS) as Permission[]).filter(p => hasPermission('FINANZAS', p)).sort();
    expect(suyos).toEqual(['baja.verifyCrm', 'cash.verify', 'conciliation.manage', 'lateFee.key', 'patient.create', 'payment.voidKey'].sort());
  });
});

describe('roles anteriores a la matriz', () => {
  it('se tratan como su rol nuevo mientras no se corra el SQL 014', () => {
    expect(normalizeRole('ADMIN')).toBe('DIRECCION');
    expect(normalizeRole('STAFF')).toBe('ATENCION');
    expect(normalizeRole('CONTABILIDAD')).toBe('FINANZAS');
    for (const rol of ROLES) expect(normalizeRole(rol)).toBe(rol);
  });

  it('Administrador conserva lo que podia hacer: cobrar, conciliar, configurar y descontar sin tope', () => {
    for (const permiso of ['charge.apply', 'conciliation.manage', 'settings.manage', 'discount.uncapped', 'lateFee.waiveDirect', 'payment.voidDirect'] as Permission[]) {
      expect(hasPermission('ADMIN', permiso), permiso).toBe(true);
    }
  });

  it('Staff conserva cobrar y dar de baja, pero ya no concilia (la hoja no se lo da a Atn. a Clientes)', () => {
    expect(hasPermission('STAFF', 'charge.apply')).toBe(true);
    expect(hasPermission('STAFF', 'baja.request')).toBe(true);
    expect(hasPermission('STAFF', 'conciliation.manage')).toBe(false);
    expect(hasPermission('STAFF', 'settings.manage')).toBe(false);
  });

  it('un rol anterior no se puede asignar de nuevo, pero su etiqueta se sigue mostrando', () => {
    for (const viejo of ['ADMIN', 'STAFF', 'CONTABILIDAD']) expect(isRole(viejo)).toBe(false);
    expect(roleLabel('ADMIN')).toBe('Administrador');
    expect(roleLabel('ATENCION')).toBe('Atn. a Clientes');
    expect(roleLabel('DIRECCION')).toBe('Dirección');
  });
});

describe('roles desconocidos', () => {
  it('no tienen ningun permiso', () => {
    for (const rol of ['', 'SUPERADMIN', 'admin', 'direccion', 'constructor', '__proto__', null, undefined]) {
      expect(normalizeRole(rol)).toBeNull();
      for (const permiso of Object.keys(PERMISSIONS) as Permission[]) {
        expect(hasPermission(rol, permiso), `${String(rol)} → ${permiso}`).toBe(false);
      }
    }
  });

  it('isPermission no acepta nombres inventados ni propiedades de objeto', () => {
    expect(isPermission('charge.apply')).toBe(true);
    for (const valor of ['', 'charge', 'toString', '__proto__', 1, null]) expect(isPermission(valor)).toBe(false);
  });
});

describe('capabilitiesFor', () => {
  it('calcula los si/no de las pantallas a partir del rol', () => {
    expect(capabilitiesFor('FINANZAS')).toEqual({
      applyCharge: false, createPatient: true, editPatient: false, requestBaja: false,
      manageConciliation: true, manageSettings: false, waiveLateFee: false, voidPayments: false,
    });
    expect(capabilitiesFor('SISTEMAS')).toMatchObject({ applyCharge: false, editPatient: true, manageSettings: true, voidPayments: true });
    expect(Object.values(capabilitiesFor('INVENTADO')).every(v => v === false)).toBe(true);
  });
});
