import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import type { ReminderEvent } from "../domain/models";
import { handleDoseMissed } from "./caregiverService";

interface EscalationStep {
  channel: "PUSH" | "SMS" | "WHATSAPP" | "VOICE";
  delay_minutes: number;
}

interface EscalationPolicy {
  id: string;
  name: string;
  path: "MEDICATION" | "HYDRATION" | "REFILL";
  steps: EscalationStep[];
  miss_window_minutes: number;
}

/**
 * Scans for upcoming medication reminders (due in 5 minutes) and dispatches advance notifications to the patient.
 * Tries WhatsApp first (if user has it active), otherwise falls back to direct voice call (TTS) or SMS.
 */
export async function checkAndDispatchPreDoseAlerts(db: Db): Promise<number> {
  const now = new Date();
  
  // Find PENDING reminder events of type MEDICATION_DUE
  const pendingEvents = await db
    .collection("reminder_events")
    .find({
      status: "PENDING",
      event_type: "MEDICATION_DUE",
    })
    .toArray();

  let count = 0;

  for (const doc of pendingEvents) {
    const event: ReminderEvent = {
      eventId: String(doc.event_id),
      eventType: doc.event_type as ReminderEvent["eventType"],
      path: doc.path as ReminderEvent["path"],
      status: doc.status as ReminderEvent["status"],
      userId: String(doc.user_id),
      dueAtUtc: String(doc.due_at_utc),
      timezone: String(doc.timezone),
      policyId: String(doc.policy_id || "policy-medication-default"),
      payload: doc.payload as ReminderEvent["payload"],
      createdAtUtc: String(doc.created_at_utc),
      updatedAtUtc: String(doc.updated_at_utc),
    };

    // Calculate time difference
    const dueTime = new Date(event.dueAtUtc).getTime();
    const diffMs = dueTime - now.getTime();
    const minutesUntilDue = diffMs / 60000;

    // Check if it is within the 5-minute pre-dose window (between 4.5 and 5.5 minutes)
    if (minutesUntilDue > 0 && minutesUntilDue <= 5.5) {
      // Check if we already dispatched a pre-dose alert for this event
      const attemptExists = await db.collection("delivery_attempts").findOne({
        reminder_event_id: event.eventId,
        channel: { $in: ["PRE_DOSE_WHATSAPP", "PRE_DOSE_VOICE", "PRE_DOSE_SMS"] }
      });

      if (!attemptExists) {
        // Find user
        const user = await db.collection("users").findOne({ id: event.userId });
        if (!user) continue;

        const phone = user.phone_number || "+1 (555) 019-2834";
        
        // Choose channel: WhatsApp if user.whatsapp_active is true, otherwise direct voice call
        const hasWhatsapp = !!user.whatsapp_active;
        const channel: "WHATSAPP" | "VOICE" = hasWhatsapp ? "WHATSAPP" : "VOICE";
        const preDoseChannel = hasWhatsapp ? "PRE_DOSE_WHATSAPP" : "PRE_DOSE_VOICE";

        // Retrieve medication details
        const medId = event.payload?.medicationId;
        const med = medId ? await db.collection("medications").findOne({ id: medId }) : null;
        const medName = med ? med.name : "your medication";
        const dosage = med ? med.dosage_text : "";

        const title = `⏰ Pre-Dose Alert: ${medName}`;
        const body = `Hi ${user.name || "there"}, this is an advance reminder that you need to take ${medName} ${dosage} in 5 minutes. Please prepare your dose.`;

        // Log pre-dose attempt
        const attemptId = randomUUID();
        const nowISO = new Date().toISOString();

        await db.collection("delivery_attempts").insertOne({
          id: attemptId,
          reminder_event_id: event.eventId,
          channel: preDoseChannel,
          attempt_no: 0, // 0 = pre-dose indicator
          status: "SUCCESS",
          dispatched_at_utc: nowISO,
          completed_at_utc: nowISO,
        });

        console.log(`
┌────────────────────────────────────────────────────────┐
│ 📞 OUTBOUND PRE-DOSE PATIENT ALERTS                    │
├────────────────────────────────────────────────────────┤
│ Channel:   ${(channel + " (PRE-DOSE 5M)").padEnd(44)} │
│ Recipient: ${phone.padEnd(44)} │
│ Title:     ${title.padEnd(44)} │
│ Message:   ${body.padEnd(44)} │
├────────────────────────────────────────────────────────┤
│ Status:    SUCCESS (Simulated Pre-Dose Alert)          │
└────────────────────────────────────────────────────────┘
        `);

        count++;
      }
    }
  }

  return count;
}

