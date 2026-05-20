# FR-FAM-001: Caregiver Linkage & Authorization Spec

## 1. Description
Caregivers must be explicitly linked and authorized by dependent users before any health or adherence data is exposed. This specification details the secure linkage creation, approval, and audit logs.

## 2. Requirements & Acceptance Criteria
- **Linkage Code**: The dependent generates a unique, single-use 6-digit linkage token valid for 15 minutes.
- **Explicit Consent**: The caregiver enters this code to submit a link request. The dependent must explicitly approve this link before data access is enabled.
- **Audit Logging**: Every linkage creation, approval, and revocation must be recorded in the `audit_logs` collection.

## 3. Database Schema Updates
```typescript
interface CaregiverLink {
  id: string;
  caregiver_id: string; // User ID of caregiver
  dependent_id: string; // User ID of dependent
  status: "PENDING" | "ACTIVE" | "REVOKED";
  permissions: {
    view_medications: boolean;
    view_hydration: boolean;
    receive_miss_alerts: boolean;
    receive_low_stock_alerts: boolean;
  };
  created_at_utc: string;
  updated_at_utc: string;
}
```

## 4. API Endpoints
- `POST /caregivers/token/generate` (Dependent generates 6-digit token)
- `POST /caregivers/link/request` (Caregiver requests linkage using token)
- `POST /caregivers/link/:id/approve` (Dependent approves request)
- `POST /caregivers/link/:id/revoke` (Either party revokes link)
