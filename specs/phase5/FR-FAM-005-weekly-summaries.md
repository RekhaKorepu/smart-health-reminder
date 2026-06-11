# FR-FAM-005: Weekly Caregiver Reports & Summaries

## 1. Requirement
The system must generate weekly compliance summaries for each active dependent, splitting medication adherence rates and hydration goals completion metrics cleanly, and deliver them to linked caregivers.

## 2. Acceptance Criteria
1. **Automated Weekly Compilation**:
   - A background CRON worker compiles compliance metrics every Sunday night at `23:59` relative to the dependent's configured local timezone.
2. **Comprehensive Adherence Splits**:
   - **Medications**: Calculates total taken, skipped, and missed counts, and a final compliance percentage.
   - **Hydration**: Calculates total days the daily goal target was successfully met, total fluid volume consumed, and a completion consistency rate.
3. **Weekly Delivery**:
   - Summaries are stored in the database and made available to caregivers via the client API.

## 3. Data Model

### Collection: `weekly_summaries`
| Field | Type | Constraints |
|:---|:---|:---|
| `id` | String | Unique primary key (UUID) |
| `caregiver_id` | String | Foreign key to `users.id` |
| `dependent_id` | String | Foreign key to `users.id` |
| `week_start_date` | String | Format: `YYYY-MM-DD` |
| `week_end_date` | String | Format: `YYYY-MM-DD` |
| `medications_summary` | Object | `{ dueCount: 14, takenCount: 12, skippedCount: 1, missedCount: 1, rate: 85 }` |
| `hydration_summary` | Object | `{ targetDaysMet: 5, totalVolumeMl: 10500, targetMl: 2000, rate: 71 }` |
| `created_at_utc` | String | ISO UTC datetime string |

## 4. Workflows & Compilation Logic

The weekly summary compiler executes as follows:

1. **Trigger**: Cron job runs. For each user:
2. **Fetch Range**: Calculate timezone-safe local date boundaries for the past week:
   - `Start Date`: Monday 00:00:00 (user local timezone)
   - `End Date`: Sunday 23:59:59 (user local timezone)
3. **Compile Medications**:
   - Query all `dose_events` within the date range.
   - Sum `ACKED` as `takenCount`, `SKIPPED` as `skippedCount`, and `MISSED` as `missedCount`.
   - Calculate rate: `takenCount / (takenCount + missedCount) * 100`.
4. **Compile Hydration**:
   - Query all daily hydration summaries within the date range.
   - Sum the number of days where `progress >= target`.
   - Aggregate total volume consumed.
5. **Upsert Document**: Insert/update the computed document into the `weekly_summaries` collection.

## 5. API Contracts

### GET /caregivers/dependents/:id/reports/weekly
Fetch historical weekly summaries generated for a linked dependent.

**Query Parameters:**
- `limit` (number, default: 10)

**Response 200:**
```json
[
  {
    "summaryId": "uuid",
    "weekStartDate": "2026-05-11",
    "weekEndDate": "2026-05-17",
    "medicationsSummary": {
      "dueCount": 14,
      "takenCount": 12,
      "skippedCount": 1,
      "missedCount": 1,
      "rate": 92
    },
    "hydrationSummary": {
      "targetDaysMet": 5,
      "totalVolumeMl": 10500,
      "rate": 71
    }
  }
]
```

## 6. UI/UX
- **Weekly Progress Charts**: Renders a visually clean summary card showing dad's weekly stats with positive reinforcements (e.g., *"Dad completed 92% of medications and hit his hydration target 5/7 days! 🎉"*).
- **Historic Grid**: Allows the caregiver to select and compare previous weeks' compliance scores side-by-side.

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-FAM-REP-01 | Cron executes correctly on Sunday boundary | Correct dates mapped to Monday 00:00:00 - Sunday 23:59:59 local times |
| TC-FAM-REP-02 | Compliance calculation ignores skipped doses | Skipped doses are tracked, but do not penalize the final compliance percentage |
| TC-FAM-REP-03 | Hydration completion aggregates correctly | Days met equals number of days daily target was reached |
| TC-FAM-REP-04 | Caregiver access restrictions | Access is rejected if caregiver is not linked to the dependent |
