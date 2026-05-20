# FR-REM-002: Multi-Channel Reminder Escalation Orchestration

## 1. Requirement
If a reminder remains unacknowledged (status is `SENT`, `PENDING`, or `SNOOZED`) after the configured grace period, the system must sequentially escalate notifications through backup channels (SMS, WhatsApp, Voice) according to the active escalation policy.

## 2. Acceptance Criteria
1. **Grace Period Guard**: No escalation occurs until the grace period (e.g., 15 minutes) for the current step has expired without a user response (`ACKED` or `SKIPPED`).
2. **Terminal Stop**: The escalation pipeline stops immediately if the user performs a terminal action (`ACKED` or `SKIPPED`). Subsequent channels in the queue will not be triggered.
3. **Escalation Progression**:
   - Step 1: Push (0 min lag)
   - Step 2: SMS (15 min lag if unconfirmed)
   - Step 3: WhatsApp (30 min lag if unconfirmed)
   - Step 4: Voice Call (45 min lag if unconfirmed)
4. **Transition to Missed**: If the escalation sequence is exhausted and the "Miss Window" expires (e.g., 60 minutes), the event's status is set to `MISSED` and caregiver notification rules are evaluated.

## 3. Data Model

### Collection: `escalation_policies`
| Field | Type | Constraints |
|:---|:---|:---|
| `id` | String (UUID) | Primary Key |
| `name` | String | e.g. `"critical_medication_policy" | "hydration_policy"` |
| `steps` | Array of Objects | Ordered list of channels and their grace delays |
| `steps.channel` | String | `"PUSH" | "SMS" | "WHATSAPP" | "VOICE"` |
| `steps.delay_minutes` | Number | Integer, time after dueAtUtc |
| `miss_window_minutes`| Number | Integer, time after which status becomes MISSED |

## 4. System Logic (Orchestration Engine)
A background processor runs every 1 minute to check for reminders that require escalation.

```javascript
async function runEscalationEngine(db) {
  const now = new Date();
  
  // Find all reminder events that are active and not in a terminal state
  const activeEvents = await db.collection("reminder_events")
    .find({ status: { $in: ["PENDING", "SENT", "SNOOZED"] } })
    .toArray();
    
  for (const event of activeEvents) {
    const policy = await db.collection("escalation_policies").findOne({ id: event.policyId });
    if (!policy) continue;
    
    const minutesSinceDue = Math.floor((now.getTime() - new Date(event.dueAtUtc).getTime()) / 60000);
    
    // Check if miss window is exceeded
    if (minutesSinceDue >= policy.miss_window_minutes) {
      await db.collection("reminder_events").updateOne(
        { event_id: event.eventId },
        { $set: { status: "MISSED", updated_at_utc: now.toISOString() } }
      );
      // Trigger Caregiver Missed-Dose alert (Phase 5)
      continue;
    }
    
    // Determine which step should be active
    let activeStepIndex = -1;
    for (let i = 0; i < policy.steps.length; i++) {
      if (minutesSinceDue >= policy.steps[i].delay_minutes) {
        activeStepIndex = i;
      }
    }
    
    if (activeStepIndex === -1) continue; // Not due for any step yet
    
    const targetStep = policy.steps[activeStepIndex];
    
    // Check if we already attempted this channel for this event
    const attemptExists = await db.collection("delivery_attempts").findOne({
      reminder_event_id: event.eventId,
      channel: targetStep.channel
    });
    
    if (!attemptExists) {
      // Execute delivery
      await dispatchToChannel(db, event, targetStep.channel, activeStepIndex + 1);
    }
  }
}
```

## 5. UI/UX
- **User Preference Panel**: Users can view the escalation timeline (e.g., *"If you don't confirm your medicine within 15 minutes, we will text you. If not confirmed in 30 minutes, we will call you."*).
- **Grace Window Indicator**: The in-app active reminder displays a small timer showing remaining grace time: *"Please confirm within 8 minutes to prevent phone call reminder."*

## 6. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-REM-ESC-01 | Grace period expires | SMS backup channel is triggered, status remains active |
| TC-REM-ESC-02 | User confirms during SMS grace period | Confirm action stops WhatsApp and Voice channels from executing |
| TC-REM-ESC-03 | Fully ignored reminder | System executes SMS -> WhatsApp -> Voice, then marks as `MISSED` |
| TC-REM-ESC-04 | Snooze behavior | Snoozing resets the base reference time for escalation delays |
