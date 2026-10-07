// El modo demo salta la autenticacion; nunca se permite en un build de produccion
// para que un DEMO_MODE olvidado en el deploy no deje publicos los datos de pacientes.
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production';
}