/**
 * Orchestrator task to advance reminder events through escalation sequences
 */
export async function runReminderEscalation(db: Db): Promise<{ processedCount: number; escalatedCount: number }> {
  // 1. Process 5-minute pre-dose alerts
  await checkAndDispatchPreDoseAlerts(db).catch((err) => {
    console.error("Error in checkAndDispatchPreDoseAlerts:", err);
  });

  const now = new Date();
  
  // Fetch active reminder events
  const activeEvents = await db
    .collection("reminder_events")
    .find({ status: { $in: ["PENDING", "SENT", "SNOOZED"] } })
    .toArray();

  let processedCount = 0;
  let escalatedCount = 0;

  for (const doc of activeEvents) {
    processedCount++;
    const event: ReminderEvent = {
      eventId: String(doc.event_id),
      eventType: doc.event_type as ReminderEvent["eventType"],
      path: doc.path as ReminderEvent["path"],
      status: doc.status as ReminderEvent["status"],
      userId: String(doc.user_id),
      dueAtUtc: String(doc.due_at_utc),
      timezone: String(doc.timezone),
      policyId: String(doc.policy_id || "policy-medication-default"),
      payload: doc.payload as ReminderEvent["payload"],
      createdAtUtc: String(doc.created_at_utc),
      updatedAtUtc: String(doc.updated_at_utc),
    };

    // Load policy
    const policyDoc = await db.collection("escalation_policies").findOne({ id: event.policyId });
    const policy: EscalationPolicy = policyDoc
      ? {
          id: String(policyDoc.id),
          name: String(policyDoc.name),
          path: policyDoc.path as EscalationPolicy["path"],
          steps: policyDoc.steps as EscalationStep[],
          miss_window_minutes: Number(policyDoc.miss_window_minutes),
        }
      : {
          id: "policy-medication-default",
          name: "Default Policy",
          path: "MEDICATION",
          steps: [
            { channel: "PUSH", delay_minutes: 0 },
            { channel: "SMS", delay_minutes: 15 },
            { channel: "VOICE", delay_minutes: 30 },
          ],
          miss_window_minutes: 45,
        };

    const minutesSinceDue = Math.floor((now.getTime() - new Date(event.dueAtUtc).getTime()) / 60000);

    // 1. Check Miss Window
    if (minutesSinceDue >= policy.miss_window_minutes) {
      await db.collection("reminder_events").updateOne(
        { event_id: event.eventId },
        { $set: { status: "MISSED", updated_at_utc: now.toISOString() } }
      );
      // Trigger Caregiver support flow
      const updatedEvent = { ...event, status: "MISSED" as const };
      await handleDoseMissed(db, updatedEvent).catch((err) => {
        console.error("Error calling handleDoseMissed:", err);
      });
      continue;
    }

    // 2. Identify the active escalation step based on delay timing
    let activeStepIndex = -1;
    for (let i = 0; i < policy.steps.length; i++) {
      if (minutesSinceDue >= policy.steps[i].delay_minutes) {
        activeStepIndex = i;
      }
    }

    if (activeStepIndex === -1) {
      continue; // Not yet due for the first notification step
    }

    const currentStep = policy.steps[activeStepIndex];

    // 3. Prevent duplicate dispatches for this escalation step
    const attemptExists = await db.collection("delivery_attempts").findOne({
      reminder_event_id: event.eventId,
      channel: currentStep.channel,
    });

    if (!attemptExists) {
      escalatedCount++;
      await dispatchToChannel(db, event, currentStep.channel, activeStepIndex + 1);
    }
  }

  return { processedCount, escalatedCount };
}

