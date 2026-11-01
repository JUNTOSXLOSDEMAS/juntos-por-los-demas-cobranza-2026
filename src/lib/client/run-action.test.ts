import { beforeEach, describe, expect, it, vi } from 'vitest';

const { success, error } = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success, error } }));

import { NETWORK_ERROR, runAction } from './run-action';

describe('runAction', () => {
  beforeEach(() => { success.mockClear(); error.mockClear(); });

  it('si sale bien regresa la respuesta y avisa en verde cuando se pide', async () => {
    const res = await runAction(async () => ({ success: true as const, id: 7 }), { success: 'Guardado' });
    expect(res).toEqual({ success: true, id: 7 });
    expect(success).toHaveBeenCalledWith('Guardado');
    expect(error).not.toHaveBeenCalled();
  });

  it('si sale bien y no se pide aviso, no avisa', async () => {
    await runAction(async () => ({ success: true }));
    expect(success).not.toHaveBeenCalled();
  });

  it('si el servidor rechaza, avisa su mensaje en rojo y regresa null', async () => {
    const res = await runAction(async () => ({ success: false, error: 'El descuento es inválido.' }));
    expect(res).toBeNull();
    expect(error).toHaveBeenCalledWith('El descuento es inválido.');
  });

  it('si rechaza sin mensaje usa uno general', async () => {
    await runAction(async () => ({ success: false }));
    expect(error).toHaveBeenCalledWith('Ocurrió un error.');
  });

  it('si la llamada falla (sin red) no lanza error: avisa y regresa null', async () => {
    const res = await runAction(async () => { throw new Error('fetch failed'); });
    expect(res).toBeNull();
    expect(error).toHaveBeenCalledWith(NETWORK_ERROR);
  });
});
