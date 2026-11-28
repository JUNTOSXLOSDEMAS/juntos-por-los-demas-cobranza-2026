import { describe, expect, it } from 'vitest';
import { accountChangeError, isSameRole, roleChangeError } from './role-changes';

const direccion = { id: 'd1', role: 'DIRECCION' as const };
const sistemas = { id: 's1', role: 'SISTEMAS' as const };

describe('cambios de rol en Cuentas de Personal', () => {
  it('nadie cambia su propio rol', () => {
    expect(roleChangeError({ actor: sistemas, targetId: 's1', targetCurrentRole: 'SISTEMAS', newRole: 'DIRECCION' })).toMatch(/propio rol/);
    expect(roleChangeError({ actor: direccion, targetId: 'd1', targetCurrentRole: 'DIRECCION', newRole: 'SISTEMAS' })).toMatch(/propio rol/);
  });

  it('Sistemas no da el rol de Direccion, ni al crear ni al editar', () => {
    expect(roleChangeError({ actor: sistemas, targetId: null, newRole: 'DIRECCION' })).toMatch(/Solo Dirección/);
    expect(roleChangeError({ actor: sistemas, targetId: 'u2', targetCurrentRole: 'ATENCION', newRole: 'DIRECCION' })).toMatch(/Solo Dirección/);
  });

  it('Sistemas tampoco quita el rol de Direccion (aunque la cuenta conserve el rol anterior ADMIN)', () => {
    expect(roleChangeError({ actor: sistemas, targetId: 'u2', targetCurrentRole: 'DIRECCION', newRole: 'ATENCION' })).toMatch(/Solo Dirección/);
    expect(roleChangeError({ actor: sistemas, targetId: 'u2', targetCurrentRole: 'ADMIN', newRole: 'SISTEMAS' })).toMatch(/Solo Dirección/);
  });

  it('Sistemas si administra los demas roles, y Direccion todos los de otras cuentas', () => {
    expect(roleChangeError({ actor: sistemas, targetId: null, newRole: 'FINANZAS' })).toBeNull();
    expect(roleChangeError({ actor: sistemas, targetId: 'u2', targetCurrentRole: 'STAFF', newRole: 'COMERCIAL' })).toBeNull();
    expect(roleChangeError({ actor: direccion, targetId: 'u2', targetCurrentRole: 'ATENCION', newRole: 'DIRECCION' })).toBeNull();
    expect(roleChangeError({ actor: direccion, targetId: 'u2', targetCurrentRole: 'DIRECCION', newRole: 'SISTEMAS' })).toBeNull();
  });

  it('la contraseña o la activacion de una cuenta de Direccion solo la cambia Direccion', () => {
    expect(accountChangeError({ actor: sistemas, targetId: 'u2', targetCurrentRole: 'DIRECCION' })).toMatch(/Solo Dirección/);
    expect(accountChangeError({ actor: sistemas, targetId: 'u2', targetCurrentRole: 'ADMIN' })).toMatch(/Solo Dirección/);
    expect(accountChangeError({ actor: direccion, targetId: 'u2', targetCurrentRole: 'DIRECCION' })).toBeNull();
    expect(accountChangeError({ actor: sistemas, targetId: 'u2', targetCurrentRole: 'ATENCION' })).toBeNull();
    // cada quien cambia su propia contraseña
    expect(accountChangeError({ actor: sistemas, targetId: 's1', targetCurrentRole: 'SISTEMAS' })).toBeNull();
  });

  it('el rol equivalente al anterior no cuenta como cambio', () => {
    expect(isSameRole('ADMIN', 'DIRECCION')).toBe(true);
    expect(isSameRole('STAFF', 'ATENCION')).toBe(true);
    expect(isSameRole('ATENCION', 'ATENCION')).toBe(true);
    expect(isSameRole('STAFF', 'COMERCIAL')).toBe(false);
    expect(isSameRole('INVENTADO', 'ATENCION')).toBe(false);
  });
});
