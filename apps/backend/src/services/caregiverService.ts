import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";
import { subDays, startOfWeek, endOfWeek } from "date-fns";
import type {
  CaregiverLink,
  CaregiverLinkPermissions,
  CaregiverAlert,
  DependentEmergency,
  WeeklySummary,
  ReminderEvent,
} from "../domain/models";
import {
  validateCaregiverLink,
  validateLinkageToken,
  validateCaregiverAlert,
  validateDependentEmergency,
  validateWeeklySummary,
} from "../domain/validation";

// Helper: Audit Logger
async function logAudit(
  db: Db,
  entityType: string,
  entityId: string,
  action: string,
  actorId: string,
  details: Record<string, any>
): Promise<void> {
  await db.collection("audit_logs").insertOne({
    id: randomUUID(),
    entity_type: entityType,
    entity_id: entityId,
    action,
    actor_id: actorId,
    details,
    created_at_utc: new Date().toISOString(),
  });
}

// 1. Generate Linkage Token (Dependent Action)
export async function generateLinkageToken(
  db: Db,
  dependentId: string
): Promise<{ tokenId: string; token: string; expiresAtUtc: string }> {
  // Generate random 6-digit code
  const token = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 mins TTL
  
  const tokenDoc = {
    id: randomUUID(),
    dependentId,
    token,
    expiresAtUtc: expiresAt.toISOString(),
    isUsed: false,
  };

  const validation = validateLinkageToken(tokenDoc);
  if (!validation.ok) {
    throw Object.assign(new Error("Invalid token schema generated"), { issues: validation.issues });
  }

  // Save to DB (using snake_case properties in DB)
  await db.collection("linkage_tokens").insertOne({
    id: tokenDoc.id,
    dependent_id: tokenDoc.dependentId,
    token: tokenDoc.token,
    expires_at_utc: tokenDoc.expiresAtUtc,
    is_used: tokenDoc.isUsed,
  });

  await logAudit(db, "linkage_token", tokenDoc.id, "GENERATE", dependentId, { token });

  return {
    tokenId: tokenDoc.id,
    token: tokenDoc.token,
    expiresAtUtc: tokenDoc.expiresAtUtc,
  };
}

// 2. Submit Linkage Request (Caregiver Action)
export async function requestLinkage(
  db: Db,
  caregiverId: string,
  token: string,
  permissions: CaregiverLinkPermissions
): Promise<{ linkId: string; dependentName: string; status: string }> {
  const now = new Date().toISOString();
  
  // Find valid token
  const tokenDoc = await db.collection("linkage_tokens").findOne({
    token: token,
    is_used: false,
    expires_at_utc: { $gt: now },
  });

  if (!tokenDoc) {
    const error = new Error("Token expired or invalid.");
    throw Object.assign(error, { status: 400, code: "TOKEN_EXPIRED" });
  }

  const dependentId = String(tokenDoc.dependent_id);

  // Check if link already exists
  const existingLink = await db.collection("caregiver_links").findOne({
    caregiver_id: caregiverId,
    dependent_id: dependentId,
    status: { $in: ["PENDING", "ACTIVE"] },
  });

  if (existingLink) {
    const error = new Error("Link already exists between caregiver and dependent.");
    throw Object.assign(error, { status: 400, code: "LINK_ALREADY_EXISTS" });
  }

  // Retrieve dependent name
  const dependentUser = await db.collection("users").findOne({ id: dependentId });
  const dependentName = dependentUser ? String(dependentUser.name || "Dependent") : "Dependent";

  const linkId = randomUUID();
  const linkDoc: CaregiverLink = {
    id: linkId,
    caregiverId,
    dependentId,
    status: "PENDING",
    permissions,
    createdAtUtc: now,
    updatedAtUtc: now,
  };

  const validation = validateCaregiverLink(linkDoc);
  if (!validation.ok) {
    throw Object.assign(new Error("Validation failed"), { code: "VALIDATION_ERROR", issues: validation.issues });
  }

  // Insert to DB using snake_case properties
  await db.collection("caregiver_links").insertOne({
    id: linkDoc.id,
    caregiver_id: linkDoc.caregiverId,
    dependent_id: linkDoc.dependentId,
    status: linkDoc.status,
    permissions: linkDoc.permissions,
    created_at_utc: linkDoc.createdAtUtc,
    updated_at_utc: linkDoc.updatedAtUtc,
  });

  // Mark token as used
  await db.collection("linkage_tokens").updateOne(
    { id: tokenDoc.id },
    { $set: { is_used: true } }
  );

  await logAudit(db, "caregiver_link", linkId, "REQUEST", caregiverId, { dependentId, permissions });

  return {
    linkId,
    dependentName,
    status: "PENDING",
  };
}

