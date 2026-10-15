import type { Prisma } from '@prisma/client';

// Reglas del saldo de sesiones que tocan la base. Va fuera de los archivos "use server"
// para que estos helpers no queden expuestos como acciones publicas.

// una compra cuenta solo cuando su cargo esta pagado Y el pago esta confirmado (una transferencia
// pendiente no cuenta hasta aprobarse); las sesiones tomadas y los ajustes no tienen cargo
export const COUNTED_MOVEMENT: Prisma.SessionMovementWhereInput = {
  OR: [
    { chargeId: null },
    { charge: { status: 'PAID', paymentAllocations: { some: { payment: { status: 'COMPLETED' } } } } }
  ]
};

// el saldo siempre se recalcula de los movimientos; no hay contador que sincronizar
export async function availableSessions(tx: Prisma.TransactionClient, patientId: string) {
  const result = await tx.sessionMovement.aggregate({
    where: { patientId, ...COUNTED_MOVEMENT },
    _sum: { sessions: true }
  });
  return result._sum.sessions ?? 0;
}

// bloquea la fila del paciente hasta cerrar la transaccion: dos operaciones seguidas no pueden gastar la misma sesion
export async function lockPatient(tx: Prisma.TransactionClient, patientId: string) {
  await tx.$queryRaw`SELECT id FROM "Patient" WHERE id = ${patientId} FOR UPDATE`;
}

// el servicio por sesiones del paciente, de forma determinista si tuviera mas de uno
export const ONE_TIME_SERVICE_INCLUDE = {
  where: { service: { isOneTime: true } },
  orderBy: { startDate: 'desc' },
  take: 1,
  include: { service: true }
} satisfies Prisma.Patient$servicesArgs;
