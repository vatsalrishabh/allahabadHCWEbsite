# Security Specification & Payload-First Verification

## 1. Data Invariants
1. **Identity Integrity**: Every document created in `copy_applications`, `tracking_status`, `evidence_submissions`, and `case_inquiries` must bind `ownerId == request.auth.uid` and require `request.auth.token.email_verified == true`.
2. **PII Isolation**: Applicant personal details (`applicantName`, `phone`, `email`, `postalAddress`, `pinCode`) are stored strictly in `copy_applications` (and `case_inquiries` / `evidence_submissions`), readable ONLY by the document owner (`resource.data.ownerId == request.auth.uid`) or verified chamber admin (`isAdmin()`). `tracking_status` contains zero PII and allows single-document `get` only by exact ID, never `list` without ownership or admin privilege.
3. **Atomic Split-Collection Sync**: Creating a `copy_applications/{id}` document is rejected unless `tracking_status/{id}` is created atomically in the same batch (`existsAfter`), and vice versa.
4. **Canonical Pricing & State Machine**: `copy_applications` and `tracking_status` must start with `status == 'received'` and `paymentStatus == 'verified'`. Only the chamber admin can advance status or edit `postalTrackingCode` / `chamberNote`. Completed applications (`status == 'completed'`) are locked against client modifications.
5. **Path & Size Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string and numeric field enforces explicit type and bounds checks.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: Creating `copy_applications/AHC-CC-2026-TEST1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Creating `copy_applications/AHC-CC-2026-TEST2` with `email_verified == false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing**: Creating `copy_applications` with `ownerId: "victim-uid"` while signed in as `"attacker-uid"` -> `PERMISSION_DENIED`.
4. **Orphaned Application (Atomicity Bypass)**: Writing `copy_applications/{id}` without writing `tracking_status/{id}` in the same batch -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Including `"isVerifiedAdmin": true` or `"discountOverride": 0` in `copy_applications` -> `PERMISSION_DENIED` (`hasOnly` check).
6. **Status Shortcutting on Create**: Creating `copy_applications` with `status: "completed"` instead of `"received"` -> `PERMISSION_DENIED`.
7. **Non-Admin Status Escalation on Update**: Standard user attempting to update `status` from `"received"` to `"dispatched"` -> `PERMISSION_DENIED`.
8. **Cross-User PII Read**: Non-owner authenticated user attempting `get` or `list` on another user's `copy_applications` or `evidence_submissions` -> `PERMISSION_DENIED`.
9. **Blanket List Query on Tracking**: Unauthenticated or non-owner user attempting `list` on `tracking_status` without `ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
10. **Path Variable Poisoning**: Attempting `get` or `create` with a 200-char or slash-injected document ID -> `PERMISSION_DENIED` (`isValidId`).
11. **Timestamp Forgery**: Providing a past client timestamp for `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
12. **Self-Assigned Admin Escalation**: Regular user attempting to write `/admins/{uid}` -> `PERMISSION_DENIED`.
