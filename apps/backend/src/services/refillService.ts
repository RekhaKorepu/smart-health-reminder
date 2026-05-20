import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { Medication, MedicationSchedule, RefillEvent } from "../domain/models";

const timeSlotHours: Record<string, number> = {
  MORNING: 8,
  AFTERNOON: 13,
  EVENING: 18,
  NIGHT: 21,
};

/**
 * Precision stock run-out simulator (timezone boundary safe)
 */
export async function calculateExpectedRunOutDate(db: Db, medicationId: string): Promise<string | null> {
  const medicationDoc = await db.collection("medications").findOne({ id: medicationId, is_active: true });
  if (!medicationDoc) return null;

  const stockCount = medicationDoc.stock_count;
  if (stockCount === undefined || stockCount === null || stockCount <= 0) {
    return new Date().toISOString();
  }

  const schedulesDoc = await db
    .collection("medication_schedules")
    .find({ medication_id: medicationId, is_active: true })
    .toArray();

  if (schedulesDoc.length === 0) {
    return null;
  }

  const schedules: MedicationSchedule[] = schedulesDoc.map((s) => ({
    id: String(s.id),
    medicationId: String(s.medication_id),
    userId: String(s.user_id),
    scheduleType: s.schedule_type as "DAILY" | "WEEKLY",
    timeSlot: s.time_slot as MedicationSchedule["timeSlot"],
    customTime24h: s.custom_time_24h as string | undefined,
    weekdays: s.weekdays as number[] | undefined,
    timezone: String(s.timezone),
    graceWindowMinutes: Number(s.grace_window_minutes),
    missWindowMinutes: Number(s.miss_window_minutes),
    isActive: Boolean(s.is_active),
    createdAtUtc: String(s.created_at_utc),
    updatedAtUtc: String(s.updated_at_utc),
  }));

  const tz = medicationDoc.timezone || "UTC";
  const now = new Date();
  let currentStock = stockCount;

  // Project forward day-by-day up to 365 days
  for (let dayOffset = 0; dayOffset < 365; dayOffset++) {
    const simulatedDay = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000);
    const dateStr = formatInTimeZone(simulatedDay, tz, "yyyy-MM-dd");
    const dayOfWeek = simulatedDay.getDay(); // 0 = Sunday, 1 = Monday, etc.

    const dailySlots: Date[] = [];

    for (const schedule of schedules) {
      // Determine if schedule applies to the simulated day
      if (schedule.scheduleType === "WEEKLY" && schedule.weekdays) {
        if (!schedule.weekdays.includes(dayOfWeek)) {
          continue;
        }
      }

      const hour =
        schedule.timeSlot === "CUSTOM" && schedule.customTime24h
          ? parseInt(schedule.customTime24h.split(":")[0], 10)
          : (timeSlotHours[schedule.timeSlot] ?? 8);

      const minute =
        schedule.timeSlot === "CUSTOM" && schedule.customTime24h
          ? parseInt(schedule.customTime24h.split(":")[1], 10)
          : 0;

      const localTimeStr = `${dateStr} ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;
      const slotUtcDate = fromZonedTime(localTimeStr, tz);
      dailySlots.push(slotUtcDate);
    }

    // Sort slots chronologically
    dailySlots.sort((a, b) => a.getTime() - b.getTime());

    for (const slotTime of dailySlots) {
      // Only count future slots
      if (slotTime.getTime() > now.getTime()) {
        currentStock--;
        if (currentStock === 0) {
          return slotTime.toISOString();
        }
      }
    }
  }

  // Stock lasts longer than 365 days
  return null;
}

/**
 * Triggers a refill alert if medication stock level falls below configured threshold
 */
export async function evaluateThresholdAlerts(db: Db, userId: string, medicationId: string): Promise<void> {
  const medication = await db.collection("medications").findOne({ id: medicationId, user_id: userId, is_active: true });
  if (!medication) return;

  const stockCount = medication.stock_count;
  const threshold = medication.refill_threshold;

  if (stockCount === undefined || threshold === undefined || stockCount === null || threshold === null) {
    return;
  }

  if (stockCount <= threshold) {
    // Check if unresolved alert already exists
    const existingAlert = await db.collection("refill_events").findOne({
      medication_id: medicationId,
      status: { $in: ["PENDING", "NOTIFIED"] },
    });

    if (!existingAlert) {
      const nowISO = new Date().toISOString();
      const refillEventId = randomUUID();

      await db.collection("refill_events").insertOne({
        id: refillEventId,
        medication_id: medicationId,
        user_id: userId,
        remaining_stock: stockCount,
        threshold: threshold,
        expected_run_out_date: medication.expected_run_out_date,
        caregiver_notification_enabled: true,
        status: "PENDING",
        created_at_utc: nowISO,
        updated_at_utc: nowISO,
      });

      // Also create corresponding reminder_event to represent this in workflow and push lists
      await db.collection("reminder_events").insertOne({
        event_id: `refill-${refillEventId}`,
        event_type: "REFILL_DUE",
        path: "REFILL",
        status: "PENDING",
        user_id: userId,
        due_at_utc: nowISO,
        timezone: medication.timezone || "UTC",
        policy_id: "policy-medication-default", // Use same multi-channel retry as meds
        payload: {
          medicationId: medicationId,
          remainingStock: stockCount,
        },
        created_at_utc: nowISO,
        updated_at_utc: nowISO,
      });
    }
  }
}

/**
 * Proactively scans all active medications to trigger alerts within the configured run-out lead time
 */
export async function evaluateLeadTimeAlerts(db: Db, userId: string): Promise<void> {
  const medications = await db.collection("medications").find({ user_id: userId, is_active: true }).toArray();

  for (const medication of medications) {
    const leadDays = medication.refill_lead_time_days;
    const runOutStr = medication.expected_run_out_date;

    if (!leadDays || !runOutStr) continue;

    const daysRemaining = (new Date(runOutStr).getTime() - Date.now()) / (1000 * 60 * 60 * 24);

    if (daysRemaining <= leadDays) {
      const existingAlert = await db.collection("refill_events").findOne({
        medication_id: medication.id,
        status: { $in: ["PENDING", "NOTIFIED"] },
      });

      if (!existingAlert) {
        const nowISO = new Date().toISOString();
        const refillEventId = randomUUID();

        await db.collection("refill_events").insertOne({
          id: refillEventId,
          medication_id: medication.id,
          user_id: userId,
          remaining_stock: medication.stock_count,
          threshold: medication.refill_threshold || 10,
          expected_run_out_date: runOutStr,
          caregiver_notification_enabled: true,
          status: "PENDING",
          created_at_utc: nowISO,
          updated_at_utc: nowISO,
        });

        await db.collection("reminder_events").insertOne({
          event_id: `refill-${refillEventId}`,
          event_type: "REFILL_DUE",
          path: "REFILL",
          status: "PENDING",
          user_id: userId,
          due_at_utc: nowISO,
          timezone: medication.timezone || "UTC",
          policy_id: "policy-medication-default",
          payload: {
            medicationId: medication.id,
            remainingStock: medication.stock_count,
          },
          created_at_utc: nowISO,
          updated_at_utc: nowISO,
        });
      }
    }
  }
}

/**
 * Logs stock replenishment, recalculates depletion date, and resolves low-stock alerts
 */
export async function replenishStock(
  db: Db,
  medicationId: string,
  userId: string,
  addedQuantity: number
): Promise<any> {
  const medication = await db.collection("medications").findOne({ id: medicationId, user_id: userId, is_active: true });
  if (!medication) {
    throw new Error("Medication not found or inactive.");
  }

  const currentStock = medication.stock_count || 0;
  const newStock = currentStock + addedQuantity;
  const nowISO = new Date().toISOString();

  // Temporarily update stock so projection calculations use the correct restocked count
  await db.collection("medications").updateOne(
    { id: medicationId },
    { $set: { stock_count: newStock, updated_at_utc: nowISO } }
  );

  const newRunOutDate = await calculateExpectedRunOutDate(db, medicationId);

  await db.collection("medications").updateOne(
    { id: medicationId },
    { $set: { expected_run_out_date: newRunOutDate, updated_at_utc: nowISO } }
  );

  // Resolve unresolved alerts if above threshold
  const threshold = medication.refill_threshold || 10;
  if (newStock > threshold) {
    const alertsToResolve = await db.collection("refill_events")
      .find({ medication_id: medicationId, status: { $in: ["PENDING", "NOTIFIED"] } })
      .toArray();

    for (const alert of alertsToResolve) {
      await db.collection("refill_events").updateOne(
        { id: alert.id },
        { $set: { status: "RESOLVED", updated_at_utc: nowISO } }
      );

      // Resolve corresponding reminder_events as well
      await db.collection("reminder_events").updateOne(
        { event_id: `refill-${alert.id}` },
        { $set: { status: "ACKED", updated_at_utc: nowISO } }
      );
    }
  }

  return db.collection("medications").findOne({ id: medicationId });
}
