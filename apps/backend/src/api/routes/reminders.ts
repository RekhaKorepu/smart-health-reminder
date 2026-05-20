import { Router, Request } from "express";
import { getDb } from "../../db/client";
import { runReminderEscalation } from "../../services/reminderEngine";

export const reminderRouter = Router();

// POST /reminders/evaluate-escalations - Background task executor manual trigger
reminderRouter.post("/evaluate-escalations", async (req, res) => {
  try {
    const db = await getDb();
    const result = await runReminderEscalation(db);
    res.json({
      ok: true,
      message: `Processed ${result.processedCount} reminders, advanced/escalated ${result.escalatedCount}.`,
      ...result
    });
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});

// GET /reminders/:eventId/attempts - Retrieve attempt logs for a dose/refill event
reminderRouter.get("/:eventId/attempts", async (req, res) => {
  try {
    const db = await getDb();
    const eventId = req.params.eventId;

    const attempts = await db
      .collection("delivery_attempts")
      .find({ reminder_event_id: eventId })
      .sort({ attempt_no: 1 })
      .toArray();

    const normalized = attempts.map((doc) => ({
      id: doc.id,
      reminderEventId: doc.reminder_event_id,
      channel: doc.channel,
      attemptNo: doc.attempt_no,
      status: doc.status,
      providerId: doc.provider_id,
      providerResponse: doc.provider_response,
      dispatchedAtUtc: doc.dispatched_at_utc,
      completedAtUtc: doc.completed_at_utc,
    }));

    res.json(normalized);
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});
