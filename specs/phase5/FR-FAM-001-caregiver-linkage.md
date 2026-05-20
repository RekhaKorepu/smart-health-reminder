# FR-FAM-001: Caregiver Linkage & Authorization

## 1. Requirement
The system must allow a caregiver to securely request a linkage to a dependent user, and the dependent user must explicitly authorize/consent to this link before any adherence or medication data is shared.

## 2. Acceptance Criteria
1. **Dependent-Initiated Link Tokens**:
   - A dependent (or caregiver acting on their physical device) can generate a unique 6-digit linkage token.
   - The token is valid for exactly 15 minutes and can only be used once.
2. **Caregiver Request**:
   - A caregiver enters the active 6-digit token to submit a linkage request.
   - The request remains in `PENDING` state until the dependent explicitly approves it.
3. **Explicit Consent & Revocation**:
   - Dependents can view pending requests and choose to Approve or Decline.
   - Either the caregiver or the dependent can revoke an active linkage at any time, instantly terminating all data access.
4. **Audit Trail Logging**:
   - All token generations, linkage requests, approvals, declines, and revocations must be permanently recorded in the `audit_logs` collection.

## 3. Data Model

### Collection: `caregiver_links`
| Field | Type | Constraints |
|:---|:---|:---|
| `id` | String | Unique primary key (UUID) |
| `caregiver_id` | String | Foreign key to `users.id` (caregiver role) |
| `dependent_id` | String | Foreign key to `users.id` (dependent role) |
| `status` | String | Enums: `PENDING`, `ACTIVE`, `DECLINED`, `REVOKED` |
| `permissions` | Object | Map: `viewMedications` (bool), `viewHydration` (bool), `receiveMissAlerts` (bool) |
| `created_at_utc` | String | ISO UTC datetime string |
| `updated_at_utc` | String | ISO UTC datetime string |

### Collection: `linkage_tokens`
| Field | Type | Constraints |
|:---|:---|:---|
| `id` | String | Unique primary key (UUID) |
| `dependent_id` | String | Foreign key to `users.id` |
| `token` | String | 6-digit unique string |
| `expires_at_utc` | String | ISO UTC timestamp (15-min TTL) |
| `is_used` | Boolean | True if already consumed |

## 4. API Contracts

### POST /caregivers/tokens/generate
Generate a new 6-digit linkage token.

**Response 201:**
```json
{
  "tokenId": "uuid",
  "token": "489201",
  "expiresAtUtc": "2026-05-20T17:25:21.000Z"
}
```

### POST /caregivers/links/request
Submit a linkage request using a 6-digit token.

**Request Body:**
```json
{
  "token": "489201",
  "permissions": {
    "viewMedications": true,
    "viewHydration": true,
    "receiveMissAlerts": true
  }
}
```

**Response 201:**
```json
{
  "linkId": "uuid",
  "dependentName": "John Smith",
  "status": "PENDING"
}
```

### POST /caregivers/links/:id/approve
Approve a pending linkage request (dependent action).

**Response 200:**
```json
{
  "linkId": "uuid",
  "status": "ACTIVE"
}
```

## 5. Security & Isolation Workflow
1. A caregiver requests access. The backend checks if an active link already exists between the caregiver and dependent to prevent duplicate linkings.
2. The middleware automatically intercepts all dependent-specific queries by caregivers and joins with the `caregiver_links` collection to verify permissions.
3. Access is immediately blocked if the linkage status is not `ACTIVE`.

## 6. UI/UX
- **Link Setup Screen**: Elderly user presses a large button "Add a Helper" to display the 6-digit number in large, bold text.
- **Caregiver Onboarding**: Caregiver inputs the 6-digit code and configures requested alert permissions.

## 7. Test Cases
| ID | Description | Expected |
|:---|:---|:---|
| TC-FAM-LNK-01 | Token expires after 15 minutes | Submitting request with expired token returns 400 Token Expired |
| TC-FAM-LNK-02 | Link remains pending until approved | Caregiver attempting to fetch history receives 403 Forbidden |
| TC-FAM-LNK-03 | Revocation terminates access | Instantly revokes permissions, active dashboards return empty/denied |
| TC-FAM-LNK-04 | Audit log recorded | Every status transition writes a row to the `audit_logs` collection |
