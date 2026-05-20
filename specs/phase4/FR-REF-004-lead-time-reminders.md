# FR-REF-004: Configurable Lead-Time Refill Reminders

## 1. Requirement
The user must be able to configure a custom lead-time window (in days) to receive proactive refill notifications prior to expected stock depletion.

## 2. Acceptance Criteria
1. **Configurable Lead Time**: Users can set `refillLeadTimeDays` (positive integer, typical range 1 to 14 days, default 3 days) for each medication individually.
2. **Proactive Depletion Trigger**:
   - The system evaluates lead times daily (via background cron or on active app loading).
   - If the difference between `expectedRunOutDate` and the current date is less than or equal to `refillLeadTimeDays`, a lead-time warning is triggered.
3. **Prevention of Duplicate Notifications**:
   - Similar to threshold warnings, a lead-time alert creates a single `RefillEvent` record.
   - The system prevents daily duplicate dispatches for the same run-out event by tracking the alert status and checking if a notification has already been sent for the current run-out window.
4. **Recalculation on Schedule Change**: If dosage frequency is decreased (extending expected run-out), any active lead-time alert is automatically cancelled/resolved if the expected run-out date moves outside the lead-time window.

## 3. Data Model

### Collection: `medications`
| Field | Type | Constraints |
|:---|:---|:---|
| `refill_lead_time_days` | Number | Required, default is 3 (range 1–14) |
| `expected_run_out_date` | String | ISO UTC timestamp, nullable |

## 4. API Contracts
Managed under existing medication creation/update endpoints:
- `POST /medications` & `PATCH /medications/:id` accept `refillLeadTimeDays: number`.

### Background Job / Evaluation Logic (CLI/Cron task)
`POST /refills/evaluate-lead-time`
Evaluate lead-time metrics for all active user medications.

**Response 200:**
```json
{
  "evaluatedCount": 12,
  "triggeredCount": 1,
  "alerts": [
    {
      "medicationId": "uuid",
      "medicationName": "Atorvastatin",
      "expectedRunOutDate": "2026-05-23T08:00:00.000Z",
      "daysRemaining": 3,
      "leadTimeThreshold": 3
    }
  ]
}
```

## 5. System Logic (Evaluation Flow)
1. Let `now = current UTC Date()`.
2. Retrieve all active medications where `refillLeadTimeDays` is set and `expectedRunOutDate` is not null.
3. For each medication:
   - Calculate `daysRemaining = (expectedRunOutDate - now) in days`.
   - If `daysRemaining <= refillLeadTimeDays`:
     - Check if an active `RefillEvent` already exists for this medication.
     - If no active event exists, create a new `RefillEvent` with:
       - `status = "PENDING"`
       - `payload = { remainingStock: stockCount, threshold: refillThreshold, expectedRunOutDate }`
       - Send primary push notification warning: *"Refill Warning: Your Atorvastatin runs out in 3 days. Please replenish stock."*

## 6. UI/UX
- **Add/Edit Medication Wizard**: Step 2 includes a "Refill Preference" section:
  - Toggle: "Remind me before I run out"
  - Input: Dropdown or stepper for number of days (1–14 days).
- **Proactive Banners**: Banners with countdown indicators (e.g., *"Metformin will deplete in 2 days"*).

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-REF-LEAD-01 | Run-out date within lead-time window | Evaluate job creates `RefillEvent` and triggers push notification |
| TC-REF-LEAD-02 | Run-out date outside lead-time window | Evaluate job passes without triggering any alerts |
| TC-REF-LEAD-03 | Lead-time changed from 3 to 1 days | Proactive evaluation updates and cancels alert if run-out is 2 days out |
| TC-REF-LEAD-04 | Duplicate execution prevention | Running evaluation job multiple times in same day yields 0 new alerts |
