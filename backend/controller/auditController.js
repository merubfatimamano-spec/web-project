import { AuditError, readAuditTrail } from "../services/auditService.js";

export const getAuditTrail = async (req, res) => {
  try {
    const { eventId, eventCode, action, entityType, actorRole, actorId, page } = req.query;
    res.status(200).json(
      await readAuditTrail({ eventId, eventCode, action, entityType, actorRole, actorId, page })
    );
  } catch (error) {
    if (error instanceof AuditError) {
      return res.status(error.status).json({ message: error.message });
    }
    res.status(500).json({ message: "Failed to read the audit trail." });
  }
};
