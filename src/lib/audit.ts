import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

export type AuditEntry = {
  entity: string;
  entityId: string;
  action: string;
  actor: { id: string | null; name: string };
  data?: Prisma.InputJsonValue;
};

// anota una accion sensible en la bitacora. Se llama dentro de la misma transaccion que el cambio:
// si el cambio se revierte, la nota tambien
export function logAudit(db: Db, entry: AuditEntry) {
  return db.auditLog.create({
    data: {
      entity: entry.entity,
      entityId: entry.entityId,
      action: entry.action,
      actorId: entry.actor.id,
      actorName: entry.actor.name,
      data: entry.data,
    },
  });
}
