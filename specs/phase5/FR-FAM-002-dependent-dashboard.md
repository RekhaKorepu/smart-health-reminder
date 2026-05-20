# FR-FAM-002: Dependent Adherence Dashboard Spec

## 1. Description
Caregivers require a premium, highly-visual dashboard to monitor medication adherence and daily hydration levels for linked dependents in near real-time.

## 2. Requirements & Acceptance Criteria
- **Role-Based Access**: The backend API must verify active caregiver links before returning dependent history.
- **Metric Summaries**: Display 7-day medication adherence percentages and daily progress toward hydration goals.
- **Timeline Logs**: Display chronological timeline items of took, skipped, and missed events.

## 3. API Endpoints
- `GET /caregivers/dependents` (Lists active dependents and their basic metrics)
- `GET /caregivers/dependents/:id/history` (Detailed timeline logs of dose/water confirms for the current week)

## 4. UI Dashboard Wireframe Design
```
┌────────────────────────────────────────────────────────┐
│ 🛡️ Caregiver Dashboard                                  │
├────────────────────────────────────────────────────────┤
│ Dependent: JOHN SMITH (Dad)                             │
│                                                        │
│ 💊 Medication Adherence: [██████████░] 90% (7 Days)    │
│ 💧 Daily Hydration:       [██████░░░░] 60% (1200 / 2000ml)│
│                                                        │
│ Recent Timeline:                                       │
│ • 08:00 AM - 💊 Metformin 500mg - TAKEN ✅             │
│ • 10:00 AM - 💧 Water Intake 300ml - LOGGED 💧        │
│ • 01:00 PM - 💊 Lisinopril 10mg - MISSED 🚨            │
└────────────────────────────────────────────────────────┘
```
