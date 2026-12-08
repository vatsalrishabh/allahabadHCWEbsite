import type { Timestamp } from 'firebase/firestore';
import type { DeliveryMode, PaymentMethod, ProcessingTier } from '../lib/pricing';

export type CopyStatus =
  | 'received'
  | 'applied_at_registry'
  | 'copy_prepared'
  | 'dispatched'
  | 'ready_for_pickup'
  | 'completed';

export type EvidenceReviewStatus =
  | 'submitted'
  | 'under_review'
  | 'verified_by_chamber';

export type InquiryStatus = 'new' | 'scheduled' | 'archived';

export type ApplicantRole = 'Petitioner' | 'Respondent';
export type ReferenceType = 'None' | 'FIR' | 'ST';

export type ChamberRole = 'advocate_admin' | 'stenographer' | 'client';

export type DraftType =
  | 'Writ Petition'
  | 'Bail Application'
  | 'Stay Application'
  | 'Section 482 / BNSS'
  | 'Counter / Rejoinder Affidavit'
  | 'Civil / Appeal Draft'
  | 'Legal Notice';

export type DraftStatus = 'drafting' | 'under_review' | 'ready_for_filing' | 'filed';

export type HearingStatus = 'upcoming' | 'completed' | 'adjourned';
export type TaskPriority = 'urgent' | 'high' | 'normal';
export type TaskStatus = 'pending' | 'in_progress' | 'done';

export interface CopyApplicationRecord {
  applicationId: string;
  ownerId: string;
  applicantName: string;
  applicantRole: ApplicantRole;
  phone: string;
  email: string;
  caseType: string;
  caseNumber: string;
  orderDate: string;
  partyNames: string;
  referenceType: ReferenceType;
  referenceNumber: string;
  policeStation: string;
  district: string;
  pageCount: number;
  processingTier: ProcessingTier;
  deliveryMode: DeliveryMode;
  postalAddress: string;
  cityState: string;
  pinCode: string;
  baseFee: number;
  perPageFee: number;
  pageTotalFee: number;
  deliveryFee: number;
  totalAmount: number;
  paymentOrderId: string;
  paymentId: string;
  paymentMethod: PaymentMethod;
  paymentSignature: string;
  paymentStatus: 'verified';
  status: CopyStatus;
  postalTrackingCode: string;
  chamberNote: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TrackingStatusRecord {
  trackingId: string;
  ownerId: string;
  caseType: string;
  caseNumber: string;
  orderDate: string;
  pageCount: number;
  processingTier: ProcessingTier;
  deliveryMode: DeliveryMode;
  totalAmount: number;
  paymentStatus: 'verified';
  status: CopyStatus;
  postalTrackingCode: string;
  chamberNote: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface EvidenceSubmissionRecord {
  evidenceId: string;
  ownerId: string;
  uploaderName: string;
  uploaderPhone: string;
  uploaderEmail: string;
  caseReference: string;
  caseCategory: string;
  documentTitle: string;
  annexureNumber: string;
  isBlurry: boolean;
  blurReason: string;
  documentDescription: string;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Hash: string;
  storageKey: string;
  reviewStatus: EvidenceReviewStatus;
  chamberRemarks: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CaseInquiryRecord {
  inquiryId: string;
  ownerId: string;
  clientName: string;
  phone: string;
  email: string;
  caseCategory: string;
  courtLevel: string;
  summary: string;
  preferredMode: 'chamber_visit' | 'phone_call' | 'office_salori';
  status: InquiryStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ChamberStaffRecord {
  staffId: string;
  email: string;
  displayName: string;
  role: 'stenographer';
  active: boolean;
  addedByUid: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface LitigationDraftRecord {
  draftId: string;
  ownerId: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  petitionNumber: string;
  draftType: DraftType;
  title: string;
  draftContent: string;
  googleDocId: string;
  googleDocUrl: string;
  driveFolderId: string;
  allowClientEdit: boolean;
  status: DraftStatus;
  lastEditedByEmail: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CourtHearingRecord {
  hearingId: string;
  ownerId: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  petitionNumber: string;
  caseTitle: string;
  hearingDateIso: string;
  courtRoom: string;
  purpose: string;
  meetLink: string;
  googleEventId: string;
  status: HearingStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ChamberTaskRecord {
  taskId: string;
  ownerId: string;
  title: string;
  caseReference: string;
  priority: TaskPriority;
  assignedTo: 'advocate_admin' | 'stenographer';
  dueDate: string;
  status: TaskStatus;
  notes: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CounselFeeRecord {
  feeId: string;
  ownerId: string;
  clientName: string;
  caseReference: string;
  matterCategory: string;
  amountInr: number;
  paymentStatus: 'paid' | 'pending';
  recordedDate: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ChamberMessageRecord {
  messageId: string;
  ownerId: string;
  clientEmail: string;
  senderName: string;
  senderRole: ChamberRole;
  caseReference: string;
  body: string;
  createdAt: Timestamp;
}

export const COPY_STATUS_LABELS: Record<CopyStatus, string> = {
  received: 'Application Received & Fee Verified',
  applied_at_registry: 'Applied at High Court Registry',
  copy_prepared: 'Certified Copy Prepared & Stamped',
  dispatched: 'Dispatched via India Post',
  ready_for_pickup: 'Ready at Chamber No. 4',
  completed: 'Delivered / Collected',
};

export const EVIDENCE_STATUS_LABELS: Record<EvidenceReviewStatus, string> = {
  submitted: 'Encrypted & Submitted',
  under_review: 'Under Chamber Review',
  verified_by_chamber: 'Verified for Brief Filing',
};

export const DRAFT_TYPE_OPTIONS: DraftType[] = [
  'Writ Petition',
  'Bail Application',
  'Stay Application',
  'Section 482 / BNSS',
  'Counter / Rejoinder Affidavit',
  'Civil / Appeal Draft',
  'Legal Notice',
];
