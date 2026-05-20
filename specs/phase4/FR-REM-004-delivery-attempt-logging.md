# FR-REM-004: Delivery Attempts and Channel Outcome Persistence

## 1. Requirement
Every reminder delivery attempt (including push notifications, SMS, WhatsApp, and Voice calls) must be persisted with detailed outcome metrics, provider response IDs, timestamps, and retry counts.

## 2. Acceptance Criteria
1. **Transaction Logging**: Each outgoing request creates a `delivery_attempts` document before hitting the provider (marked `PENDING`).
2. **Outcome Capture**: Once the provider returns a response (synchronous success/failure or asynchronous webhook), the status is updated to `SUCCESS` or `FAILED` with raw metadata.
3. **Traceability**: All logs are indexed by `reminder_event_id` to allow caregivers or systems to audit the exact notification path for any missed medication dose.
4. **Resilience**: Database write failures for logs must not block the actual communication attempt; a local retry or fallback logger must capture the event.

## 3. Data Model

### Collection: `delivery_attempts`
| Field | Type | Constraints |
|:---|:---|:---|
| `id` | String (UUID) | Primary Key |
| `reminder_event_id` | String | Indexed |
| `channel` | String | `"PUSH" | "SMS" | "WHATSAPP" | "VOICE"` |
| `attempt_no` | Number | Integer, starting at 1 |
| `status` | String | `"PENDING" | "SUCCESS" | "FAILED"` |
| `error_code` | String | Nullable, system/provider error code |
| `provider_id` | String | Nullable, external transaction ID |
| `provider_response` | Object | Raw JSON object from API provider |
| `dispatched_at_utc` | String | ISO UTC datetime |
| `completed_at_utc` | String | ISO UTC datetime, nullable |

## 4. API Contracts

### GET /reminders/:eventId/attempts
Fetch the full audit trail of delivery attempts for a specific reminder event.

**Response 200:**
```json
[
  {
    "id": "uuid-1",
    "reminderEventId": "uuid-event",
    "channel": "PUSH",
    "attemptNo": 1,
    "status": "FAILED",
    "errorCode": "PUSH_TOKEN_INVALID",
    "dispatchedAtUtc": "2026-05-20T08:00:00.000Z"
  },
  {
    "id": "uuid-2",
    "reminderEventId": "uuid-event",
    "channel": "SMS",
    "attemptNo": 2,
    "status": "SUCCESS",
    "providerId": "SM123456",
    "dispatchedAtUtc": "2026-05-20T08:15:00.000Z"
  }
]
```

## 5. System Workflow
1. Orchestrator triggers delivery step.
2. Insert `delivery_attempts` record with status `"PENDING"`.
3. Invoke provider API.
4. If request succeeds:
   - Update `delivery_attempts` status to `"SUCCESS"`, store `provider_id`.
5. If request fails:
   - Update `delivery_attempts` status to `"FAILED"`, store `error_code` and raw JSON details.
   - Evaluate if immediate backup fallback is required (NFR-003).

## 6. UI/UX
- **Delivery Timeline Visualizer**: A debugging interface or caregiver detail screen showing the chronological reminder funnel (e.g., *"08:00 Push sent (No response) -> 08:15 SMS sent (Delivered) -> 08:16 Confirmed via SMS"*).

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-REM-LOG-01 | Create attempt record | Row is present in DB with initial status `PENDING` |
| TC-REM-LOG-02 | Log successful dispatch | Status moves to `SUCCESS`, provider transaction ID stored |
| TC-REM-LOG-03 | Log API failure | Status moves to `FAILED` with detailed provider error message |
| TC-REM-LOG-04 | Query logs by Event ID | Returns complete chronologically sorted execution path |
