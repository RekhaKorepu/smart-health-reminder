# FR-FAM-002: Dependent Adherence & Hydration Dashboard

## 1. Requirement
The system must provide linked caregivers with a high-fidelity, near real-time dashboard displaying their dependents' daily/weekly medication adherence and hydration progress.

## 2. Acceptance Criteria
1. **Dependent Multi-Profiles**: Caregivers can view a list of all active dependents linked to their account.
2. **7-Day Compliance Metric**: Renders the 7-day adherence rate percentage for medications (computed as `ACKED / (ACKED + MISSED) * 100`).
3. **Daily Hydration Progress**: Displays total daily fluid ounces/milliliters consumed by the dependent relative to their configured target hydration goal.
4. **Chronological Activity Timeline**: Displays a historical timeline log for the current week showing exact times medications were confirmed, skipped, or missed, and water log entries.

## 3. Data Model & Access Control
- Access to dependent data requires verifying `caregiver_links` has an `ACTIVE` link containing `viewMedications: true` or `viewHydration: true` for the requested dependent.
- Calculations must filter out future reminder events (only include past or due events).

## 4. API Contracts

### GET /caregivers/dependents
List all dependents linked to the logged-in caregiver.

**Response 200:**
```json
[
  {
    "dependentId": "uuid-1",
    "name": "John Smith (Dad)",
    "medicationAdherenceRate": 92,
    "hydrationProgressMl": 1200,
    "hydrationTargetMl": 2000,
    "hasActiveEmergencies": false
  }
]
```

### GET /caregivers/dependents/:id/timeline
Fetch chronological event logs for a specific dependent for the last 7 days.

**Response 200:**
```json
{
  "dependentId": "uuid-1",
  "name": "John Smith (Dad)",
  "timeline": [
    {
      "eventId": "event-990",
      "type": "MEDICATION",
      "title": "Metformin 500mg",
      "action": "TAKEN",
      "timestamp": "2026-05-20T08:05:00.000Z"
    },
    {
      "eventId": "event-991",
      "type": "HYDRATION",
      "title": "Water Intake",
      "amountMl": 300,
      "timestamp": "2026-05-20T10:15:00.000Z"
    },
    {
      "eventId": "event-992",
      "type": "MEDICATION",
      "title": "Lisinopril 10mg",
      "action": "MISSED",
      "timestamp": "2026-05-20T13:45:00.000Z"
    }
  ]
}
```

## 5. Timeline Generation Logic
To generate the dependent's timeline log:
1. Fetch all `dose_events` and `hydration_events` for the target dependent within the past 7 days.
2. Sort all items chronologically in descending order (`timestamp` newest first).
3. Map events to canonical shapes (e.g. `type: "MEDICATION" | "HYDRATION"`) and label actions accordingly.
4. Mask sensitive clinical notes if caregiver permissions do not authorize clinical audit logging (NFR-006 compliance).

## 6. UI/UX
- **Dependents Dashboard Grid**: Renders card blocks per dependent.
- **Dynamic Status indicators**: Renders compliance percentages with high-contrast color highlights (Green for >= 80%, Orange for 50-79%, Red for < 50%).

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-FAM-DSH-01 | Unlinked caregiver fetch is rejected | API returns 403 Forbidden |
| TC-FAM-DSH-02 | Accurate compliance percentage | 7-day adherence is mathematically correct and ignores future events |
| TC-FAM-DSH-03 | Hydration progress is summed | Consumed amounts inside logs correctly aggregate to today's progress |
| TC-FAM-DSH-04 | Mixed Timeline sorting | Timeline is sorted chronologically with both water and pill items unified |
