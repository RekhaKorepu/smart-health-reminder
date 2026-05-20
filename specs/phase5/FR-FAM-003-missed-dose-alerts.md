# FR-FAM-003: Caregiver Missed Dose Alerts Spec

## 1. Description
When a dependent user misses a medication dose, the system must trigger immediate warnings to linked caregivers who have the `receive_miss_alerts` permission enabled.

## 2. Requirements & Acceptance Criteria
- **Miss Event Trigger**: Triggered when a `ReminderEvent` transitions to `MISSED` state (grace and miss window expire).
- **Escalation Priority**: If the medication is marked as **Critical**, the caregiver receives push, SMS, and WhatsApp alerts immediately. If non-critical, standard push/in-app alert is sent.
- **Idempotency**: Prevent duplicate caregiver alerts for the same missed dose event.

## 3. Database Schema Updates
```typescript
interface CaregiverNotificationLog {
  id: string;
  link_id: string;
  reminder_event_id: string;
  channel: "PUSH" | "SMS" | "WHATSAPP";
  status: "PENDING" | "SENT" | "FAILED";
  recipient_phone: string;
  sent_at_utc: string;
}
```

## 4. Workflows
1. Scheduler or orchestrator task marks a dose `ReminderEvent` as `MISSED`.
2. System queries `caregiver_links` for active links linked to the dependent.
3. For each active link with `receive_miss_alerts` active, formats outbound alerts:
   `"Alert: Dad missed his 8:00 AM Metformin dose. Please follow up."`
4. Logs outcome in the `caregiver_notification_logs` collection.