// 3. Approve Linkage Request (Dependent Action)
export async function approveLinkage(
  db: Db,
  dependentId: string,
  linkId: string
): Promise<{ linkId: string; status: string }> {
  const now = new Date().toISOString();
  
  const linkDoc = await db.collection("caregiver_links").findOne({
    id: linkId,
    dependent_id: dependentId,
    status: "PENDING",
  });

  if (!linkDoc) {
    const error = new Error("Link request not found or not in PENDING state.");
    throw Object.assign(error, { status: 404, code: "LINK_NOT_FOUND" });
  }

  await db.collection("caregiver_links").updateOne(
    { id: linkId },
    { $set: { status: "ACTIVE", updated_at_utc: now } }
  );

  await logAudit(db, "caregiver_link", linkId, "APPROVE", dependentId, {});

  return {
    linkId,
    status: "ACTIVE",
  };
}

// 4. Decline Linkage Request (Dependent Action)
export async function declineLinkage(
  db: Db,
  dependentId: string,
  linkId: string
): Promise<{ linkId: string; status: string }> {
  const now = new Date().toISOString();
  
  const linkDoc = await db.collection("caregiver_links").findOne({
    id: linkId,
    dependent_id: dependentId,
    status: "PENDING",
  });

  if (!linkDoc) {
    const error = new Error("Link request not found.");
    throw Object.assign(error, { status: 404, code: "LINK_NOT_FOUND" });
  }

  await db.collection("caregiver_links").updateOne(
    { id: linkId },
    { $set: { status: "DECLINED", updated_at_utc: now } }
  );

  await logAudit(db, "caregiver_link", linkId, "DECLINE", dependentId, {});

  return {
    linkId,
    status: "DECLINED",
  };
}

// 5. Revoke Linkage (Either Dependent or Caregiver Action)
export async function revokeLinkage(
  db: Db,
  userId: string,
  linkId: string
): Promise<{ linkId: string; status: string }> {
  const now = new Date().toISOString();
  
  const linkDoc = await db.collection("caregiver_links").findOne({
    id: linkId,
    $or: [{ caregiver_id: userId }, { dependent_id: userId }],
    status: "ACTIVE",
  });

  if (!linkDoc) {
    const error = new Error("Active link not found.");
    throw Object.assign(error, { status: 404, code: "LINK_NOT_FOUND" });
  }

  await db.collection("caregiver_links").updateOne(
    { id: linkId },
    { $set: { status: "REVOKED", updated_at_utc: now } }
  );

  await logAudit(db, "caregiver_link", linkId, "REVOKE", userId, {});

  return {
    linkId,
    status: "REVOKED",
  };
}

// Helper: Verify caregiver link is active and has permission
async function verifyPermissions(
  db: Db,
  caregiverId: string,
  dependentId: string,
  permissionKey: keyof CaregiverLinkPermissions
): Promise<boolean> {
  const link = await db.collection("caregiver_links").findOne({
    caregiver_id: caregiverId,
    dependent_id: dependentId,
    status: "ACTIVE",
  });

  if (!link) return false;
  
  const perms = link.permissions as CaregiverLinkPermissions;
  return perms[permissionKey] === true;
}

