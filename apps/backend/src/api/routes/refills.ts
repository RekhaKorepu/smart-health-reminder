import { Router, Request } from "express";
import { getDb } from "../../db/client";
import { replenishStock, evaluateLeadTimeAlerts } from "../../services/refillService";

export const refillRouter = Router();

function uid(req: Request): string {
  return String(req.headers["x-user-id"] ?? "anonymous");
}

// POST /medications/:id/stock/replenish - Restock/replenish quantities
refillRouter.post("/medications/:id/stock/replenish", async (req, res) => {
  try {
    const db = await getDb();
    const userId = uid(req);
    const medicationId = req.params.id;
    const addedQuantity = Number(req.body.addedQuantity || 0);

    if (addedQuantity <= 0) {
      res.status(400).json({ error: "VALIDATION_ERROR", message: "Added quantity must be greater than 0." });
      return;
    }

    const updatedMed = await replenishStock(db, medicationId, userId, addedQuantity);
    res.json(updatedMed);
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});

// GET /refills/active - Fetch unresolved stock warning alerts for user
refillRouter.get("/active", async (req, res) => {
  try {
    const db = await getDb();
    const userId = uid(req);

    // Evaluate lead times before return to trigger any potential proactive warning alerts
    await evaluateLeadTimeAlerts(db, userId);

    const activeAlerts = await db
      .collection("refill_events")
      .find({ user_id: userId, status: { $in: ["PENDING", "NOTIFIED"] } })
      .toArray();

    const normalized = await Promise.all(
      activeAlerts.map(async (doc) => {
        const med = await db.collection("medications").findOne({ id: doc.medication_id });
        return {
          id: doc.id,
          medicationId: doc.medication_id,
          medicationName: med ? med.name : "Unknown Medication",
          remainingStock: doc.remaining_stock,
          threshold: doc.threshold,
          expectedRunOutDate: doc.expected_run_out_date,
          status: doc.status,
          createdAtUtc: doc.created_at_utc,
        };
      })
    );

    res.json(normalized);
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});

// POST /refills/:id/acknowledge - Mark warning alert as acknowledged (status: NOTIFIED)
refillRouter.post("/:id/acknowledge", async (req, res) => {
  try {
    const db = await getDb();
    const userId = uid(req);
    const alertId = req.params.id;

    const result = await db.collection("refill_events").updateOne(
      { id: alertId, user_id: userId, status: "PENDING" },
      { $set: { status: "NOTIFIED", updated_at_utc: new Date().toISOString() } }
    );

    if (result.matchedCount === 0) {
      res.status(404).json({ error: "NOT_FOUND", message: "Active alert not found or already acknowledged." });
      return;
    }

    res.json({ ok: true });
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});
