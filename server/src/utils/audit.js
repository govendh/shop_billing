import { AuditLog } from '../models/AuditLog.js';

export async function recordAudit(
  { action, entityType, entityId, user, details = {} },
  session = null
) {
  const payload = {
    action,
    entityType,
    entityId,
    userId: user?.userId || 'SYSTEM',
    userName: user?.name || 'System',
    details,
    createdAt: new Date(),
  };

  if (session) {
    const [doc] = await AuditLog.create([payload], { session });
    return doc;
  }

  return AuditLog.create(payload);
}