// 6. List Linked Dependents with metrics
export async function listDependents(db: Db, caregiverId: string): Promise<any[]> {
  const links = await db
    .collection("caregiver_links")
    .find({ caregiver_id: caregiverId, status: "ACTIVE" })
    .toArray();

  const results: any[] = [];
  const now = new Date();
  const past7Days = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  for (const link of links) {
    const dependentId = String(link.dependent_id);
    const perms = link.permissions as CaregiverLinkPermissions;

    const dependentUser = await db.collection("users").findOne({ id: dependentId });
    if (!dependentUser) continue;

    // Acknowledge clinical history access in audit log
    await logAudit(db, "caregiver_access", dependentId, "ACCESS_DASHBOARD", caregiverId, {});

    // 1. Calc 7-Day Med Compliance Rate (ignored if permission false)
    let medRate = 0;
    if (perms.viewMedications) {
      const medEvents = await db
        .collection("reminder_events")
        .find({
          user_id: dependentId,
          path: "MEDICATION",
          due_at_utc: { $gte: past7Days, $lte: now.toISOString() },
          status: { $in: ["ACKED", "MISSED"] },
        })
        .toArray();

      const acked = medEvents.filter((e) => e.status === "ACKED").length;
      const missed = medEvents.filter((e) => e.status === "MISSED").length;
      
      medRate = acked + missed > 0 ? Math.round((acked / (acked + missed)) * 100) : 100;
    }

    // 2. Calc Daily Hydration progress
    let hydrationProgress = 0;
    let hydrationTarget = 2000;
    if (perms.viewHydration) {
      const firstSchedule = await db.collection("medication_schedules").findOne({ user_id: dependentId, is_active: true });
      const tz = firstSchedule ? String(firstSchedule.timezone) : "UTC";
      const dateStr = formatInTimeZone(now, tz, "yyyy-MM-dd");
      const startOfDay = fromZonedTime(`${dateStr} 00:00:00`, tz).toISOString();
      const endOfDay = fromZonedTime(`${dateStr} 23:59:59`, tz).toISOString();

      const hydrationPlan = await db.collection("hydration_plans").findOne({ user_id: dependentId, is_active: true });
      if (hydrationPlan) {
        hydrationTarget = Number(hydrationPlan.daily_goal_ml);
      }

      const logs = await db
        .collection("hydration_intake_logs")
        .find({ user_id: dependentId, logged_at_utc: { $gte: startOfDay, $lte: endOfDay } })
        .toArray();

      hydrationProgress = logs.reduce((sum, l) => sum + Number(l.amount_ml), 0);
    }

    // 3. Emergency Status
    const activeEmergency = await db.collection("dependent_emergencies").findOne({
      dependent_id: dependentId,
      status: "ACTIVE",
    });

    results.push({
      dependentId,
      name: String(dependentUser.name || "Dependent"),
      medicationAdherenceRate: perms.viewMedications ? medRate : null,
      hydrationProgressMl: perms.viewHydration ? hydrationProgress : null,
      hydrationTargetMl: perms.viewHydration ? hydrationTarget : null,
      hasActiveEmergencies: !!activeEmergency,
    });
  }

  return results;
}

// 7. Get Dependent Chronological Activity Timeline
export async function getDependentTimeline(
  db: Db,
  caregiverId: string,
  dependentId: string
): Promise<any> {
  const hasMed = await verifyPermissions(db, caregiverId, dependentId, "viewMedications");
  const hasHyd = await verifyPermissions(db, caregiverId, dependentId, "viewHydration");

  if (!hasMed && !hasHyd) {
    const error = new Error("Forbidden access.");
    throw Object.assign(error, { status: 403, code: "FORBIDDEN" });
  }

  // Acknowledge clinical access in audit log
  await logAudit(db, "caregiver_access", dependentId, "ACCESS_TIMELINE", caregiverId, {});

  const dependentUser = await db.collection("users").findOne({ id: dependentId });
  const dependentName = dependentUser ? String(dependentUser.name || "Dependent") : "Dependent";

  const past7Days = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const nowISO = new Date().toISOString();

  const timelineItems: any[] = [];

  // Check NFR-006: viewClinicalNotes check
  const link = await db.collection("caregiver_links").findOne({
    caregiver_id: caregiverId,
    dependent_id: dependentId,
    status: "ACTIVE",
  });
  const viewClinicalNotes = link && link.permissions ? link.permissions.viewClinicalNotes === true : false;

  // 1. Fetch Medication Confirmations / Misses
  if (hasMed) {
    const medEvents = await db
      .collection("reminder_events")
      .find({
        user_id: dependentId,
        path: "MEDICATION",
        due_at_utc: { $gte: past7Days, $lte: nowISO },
        status: { $in: ["ACKED", "SKIPPED", "MISSED", "SNOOZED"] },
      })
      .toArray();

    for (const event of medEvents) {
      const medId = event.payload?.medication_id;
      const med = medId ? await db.collection("medications").findOne({ id: medId }) : null;
      const medName = med ? String(med.name) : "Medication";
      const dosage = med ? String(med.dosage_text) : "";
      
      // Mask clinical instructions if caregiver does not have clinical audit logs permissions (NFR-006 compliance)
      let clinicalNote = med && med.instructions ? String(med.instructions) : "";
      if (!viewClinicalNotes && clinicalNote) {
        clinicalNote = "[Masked for Privacy]";
      }

      let actionText = "MISSED";
      if (event.status === "ACKED") actionText = "TAKEN";
      else if (event.status === "SKIPPED") actionText = "SKIPPED";
      else if (event.status === "SNOOZED") actionText = "SNOOZED";

      // Find confirmation event timestamp if it was ACKED / SKIPPED
      let timestamp = event.due_at_utc;
      if (["ACKED", "SKIPPED", "SNOOZED"].includes(event.status)) {
        const conf = await db.collection("confirmation_events").findOne({ event_id: event.event_id });
        if (conf && conf.acted_at_utc) {
          timestamp = conf.acted_at_utc;
        }
      }

      timelineItems.push({
        eventId: event.event_id,
        type: "MEDICATION",
        title: `${medName} ${dosage}`,
        action: actionText,
        instructions: clinicalNote || undefined,
        timestamp,
      });
    }
  }

  // 2. Fetch Hydration logs
  if (hasHyd) {
    const logs = await db
      .collection("hydration_intake_logs")
      .find({
        user_id: dependentId,
        logged_at_utc: { $gte: past7Days, $lte: nowISO },
      })
      .toArray();

    for (const log of logs) {
      timelineItems.push({
        eventId: log.id,
        type: "HYDRATION",
        title: "Water Intake",
        amountMl: Number(log.amount_ml),
        timestamp: log.logged_at_utc,
      });
    }
  }

  // Sort descending chronologically
  timelineItems.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return {
    dependentId,
    name: dependentName,
    timeline: timelineItems,
  };
}

