import { REMINDER_STATUS_TRANSITION_GUARDS } from "../domain";
import type { RepositoryBoundarySpec } from "./types";

export const REPOSITORY_BOUNDARIES: RepositoryBoundarySpec[] = [
  {
    name: "MedicationRepository",
    entity: "Medication",
    methods: [
      { name: "create", purpose: "Create a medication record." },
      { name: "getById", purpose: "Get one medication by identifier." },
      { name: "listActiveByUser", purpose: "Fetch active medications for a user." },
      { name: "updateStock", purpose: "Update current stock state and refill metadata." },
      { name: "softDelete", purpose: "Mark a medication inactive without deleting history." },
    ],
  },
  {
    name: "MedicationScheduleRepository",
    entity: "MedicationSchedule",
    methods: [
      { name: "create", purpose: "Create a medication schedule." },
      { name: "getById", purpose: "Get one schedule by identifier." },
      { name: "listActiveByUser", purpose: "Fetch active medication schedules for a user." },
      { name: "update", purpose: "Update schedule timing or lifecycle state." },
    ],
  },
  {
    name: "HydrationPlanRepository",
    entity: "HydrationPlan",
    methods: [
      { name: "create", purpose: "Create a hydration plan." },
      { name: "getById", purpose: "Get one hydration plan by identifier." },
      { name: "listActiveByUser", purpose: "Fetch active hydration plans for a user." },
      { name: "update", purpose: "Update hydration goals or active window." },
    ],
  },
  {
    name: "ReminderEventRepository",
    entity: "ReminderEvent",
    methods: [
      { name: "createIfAbsent", purpose: "Persist a reminder event idempotently." },
      { name: "getByEventId", purpose: "Fetch a reminder event by canonical event ID." },
      { name: "listDueByPath", purpose: "Fetch due events by path and time window." },
      { name: "updateStatus", purpose: "Apply a valid reminder status transition." },
    ],
  },
  {
    name: "ConfirmationEventRepository",
    entity: "ConfirmationEvent",
    methods: [
      { name: "createIfAbsent", purpose: "Persist a confirmation idempotently." },
      { name: "listByEventId", purpose: "Fetch confirmations for a reminder event." },
    ],
  },
  {
    name: "CaregiverLinkRepository",
    entity: "CaregiverLink",
    methods: [
      { name: "create", purpose: "Create a caregiver-dependent linkage." },
      { name: "getLink", purpose: "Fetch linkage status and details." },
      { name: "updateStatus", purpose: "Transition status of a link." },
    ],
  },
  {
    name: "LinkageTokenRepository",
    entity: "LinkageToken",
    methods: [
      { name: "create", purpose: "Generate a new verification token." },
      { name: "getByToken", purpose: "Fetch linkage token details." },
      { name: "markAsUsed", purpose: "Mark a token as consumed." },
    ],
  },
  {
    name: "CaregiverAlertRepository",
    entity: "CaregiverAlert",
    methods: [
      { name: "create", purpose: "Log a caregiver missed dose alert." },
      { name: "listByCaregiver", purpose: "Fetch alerts dispatched to a caregiver." },
    ],
  },
  {
    name: "DependentEmergencyRepository",
    entity: "DependentEmergency",
    methods: [
      { name: "create", purpose: "Log a new active emergency." },
      { name: "listActiveByCaregiver", purpose: "Fetch active emergencies for linked dependents." },
      { name: "resolve", purpose: "Resolve/Acknowledge an emergency." },
    ],
  },
  {
    name: "WeeklySummaryRepository",
    entity: "WeeklySummary",
    methods: [
      { name: "create", purpose: "Store weekly compliance metrics." },
      { name: "listByCaregiverAndDependent", purpose: "Fetch historical compliance reports." },
    ],
  },
];

export { REMINDER_STATUS_TRANSITION_GUARDS };
