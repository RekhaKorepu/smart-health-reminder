# FR-REM-005: Separate Escalation Policies for Medication vs Hydration

## 1. Requirement
The system must support custom, independent escalation policies for Medication and Hydration streams, allowing for high-frequency/multi-channel alerts for critical medicines and low-frequency/push-only alerts for hydration.

## 2. Acceptance Criteria
1. **Isolated Policies**: Escalation policies for Medication must operate independently of Hydration policies. Modifying a medication policy must have zero side effects on hydration.
2. **Policy Configuration**:
   - **Medication (High Priority)**: Default policy (`medication-default`) targets multiple channels with short intervals (e.g., Push at 0 min, SMS at 15 min, Voice Call at 30 min, marked MISSED at 45 min).
   - **Hydration (Standard Priority)**: Default policy (`hydration-default`) is push-only with a generous window (e.g., Push at 0 min, marked MISSED at 120 min).
3. **Traceable Reference**: Every created `reminder_event` must store a `policyId` indicating the exact policy rule that governs its delivery and escalation.

## 3. Policy Structures

### Default Medication Policy (`medication-default`)
```json
{
  "id": "policy-medication-default",
  "name": "Default Medication Policy",
  "path": "MEDICATION",
  "steps": [
    { "channel": "PUSH", "delay_minutes": 0 },
    { "channel": "SMS", "delay_minutes": 15 },
    { "channel": "VOICE", "delay_minutes": 30 }
  ],
  "miss_window_minutes": 45
}
```

### Default Hydration Policy (`hydration-default`)
```json
{
  "id": "policy-hydration-default",
  "name": "Default Hydration Policy",
  "path": "HYDRATION",
  "steps": [
    { "channel": "PUSH", "delay_minutes": 0 }
  ],
  "miss_window_minutes": 120
}
```

## 4. API Contracts

### GET /policies
Retrieve all escalation policies currently loaded in the database.

**Response 200:**
```json
[
  {
    "id": "policy-medication-default",
    "name": "Default Medication Policy",
    "path": "MEDICATION",
    "missWindowMinutes": 45
  },
  {
    "id": "policy-hydration-default",
    "name": "Default Hydration Policy",
    "path": "HYDRATION",
    "missWindowMinutes": 120
  }
]
```

## 5. System Logic
- During reminder event generation:
  - For Medication: `policyId` is set to `"policy-medication-default"`.
  - For Hydration: `policyId` is set to `"policy-hydration-default"`.
- When a user updates their preferences, they can configure custom grace durations or turn off voice calls without affecting the other path's parameters.

## 6. UI/UX
- **Settings Screen**: A dedicated "Reminder Preferences" tab where the user can customize:
  - **Medication Reminders**: Toggle SMS or Voice call backups.
  - **Hydration Reminders**: Change notification frequency or silence alerts outside specific hours.

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-REM-POL-01 | Hydration event generation | Uses `policy-hydration-default` ID and push-only rules |
| TC-REM-POL-02 | Medication event generation | Uses `policy-medication-default` ID and multi-channel rules |
| TC-REM-POL-03 | Customization isolation | Editing Medication delay from 15 to 20 minutes leaves Hydration configuration completely untouched |