// 8. Hook triggered on Miss State transition (called by Orchestrator)
export async function handleDoseMissed(db: Db, reminderEvent: any): Promise<void> {
  const dependentId = String(reminderEvent.userId || reminderEvent.user_id);
  const payload = reminderEvent.payload || {};
  const medicationId = payload.medicationId || payload.medication_id;
  if (!medicationId || dependentId === "undefined" || !dependentId) return;

  const now = new Date().toISOString();

  // Find medication details
  const med = await db.collection("medications").findOne({ id: medicationId });
  const medName = med ? String(med.name) : "Medication";
  const dosage = med ? String(med.dosage_text) : "";
  const isCritical = med ? med.is_critical === true : false;
  const dependentUser = await db.collection("users").findOne({ id: dependentId });
  const dependentName = dependentUser ? String(dependentUser.name || "Dependent") : "Dependent";

  // 1. Fetch active links
  const activeLinks = await db
    .collection("caregiver_links")
    .find({ dependent_id: dependentId, status: "ACTIVE" })
    .toArray();

  const eventId = reminderEvent.eventId || reminderEvent.event_id;

  for (const link of activeLinks) {
    const caregiverId = String(link.caregiver_id);
    const perms = link.permissions as CaregiverLinkPermissions;
    if (!perms.receiveMissAlerts) continue;

    // Fetch caregiver phone
    const caregiver = await db.collection("users").findOne({ id: caregiverId });
    const phone = caregiver && caregiver.phone_number ? String(caregiver.phone_number) : "+1 (555) 000-0000";

    // Idempotency: check if alert was already dispatched for this caregiver + event
    const exists = await db.collection("caregiver_alerts").findOne({
      link_id: String(link.id),
      reminder_event_id: String(eventId),
    });
    if (exists) continue;

    // Select channel
    const channels: Array<"PUSH" | "SMS" | "WHATSAPP" | "VOICE"> = isCritical
      ? ["PUSH", "SMS", "WHATSAPP"]
      : ["PUSH"];

    for (const channel of channels) {
      const alertId = randomUUID();
      const alertDoc = {
        id: alertId,
        linkId: String(link.id),
        reminderEventId: String(eventId),
        channel,
        status: "DISPATCHED" as const,
        recipientPhone: phone,
        dispatchedAtUtc: now,
      };

      const validation = validateCaregiverAlert(alertDoc);
      if (!validation.ok) {
        console.error("Alert validation failed:", validation.issues);
        continue;
      }

      // Simulate channel dispatch output
      const prefix = isCritical ? "🚨 CRITICAL ALERT:" : "Alert:";
      const msg = isCritical
        ? `${prefix} ${dependentName} has missed their critical dose of ${medName} (${dosage}). Please contact them immediately.`
        : `${prefix} ${dependentName} missed their scheduled dose of ${medName} (${dosage}). Please check in on them.`;

      console.log(`
┌────────────────────────────────────────────────────────┐
│ 📞 OUTBOUND CAREGIVER COMMUNICATION GATEWAY            │
├────────────────────────────────────────────────────────┤
│ Channel:   ${channel.padEnd(44)} │
│ Recipient: ${phone.padEnd(44)} │
│ Message:   ${msg.slice(0, 44).padEnd(44)} │
│            ${msg.slice(44, 88).padEnd(44)} │
├────────────────────────────────────────────────────────┤
│ Status:    SUCCESS (Simulated Caregiver Alert)        │
└────────────────────────────────────────────────────────┘
      `);

      await db.collection("caregiver_alerts").insertOne({
        id: alertDoc.id,
        link_id: alertDoc.linkId,
        reminder_event_id: alertDoc.reminderEventId,
        channel: alertDoc.channel,
        status: alertDoc.status,
        recipient_phone: alertDoc.recipientPhone,
        dispatched_at_utc: alertDoc.dispatchedAtUtc,
      });
    }
  }

  // 2. Perform Emergency Consecutive Miss check (only for critical meds)
  if (isCritical) {
    const medSchedId = payload.scheduleId || payload.schedule_id;
    if (!medSchedId) return;

    // Fetch last 2 scheduled dose events for this medication schedule
    const recentEvents = await db
      .collection("reminder_events")
      .find({
        user_id: dependentId,
        "payload.schedule_id": medSchedId,
        due_at_utc: { $lte: reminderEvent.dueAtUtc || reminderEvent.due_at_utc },
      })
      .sort({ due_at_utc: -1 })
      .limit(2)
      .toArray();

    // Check if both of them are MISSED
    const bothMissed = recentEvents.length === 2 && recentEvents.every((e) => e.status === "MISSED");

    if (bothMissed) {
      // Check if there's already an active emergency for this dependent + med
      const existingEmergency = await db.collection("dependent_emergencies").findOne({
        dependent_id: dependentId,
        medication_id: medicationId,
        status: "ACTIVE",
      });

      if (!existingEmergency) {
        const emergencyId = randomUUID();
        const emergencyDoc: DependentEmergency = {
          id: emergencyId,
          dependentId,
          medicationId,
          missedEventIds: recentEvents.map((e) => String(e.event_id || e.eventId)),
          status: "ACTIVE",
          createdAtUtc: now,
        };

        const validation = validateDependentEmergency(emergencyDoc);
        if (validation.ok) {
          await db.collection("dependent_emergencies").insertOne({
            id: emergencyDoc.id,
            dependent_id: emergencyDoc.dependentId,
            medication_id: emergencyDoc.medicationId,
            missed_event_ids: emergencyDoc.missedEventIds,
            status: emergencyDoc.status,
            created_at_utc: emergencyDoc.createdAtUtc,
          });

          // Send automated Voice TTS and urgent SMS alerts to linked caregivers
          for (const link of activeLinks) {
            const caregiverId = String(link.caregiver_id);
            const caregiver = await db.collection("users").findOne({ id: caregiverId });
            const phone = caregiver && caregiver.phone_number ? String(caregiver.phone_number) : "+1 (555) 000-0000";

            const ttsMessage = `Emergency alert from Smart Health Reminder. ${dependentName} has missed two consecutive critical doses of ${medName}. Please contact ${dependentName} immediately.`;

            console.log(`
┌────────────────────────────────────────────────────────┐
│ 🚨 EMERGENCY TTS CALLOUT GATEWAY                       │
├────────────────────────────────────────────────────────┤
│ Channel:   VOICE (TTS Call)                            │
│ Recipient: ${phone.padEnd(44)} │
│ Text:      ${ttsMessage.slice(0, 44).padEnd(44)} │
│            ${ttsMessage.slice(44, 88).padEnd(44)} │
│            ${ttsMessage.slice(88, 132).padEnd(44)} │
├────────────────────────────────────────────────────────┤
│ Status:    CONNECTED / SPEECH DELIVERED               │
└────────────────────────────────────────────────────────┘
            `);
          }
        }
      }
    }
  }
}

