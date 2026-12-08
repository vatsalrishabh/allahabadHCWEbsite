import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { AlertTriangle, Check, Download, FileCheck2, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  EVIDENCE_STATUS_LABELS,
  type ChamberRole,
  type EvidenceReviewStatus,
  type EvidenceSubmissionRecord,
} from '../types/legal';
import { ConfirmActionModal } from './ConfirmActionModal';
import { downloadAuthenticatedEvidence } from './EvidenceVaultSection';

interface EvidenceReviewPanelProps {
  user: User;
  role: ChamberRole;
}

export function EvidenceReviewPanel({ user, role }: EvidenceReviewPanelProps) {
  const isChamberTeam = role === 'advocate_admin' || role === 'stenographer';
  const isAdmin = role === 'advocate_admin';

  const [records, setRecords] = useState<EvidenceSubmissionRecord[]>([]);
  const [draftTitles, setDraftTitles] = useState<Record<string, string>>({});
  const [draftAnnexures, setDraftAnnexures] = useState<Record<string, string>>({});
  const [draftBlurry, setDraftBlurry] = useState<Record<string, boolean>>({});
  const [draftBlurReason, setDraftBlurReason] = useState<Record<string, string>>({});
  const [draftStatus, setDraftStatus] = useState<Record<string, EvidenceReviewStatus>>({});
  const [draftRemarks, setDraftRemarks] = useState<Record<string, string>>({});

  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EvidenceSubmissionRecord | null>(null);

  useEffect(() => {
    const q = isChamberTeam
      ? query(collection(db, 'evidence_submissions'), limit(50))
      : query(
          collection(db, 'evidence_submissions'),
          where('ownerId', '==', user.uid),
          limit(30),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as EvidenceSubmissionRecord)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setRecords(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'evidence_submissions');
      },
    );
    return unsub;
  }, [isChamberTeam, user.uid]);

  async function handleSaveReview(ev: EvidenceSubmissionRecord) {
    if (!isChamberTeam) return;
    setSavingId(ev.evidenceId);
    setError(null);
    setFeedback(null);

    const nextTitle = (draftTitles[ev.evidenceId] ?? ev.documentTitle).trim().slice(0, 160);
    const nextAnnexure = (draftAnnexures[ev.evidenceId] ?? ev.annexureNumber).trim().slice(0, 40);
    const nextBlurry = draftBlurry[ev.evidenceId] ?? ev.isBlurry;
    const nextBlurReason = (draftBlurReason[ev.evidenceId] ?? ev.blurReason).trim().slice(0, 240);
    const nextStatus = draftStatus[ev.evidenceId] ?? ev.reviewStatus;
    const nextRemarks = (draftRemarks[ev.evidenceId] ?? ev.chamberRemarks).trim().slice(0, 400);

    try {
      await updateDoc(doc(db, 'evidence_submissions', ev.evidenceId), {
        documentTitle: nextTitle || ev.documentTitle,
        annexureNumber: nextAnnexure,
        isBlurry: nextBlurry,
        blurReason: nextBlurry ? nextBlurReason || 'Document scan is blurry; please re-upload.' : '',
        reviewStatus: nextStatus,
        chamberRemarks: nextRemarks,
        updatedAt: serverTimestamp(),
      });
      setFeedback(`Updated document ${ev.evidenceId} (${nextAnnexure || 'No annexure tag'}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save evidence review.');
    } finally {
      setSavingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !isAdmin) return;
    setSavingId(deleteTarget.evidenceId);
    try {
      await deleteDoc(doc(db, 'evidence_submissions', deleteTarget.evidenceId));
      setFeedback(`Deleted evidence record ${deleteTarget.evidenceId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `evidence_submissions/${deleteTarget.evidenceId}`);
    } finally {
      setSavingId(null);
      setDeleteTarget(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FileCheck2 className="w-5 h-5 text-[#B08639]" />
          <div>
            <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
              {isChamberTeam
                ? 'Case Evidence Indexing, Annexure Tagging & Quality Review'
                : 'Your Uploaded Evidence & Chamber Annexure Status'}
            </h3>
            <p className="text-xs text-slate-500">
              {isChamberTeam
                ? 'Rename client files, assign official High Court Annexure numbers, and flag blurry scans so clients re-upload clear copies.'
                : 'Inspect assigned High Court Annexure numbers and check whether any uploaded document was marked blurry by Chamber No. 4.'}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-300 text-xs text-rose-900">{error}</div>
      )}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 text-xs text-emerald-900">
          {feedback}
        </div>
      )}

      {records.length === 0 ? (
        <div className="bg-white border border-slate-200 p-8 text-sm text-slate-600">
          No case evidence submissions available in this view yet.
        </div>
      ) : (
        <div className="space-y-4">
          {records.map((ev) => {
            const isBlurryCurrent = draftBlurry[ev.evidenceId] ?? ev.isBlurry;
            return (
              <div key={ev.evidenceId} className="bg-white border border-slate-200 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-mono text-[#9A732E]">
                      {ev.evidenceId} · {ev.caseReference} · {ev.caseCategory}
                      {ev.annexureNumber ? ` · ${ev.annexureNumber}` : ''}
                    </div>
                    <div className="text-base font-semibold text-[#0F172A]">
                      {ev.documentTitle}
                    </div>
                    <div className="text-xs text-slate-600">
                      Uploaded by {ev.uploaderName} ({ev.uploaderPhone} · {ev.uploaderEmail}) ·{' '}
                      {EVIDENCE_STATUS_LABELS[ev.reviewStatus]}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void downloadAuthenticatedEvidence(ev.storageKey, ev.originalFileName).catch(
                          (e) => setError(e instanceof Error ? e.message : 'Download failed.'),
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 text-xs font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(ev)}
                        className="p-1.5 border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 cursor-pointer"
                        aria-label="Delete evidence record"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {ev.isBlurry && !isChamberTeam && (
                  <div className="p-3 bg-rose-50 border border-rose-300 text-xs text-rose-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                    <div>
                      <strong>Marked Blurry by Chamber — Please Re-upload Clear Scan</strong>
                      {ev.blurReason && <span className="block mt-0.5">{ev.blurReason}</span>}
                    </div>
                  </div>
                )}

                {isChamberTeam && (
                  <div className="pt-3 border-t border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <label className="md:col-span-3 block text-[11px] font-medium text-slate-700">
                      Document Name
                      <input
                        type="text"
                        value={draftTitles[ev.evidenceId] ?? ev.documentTitle}
                        onChange={(e) =>
                          setDraftTitles((p) => ({ ...p, [ev.evidenceId]: e.target.value }))
                        }
                        className="mt-1 w-full px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-slate-300"
                      />
                    </label>
                    <label className="md:col-span-2 block text-[11px] font-medium text-slate-700">
                      Special Annexure No. Tag
                      <input
                        type="text"
                        value={draftAnnexures[ev.evidenceId] ?? ev.annexureNumber}
                        onChange={(e) =>
                          setDraftAnnexures((p) => ({ ...p, [ev.evidenceId]: e.target.value }))
                        }
                        placeholder="Annexure-1 / SA-2"
                        className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono bg-[#F7F8FA] border border-slate-300"
                      />
                    </label>
                    <label className="md:col-span-2 block text-[11px] font-medium text-slate-700">
                      Review Status
                      <select
                        value={draftStatus[ev.evidenceId] ?? ev.reviewStatus}
                        onChange={(e) =>
                          setDraftStatus((p) => ({
                            ...p,
                            [ev.evidenceId]: e.target.value as EvidenceReviewStatus,
                          }))
                        }
                        className="mt-1 w-full px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-slate-300"
                      >
                        <option value="submitted">Submitted</option>
                        <option value="under_review">Under Review</option>
                        <option value="verified_by_chamber">Verified</option>
                      </select>
                    </label>
                    <div className="md:col-span-2 flex items-center gap-2 pb-1.5">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isBlurryCurrent}
                          onChange={(e) =>
                            setDraftBlurry((p) => ({ ...p, [ev.evidenceId]: e.target.checked }))
                          }
                        />
                        <span>Mark Blurry</span>
                      </label>
                    </div>
                    <label className="md:col-span-2 block text-[11px] font-medium text-slate-700">
                      {isBlurryCurrent ? 'Blurry Re-scan Note' : 'Chamber Remark'}
                      <input
                        type="text"
                        value={
                          isBlurryCurrent
                            ? (draftBlurReason[ev.evidenceId] ?? ev.blurReason)
                            : (draftRemarks[ev.evidenceId] ?? ev.chamberRemarks)
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (isBlurryCurrent) {
                            setDraftBlurReason((p) => ({ ...p, [ev.evidenceId]: val }));
                          } else {
                            setDraftRemarks((p) => ({ ...p, [ev.evidenceId]: val }));
                          }
                        }}
                        placeholder={
                          isBlurryCurrent ? 'e.g. Page 2 text illegible' : 'Ready for brief...'
                        }
                        className="mt-1 w-full px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-slate-300"
                      />
                    </label>
                    <div className="md:col-span-1 flex justify-end">
                      <button
                        type="button"
                        disabled={savingId === ev.evidenceId}
                        onClick={() => void handleSaveReview(ev)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] cursor-pointer whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5 text-[#D4AF6A]" />
                        Save
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(deleteTarget)}
        title="Delete Case Evidence Record"
        description={`Only Advocate Dinesh Chandra Dwivedi can delete submitted case evidence. Remove "${deleteTarget?.documentTitle}"?`}
        confirmLabel="Delete Evidence"
        danger
        busy={Boolean(savingId)}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