/**
 * Handles communication channel formatting, terminal logging, and mocks APIs
 */
export async function dispatchToChannel(
  db: Db,
  event: ReminderEvent,
  channel: "PUSH" | "SMS" | "WHATSAPP" | "VOICE",
  attemptNo: number
): Promise<void> {
  const attemptId = randomUUID();
  const nowISO = new Date().toISOString();

  // Create PENDING log entry
  await db.collection("delivery_attempts").insertOne({
    id: attemptId,
    reminder_event_id: event.eventId,
    channel,
    attempt_no: attemptNo,
    status: "PENDING",
    dispatched_at_utc: nowISO,
  });

  // Construct message content
  let title = "Health Reminder";
  let body = "It is time for your reminder.";
  let phone = "+1 (555) 019-2834"; // Fallback recipient number

  // Retrieve user contact info if available
  const user = await db.collection("users").findOne({ id: event.userId });
  if (user && user.phone_number) {
    phone = user.phone_number;
  }

  if (event.eventType === "MEDICATION_DUE") {
    const medId = event.payload?.medicationId;
    const med = medId ? await db.collection("medications").findOne({ id: medId }) : null;
    const medName = med ? med.name : "your medication";
    const dosage = med ? med.dosage_text : "";
    title = med ? `💊 Time for ${medName}` : "💊 Medication Reminder";
    body = `Hi! This is your reminder to take ${medName} ${dosage}. Please confirm in the app.`;
  } else if (event.eventType === "HYDRATION_DUE") {
    title = "💧 Time to Drink Water";
    body = "Stay healthy! Please log a glass of water now.";
  } else if (event.eventType === "REFILL_DUE") {
    const medId = event.payload?.medicationId;
    const med = medId ? await db.collection("medications").findOne({ id: medId }) : null;
    const medName = med ? med.name : "your medication";
    title = `⚠️ Refill Alert: ${medName}`;
    body = `Warning: Your stock of ${medName} is running low (${event.payload?.remainingStock} left). Please replenish soon.`;
  }

  const mockProviderId = `${channel.toLowerCase()}_tx_${randomUUID().slice(0, 8)}`;
  
  // Console logging simulated output to terminal
  console.log(`
┌────────────────────────────────────────────────────────┐
│ 📞 OUTBOUND COMMUNICATIONS GATEWAY                     │
├────────────────────────────────────────────────────────┤
│ Channel:   ${channel.padEnd(44)} │
│ Recipient: ${phone.padEnd(44)} │
│ Title:     ${title.padEnd(44)} │
│ Message:   ${body.padEnd(44)} │
│ Attempt:   #${String(attemptNo).padEnd(43)} │
├────────────────────────────────────────────────────────┤
│ Status:    SUCCESS (Simulated Provider Outbox)         │
│ Tx ID:     ${mockProviderId.padEnd(44)} │
└────────────────────────────────────────────────────────┘
  `);

  const mockResponse = {
    provider: "Twilio/FCM Simulated Hub",
    latencyMs: 120,
    carrierSid: "CA" + randomUUID().slice(0, 16).toUpperCase(),
    responseCode: 200,
  };

  // Complete attempt transaction
  await db.collection("delivery_attempts").updateOne(
    { id: attemptId },
    {
      $set: {
        status: "SUCCESS",
        provider_id: mockProviderId,
        provider_response: mockResponse,
        completed_at_utc: new Date().toISOString(),
      },
    }
  );

  // Update original reminder event status to SENT on first delivery/push
  if (attemptNo === 1 || channel === "PUSH") {
    await db.collection("reminder_events").updateOne(
      { event_id: event.eventId },
      { $set: { status: "SENT", updated_at_utc: new Date().toISOString() } }
    );
  }
}
