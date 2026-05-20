# FR-FAM-004: Emergency Consecutive-Miss Escalation Spec

## 1. Description
Safety-critical policy: If a dependent user misses two (2) consecutive doses of a critical medication (e.g. insulin, heart thinners), standard sequential escalations are bypassed, triggering an high-priority Emergency escalation to caregivers.

## 2. Requirements & Acceptance Criteria
- **Consecutive Count**: Triggered when a critical medication's history shows the two most recent scheduled events both ended as `MISSED`.
- **Immediate Voice Escalation**: The system initiates immediate Voice TTS calls and SMS texts to the linked caregiver's phone.
- **Visual Callout**: Renders a high-contrast emergency banner in red at the top of the caregiver's dashboard screen.

## 3. Workflows
1. Inside `doseService` when marking an event `MISSED`, check if `isCritical === true`.
2. Query the last 2 `dose_events` for this medication. If both are `MISSED`:
   - Set emergency flag for the dependent.
   - Dispatch urgent SMS: `"EMERGENCY: Dad has missed 2 consecutive doses of critical medication Metformin! Please check immediately."`
   - Trigger automated phone call with voice text-to-speech.
