# Security Specification & Payload-First Verification

## 1. Data Invariants & 3-Tier RBAC Model
1. **3-Tier Role Hierarchy**:
   - **Advocate Admin (`advocate_admin`)**: Verified email `vatsalrishabh00@gmail.com` or server-assigned `/admins/{uid}`. Holds exclusive delete permissions across all collections, exclusive read/write access to `counsel_fees` (earnings ledger) and `chamber_staff` (stenographer roster), and full Chamber operational access.
   - **Authorized Stenographer / Typist (`stenographer`)**: Active verified email registered by Advocate Admin under `/chamber_staff/{staffKeyFromEmail}`. Can edit litigation drafts, toggle `allowClientEdit`, rename evidence, assign `annexureNumber` tags, flag blurry scans (`isBlurry`), manage court hearings, and track `chamber_tasks`. Blocked from deleting records, reading `counsel_fees`, or modifying `chamber_staff`.
   - **Client (`client`)**: Standard verified Google user. Isolated strictly to documents where `ownerId == request.auth.uid` or `clientEmail == request.auth.token.email.lower()`. In `litigation_drafts`, clients remain read-only unless `allowClientEdit == true` (in which case updates are restricted to `title`, `draftContent`, `lastEditedByEmail`, `updatedAt`).
2. **PII Isolation & Atomic Sync**: `copy_applications` PII is readable only by owner or verified Chamber Team (`isChamberTeam()`). Creating `copy_applications/{id}` requires atomic creation of `tracking_status/{id}` (`existsAfter`).
3. **In-Memory OAuth Token Isolation**: Google Workspace OAuth access tokens (Docs, Drive, Photos, Meet, Calendar, Chat, Contacts) reside exclusively in JavaScript memory (`cachedWorkspaceToken`) and are purged immediately on sign-out.
4. **Server-Side Binary Vault Protection**: `/api/evidence/file/:storageKey` enforces path confinement (`resolveConfinedPath`), magic-byte MIME validation on upload, and verifies Firebase ID token ownership, Advocate Admin email, or active Firestore `chamber_staff` stenographer record before streaming.

## 2. Adversarial Scenarios Verified by firestore.rules
1. Unauthenticated or unverified-email read/write attempts -> `PERMISSION_DENIED`.
2. Identity spoofing (`ownerId != request.auth.uid`) -> `PERMISSION_DENIED`.
3. Non-batch `copy_applications` create without `tracking_status` -> `PERMISSION_DENIED`.
4. Shadow field injection (`hasOnly` rejection) -> `PERMISSION_DENIED`.
5. Client editing `litigation_drafts` when `allowClientEdit == false` -> `PERMISSION_DENIED`.
6. Client reading another client's `litigation_drafts`, `court_hearings`, or `chamber_messages` -> `PERMISSION_DENIED`.
7. Stenographer or Client attempting `delete` on `litigation_drafts`, `evidence_submissions`, or `court_hearings` -> `PERMISSION_DENIED`.
8. Stenographer or Client attempting to read/write `counsel_fees` earnings ledger -> `PERMISSION_DENIED`.
9. Stenographer or Client attempting to add or elevate users in `chamber_staff` or `admins` -> `PERMISSION_DENIED`.
10. Client marking their own evidence `isBlurry: false` or forging `annexureNumber` status fields -> `PERMISSION_DENIED`.
11. Malformed document IDs or oversized fields -> `PERMISSION_DENIED`.
12. Forged `createdAt` / `updatedAt` timestamps -> `PERMISSION_DENIED`.