// 9. Fetch Caregiver Alerts Feed
export async function listCaregiverAlerts(db: Db, caregiverId: string): Promise<any[]> {
  const activeLinks = await db
    .collection("caregiver_links")
    .find({ caregiver_id: caregiverId, status: "ACTIVE" })
    .toArray();

  const linkIds = activeLinks.map((l) => String(l.id));

  const alerts = await db
    .collection("caregiver_alerts")
    .find({ link_id: { $in: linkIds } })
    .sort({ dispatched_at_utc: -1 })
    .toArray();

  const results: any[] = [];
  for (const a of alerts) {
    const link = activeLinks.find((l) => String(l.id) === String(a.link_id));
    if (!link) continue;

    const dependentId = String(link.dependent_id);
    const dependent = await db.collection("users").findOne({ id: dependentId });
    const event = await db.collection("reminder_events").findOne({ event_id: a.reminder_event_id });

    if (!event) continue;
    const medId = event.payload?.medication_id;
    const med = medId ? await db.collection("medications").findOne({ id: medId }) : null;

    results.push({
      alertId: a.id,
      dependentName: dependent ? String(dependent.name || "Dependent") : "Dependent",
      medicationName: med ? String(med.name) : "Medication",
      dosageText: med ? String(med.dosage_text) : "",
      missedAtUtc: event.due_at_utc,
      isCritical: med ? med.is_critical === true : false,
      channelDispatched: a.channel,
    });
  }

  return results;
}

