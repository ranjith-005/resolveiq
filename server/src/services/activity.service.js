import { ActivityLog } from "../models/index.js";

// Every ticket change goes through here so the history has one consistent shape.
// performedBy null means the system did it.
export function logActivity({ ticketId, performedBy = null, action, previousValue = null, newValue = null, description }) {
  return ActivityLog.create({ ticketId, performedBy, action, previousValue, newValue, description });
}
