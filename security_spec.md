# CalcuAudit Security Specification & Firestore Rules Invariants

## Phase 0 — Data & Access Invariants

1. **Authentication Boundary**:
   - Google Sign-In via Firebase Authentication is the sole sign-in provider.
   - All Firestore reads and writes require `request.auth != null`.
   - All Firestore writes require verified Google email (`request.auth.token.email_verified == true`).
   - All document IDs are validated against `^[a-zA-Z0-9_\-]+$` (1–128 chars).

2. **Multi-Tenant Isolation (Ownership & RBAC)**:
   - `/users/{userId}`: Strictly private to `request.auth.uid == userId` (or verified platform admin). `planTier` is locked to `'Free'` on client create and immutable on client update (preventing privilege/billing self-escalation).
   - `/savedCalculations/{calcId}`: Strictly isolated to `resource.data.ownerId == request.auth.uid`. `ownerId` and `createdAt` are immutable.
   - `/savedReports/{reportId}`: Strictly isolated to `resource.data.ownerId == request.auth.uid`. `reviewStatus` restricted to approved enum values.
   - `/auditEngagements/{engagementId}`: Strictly isolated to `resource.data.ownerId == request.auth.uid`. Once `status == 'Completed'`, updates and deletes are blocked (terminal state immutability).
   - `/auditEvents/{eventId}`: Append-only immutable audit log. Authenticated users can create and read their own events, never update or delete (`allow update, delete: if false`).

3. **Dirty Dozen Red-Team Vectors Verified Against Rules**:
   - Unauthenticated read/list on any collection -> **DENIED**
   - Cross-tenant get/list/update/delete (`ownerId != request.auth.uid`) -> **DENIED**
   - Self-escalation of `planTier` (`'Enterprise'`) on `/users/{uid}` -> **DENIED**
   - Injecting undeclared extra fields (mass assignment) -> **DENIED** (`hasOnly`)
   - Forging `createdAt` or `updatedAt` timestamps -> **DENIED** (`== request.time`)
   - Mutating `ownerId` or `createdAt` on update -> **DENIED**
   - Modifying or deleting a `Completed` audit engagement -> **DENIED**
   - Editing or deleting an `/auditEvents` record -> **DENIED**
   - Oversized string payloads (> max schema bounds) -> **DENIED**
   - Invalid enum values for `reviewStatus` / `status` -> **DENIED**
   - Unverified email writes -> **DENIED**
   - Path-traversal or invalid characters in document IDs -> **DENIED**
