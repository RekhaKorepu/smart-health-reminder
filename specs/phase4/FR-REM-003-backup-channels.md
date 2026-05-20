# FR-REM-003: Supported Backup Channels (SMS, WhatsApp, Voice Call)

## 1. Requirement
The system must support SMS, WhatsApp, and automated Voice Call (Text-to-Speech) as backup communication channels for escalated reminders.

## 2. Acceptance Criteria
1. **SMS Provider Integration**: Mapped to Twilio or similar SMS API interface. Payload must include recipient phone number, alphanumeric sender ID, and plain text message.
2. **WhatsApp Provider Integration**: Mapped to WhatsApp Business API. Support standard templated messages for low-friction confirmation: *"Hi [Name], it's time for your [Medication]. Did you take it? Reply 'YES' to confirm."*
3. **Voice Call Integration**: Mapped to Twilio Voice (TTS). The system triggers an outbound call, reads the reminder text using standard Text-to-Speech, and prompts: *"Press 1 to confirm you have taken your medication, Press 2 to snooze."*
4. **Mock Mode (Local Dev)**: In local environments, actual third-party API calls must be safely mocked/intercepted. Outbound messages are printed to log files with provider response simulations.

## 3. Communication Payloads

### SMS Template
- **Message**: *"SmartHealth: Time for your [MedicationName] [DosageText]. Please confirm taking it in your app or reply CONFIRM."*

### WhatsApp Template
- **Message**:
  ```text
  Smart Health Reminder ⏰
  Hi [User], did you take your [MedicationName] [DosageText] scheduled for [Time]?
  👉 Tap below to confirm:
  [Button: Confirm Taken] [Button: Snooze]
  ```

### Voice Call TTS script
- **Script**: *"Hello, this is a reminder from Smart Health. It is time to take your [MedicationName] [DosageText]. To confirm you have taken it, please press 1. To snooze this reminder, please press 2."*

## 4. API Contracts / Client Interfaces

### Channel Dispatcher Interface
```typescript
export interface DispatchPayload {
  recipientPhoneNumber: string;
  messageText: string;
  templateId?: string;
  variables?: Record<string, string>;
}

export interface ChannelProvider {
  sendSms(payload: DispatchPayload): Promise<{ providerId: string; status: "SENT" | "FAILED" }>;
  sendWhatsApp(payload: DispatchPayload): Promise<{ providerId: string; status: "SENT" | "FAILED" }>;
  initiateVoiceCall(payload: DispatchPayload): Promise<{ providerId: string; status: "SENT" | "FAILED" }>;
}
```

## 5. UI/UX
- **Call-First Mode Option**: Elderly users can select "Voice Call" as their primary or direct secondary backup instead of SMS, catering to visual or cognitive difficulties.
- **Verification Screen**: Caregivers or admins can view delivery logs to see which channel the user actually responded to (e.g., *"Confirmed via Voice IVR at 08:47 AM"*).

## 6. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-REM-BCK-01 | SMS dispatch success | Provider returns success ID, logged in `delivery_attempts` |
| TC-REM-BCK-02 | SMS provider fails | Fallback to WhatsApp triggers immediately |
| TC-REM-BCK-03 | Voice IVR confirmation received | User presses '1' on call, server receives webhook, updates reminder status to `ACKED` |