// 10. Fetch Active Emergencies
export async function listActiveEmergencies(db: Db, caregiverId: string): Promise<any[]> {
  const activeLinks = await db
    .collection("caregiver_links")
    .find({ caregiver_id: caregiverId, status: "ACTIVE" })
    .toArray();

  const dependentIds = activeLinks.map((l) => String(l.dependent_id));

  const emergencies = await db
    .collection("dependent_emergencies")
    .find({ dependent_id: { $in: dependentIds }, status: "ACTIVE" })
    .toArray();

  const results: any[] = [];
  for (const em of emergencies) {
    const dependent = await db.collection("users").findOne({ id: em.dependent_id });
    const med = await db.collection("medications").findOne({ id: em.medication_id });

    // Find the missed event timestamps
    const missedEventTimes: string[] = [];
    if (Array.isArray(em.missed_event_ids)) {
      for (const eventId of em.missed_event_ids) {
        const ev = await db.collection("reminder_events").findOne({ event_id: eventId });
        if (ev && ev.due_at_utc) {
          missedEventTimes.push(ev.due_at_utc);
        }
      }
    }

    results.push({
      emergencyId: em.id,
      dependentName: dependent ? String(dependent.name || "Dependent") : "Dependent",
      medicationName: med ? String(med.name) : "Medication",
      missedDoseTimes: missedEventTimes,
      status: em.status,
      createdAtUtc: em.created_at_utc,
    });
  }

  return results;
}

// 11. Manually Resolve Emergency (Caregiver Action)
export async function resolveEmergency(
  db: Db,
  caregiverId: string,
  emergencyId: string
): Promise<{ emergencyId: string; status: string; resolvedBy: string }> {
  const now = new Date().toISOString();

  // Find active emergency
  const em = await db.collection("dependent_emergencies").findOne({
    id: emergencyId,
    status: "ACTIVE",
  });

  if (!em) {
    const error = new Error("Active emergency not found.");
    throw Object.assign(error, { status: 404, code: "EMERGENCY_NOT_FOUND" });
  }

  // Verify authorization (caregiver must be linked to dependent)
  const isLinked = await db.collection("caregiver_links").findOne({
    caregiver_id: caregiverId,
    dependent_id: em.dependent_id,
    status: "ACTIVE",
  });

  if (!isLinked) {
    const error = new Error("Forbidden access.");
    throw Object.assign(error, { status: 403, code: "FORBIDDEN" });
  }

  await db.collection("dependent_emergencies").updateOne(
    { id: emergencyId },
    {
      $set: {
        status: "RESOLVED",
        resolved_by: "CAREGIVER_ACK",
        resolved_at_utc: now,
      },
    }
  );

  await logAudit(db, "dependent_emergency", emergencyId, "RESOLVE", caregiverId, { resolvedBy: "CAREGIVER_ACK" });

  return {
    emergencyId,
    status: "RESOLVED",
    resolvedBy: "CAREGIVER_ACK",
  };
}

// Helper: Auto-resolve emergency on subsequent take (called on ACKED/take)
export async function autoResolveEmergencyOnTake(db: Db, dependentId: string, medicationId: string): Promise<void> {
  const now = new Date().toISOString();
  
  const activeEmergency = await db.collection("dependent_emergencies").findOne({
    dependent_id: dependentId,
    medication_id: medicationId,
    status: "ACTIVE",
  });

  if (activeEmergency) {
    await db.collection("dependent_emergencies").updateOne(
      { id: String(activeEmergency.id) },
      {
        $set: {
          status: "RESOLVED",
          resolved_by: "DEPENDENT_TAKE",
          resolved_at_utc: now,
        },
      }
    );

    await logAudit(db, "dependent_emergency", String(activeEmergency.id), "RESOLVE", dependentId, { resolvedBy: "DEPENDENT_TAKE" });
  }
}

