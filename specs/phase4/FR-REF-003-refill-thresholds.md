# FR-REF-003: Medication Refill Threshold Warnings

## 1. Requirement
The system must generate a refill alert when the remaining stock count falls below or is equal to a user-configured threshold. The alert must prevent duplicate dispatches for the same threshold violation event.

## 2. Acceptance Criteria
1. **Trigger Condition**: An alert is evaluated and potentially created whenever the medication stock drops (e.g., after a dose is marked `ACKED` or manually adjusted downwards).
2. **Alert State Creation**: If `medication.stockCount <= medication.refillThreshold`, a `RefillEvent` document is created in the `refill_events` collection with status `PENDING`.
3. **Idempotency (De-duplication)**:
   - Only one unresolved `RefillEvent` (`PENDING` or `NOTIFIED`) can exist for a given medication at any time.
   - If an active/unresolved refill event already exists, no duplicate event or notification will be dispatched.
4. **Resolution/Reset**: When the user adds stock (replenishes) such that `stockCount > refillThreshold`, any existing `PENDING` or `NOTIFIED` refill events for that medication are marked as `RESOLVED`. This resets the trigger so that the alert will fire again when stock drops below threshold next time.

## 3. Data Model

### Collection: `refill_events`
| Field | Type | Constraints |
|:---|:---|:---|
| `id` | String (UUID) | Primary Key |
| `medication_id` | String | Foreign Key to medications, indexed |
| `user_id` | String | Foreign Key to users |
| `remaining_stock` | Number | Stock count at time of trigger |
| `threshold` | Number | Configured threshold at time of trigger |
| `expected_run_out_date` | String | Expected run-out date at time of trigger |
| `status` | String | `"PENDING" | "NOTIFIED" | "RESOLVED"` |
| `created_at_utc` | String | ISO UTC timestamp |
| `updated_at_utc` | String | ISO UTC timestamp |

## 4. API Contracts

### GET /refills/active
List all active (unresolved) refill alerts for the user.

**Response 200:**
```json
[
  {
    "id": "uuid",
    "medicationId": "uuid",
    "medicationName": "Metformin",
    "remainingStock": 8,
    "threshold": 10,
    "expectedRunOutDate": "2026-06-02T08:00:00.000Z",
    "status": "NOTIFIED",
    "createdAtUtc": "2026-05-20T08:00:00.000Z"
  }
]
```

### POST /refills/:id/acknowledge
Allows user or caregiver to acknowledge the low stock alert, moving it from `PENDING` to `NOTIFIED` or suppressing further warnings until next replenishment.

**Response 200:**
```json
{
  "id": "uuid",
  "status": "NOTIFIED"
}
```

## 5. System Logic (Trigger Workflow)
```mermaid
graph TD
    A[Dose Confirmed or Stock Updated] --> B{Stock <= Threshold?}
    B -- No --> C{Active Refill Event exists?}
    C -- Yes --> D[Resolve active Refill Event to RESOLVED]
    C -- No --> E[Do nothing]
    B -- Yes --> F{Active Refill Event exists?}
    F -- Yes --> G[Ignore/Do nothing - duplicate prevented]
    F -- No --> H[Create new RefillEvent status=PENDING]
    H --> I[Orchestrate Notification dispatch]
```

## 6. UI/UX
- **Home Tab Warning Bar**: A yellow/red alert banner appears at the top of the Home tab when any critical low-stock event is active: *"Refill Alert: You are low on Metformin (8 left). [Order Refill]"*.
- **Inventory Badges**: High contrast red badges next to low medications in the inventory list.

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-REF-THR-01 | Stock drops below threshold first time | `RefillEvent` created with `PENDING`, notification queued |
| TC-REF-THR-02 | Stock drops further below threshold | No new `RefillEvent` is created; existing event is preserved |
| TC-REF-THR-03 | Stock replenished above threshold | Existing `RefillEvent` status updated to `RESOLVED` |
| TC-REF-THR-04 | Stock falls below threshold again after reset | A new `RefillEvent` is successfully created and triggered |
