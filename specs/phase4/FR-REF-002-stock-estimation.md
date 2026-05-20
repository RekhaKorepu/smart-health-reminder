# FR-REF-002: Medication Stock Estimation & Expected Run-Out Date

## 1. Requirement
The system must automatically estimate remaining medication stock and project the expected run-out date. The calculation must run in real-time (< 2 seconds) and trigger on:
1. Medication stock count manual updates.
2. Dose confirmation (`ACKED`) or skip (`SKIPPED`) action events.
3. Medication schedule updates (creating, editing, or deactivating a schedule).

## 2. Acceptance Criteria
1. **Stock Decrement**: Confirming a dose (`ACKED`) automatically decrements `stockCount` by 1. Skipping a dose (`SKIPPED`) does not decrement stock.
2. **Precision Run-Out Projection**:
   - The system must calculate the exact date/time when `stockCount` will reach `0` by simulating future schedule slots day-by-day, respecting the user's specific timezone and schedule type (DAILY vs WEEKLY).
   - If a medication has no active schedule, the expected run-out date is undefined/null.
3. **Real-time Updates**: Updates to `stockCount` or schedule definitions immediately recalculate the expected run-out date and save it to the medication document.

## 3. Data Model

### Collection: `medications`
| Field | Type | Constraints |
|:---|:---|:---|
| `stock_count` | Number | Required for tracking, non-negative integer |
| `refill_threshold` | Number | Required for tracking, non-negative integer |
| `refill_lead_time_days` | Number | Required for tracking, non-negative integer |
| `expected_run_out_date` | String | ISO UTC timestamp, nullable |

## 4. API Contracts

### GET /medications/:id/stock
Fetch current stock status, remaining doses, and predicted depletion date.

**Response 200:**
```json
{
  "medicationId": "uuid",
  "stockCount": 45,
  "refillThreshold": 10,
  "refillLeadTimeDays": 3,
  "expectedRunOutDate": "2026-06-15T08:00:00.000Z",
  "daysRemaining": 15
}
```

### POST /medications/:id/stock/replenish
Direct endpoint to log restocking/replenishment.

**Request Body:**
```json
{
  "addedQuantity": 60
}
```

**Response 200:**
```json
{
  "medicationId": "uuid",
  "newStockCount": 105,
  "expectedRunOutDate": "2026-07-25T18:00:00.000Z"
}
```

## 5. Calculation Logic (Run-Out Date Simulator)
To calculate `expectedRunOutDate`:
1. Retrieve all active schedules for the medication.
2. If no schedules are active, return `null`.
3. Set `currentStock = medication.stockCount`.
4. Let `currentDate = new Date()` (or matching timezone local day start).
5. Loop day-by-day, projecting future slots:
   - Determine if the projected day matches the schedule rule (for WEEKLY, if day-of-week matches schedule weekdays; for DAILY, every day matches).
   - For each matching day, collect all scheduled slots (Morning, Afternoon, etc., and custom times), sorted chronologically.
   - For each slot, decrement `currentStock` by 1.
   - If `currentStock` hits `0`, return the current simulated date and time as the expected run-out date.
   - Guard against infinite loops: Cap simulated projection at 365 days.

## 6. UI/UX
- **Inventory Card**: Display remaining doses and expected depletion date (e.g., *"45 tablets left • Runs out in 15 days (June 15)"*).
- **Critical Alert UI**: If remaining days is <= `refillLeadTimeDays`, highlight the stock count badge in orange/red with a "Low Stock" indicator.

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-REF-EST-01 | Confirming dose decrements stock | Stock drops by 1, expected run-out date recalculates |
| TC-REF-EST-02 | Skipping dose does not decrement | Stock remains unchanged, expected run-out date is stable |
| TC-REF-EST-03 | Recalculate with no active schedules | Expected run-out date is returned as `null` |
| TC-REF-EST-04 | Restock/Replenish updates run-out | REST API returns correct new stock and extended run-out date |
