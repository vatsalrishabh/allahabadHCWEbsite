/**
 * Verification suite specification for adversarial security payloads against firestore.rules.
 */

export interface DirtyDozenScenario {
  id: string;
  title: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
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
    collection: 'litigation_drafts',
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
    title: 'Client editing a View-Only litigation draft',
    collection: 'litigation_drafts',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'Client updates require existing().allowClientEdit == true.',
  },
  {
    id: 'DD-07',
    title: 'Stenographer attempting to delete a litigation draft',
    collection: 'litigation_drafts',
    operation: 'delete',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'allow delete is strictly restricted to isAdmin().',
  },
  {
    id: 'DD-08',
    title: 'Stenographer or Client reading Admin counsel_fees ledger',
    collection: 'counsel_fees',
    operation: 'list',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'counsel_fees allows read/write strictly when isAdmin() is true.',
  },
  {
    id: 'DD-09',
    title: 'Cross-client litigation draft read attempt',
    collection: 'litigation_drafts',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'existing().clientEmail must match authenticated email unless isChamberTeam().',
  },
  {
    id: 'DD-10',
    title: 'Stenographer attempting to self-modify chamber_staff roster',
    collection: 'chamber_staff',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'Only isAdmin() may create, update, or delete chamber_staff records.',
  },
  {
    id: 'DD-11',
    title: 'Client creating evidence pre-flagged isBlurry or forged timestamps',
    collection: 'evidence_submissions',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    rationale: 'incoming().isBlurry == false and createdAt == request.time are enforced.',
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
