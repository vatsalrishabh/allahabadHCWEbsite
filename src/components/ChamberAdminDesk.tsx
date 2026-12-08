import { useEffect, useMemo, useState } from 'react';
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
import { Check, Download, IndianRupee, Search, Shield } from 'lucide-react';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import { formatInr, type PaymentMethod } from '../lib/pricing';
import {
  COPY_STATUS_LABELS,
  EVIDENCE_STATUS_LABELS,
  type CaseInquiryRecord,
  type CopyApplicationRecord,
  type CopyStatus,
  type CounselFeeRecord,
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

function formatFirestoreDate(ts?: { toDate?: () => Date }): string {
  if (!ts?.toDate) return '—';
  return ts.toDate().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ChamberAdminDesk({ isAdmin }: ChamberAdminDeskProps) {
  const [activeTab, setActiveTab] = useState<'copies' | 'transactions' | 'evidence' | 'inquiries'>(
    'copies',
  );
  const [applications, setApplications] = useState<CopyApplicationRecord[]>([]);
  const [counselFees, setCounselFees] = useState<CounselFeeRecord[]>([]);
  const [evidenceList, setEvidenceList] = useState<EvidenceSubmissionRecord[]>([]);
  const [inquiries, setInquiries] = useState<CaseInquiryRecord[]>([]);

  const [txSearch, setTxSearch] = useState('');
  const [txMethodFilter, setTxMethodFilter] = useState<'all' | PaymentMethod>('all');

  const [draftStatuses, setDraftStatuses] = useState<Record<string, CopyStatus>>({});
  const [draftTrackingCodes, setDraftTrackingCodes] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;

    const unsubApps = onSnapshot(
      query(collection(db, 'copy_applications'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setApplications(snap.docs.map((d) => d.data() as CopyApplicationRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'copy_applications'),
    );

    const unsubFees = onSnapshot(
      query(collection(db, 'counsel_fees'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setCounselFees(snap.docs.map((d) => d.data() as CounselFeeRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'counsel_fees'),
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
      unsubFees();
      unsubEvidence();
      unsubInquiries();
    };
  }, [isAdmin]);

  const txStats = useMemo(() => {
    const copyRevenue = applications.reduce((sum, a) => sum + (a.totalAmount || 0), 0);
    const counselPaid = counselFees
      .filter((f) => f.paymentStatus === 'paid')
      .reduce((sum, f) => sum + (f.amountInr || 0), 0);
    const counselPending = counselFees
      .filter((f) => f.paymentStatus === 'pending')
      .reduce((sum, f) => sum + (f.amountInr || 0), 0);
    return {
      copyRevenue,
      counselPaid,
      counselPending,
      totalVerified: copyRevenue + counselPaid,
    };
  }, [applications, counselFees]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return applications.filter((a) => {
      if (txMethodFilter !== 'all' && a.paymentMethod !== txMethodFilter) {
        return false;
      }
      if (!q) return true;
      return (
        a.paymentId.toLowerCase().includes(q) ||
        a.paymentOrderId.toLowerCase().includes(q) ||
        a.applicationId.toLowerCase().includes(q) ||
        a.applicantName.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.caseNumber.toLowerCase().includes(q)
      );
    });
  }, [applications, txSearch, txMethodFilter]);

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
                Restricted strictly to <span className="font-mono text-[#D4AF6A]">{ADMIN_EMAIL}</span> · Registry stages, Razorpay transactions, evidence & consultations.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 border border-slate-800">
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
              onClick={() => setActiveTab('transactions')}
              className={`px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'transactions'
                  ? 'bg-[#B08639] text-[#0F172A]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Transactions ({applications.length + counselFees.length})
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

        {activeTab === 'transactions' && (
          <div className="space-y-6">
            {/* Transaction Summary KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 p-4 space-y-1">
                <div className="text-[11px] font-mono uppercase text-slate-400">
                  Total Verified Collections
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-[#D4AF6A]">
                  {formatInr(txStats.totalVerified)}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-4 space-y-1">
                <div className="text-[11px] font-mono uppercase text-slate-400">
                  Razorpay Copy Fees ({applications.length})
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-white">
                  {formatInr(txStats.copyRevenue)}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-4 space-y-1">
                <div className="text-[11px] font-mono uppercase text-slate-400">
                  Paid Counsel Fees
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-emerald-400">
                  {formatInr(txStats.counselPaid)}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 p-4 space-y-1">
                <div className="text-[11px] font-mono uppercase text-slate-400">
                  Pending Counsel Fees
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-amber-300">
                  {formatInr(txStats.counselPending)}
                </div>
              </div>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 border border-slate-800 p-4">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Search by Razorpay Payment ID, Order ID, Application ID, Name, Phone, or Case..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-[#B08639]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {(['all', 'upi', 'card', 'netbanking'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTxMethodFilter(m)}
                    className={`px-3 py-1.5 text-xs font-mono uppercase border cursor-pointer ${
                      txMethodFilter === m
                        ? 'bg-[#B08639] text-[#0F172A] border-[#B08639] font-semibold'
                        : 'bg-slate-950 text-slate-300 border-slate-700 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* Razorpay Payment Transactions Table */}
            <div className="bg-slate-900/90 border border-slate-800 overflow-x-auto">
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-[#D4AF6A]" />
                <h3 className="font-serif text-lg font-semibold text-white">
                  Razorpay & Certified Copy Payment Transactions
                </h3>
              </div>
              {filteredTransactions.length === 0 ? (
                <p className="p-5 text-xs text-slate-400">
                  No matching payment transactions found.
                </p>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 font-mono uppercase text-[11px]">
                      <th className="py-3 px-4">Date & Time</th>
                      <th className="py-3 px-4">Payment / Order ID</th>
                      <th className="py-3 px-4">Application & Case</th>
                      <th className="py-3 px-4">Applicant</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {filteredTransactions.map((tx) => (
                      <tr key={tx.applicationId} className="hover:bg-slate-800/40">
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                          {formatFirestoreDate(tx.createdAt)}
                        </td>
                        <td className="py-3 px-4 font-mono">
                          <div className="text-[#D4AF6A]">{tx.paymentId}</div>
                          <div className="text-[11px] text-slate-400">{tx.paymentOrderId}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono text-white">{tx.applicationId}</div>
                          <div className="text-[11px] text-slate-400">
                            {tx.caseNumber} ({tx.pageCount}p · {tx.processingTier})
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-white">{tx.applicantName}</div>
                          <div className="font-mono text-[11px] text-slate-400">{tx.phone}</div>
                        </td>
                        <td className="py-3 px-4 font-mono uppercase text-slate-200">
                          {tx.paymentMethod}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-white whitespace-nowrap">
                          {formatInr(tx.totalAmount)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-block px-2 py-0.5 bg-emerald-950/80 border border-emerald-700/60 text-emerald-300 font-mono text-[11px] uppercase">
                            {tx.paymentStatus}
                          </span>
                          <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                            sig: {tx.paymentSignature.slice(0, 12)}...
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Counsel Brief Fee Ledger Summary */}
            <div className="bg-slate-900/90 border border-slate-800 overflow-x-auto">
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-white">
                  Counsel Brief Fee Transactions ({counselFees.length})
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  Manage entries in Workspace → Earnings & Staff Roster
                </span>
              </div>
              {counselFees.length === 0 ? (
                <p className="p-5 text-xs text-slate-400">No counsel fee entries recorded yet.</p>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 font-mono uppercase text-[11px]">
                      <th className="py-3 px-4">Recorded Date</th>
                      <th className="py-3 px-4">Fee ID</th>
                      <th className="py-3 px-4">Client & Case</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {counselFees.map((f) => (
                      <tr key={f.feeId} className="hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono text-slate-300">{f.recordedDate}</td>
                        <td className="py-3 px-4 font-mono text-[#D4AF6A]">{f.feeId}</td>
                        <td className="py-3 px-4">
                          <div className="text-white">{f.clientName}</div>
                          <div className="font-mono text-[11px] text-slate-400">{f.caseReference}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-300">{f.matterCategory}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-white">
                          {formatInr(f.amountInr)}
                        </td>
                        <td className="py-3 px-4 font-mono uppercase">
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] border ${
                              f.paymentStatus === 'paid'
                                ? 'bg-emerald-950/80 border-emerald-700/60 text-emerald-300'
                                : 'bg-amber-950/80 border-amber-700/60 text-amber-300'
                            }`}
                          >
                            {f.paymentStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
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
