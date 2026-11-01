import { toast } from 'sonner';

// Resultado de las acciones del servidor: { success: true, ... } o { success: false, error }
type ActionResult = { success: boolean };

export const NETWORK_ERROR = 'No se pudo completar. Revisa tu conexión e inténtalo de nuevo.';

/**
 * Ejecuta una accion del servidor y avisa el resultado con un aviso (toast). Nunca lanza error:
 * si la llamada falla (sin red, sesion vencida) regresa null, asi el boton que esperaba la
 * respuesta no se queda trabado. Regresa la respuesta solo si salio bien.
 */
export async function runAction<T extends ActionResult>(
  action: () => Promise<T>,
  options: { success?: string } = {}
): Promise<T | null> {
  try {
    const res = await action();
    if (!res.success) {
      const error = (res as { error?: unknown }).error;
      toast.error(typeof error === 'string' && error ? error : 'Ocurrió un error.');
      return null;
    }
    if (options.success) toast.success(options.success);
    return res;
  } catch {
    toast.error(NETWORK_ERROR);
    return null;
  }
}
