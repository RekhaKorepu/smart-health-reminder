# FR-REF-005: Caregiver Low-Stock Alerts for Critical Medications

## 1. Requirement
The system must support flagging specific medications as "Critical" and automatically dispatching low-stock or run-out alerts to linked caregivers when remaining stock falls below the threshold.

## 2. Acceptance Criteria
1. **Critical Flag**: Medications have an optional `isCritical` boolean flag (default `false`).
2. **Caregiver Association Check**:
   - Alerts are dispatched to caregivers only if a valid, active relationship exists in `caregiver_links` collection.
   - The user must have granted "refill notifications" permission to the caregiver (or enabled by default for authorized links).
3. **Escalated Low-Stock Trigger**:
   - When a critical medication's stock count falls below `refillThreshold` or `refillLeadTimeDays`, the low-stock notification goes to *both* the dependent user (primary) and the linked caregiver (secondary channel).
   - Non-critical medication low-stock notifications are delivered solely to the primary user.

## 3. Data Model

### Collection: `medications`
| Field | Type | Constraints |
|:---|:---|:---|
| `is_critical` | Boolean | Optional, default `false` |

### Collection: `caregiver_links`
| Field | Type | Constraints |
|:---|:---|:---|
| `caregiver_user_id` | String | Required, foreign key to users |
| `dependent_user_id` | String | Required, foreign key to users |
| `refill_alerts_enabled` | Boolean | Required, default `true` |
| `status` | String | `"PENDING" | "ACTIVE" | "REVOKED"` |

## 4. API Contracts
- `POST /medications` & `PATCH /medications/:id` accept `isCritical: boolean`.
- `PATCH /caregivers/links/:id` accepts `refillAlertsEnabled: boolean`.

## 5. System Notification Dispatch Logic
When a `RefillEvent` is created (due to threshold or lead-time):
1. Load medication details.
2. If `medication.isCritical === true`:
   - Fetch all active caregiver links from `caregiver_links` where `dependent_user_id = medication.userId`, `status = "ACTIVE"`, and `refill_alerts_enabled = true`.
   - For each active caregiver:
     - Log a `delivery_attempts` entry for the caregiver.
     - Dispatch low-stock SMS/WhatsApp alert: *"Caregiver Notice: [User Name] is low on critical medication: [Medication Name] (Only [Count] left)."*

## 6. UI/UX
- **Add/Edit Medication Wizard**: Toggle switch: *"Mark as Critical Medication (triggers urgent alerts to caregivers if stock runs low)"*.
- **Caregiver Dashboard**: A dedicated section displaying "Low Stock Warnings" for their linked dependents.

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-REF-CG-01 | Critical medication falls low | User and active caregivers get notified |
| TC-REF-CG-02 | Non-critical medication falls low | Only user gets notified, caregivers ignored |
| TC-REF-CG-03 | Caregiver notifications toggled off | Only user gets notified even if medication is critical |
| TC-REF-CG-04 | Caregiver link revoked | Caregiver does not receive any low stock alerts |