// 12. Compile Weekly Summaries (Background CRON Worker entry point)
export async function compileWeeklySummaries(db: Db, now = new Date()): Promise<number> {
  let compileCount = 0;
  
  // Find all active links
  const activeLinks = await db
    .collection("caregiver_links")
    .find({ status: "ACTIVE" })
    .toArray();

  for (const link of activeLinks) {
    const caregiverId = String(link.caregiver_id);
    const dependentId = String(link.dependent_id);
    const perms = link.permissions as CaregiverLinkPermissions;

    // Get dependent timezone
    const firstSchedule = await db.collection("medication_schedules").findOne({ user_id: dependentId, is_active: true });
    const tz = firstSchedule ? String(firstSchedule.timezone) : "UTC";

    // 1. Calculate boundaries (previous Monday to Sunday)
    // To make sure we compile the past week (ending Sunday 23:59:59 relative to now),
    // we calculate boundaries relative to the target timezone's local time.
    const boundaries = getPastWeekBoundaries(tz, now);

    // 2. Compile Medications Summary
    let medsSummary = { dueCount: 0, takenCount: 0, skippedCount: 0, missedCount: 0, rate: 100 };
    if (perms.viewMedications) {
      const medEvents = await db
        .collection("reminder_events")
        .find({
          user_id: dependentId,
          path: "MEDICATION",
          due_at_utc: { $gte: boundaries.startUtc, $lte: boundaries.endUtc },
        })
        .toArray();

      const taken = medEvents.filter((e) => e.status === "ACKED").length;
      const skipped = medEvents.filter((e) => e.status === "SKIPPED").length;
      const missed = medEvents.filter((e) => e.status === "MISSED").length;
      const dueCount = medEvents.length;

      const rate = taken + missed > 0 ? Math.round((taken / (taken + missed)) * 100) : 100;

      medsSummary = {
        dueCount,
        takenCount: taken,
        skippedCount: skipped,
        missedCount: missed,
        rate,
      };
    }

    // 3. Compile Hydration Summary
    let hydrationSummary = { targetDaysMet: 0, totalVolumeMl: 0, targetMl: 2000, rate: 100 };
    if (perms.viewHydration) {
      const plan = await db.collection("hydration_plans").findOne({ user_id: dependentId, is_active: true });
      const targetMl = plan ? Number(plan.daily_goal_ml) : 2000;

      // Group hydration_intake_logs by day local to user timezone
      const logs = await db
        .collection("hydration_intake_logs")
        .find({
          user_id: dependentId,
          logged_at_utc: { $gte: boundaries.startUtc, $lte: boundaries.endUtc },
        })
        .toArray();

      // Aggregate volume per day string in timezone
      const volumePerDay: Record<string, number> = {};
      
      // Seed days of the week to ensure we evaluate all 7 days
      for (let i = 0; i < 7; i++) {
        const d = new Date(boundaries.startUtc);
        d.setUTCDate(d.getUTCDate() + i);
        const dayStr = formatInTimeZone(d, tz, "yyyy-MM-dd");
        volumePerDay[dayStr] = 0;
      }

      for (const log of logs) {
        const dayStr = formatInTimeZone(new Date(String(log.logged_at_utc)), tz, "yyyy-MM-dd");
        if (volumePerDay[dayStr] !== undefined) {
          volumePerDay[dayStr] += Number(log.amount_ml);
        }
      }

      let targetDaysMet = 0;
      let totalVolumeMl = 0;
      for (const day of Object.keys(volumePerDay)) {
        const vol = volumePerDay[day];
        totalVolumeMl += vol;
        if (vol >= targetMl) {
          targetDaysMet++;
        }
      }

      const rate = Math.round((targetDaysMet / 7) * 100);

      hydrationSummary = {
        targetDaysMet,
        totalVolumeMl,
        targetMl,
        rate,
      };
    }

    // Create the document
    const summaryId = randomUUID();
    const summaryDoc: WeeklySummary = {
      id: summaryId,
      caregiverId,
      dependentId,
      weekStartDate: boundaries.weekStartDate,
      weekEndDate: boundaries.weekEndDate,
      medicationsSummary: medsSummary,
      hydrationSummary,
      createdAtUtc: new Date().toISOString(),
    };

    const validation = validateWeeklySummary(summaryDoc);
    if (validation.ok) {
      // Upsert: check if weekly summary already exists for this pair + week range
      await db.collection("weekly_summaries").updateOne(
        {
          caregiver_id: caregiverId,
          dependent_id: dependentId,
          week_start_date: boundaries.weekStartDate,
          week_end_date: boundaries.weekEndDate,
        },
        {
          $set: {
            id: summaryDoc.id,
            caregiver_id: summaryDoc.caregiverId,
            dependent_id: summaryDoc.dependentId,
            week_start_date: summaryDoc.weekStartDate,
            week_end_date: summaryDoc.weekEndDate,
            medications_summary: {
              dueCount: summaryDoc.medicationsSummary.dueCount,
              takenCount: summaryDoc.medicationsSummary.takenCount,
              skippedCount: summaryDoc.medicationsSummary.skippedCount,
              missedCount: summaryDoc.medicationsSummary.missedCount,
              rate: summaryDoc.medicationsSummary.rate,
            },
            hydration_summary: {
              targetDaysMet: summaryDoc.hydrationSummary.targetDaysMet,
              totalVolumeMl: summaryDoc.hydrationSummary.totalVolumeMl,
              targetMl: summaryDoc.hydrationSummary.targetMl,
              rate: summaryDoc.hydrationSummary.rate,
            },
            created_at_utc: summaryDoc.createdAtUtc,
          },
        },
        { upsert: true }
      );
      compileCount++;
    }
  }

  return compileCount;
}

