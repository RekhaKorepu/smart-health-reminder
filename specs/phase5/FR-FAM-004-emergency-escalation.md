# FR-FAM-004: Emergency Consecutive-Miss Escalation

## 1. Requirement
The system must detect when a dependent user misses two (2) consecutive doses of a critical medication (e.g. insulin, anticoagulants), and immediately trigger an high-priority Emergency alert (incorporating SMS and automated Voice TTS calls) to all linked caregivers.

## 2. Acceptance Criteria
1. **Consecutive Miss Detection**:
   - The system checks the historical logs of the specific medication schedule when an event goes `MISSED`.
   - If the two most recent scheduled instances are both `MISSED` (with no confirmations `ACKED` or skips `SKIPPED` in between), the emergency is triggered.
2. **Immediate Backup Delivery**:
   - Sequential policy delays are bypassed entirely.
   - The system initiates an automated phone call (Voice text-to-speech) and emergency text alerts to the caregivers.
3. **Emergency State Persistence**:
   - The dependent user's state is flagged as `IN_EMERGENCY`.
   - The flag resolves automatically when the dependent takes a subsequent dose or the caregiver manually acknowledges the emergency inside the dashboard.

## 3. Data Model

### Collection: `dependent_emergencies`
| Field | Type | Constraints |
|:---|:---|:---|
| `id` | String | Unique primary key (UUID) |
| `dependent_id` | String | Foreign key to `users.id` |
| `medication_id` | String | Foreign key to `medications.id` |
| `missed_event_ids` | Array | List of the 2 missed `ReminderEvent` IDs |
| `status` | String | Enums: `ACTIVE`, `RESOLVED` |
| `resolved_by` | String | Enums: `DEPENDENT_TAKE`, `CAREGIVER_ACK`, `ADMIN` |
| `created_at_utc` | String | ISO UTC timestamp |
| `resolved_at_utc` | String | ISO UTC timestamp, nullable |

## 4. Emergency Orchestration Workflow

```mermaid
flowchart TD
    A[Dose Event -> MISSED] --> B{Is Medication Critical?}
    B -- Yes --> C{Retrieve Last 2 Schedule Doses}
    B -- No --> Exit([End])
    C --> D{Are both instances MISSED?}
    D -- Yes --> E[Set State to IN_EMERGENCY]
    D -- No --> Exit
    E --> F[Trigger Voice TTS Call to Caregiver]
    E --> G[Dispatch Urgent Emergency SMS]
    F --> H[Log in dependent_emergencies]
    G --> H
```

### Urgent Voice Call TTS Text:
`"Emergency alert from Smart Health Reminder. John Smith has missed two consecutive critical doses of Metformin. Please contact John immediately."`

## 5. API Contracts

### GET /caregivers/emergencies
Fetch active emergencies for linked dependents.

**Response 200:**
```json
[
  {
    "emergencyId": "uuid",
    "dependentName": "John Smith (Dad)",
    "medicationName": "Metformin",
    "missedDoseTimes": [
      "2026-05-20T08:00:00.000Z",
      "2026-05-20T21:00:00.000Z"
    ],
    "status": "ACTIVE",
    "createdAtUtc": "2026-05-20T21:45:00.000Z"
  }
]
```

### POST /caregivers/emergencies/:id/resolve
Manually resolve/acknowledge an active emergency.

**Response 200:**
```json
{
  "emergencyId": "uuid",
  "status": "RESOLVED",
  "resolvedBy": "CAREGIVER_ACK"
}
```

## 6. UI/UX
- **Emergency Dashboard Banner**: Renders a large red banner at the top of the caregiver's screen.
- **Urgent Callout Panel**: Prompts the caregiver with direct quick-dial buttons to call the dependent or emergency services.

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-FAM-EMG-01 | Single miss does not trigger emergency | Standard missed alert sent; `IN_EMERGENCY` is false |
| TC-FAM-EMG-02 | Two consecutive misses trigger | Urgent Voice TTS and SMS are fired; status is `ACTIVE` |
| TC-FAM-EMG-03 | Intermediate skip resets consecutive count | If pattern is Miss -> Skip -> Miss, emergency is NOT triggered |
| TC-FAM-EMG-04 | Dependent dose confirmation auto-resolves | Dependent taking the next pill immediately clears the emergency flag |
