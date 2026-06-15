# Specification: Authentication Module (Register & Login)

This document specifies the technical and behavioral requirements for introducing secure user registration and session management. To maintain a simple, secure, and notification-first experience, we use **Phone Number** as the primary unique identifier instead of email.

---

## 💾 1. Data Schema & Models

### `users` collection changes
We will extend the existing `users` database schema to support secure password storage:

| Field Name | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | Unique identifier (e.g., UUIDv4) |
| `name` | `string` | User's full name (for dashboard display and alert messages) |
| `phone_number` | `string` | Verified phone number in E.164 format (must be unique) |
| `password_hash` | `string` | Securely hashed password (using bcrypt or Argon2) |
| `role` | `string` | `"DEPENDENT"` or `"CAREGIVER"` |
| `whatsapp_active` | `boolean` | Flag to configure pre-dose WhatsApp alerts (defaults to `true`) |
| `created_at_utc` | `string` | ISO 8601 creation timestamp |
| `updated_at_utc` | `string` | ISO 8601 update timestamp |

### Database Constraints
*   **Unique Index**: A unique composite index must exist on the `phone_number` field to prevent duplicate account creation:
    ```javascript
    db.collection("users").createIndex({ phone_number: 1 }, { unique: true })
    ```

---

## 🛡️ 2. Endpoint Specifications

### A. Register Account
*   **Endpoint**: `POST /api/auth/register`
*   **Content-Type**: `application/json`
*   **Payload Requirements**:
    ```json
    {
      "name": "Jane Doe",
      "phoneNumber": "+15551112222",
      "password": "securepassword123",
      "role": "DEPENDENT"
    }
    ```
*   **Payload Validation**:
    1.  `name`: Must be a non-empty string, min 2 characters.
    2.  `phoneNumber`: Must match standard E.164 regex pattern (e.g., `^\+[1-9]\d{1,14}$`).
    3.  `password`: Must be a string with a minimum length of 8 characters.
    4.  `role`: Must be exactly `"DEPENDENT"` or `"CAREGIVER"`.
*   **Response (201 Created)**:
    ```json
    {
      "success": true,
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "user": {
        "id": "u-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
        "name": "Jane Doe",
        "phoneNumber": "+15551112222",
        "role": "DEPENDENT"
      }
    }
    ```
*   **Error Responses**:
    *   `400 Bad Request`: Validation failure (invalid password length, malformed phone number).
    *   `409 Conflict`: Phone number is already registered.

### B. Login Account
*   **Endpoint**: `POST /api/auth/login`
*   **Content-Type**: `application/json`
*   **Payload Requirements**:
    ```json
    {
      "phoneNumber": "+15551112222",
      "password": "securepassword123"
    }
    ```
*   **Payload Validation**:
    1.  `phoneNumber`: Required.
    2.  `password`: Required.
*   **Response (200 OK)**:
    ```json
    {
      "success": true,
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "user": {
        "id": "u-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
        "name": "Jane Doe",
        "phoneNumber": "+15551112222",
        "role": "DEPENDENT"
      }
    }
    ```
*   **Error Responses**:
    *   `401 Unauthorized`: Incorrect phone number or password.

---

## 🔑 3. Token-Based Session Management

1.  **JWT Issue**: Upon successful registration or login, the backend issues a JSON Web Token (JWT) signed with a secure server-side secret (`JWT_SECRET`).
    *   **Payload Claims**:
        *   `sub`: User ID
        *   `role`: User Role (`DEPENDENT` or `CAREGIVER`)
        *   `phone`: Registered phone number
2.  **Authorization Header**: The client stores this token securely (e.g., in Expo's SecureStore) and sends it in the authorization header of every HTTP request:
    ```text
    Authorization: Bearer <JWT_TOKEN>
    ```
3.  **Authentication Middleware**: The backend intercepts requests, verifies the JWT, and binds the user identity to the request:
    ```typescript
    req.user = { id: decoded.sub, role: decoded.role, phoneNumber: decoded.phone }
    ```
