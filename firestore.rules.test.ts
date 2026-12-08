/**
 * Verification suite specification for the Dirty Dozen security payloads against firestore.rules.
 * Executed against Firebase Emulator Suite when rules-unit-testing is configured.
 */

export interface DirtyDozenScenario {
  id: string;
  title: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update';
  expectedResult: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  {
    id: 'DD-01',
    title: 'Unauthenticated application creation',
    collection: 'copy_applications',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'isVerifiedUser() blocks null auth context.',
  },
  {
    id: 'DD-02',
    title: 'Unverified email write attempt',
    collection: 'copy_applications',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'request.auth.token.email_verified == true is mandatory.',
  },
  {
    id: 'DD-03',
    title: 'Identity spoofing via mismatched ownerId',
    collection: 'evidence_submissions',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'incoming().ownerId == request.auth.uid enforces creator identity.',
  },
  {
    id: 'DD-04',
    title: 'Orphaned application without atomic tracking_status',
    collection: 'copy_applications',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'existsAfter(/tracking_status/{id}) rejects non-batched writes.',
  },
  {
    id: 'DD-05',
    title: 'Shadow field injection (e.g. isAdminOverride)',
    collection: 'copy_applications',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'data.keys().hasOnly(...) rejects any undeclared fields.',
  },
  {
    id: 'DD-06',
    title: 'Status shortcutting to completed on creation',
    collection: 'copy_applications',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'Create requires incoming().status == "received".',
  },
  {
    id: 'DD-07',
    title: 'Non-admin status escalation on update',
    collection: 'tracking_status',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'Only isAdmin() may update status, postalTrackingCode, or chamberNote.',
  },
  {
    id: 'DD-08',
    title: 'Cross-user PII read on copy_applications',
    collection: 'copy_applications',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'Owner or verified admin check prevents cross-user PII access.',
  },
  {
    id: 'DD-09',
    title: 'Blanket list query on tracking_status',
    collection: 'tracking_status',
    operation: 'list',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'allow list evaluates existing().ownerId == request.auth.uid || isAdmin().',
  },
  {
    id: 'DD-10',
    title: 'Oversized or malformed document ID poisoning',
    collection: 'case_inquiries',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'isValidId() constrains length <= 128 and ^[a-zA-Z0-9_\\-]+$.',
  },
  {
    id: 'DD-11',
    title: 'Client-forged createdAt timestamp',
    collection: 'case_inquiries',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'incoming().createdAt == request.time blocks forged timestamps.',
  },
  {
    id: 'DD-12',
    title: 'Self-assigned admin escalation in admins collection',
    collection: 'admins',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'admins collection forbids all client-side writes.',
  },
];
