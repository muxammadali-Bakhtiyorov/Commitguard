# CommitGuard Firestore Security Specification

## 1. Data Invariants
- Every user document (`/users/{userId}`) and all subcollections (`/business/{profileId}`, `/rules/{ruleId}`, `/schedules/{scheduleId}`, `/products/{productId}`, `/approvals/{approvalId}`) belong strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
- Document IDs (`userId`, `profileId`, `ruleId`, `scheduleId`, `productId`, `approvalId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 chars (64 chars for subcollection IDs).
- `createdAt` must equal `request.time` on creation and remain immutable on updates. `updatedAt` must equal `request.time` on creation and update.
- No shadow/extra fields are permitted (`keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update).
- Every string field has strict `.size()` bounds and `ProjectSchedule.status` is restricted to `['Pending', 'Working', 'Done', 'In Progress', 'Scheduled', 'Blocked', 'Review']`.

## 2. Adversarial Payloads Blocked
1. Unauthenticated read/write to `/users/u1/rules/r1` or `/users/u1/business/main` -> `PERMISSION_DENIED`.
2. Unverified email (`email_verified: false`) creating a rule, product, project, or business profile -> `PERMISSION_DENIED`.
3. Cross-user read/list (`uid: u2` reading `/users/u1/schedules`) -> `PERMISSION_DENIED`.
4. Identity spoofing (`uid: u1` creating business profile or schedule with `ownerId: "u2"`) -> `PERMISSION_DENIED`.
5. Shadow field injection (`isAdmin: true`) on business profile or project creation -> `PERMISSION_DENIED`.
6. Oversized ID injection (200-char `scheduleId` or `profileId`) -> `PERMISSION_DENIED`.
7. Oversized `aboutText` (> 4000 chars) or `content` (> 2000 chars) -> `PERMISSION_DENIED`.
8. Invalid project status (`status: "Cancelled"`) or invalid rule category (`category: "unlimited"`) -> `PERMISSION_DENIED`.
9. Client-forged `createdAt` timestamp -> `PERMISSION_DENIED`.
10. Mutating `ownerId` or `createdAt` during business profile or project update -> `PERMISSION_DENIED`.
11. Invalid `approvedDueDate` format (`"Friday"`) on project schedule -> `PERMISSION_DENIED`.
12. Modifying immutable `approvals` record after creation -> `PERMISSION_DENIED`.
