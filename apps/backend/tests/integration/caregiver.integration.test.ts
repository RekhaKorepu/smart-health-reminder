/**
 * Phase-5 Caregiver Support Integration Tests
 */

import * as assert from "node:assert/strict";
import { test, describe, before, after } from "node:test";
import { MongoClient, Db } from "mongodb";
import { randomUUID } from "node:crypto";
import { applyBootstrap } from "../../src/db/applyBootstrap";
import {
  generateLinkageToken,
  requestLinkage,
  approveLinkage,
  declineLinkage,
  revokeLinkage,
  listDependents,
  getDependentTimeline,
  handleDoseMissed,
  listCaregiverAlerts,
  listActiveEmergencies,
  resolveEmergency,
  compileWeeklySummaries,
  getWeeklyReports,
  autoResolveEmergencyOnTake,
} from "../../src/services/caregiverService";

const TEST_DB = "smart_health_phase5_test";
const uri = process.env.MONGO_URI;

if (!uri) {
  console.error("❌  MONGO_URI is not set. Check your .env file.");
  process.exit(1);
}

describe("Caregiver Support & Reporting - Phase 5 Integration Tests", () => {
  let client: MongoClient;
  let db: Db;
  const RUN_ID = Date.now().toString(36);

  // Seed IDs
  const DEP_ID = `dep-u-${RUN_ID}`;
  const CG_ID = `cg-u-${RUN_ID}`;
  const MED_ID = `med-${RUN_ID}`;
  const MED_CRIT_ID = `med-crit-${RUN_ID}`;
  const SCHED_ID = `sched-${RUN_ID}`;
  const SCHED_CRIT_ID = `sched-crit-${RUN_ID}`;

  before(async () => {
    client = new MongoClient(uri);
    await client.connect();
    db = client.db(TEST_DB);

    // Bootstrap tables/indexes
    await applyBootstrap(db);

    // Seed mock users
    await db.collection("users").insertOne({
      id: DEP_ID,
      name: "John Dependent (Dad)",
      role: "DEPENDENT",
      phone_number: "+15551112222",
    });

    await db.collection("users").insertOne({
      id: CG_ID,
      name: "Alice Caregiver",
      role: "CAREGIVER",
      phone_number: "+15553334444",
    });

    // Seed medications
    await db.collection("medications").insertOne({
      id: MED_ID,
      user_id: DEP_ID,
      name: "Aspirin Daily",
      dosage_text: "81mg",
      instructions: "Take with morning meal",
      is_critical: false,
      is_active: true,
    });

    await db.collection("medications").insertOne({
      id: MED_CRIT_ID,
      user_id: DEP_ID,
      name: "Insulin Lantus",
      dosage_text: "20 Units",
      instructions: "Inject subcutaneously at night",
      is_critical: true,
      is_active: true,
    });

    // Seed medication schedules
    await db.collection("medication_schedules").insertOne({
      id: SCHED_ID,
      medication_id: MED_ID,
      user_id: DEP_ID,
      schedule_type: "DAILY",
      time_slot: "MORNING",
      timezone: "Asia/Kolkata",
      grace_window_minutes: 15,
      miss_window_minutes: 60,
      is_active: true,
    });

    await db.collection("medication_schedules").insertOne({
      id: SCHED_CRIT_ID,
      medication_id: MED_CRIT_ID,
      user_id: DEP_ID,
      schedule_type: "DAILY",
      time_slot: "NIGHT",
      timezone: "Asia/Kolkata",
      grace_window_minutes: 15,
      miss_window_minutes: 60,
      is_active: true,
    });
  });

  after(async () => {
    // Cleanup run-scoped records
    const collections = [
      "users",
      "medications",
      "medication_schedules",
      "caregiver_links",
      "linkage_tokens",
      "caregiver_alerts",
      "dependent_emergencies",
      "weekly_summaries",
      "reminder_events",
      "confirmation_events",
      "hydration_plans",
      "hydration_intake_logs",
      "audit_logs",
    ];

    for (const col of collections) {
      await db.collection(col).deleteMany({
        $or: [
          { id: { $regex: RUN_ID } },
          { user_id: { $regex: RUN_ID } },
          { caregiver_id: { $regex: RUN_ID } },
          { dependent_id: { $regex: RUN_ID } },
          { link_id: { $regex: RUN_ID } },
          { medication_id: { $regex: RUN_ID } },
          { event_id: { $regex: RUN_ID } },
          { reminder_event_id: { $regex: RUN_ID } },
        ],
      });
    }

    await client.close();
  });

  // ─── 1. Caregiver Linkage ───────────────────────────────────────────────────

  test("TC-FAM-LNK-01/02: Linkage Token Generation, Request and Approval", async () => {
    // 1. Generate Linkage Token
    const tokenResult = await generateLinkageToken(db, DEP_ID);
    assert.ok(tokenResult.token, "Should return a 6-digit code");
    assert.equal(tokenResult.token.length, 6, "Token must be exactly 6 characters");
    
    // Check DB linkage_tokens
    const dbToken = await db.collection("linkage_tokens").findOne({ token: tokenResult.token });
    assert.ok(dbToken, "Token must exist in the collection");
    assert.equal(dbToken.is_used, false, "Token should be marked unused initially");

    // 2. Submit Request
    const requestResult = await requestLinkage(db, CG_ID, tokenResult.token, {
      viewMedications: true,
      viewHydration: true,
      receiveMissAlerts: true,
    });

    assert.ok(requestResult.linkId, "Should return a generated Link ID");
    assert.equal(requestResult.dependentName, "John Dependent (Dad)");
    assert.equal(requestResult.status, "PENDING");

    // Verify token is now marked as used
    const dbTokenUsed = await db.collection("linkage_tokens").findOne({ token: tokenResult.token });
    assert.equal(dbTokenUsed?.is_used, true, "Token should be marked as used");

    // Attempting to request with same token fails
    await assert.rejects(
      () =>
        requestLinkage(db, CG_ID, tokenResult.token, {
          viewMedications: true,
          viewHydration: true,
          receiveMissAlerts: true,
        }),
      (err: any) => err.code === "TOKEN_EXPIRED"
    );

    // Verify caregiver cannot fetch dependent timeline yet (status is PENDING)
    await assert.rejects(
      () => getDependentTimeline(db, CG_ID, DEP_ID),
      (err: any) => err.code === "FORBIDDEN"
    );

    // 3. Approve Request
    const approveResult = await approveLinkage(db, DEP_ID, requestResult.linkId);
    assert.equal(approveResult.status, "ACTIVE");

    // Verify link is ACTIVE in DB
    const finalLink = await db.collection("caregiver_links").findOne({ id: requestResult.linkId });
    assert.equal(finalLink?.status, "ACTIVE");

    // Verify audit logs contain linkage logs
    const auditLogs = await db.collection("audit_logs").find({ entity_id: requestResult.linkId }).toArray();
    assert.ok(auditLogs.length >= 2, "Audit logs should record REQUEST and APPROVE actions");
    assert.ok(auditLogs.some((l) => l.action === "REQUEST"));
    assert.ok(auditLogs.some((l) => l.action === "APPROVE"));
  });

  // ─── 2. Timeline and Privacy Masking ────────────────────────────────────────

  test("TC-FAM-DSH-01/02/03/04: Dashboard and Chronological Activity Timeline", async () => {
    // Let's create another caregiver link that does NOT have medication permissions
    const CG_NO_PERM_ID = `cg-no-perm-${RUN_ID}`;
    await db.collection("users").insertOne({
      id: CG_NO_PERM_ID,
      name: "Stranger Danger",
      role: "CAREGIVER",
    });

    const linkNoPermId = randomUUID();
    await db.collection("caregiver_links").insertOne({
      id: linkNoPermId,
      caregiver_id: CG_NO_PERM_ID,
      dependent_id: DEP_ID,
      status: "ACTIVE",
      permissions: { viewMedications: false, viewHydration: false, receiveMissAlerts: false },
    });

    // Querying timeline for unpermitted caregiver fails with 403
    await assert.rejects(
      () => getDependentTimeline(db, CG_NO_PERM_ID, DEP_ID),
      (err: any) => err.code === "FORBIDDEN"
    );

    // Now seed some dose and hydration events for DEP_ID
    const now = new Date();
    
    // Seed hydration log
    await db.collection("hydration_intake_logs").insertOne({
      id: `hyd-log-${RUN_ID}`,
      user_id: DEP_ID,
      amount_ml: 250,
      logged_at_utc: new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString(),
    });

    // Seed medication reminders
    const event1Id = `evt-1-${RUN_ID}`;
    await db.collection("reminder_events").insertOne({
      event_id: event1Id,
      event_type: "MEDICATION_DUE",
      path: "MEDICATION",
      status: "ACKED",
      user_id: DEP_ID,
      due_at_utc: new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString(),
      timezone: "Asia/Kolkata",
      policy_id: "default",
      payload: { medication_id: MED_ID, schedule_id: SCHED_ID },
    });

    await db.collection("confirmation_events").insertOne({
      id: randomUUID(),
      event_id: event1Id,
      actor_user_id: DEP_ID,
      source: "APP_SCREEN",
      action: "CONFIRM",
      acted_at_utc: new Date(now.getTime() - 2.5 * 60 * 60 * 1000).toISOString(),
    });

    const event2Id = `evt-2-${RUN_ID}`;
    await db.collection("reminder_events").insertOne({
      event_id: event2Id,
      event_type: "MEDICATION_DUE",
      path: "MEDICATION",
      status: "MISSED",
      user_id: DEP_ID,
      due_at_utc: new Date(now.getTime() - 1 * 60 * 60 * 1000).toISOString(),
      timezone: "Asia/Kolkata",
      policy_id: "default",
      payload: { medication_id: MED_CRIT_ID, schedule_id: SCHED_CRIT_ID },
    });

    // Fetch dashboard dependents
    const dependentsList = await listDependents(db, CG_ID);
    assert.equal(dependentsList.length, 1);
    assert.equal(dependentsList[0].name, "John Dependent (Dad)");
    // Adherence: ACKED = 1, MISSED = 1, so 1/(1+1)*100 = 50%
    assert.equal(dependentsList[0].medicationAdherenceRate, 50);
    // Hydration progress = 250ml
    assert.equal(dependentsList[0].hydrationProgressMl, 250);

    // Fetch Timeline (NFR-006 Clinical Masking verification)
    const timelineData = await getDependentTimeline(db, CG_ID, DEP_ID);
    assert.equal(timelineData.timeline.length, 3);
    // Should be sorted descending by timestamp
    assert.equal(timelineData.timeline[0].type, "MEDICATION");
    assert.equal(timelineData.timeline[0].action, "MISSED");
    
    // Aspirin was TAKEN (ACKED)
    const takenItem = timelineData.timeline.find((t: any) => t.eventId === event1Id);
    assert.equal(takenItem.action, "TAKEN");

    // Verify clinical notes are masked (instructions: "Take with morning meal" -> "[Masked for Privacy]")
    assert.equal(takenItem.instructions, "[Masked for Privacy]");

    // Now enable viewClinicalNotes in the permissions
    await db.collection("caregiver_links").updateOne(
      { caregiver_id: CG_ID, dependent_id: DEP_ID },
      { $set: { "permissions.viewClinicalNotes": true } }
    );

    const timelineDataUnmasked = await getDependentTimeline(db, CG_ID, DEP_ID);
    const takenItemUnmasked = timelineDataUnmasked.timeline.find((t: any) => t.eventId === event1Id);
    assert.equal(takenItemUnmasked.instructions, "Take with morning meal", "Should unmask instructions if permission true");
  });

  // ─── 3. Miss Dose Alerts & Consecutive Miss Emergencies ────────────────────

  test("TC-FAM-MSD-01/02/03 & TC-FAM-EMG-01/02/03: Miss Alerts & Emergency Orchestration", async () => {
    // 1. Trigger Standard Medication Miss
    const stdEvent = {
      event_id: `evt-std-miss-${RUN_ID}`,
      event_type: "MEDICATION_DUE",
      path: "MEDICATION",
      status: "MISSED",
      user_id: DEP_ID,
      due_at_utc: new Date().toISOString(),
      payload: { medication_id: MED_ID, schedule_id: SCHED_ID },
    };

    await handleDoseMissed(db, stdEvent);

    // Check alerts collection
    const stdAlerts = await db.collection("caregiver_alerts").find({ reminder_event_id: stdEvent.event_id }).toArray();
    assert.equal(stdAlerts.length, 1, "Standard dose miss should dispatch to PUSH channel only");
    assert.equal(stdAlerts[0].channel, "PUSH");

    // 2. Trigger Critical Medication Miss
    const critEvent1 = {
      event_id: `evt-crit-miss1-${RUN_ID}`,
      event_type: "MEDICATION_DUE",
      path: "MEDICATION",
      status: "MISSED",
      user_id: DEP_ID,
      due_at_utc: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(), // 12 hrs ago
      payload: { medication_id: MED_CRIT_ID, schedule_id: SCHED_CRIT_ID },
    };

    // Store in reminder_events in DB because consecutive checks query historical events
    await db.collection("reminder_events").insertOne(critEvent1);
    await handleDoseMissed(db, critEvent1);

    const critAlerts = await db.collection("caregiver_alerts").find({ reminder_event_id: critEvent1.event_id }).toArray();
    // Should trigger PUSH, SMS, WHATSAPP channels
    assert.ok(critAlerts.some((a) => a.channel === "PUSH"));
    assert.ok(critAlerts.some((a) => a.channel === "SMS"));
    assert.ok(critAlerts.some((a) => a.channel === "WHATSAPP"));

    // Verify standard/single miss does NOT trigger IN_EMERGENCY
    const activeEmergenciesSingle = await listActiveEmergencies(db, CG_ID);
    assert.equal(activeEmergenciesSingle.length, 0, "Single critical miss should not trigger emergency");

    // 3. Trigger 2nd Consecutive Miss on Critical Med
    const critEvent2 = {
      event_id: `evt-crit-miss2-${RUN_ID}`,
      event_type: "MEDICATION_DUE",
      path: "MEDICATION",
      status: "MISSED",
      user_id: DEP_ID,
      due_at_utc: new Date().toISOString(),
      payload: { medication_id: MED_CRIT_ID, schedule_id: SCHED_CRIT_ID },
    };

    await db.collection("reminder_events").insertOne(critEvent2);
    await handleDoseMissed(db, critEvent2);

    // Verify Emergency triggers
    const activeEmergencies = await listActiveEmergencies(db, CG_ID);
    assert.equal(activeEmergencies.length, 1, "Two consecutive misses must trigger emergency");
    assert.equal(activeEmergencies[0].medicationName, "Insulin Lantus");
    assert.equal(activeEmergencies[0].status, "ACTIVE");
    assert.equal(activeEmergencies[0].missedDoseTimes.length, 2);

    const dependentsListEmergency = await listDependents(db, CG_ID);
    assert.equal(dependentsListEmergency[0].hasActiveEmergencies, true, "Dependent should be marked in emergency");

    // 4. Auto-resolve on subsequent confirmation
    await autoResolveEmergencyOnTake(db, DEP_ID, MED_CRIT_ID);
    
    // Verify emergency is resolved
    const activeEmergenciesAfterTake = await listActiveEmergencies(db, CG_ID);
    assert.equal(activeEmergenciesAfterTake.length, 0, "Taking next dose must auto-resolve emergency");

    const resolvedEm = await db.collection("dependent_emergencies").findOne({ id: activeEmergencies[0].emergencyId });
    assert.equal(resolvedEm?.status, "RESOLVED");
    assert.equal(resolvedEm?.resolved_by, "DEPENDENT_TAKE");
  });

  // ─── 4. Weekly Compliance Report Compiler ───────────────────────────────────

  test("TC-FAM-REP-01/02/03: Weekly Report Compilation", async () => {
    // Isolate test data by clearing prior events
    await db.collection("reminder_events").deleteMany({ user_id: DEP_ID });
    await db.collection("hydration_intake_logs").deleteMany({ user_id: DEP_ID });

    // Let's seed hydration plans & intake logs
    await db.collection("hydration_plans").insertOne({
      id: `hyd-plan-${RUN_ID}`,
      user_id: DEP_ID,
      daily_goal_ml: 2000,
      is_active: true,
    });

    const mondayStr = "2026-06-08"; // Mock week start date
    
    // Seed hydration intakes
    // Monday (June 08): 2500ml (Goal Met)
    await db.collection("hydration_intake_logs").insertOne({
      user_id: DEP_ID,
      amount_ml: 2500,
      logged_at_utc: "2026-06-08T10:00:00.000Z",
    });
    // Tuesday (June 09): 1500ml (Goal Missed)
    await db.collection("hydration_intake_logs").insertOne({
      user_id: DEP_ID,
      amount_ml: 1500,
      logged_at_utc: "2026-06-09T10:00:00.000Z",
    });
    // Wednesday (June 10): 2100ml (Goal Met)
    await db.collection("hydration_intake_logs").insertOne({
      user_id: DEP_ID,
      amount_ml: 2100,
      logged_at_utc: "2026-06-10T10:00:00.000Z",
    });

    // Seed medication reminders in that week range
    // Taken
    await db.collection("reminder_events").insertOne({
      event_id: `evt-wk-taken-${RUN_ID}`,
      user_id: DEP_ID,
      path: "MEDICATION",
      status: "ACKED",
      due_at_utc: "2026-06-08T08:00:00.000Z",
    });
    // Missed
    await db.collection("reminder_events").insertOne({
      event_id: `evt-wk-missed-${RUN_ID}`,
      user_id: DEP_ID,
      path: "MEDICATION",
      status: "MISSED",
      due_at_utc: "2026-06-09T08:00:00.000Z",
    });
    // Skipped (Ignored in rate calculation)
    await db.collection("reminder_events").insertOne({
      event_id: `evt-wk-skipped-${RUN_ID}`,
      user_id: DEP_ID,
      path: "MEDICATION",
      status: "SKIPPED",
      due_at_utc: "2026-06-10T08:00:00.000Z",
    });

    // Run compile (target Sunday June 14, 2026 night, ensuring Sunday local time across timezones)
    const compileResult = await compileWeeklySummaries(db, new Date("2026-06-14T12:00:00Z"));
    assert.ok(compileResult > 0);

    // Retrieve report
    const reports = await getWeeklyReports(db, CG_ID, DEP_ID);
    assert.equal(reports.length, 1);
    assert.equal(reports[0].weekStartDate, "2026-06-08");
    assert.equal(reports[0].weekEndDate, "2026-06-14");

    // Medications Summary: 1 ACKED, 1 MISSED, 1 SKIPPED. Rate = 1 / (1 + 1) * 100 = 50%
    assert.equal(reports[0].medicationsSummary.rate, 50);
    assert.equal(reports[0].medicationsSummary.takenCount, 1);
    assert.equal(reports[0].medicationsSummary.missedCount, 1);
    assert.equal(reports[0].medicationsSummary.skippedCount, 1);

    // Hydration Summary: Met 2 out of 7 days (Monday, Wednesday). Volume = 2500 + 1500 + 2100 = 6100ml. Rate = 2 / 7 * 100 = 29%
    assert.equal(reports[0].hydrationSummary.targetDaysMet, 2);
    assert.equal(reports[0].hydrationSummary.totalVolumeMl, 6100);
    assert.equal(reports[0].hydrationSummary.rate, 29);
  });

  // ─── 5. Pre-Dose Alerts ────────────────────────────────────────────────────

  test("TC-PRE-DOSE-01: Dispatch pre-dose patient alert 5 minutes before scheduled dose", async () => {
    // Isolate test data by clearing prior events
    await db.collection("reminder_events").deleteMany({ user_id: DEP_ID });
    await db.collection("delivery_attempts").deleteMany({});

    // Set user to have WhatsApp active
    await db.collection("users").updateOne(
      { id: DEP_ID },
      { $set: { whatsapp_active: true } }
    );

    // Create a reminder event scheduled exactly 5 minutes in the future
    const now = new Date();
    const dueIn5 = new Date(now.getTime() + 5 * 60_000);
    const eventId = `dose-predose-${RUN_ID}`;

    await db.collection("reminder_events").insertOne({
      event_id: eventId,
      event_type: "MEDICATION_DUE",
      path: "MEDICATION",
      status: "PENDING",
      user_id: DEP_ID,
      due_at_utc: dueIn5.toISOString(),
      timezone: "Asia/Kolkata",
      policy_id: "default",
      payload: {
        medication_id: MED_ID,
        schedule_id: SCHED_ID,
      },
      created_at_utc: now.toISOString(),
      updated_at_utc: now.toISOString(),
    });

    // Run the reminder engine escalation (which evaluates pre-dose alerts)
    const { runReminderEscalation } = require("../../src/services/reminderEngine");
    await runReminderEscalation(db);

    // Verify a pre-dose delivery attempt was logged for WhatsApp
    const attempt = await db.collection("delivery_attempts").findOne({
      reminder_event_id: eventId,
      channel: "PRE_DOSE_WHATSAPP"
    });

    assert.ok(attempt);
    assert.equal(attempt.status, "SUCCESS");

    // Clear delivery attempts and test fallback channel (when WhatsApp is inactive)
    await db.collection("delivery_attempts").deleteMany({});
    await db.collection("users").updateOne(
      { id: DEP_ID },
      { $set: { whatsapp_active: false } }
    );

    // Run engine again
    await runReminderEscalation(db);

    // Verify it fell back to direct voice call (PRE_DOSE_VOICE)
    const fallbackAttempt = await db.collection("delivery_attempts").findOne({
      reminder_event_id: eventId,
      channel: "PRE_DOSE_VOICE"
    });

    assert.ok(fallbackAttempt);
    assert.equal(fallbackAttempt.status, "SUCCESS");
  });
});
