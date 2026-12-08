import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Check, Download, Shield } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatInr } from '../lib/pricing';
import {
  COPY_STATUS_LABELS,
  EVIDENCE_STATUS_LABELS,
  type CaseInquiryRecord,
  type CopyApplicationRecord,
  type CopyStatus,
  type EvidenceReviewStatus,
  type EvidenceSubmissionRecord,
  type InquiryStatus,
} from '../types/legal';
import { downloadAuthenticatedEvidence } from './EvidenceVaultSection';

interface ChamberAdminDeskProps {
  isAdmin: boolean;
}

const COPY_STATUS_OPTIONS: CopyStatus[] = [
  'received',
  'applied_at_registry',
  'copy_prepared',
  'dispatched',
  'ready_for_pickup',
  'completed',
];

export function ChamberAdminDesk({ isAdmin }: ChamberAdminDeskProps) {
  const [activeTab, setActiveTab] = useState<'copies' | 'evidence' | 'inquiries'>('copies');
  const [applications, setApplications] = useState<CopyApplicationRecord[]>([]);
  const [evidenceList, setEvidenceList] = useState<EvidenceSubmissionRecord[]>([]);
  const [inquiries, setInquiries] = useState<CaseInquiryRecord[]>([]);

  const [draftStatuses, setDraftStatuses] = useState<Record<string, CopyStatus>>({});
  const [draftTrackingCodes, setDraftTrackingCodes] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;

    const unsubApps = onSnapshot(
      query(collection(db, 'copy_applications'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setApplications(snap.docs.map((d) => d.data() as CopyApplicationRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'copy_applications'),
    );

    const unsubEvidence = onSnapshot(
      query(collection(db, 'evidence_submissions'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setEvidenceList(snap.docs.map((d) => d.data() as EvidenceSubmissionRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'evidence_submissions'),
    );

    const unsubInquiries = onSnapshot(
      query(collection(db, 'case_inquiries'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setInquiries(snap.docs.map((d) => d.data() as CaseInquiryRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'case_inquiries'),
    );

    return () => {
      unsubApps();
      unsubEvidence();
      unsubInquiries();
    };
  }, [isAdmin]);

  if (!isAdmin) return null;

  async function handleSaveApplicationUpdate(app: CopyApplicationRecord) {
    const nextStatus = draftStatuses[app.applicationId] ?? app.status;
    const nextPostal = (draftTrackingCodes[app.applicationId] ?? app.postalTrackingCode).slice(0, 64);
    const nextNote = (draftNotes[app.applicationId] ?? app.chamberNote).slice(0, 400);

    setSavingId(app.applicationId);
    setFeedback(null);
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.update(doc(db, 'copy_applications', app.applicationId), {
      status: nextStatus,
      postalTrackingCode: nextPostal,
      chamberNote: nextNote,
      updatedAt: now,
    });
    batch.update(doc(db, 'tracking_status', app.applicationId), {
      status: nextStatus,
      postalTrackingCode: nextPostal,
      chamberNote: nextNote,
      updatedAt: now,
    });

    try {
      await batch.commit();
      setFeedback(`Updated ${app.applicationId} — live client tracker synchronized.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `copy_applications/${app.applicationId}`);
    } finally {
      setSavingId(null);
    }
  }

  async function handleUpdateEvidenceStatus(
    ev: EvidenceSubmissionRecord,
    nextStatus: EvidenceReviewStatus,
  ) {
    setSavingId(ev.evidenceId);
    try {
      await updateDoc(doc(db, 'evidence_submissions', ev.evidenceId), {
        reviewStatus: nextStatus,
        chamberRemarks:
          nextStatus === 'verified_by_chamber'
            ? 'Verified by Chamber No. 4 for brief preparation.'
            : 'Reviewed by Chamber clerk.',
        updatedAt: serverTimestamp(),
      });
      setFeedback(`Updated evidence ${ev.evidenceId} status.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `evidence_submissions/${ev.evidenceId}`);
    } finally {
      setSavingId(null);
    }
  }

  async function handleUpdateInquiryStatus(inquiryId: string, status: InquiryStatus) {
    setSavingId(inquiryId);
    try {
      await updateDoc(doc(db, 'case_inquiries', inquiryId), {
        status,
        updatedAt: serverTimestamp(),
      });
      setFeedback(`Updated inquiry ${inquiryId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `case_inquiries/${inquiryId}`);
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section id="chamber-desk" className="py-16 border-t border-slate-200 bg-[#0F172A] text-slate-100">
      <div className="max-w-7xl mx-auto px-6 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div className="flex items-center gap-3">
            <Shield className="w-5 h-5 text-[#D4AF6A]" />
            <div>
              <h2 className="font-serif text-3xl font-semibold text-white">
                Chamber No. 4 Administrative Desk
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Update certified copy registry stages in real time, verify client evidence, and schedule consultations.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('copies')}
              className={`px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'copies'
                  ? 'bg-[#B08639] text-[#0F172A]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Certified Copies ({applications.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('evidence')}
              className={`px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'evidence'
                  ? 'bg-[#B08639] text-[#0F172A]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Evidence Vault ({evidenceList.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('inquiries')}
              className={`px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'inquiries'
                  ? 'bg-[#B08639] text-[#0F172A]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Consultations ({inquiries.length})
            </button>
          </div>
        </div>

        {feedback && (
          <div className="p-3 bg-emerald-950/60 border border-emerald-700/50 text-xs text-emerald-200">
            {feedback}
          </div>
        )}

        {activeTab === 'copies' && (
          <div className="space-y-4">
            {applications.length === 0 ? (
              <p className="text-sm text-slate-400">No certified copy applications received yet.</p>
            ) : (
              applications.map((app) => (
                <div
                  key={app.applicationId}
                  className="bg-slate-900/90 border border-slate-800 p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-end"
                >
                  <div className="lg:col-span-5 space-y-1">
                    <div className="text-xs font-mono text-[#D4AF6A]">
                      {app.applicationId} · {app.paymentId} · {formatInr(app.totalAmount)}
                    </div>
                    <div className="text-base font-semibold text-white">
                      {app.caseNumber} ({app.caseType}) · {app.pageCount} pages · {app.deliveryMode}
                    </div>
                    <div className="text-xs text-slate-300">
                      Applying Party: {app.applicantName}
                      {app.applicantRole ? ` (${app.applicantRole})` : ''} · Order Date:{' '}
                      <span className="font-mono">{app.orderDate}</span> · {app.phone}
                    </div>
                    {app.partyNames && (
                      <div className="text-xs text-slate-400">
                        Cause Title: {app.partyNames}
                      </div>
                    )}
                    {app.referenceType && app.referenceType !== 'None' && (
                      <div className="text-xs text-[#D4AF6A]/90 font-mono">
                        {app.referenceType}: {app.referenceNumber} · P.S. {app.policeStation} · Dist.{' '}
                        {app.district}
                      </div>
                    )}
                    {app.deliveryMode === 'post' && (
                      <div className="text-xs text-slate-400">
                        Post to: {app.postalAddress}, {app.cityState} - {app.pinCode}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[11px] text-slate-400">
                      Live Status
                      <select
                        value={draftStatuses[app.applicationId] ?? app.status}
                        onChange={(e) =>
                          setDraftStatuses((prev) => ({
                            ...prev,
                            [app.applicationId]: e.target.value as CopyStatus,
                          }))
                        }
                        className="mt-1 w-full px-2.5 py-2 text-xs bg-slate-950 border border-slate-700 text-white"
                      >
                        {COPY_STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {COPY_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[11px] text-slate-400">
                      India Post Tracking ID
                      <input
                        type="text"
                        value={draftTrackingCodes[app.applicationId] ?? app.postalTrackingCode}
                        onChange={(e) =>
                          setDraftTrackingCodes((prev) => ({
                            ...prev,
                            [app.applicationId]: e.target.value,
                          }))
                        }
                        placeholder="EU123456789IN"
                        className="mt-1 w-full px-2.5 py-2 text-xs font-mono bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[11px] text-slate-400">
                      Chamber Remark
                      <input
                        type="text"
                        value={draftNotes[app.applicationId] ?? app.chamberNote}
                        onChange={(e) =>
                          setDraftNotes((prev) => ({
                            ...prev,
                            [app.applicationId]: e.target.value,
                          }))
                        }
                        placeholder="Clerk note..."
                        className="mt-1 w-full px-2.5 py-2 text-xs bg-slate-950 border border-slate-700 text-white"
                      />
                    </label>
                  </div>

                  <div className="lg:col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={savingId === app.applicationId}
                      onClick={() => void handleSaveApplicationUpdate(app)}
                      className="inline-flex items-center gap-1 px-3.5 py-2 bg-[#B08639] hover:bg-[#9A732E] text-[#0F172A] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Save
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'evidence' && (
          <div className="space-y-4">
            {evidenceList.length === 0 ? (
              <p className="text-sm text-slate-400">No case evidence documents uploaded yet.</p>
            ) : (
              evidenceList.map((ev) => (
                <div
                  key={ev.evidenceId}
                  className="bg-slate-900/90 border border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="text-xs font-mono text-[#D4AF6A]">
                      {ev.evidenceId} · {ev.caseReference} · {EVIDENCE_STATUS_LABELS[ev.reviewStatus]}
                    </div>
                    <div className="text-base font-semibold text-white">{ev.documentTitle}</div>
                    <div className="text-xs text-slate-300">
                      Uploaded by {ev.uploaderName} ({ev.uploaderPhone}) · SHA-256:{' '}
                      <span className="font-mono">{ev.sha256Hash.slice(0, 16)}...</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void downloadAuthenticatedEvidence(ev.storageKey, ev.originalFileName)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-xs text-white cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download File
                    </button>
                    <button
                      type="button"
                      disabled={savingId === ev.evidenceId}
                      onClick={() => void handleUpdateEvidenceStatus(ev, 'verified_by_chamber')}
                      className="px-3 py-2 bg-[#B08639] hover:bg-[#9A732E] text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap"
                    >
                      Mark Verified
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'inquiries' && (
          <div className="space-y-4">
            {inquiries.length === 0 ? (
              <p className="text-sm text-slate-400">No consultation requests submitted yet.</p>
            ) : (
              inquiries.map((inq) => (
                <div
                  key={inq.inquiryId}
                  className="bg-slate-900/90 border border-slate-800 p-5 flex flex-wrap items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 max-w-2xl">
                    <div className="text-xs font-mono text-[#D4AF6A]">
                      {inq.inquiryId} · {inq.caseCategory} · {inq.status.toUpperCase()}
                    </div>
                    <div className="text-base font-semibold text-white">
                      {inq.clientName} · {inq.phone} ({inq.preferredMode.replace('_', ' ')})
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{inq.summary}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={savingId === inq.inquiryId}
                      onClick={() => void handleUpdateInquiryStatus(inq.inquiryId, 'scheduled')}
                      className="px-3.5 py-2 bg-[#B08639] hover:bg-[#9A732E] text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap"
                    >
                      Mark Scheduled
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
}
