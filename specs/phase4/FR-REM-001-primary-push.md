# FR-REM-001: Primary Channel Delivery (Push Notification)

## 1. Requirement
The primary channel for all medication and hydration reminders is a Mobile Push Notification. Reminders must be dispatched immediately when the event falls due.

## 2. Acceptance Criteria
1. **Immediate Dispatch**:
   - The notification dispatcher evaluates due reminders and sends the initial Push Notification within +/- 60 seconds of the scheduled `dueAtUtc` (NFR-002).
2. **Payload Design**:
   - Push payload must include metadata for lock-screen interactions: `eventId`, `eventType`, `payload` (so the mobile client can display actions like Confirm or Snooze without fully launching the app).
3. **Delivery Log**:
   - Every push dispatch creates a record in the `delivery_attempts` collection with `status = "SUCCESS"` (if sent to APNS/FCM successfully) or `"FAILED"`.

## 3. Data Model

### Collection: `delivery_attempts`
| Field | Type | Constraints |
|:---|:---|:---|
| `id` | String (UUID) | Primary Key |
| `reminder_event_id` | String | Foreign Key to reminder_events, indexed |
| `channel` | String | `"PUSH" | "SMS" | "WHATSAPP" | "VOICE"` |
| `attempt_no` | Number | Integer, 1-indexed |
| `status` | String | `"PENDING" | "SUCCESS" | "FAILED"` |
| `recipient` | String | Push Token, Phone Number, or similar identifier |
| `provider_response` | Object | Raw JSON response from push service (APNS/FCM) |
| `dispatched_at_utc` | String | ISO UTC timestamp |

## 4. API Contracts

### POST /reminders/dispatch
Internal or background cron endpoint to scan due events and trigger primary push dispatch.

**Request Body:**
```json
{
  "eventId": "uuid"
}
```

**Response 200:**
```json
{
  "eventId": "uuid",
  "channel": "PUSH",
  "status": "SUCCESS",
  "dispatchedAtUtc": "2026-05-20T08:00:05.000Z"
}
```

## 5. System Dispatch Logic
When a medication or hydration event scheduled time arrives:
1. Fetch the corresponding reminder event record.
2. Verify its current status is `PENDING` (or transition to `SENT`).
3. Format the push message (e.g. *"Time for Metformin (500mg) - tap to confirm."*).
4. Send the payload to APNS/FCM.
5. Create a `delivery_attempts` record for `attempt_no = 1`, `channel = "PUSH"`, and log the result.
6. Set the `reminder_event` status to `SENT`.

## 6. UI/UX
- **Rich Notification Actions**: On iOS and Android, the push notification displays action buttons:
  - **💊 Medication**: `[Confirm Taken]`, `[Snooze 15 mins]`, `[Skip]`
  - **💧 Hydration**: `[Log 250ml]`, `[Log 500ml]`
- Selecting an action triggers a background POST request to the corresponding confirm/snooze/skip endpoint, executing in <= 2 seconds offline-tolerantly.

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-REM-PUSH-01 | Scheduled time reached | Push dispatch evaluated, event status updated to `SENT`, logs updated |
| TC-REM-PUSH-02 | Client logs offline | Local push queues actions, syncs back confirmation when online |
| TC-REM-PUSH-03 | APNS/FCM failure | Log `delivery_attempts` with `status = "FAILED"`, trigger immediate fallback if configured |