// 13. Get Weekly Reports for Dependent
export async function getWeeklyReports(
  db: Db,
  caregiverId: string,
  dependentId: string,
  limit = 10
): Promise<any[]> {
  const hasLink = await db.collection("caregiver_links").findOne({
    caregiver_id: caregiverId,
    dependent_id: dependentId,
    status: "ACTIVE",
  });

  if (!hasLink) {
    const error = new Error("Forbidden access.");
    throw Object.assign(error, { status: 403, code: "FORBIDDEN" });
  }

  // Acknowledge clinical history access in audit log
  await logAudit(db, "caregiver_access", dependentId, "ACCESS_WEEKLY_REPORTS", caregiverId, {});

  const docs = await db
    .collection("weekly_summaries")
    .find({ caregiver_id: caregiverId, dependent_id: dependentId })
    .sort({ week_start_date: -1 })
    .limit(limit)
    .toArray();

  return docs.map((d) => ({
    summaryId: d.id,
    weekStartDate: d.week_start_date,
    weekEndDate: d.week_end_date,
    medicationsSummary: d.medications_summary ? {
      dueCount: Number(d.medications_summary.dueCount),
      takenCount: Number(d.medications_summary.takenCount),
      skippedCount: Number(d.medications_summary.skippedCount),
      missedCount: Number(d.medications_summary.missedCount),
      rate: Number(d.medications_summary.rate),
    } : null,
    hydrationSummary: d.hydration_summary ? {
      targetDaysMet: Number(d.hydration_summary.targetDaysMet),
      totalVolumeMl: Number(d.hydration_summary.totalVolumeMl),
      targetMl: Number(d.hydration_summary.targetMl),
      rate: Number(d.hydration_summary.rate),
    } : null,
  }));
}

// Helper: timezone-safe past week date calculator
export function getPastWeekBoundaries(timezone: string, now = new Date()) {
  const zonedNow = toZonedTime(now, timezone);
  const localMonday = startOfWeek(zonedNow, { weekStartsOn: 1 });
  const localSunday = endOfWeek(zonedNow, { weekStartsOn: 1 });

  const startStr = formatInTimeZone(localMonday, timezone, "yyyy-MM-dd") + " 00:00:00";
  const endStr = formatInTimeZone(localSunday, timezone, "yyyy-MM-dd") + " 23:59:59";

  const startUtc = fromZonedTime(startStr, timezone);
  const endUtc = fromZonedTime(endStr, timezone);

  return {
    weekStartDate: formatInTimeZone(localMonday, timezone, "yyyy-MM-dd"),
    weekEndDate: formatInTimeZone(localSunday, timezone, "yyyy-MM-dd"),
    startUtc: startUtc.toISOString(),
    endUtc: endUtc.toISOString(),
  };
}
