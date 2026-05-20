# FR-FAM-005: Weekly Caregiver Reports & Summaries Spec

## 1. Description
Weekly background service compiles compliance metrics for dependents (total scheduled doses, total confirmed, hydration completion rates) and emails or delivers summaries to caregivers.

## 2. Requirements & Acceptance Criteria
- **Cron Trigger**: Runs every Sunday night at 23:59 local user timezone.
- **Detailed Metrics**: Includes total compliance percent, skipped reasons log, and hydration consistency chart data.
- **Clean Split**: Separates medications and hydration summaries cleanly to prevent cross-contamination.

## 3. Database Schema Updates
```typescript
interface WeeklyCaregiverSummary {
  id: string;
  caregiver_id: string;
  dependent_id: string;
  week_start_date: string; // YYYY-MM-DD
  medication_compliance_rate: number;
  hydration_compliance_rate: number;
  critical_misses_count: number;
  generated_at_utc: string;
}
```

## 4. API Endpoints
- `GET /caregivers/dependents/:id/reports/weekly` (Retrieves past weekly summaries)
