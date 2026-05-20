# FR-FAM-003: Caregiver Missed Dose Alerts

## 1. Requirement
The system must immediately notify linked caregivers when a dependent user fails to confirm a scheduled medication dose within the configured miss window.

## 2. Acceptance Criteria
1. **Miss State Trigger**: The alert process must run automatically once a `ReminderEvent` transitions to the `MISSED` state.
2. **Channel Escalation**:
   - For **Critical Medications**: Caregivers are notified immediately via Push Notification, SMS, and WhatsApp alerts.
   - For **Standard Medications**: Caregivers are notified via standard in-app/push messages.
3. **No Duplicate Alerts**: Built-in idempotency ensures caregivers are only notified once per missed dose event.

## 3. Data Model

### Collection: `caregiver_alerts`
| Field | Type | Constraints |
|:---|:---|:---|
| `id` | String | Unique primary key (UUID) |
| `link_id` | String | Foreign key to `caregiver_links.id` |
| `reminder_event_id` | String | Foreign key to `reminder_events.event_id` |
| `channel` | String | Enums: `PUSH`, `SMS`, `WHATSAPP`, `VOICE` |
| `status` | String | Enums: `PENDING`, `DISPATCHED`, `FAILED` |
| `recipient_phone` | String | E.164 phone number of caregiver |
| `dispatched_at_utc` | String | ISO UTC datetime string |

## 4. Workflows & Notification Orchestration

When a dose's grace/miss window expires and the status updates to `MISSED`:

```mermaid
flowchart TD
    A[Reminder Status -> MISSED] --> B{Retrieve Active Caregiver Links}
    B -- Found Links --> C{Check isCritical Flag}
    C -- Yes (Critical) --> D[Dispatch Push + SMS + WhatsApp]
    C -- No (Standard) --> E[Dispatch standard Push Alert]
    D --> F[Log attempt in caregiver_alerts]
    E --> F
```

### Communication Templates
- **Standard Notification**:
  `"Alert: [Dependent Name] missed their scheduled dose of [Medication Name] ([Dosage]). Please check in on them."`
- **Critical Alert SMS**:
  `"🚨 CRITICAL ALERT: [Dependent Name] has missed their critical dose of [Medication Name] ([Dosage]). Please contact them immediately."`

## 5. API Contracts

### GET /caregivers/alerts
Fetch all missed dose alerts triggered for linked dependents.

**Response 200:**
```json
[
  {
    "alertId": "uuid",
    "dependentName": "John Smith (Dad)",
    "medicationName": "Metformin",
    "dosageText": "500mg",
    "missedAtUtc": "2026-05-20T13:45:00.000Z",
    "isCritical": true,
    "channelDispatched": "SMS"
  }
]
```

## 6. UI/UX
- **Caregiver Push Alert**: System sends high-priority notifications with standard icons (🚨 for critical, 💊 for regular).
- **In-App Notification Feed**: Caregivers can view a listing of historic dependent missed dose warnings.

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-FAM-MSD-01 | Standard dose miss triggers Push | Caregiver receives Push; SMS is not sent |
| TC-FAM-MSD-02 | Critical dose miss triggers multiple channels | Caregiver receives Push, SMS, and WhatsApp alerts simultaneously |
| TC-FAM-MSD-03 | Prevent duplicate alerts | Running the orchestrator multiple times does not dispatch duplicate notifications |
| TC-FAM-MSD-04 | Permissions boundary respected | Caregivers with `receiveMissAlerts: false` receive no notifications |
