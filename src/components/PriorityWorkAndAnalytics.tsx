import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  ListChecks,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { db, emailToStaffId, handleFirestoreError, OperationType } from '../firebase';
import { formatInr } from '../lib/pricing';
import type {
  CaseInquiryRecord,
  ChamberRole,
  ChamberStaffRecord,
  ChamberTaskRecord,
  CopyApplicationRecord,
  CounselFeeRecord,
  CourtHearingRecord,
  EvidenceSubmissionRecord,
  LitigationDraftRecord,
  TaskPriority,
  TaskStatus,
} from '../types/legal';
import { ConfirmActionModal } from './ConfirmActionModal';

interface PriorityWorkAndAnalyticsProps {
  user: User;
  role: ChamberRole;
  mode: 'priority' | 'analytics';
}

export function PriorityWorkAndAnalytics({
  user,
  role,
  mode,
}: PriorityWorkAndAnalyticsProps) {
  const isChamberTeam = role === 'advocate_admin' || role === 'stenographer';
  const isAdmin = role === 'advocate_admin';

  // Live notification streams for Chamber Team
  const [tasks, setTasks] = useState<ChamberTaskRecord[]>([]);
  const [copies, setCopies] = useState<CopyApplicationRecord[]>([]);
  const [evidence, setEvidence] = useState<EvidenceSubmissionRecord[]>([]);
  const [inquiries, setInquiries] = useState<CaseInquiryRecord[]>([]);
  const [drafts, setDrafts] = useState<LitigationDraftRecord[]>([]);
  const [hearings, setHearings] = useState<CourtHearingRecord[]>([]);

  // Admin-only collections
  const [counselFees, setCounselFees] = useState<CounselFeeRecord[]>([]);
  const [staffList, setStaffList] = useState<ChamberStaffRecord[]>([]);

  // Forms
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCaseRef, setTaskCaseRef] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('urgent');
  const [taskAssignee, setTaskAssignee] = useState<'advocate_admin' | 'stenographer'>('stenographer');
  const [taskDue, setTaskDue] = useState('');
  const [taskNotes, setTaskNotes] = useState('');

  // Fee ledger form (Admin only)
  const [feeClient, setFeeClient] = useState('');
  const [feeCaseRef, setFeeCaseRef] = useState('');
  const [feeCategory, setFeeCategory] = useState('Bail / Criminal');
  const [feeAmount, setFeeAmount] = useState('5500');
  const [feeStatus, setFeeStatus] = useState<'paid' | 'pending'>('paid');

  // Staff roster form (Admin only)
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    title: string;
    description: string;
    action: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    if (!isChamberTeam) return;

    const unsubTasks = onSnapshot(
      query(collection(db, 'chamber_tasks'), limit(50)),
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as ChamberTaskRecord)
          .sort((a, b) => {
            const rank = { urgent: 0, high: 1, normal: 2 };
            return rank[a.priority] - rank[b.priority];
          });
        setTasks(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'chamber_tasks'),
    );

    const unsubCopies = onSnapshot(
      query(collection(db, 'copy_applications'), limit(100)),
      (snap) => setCopies(snap.docs.map((d) => d.data() as CopyApplicationRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'copy_applications'),
    );

    const unsubEvidence = onSnapshot(
      query(collection(db, 'evidence_submissions'), limit(100)),
      (snap) => setEvidence(snap.docs.map((d) => d.data() as EvidenceSubmissionRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'evidence_submissions'),
    );

    const unsubInquiries = onSnapshot(
      query(collection(db, 'case_inquiries'), limit(50)),
      (snap) => setInquiries(snap.docs.map((d) => d.data() as CaseInquiryRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'case_inquiries'),
    );

    const unsubDrafts = onSnapshot(
      query(collection(db, 'litigation_drafts'), limit(100)),
      (snap) => setDrafts(snap.docs.map((d) => d.data() as LitigationDraftRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'litigation_drafts'),
    );

    const unsubHearings = onSnapshot(
      query(collection(db, 'court_hearings'), limit(100)),
      (snap) => setHearings(snap.docs.map((d) => d.data() as CourtHearingRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'court_hearings'),
    );

    return () => {
      unsubTasks();
      unsubCopies();
      unsubEvidence();
      unsubInquiries();
      unsubDrafts();
      unsubHearings();
    };
  }, [isChamberTeam]);

  useEffect(() => {
    if (!isAdmin) return;

    const unsubFees = onSnapshot(
      query(collection(db, 'counsel_fees'), limit(100)),
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as CounselFeeRecord)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setCounselFees(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'counsel_fees'),
    );

    const unsubStaff = onSnapshot(
      query(collection(db, 'chamber_staff'), limit(40)),
      (snap) => setStaffList(snap.docs.map((d) => d.data() as ChamberStaffRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'chamber_staff'),
    );

    return () => {
      unsubFees();
      unsubStaff();
    };
  }, [isAdmin]);

  const liveCounts = useMemo(() => {
    const pendingCopies = copies.filter(
      (c) => c.status === 'received' || c.status === 'applied_at_registry',
    ).length;
    const blurryEvidence = evidence.filter((e) => e.isBlurry).length;
    const unreviewedEvidence = evidence.filter((e) => e.reviewStatus === 'submitted').length;
    const newInquiries = inquiries.filter((i) => i.status === 'new').length;
    const openTasks = tasks.filter((t) => t.status !== 'done').length;
    const urgentTasks = tasks.filter((t) => t.status !== 'done' && t.priority === 'urgent').length;

    return {
      pendingCopies,
      blurryEvidence,
      unreviewedEvidence,
      newInquiries,
      openTasks,
      urgentTasks,
      totalAlerts: pendingCopies + blurryEvidence + unreviewedEvidence + newInquiries + openTasks,
    };
  }, [copies, evidence, inquiries, tasks]);

  const earningsMetrics = useMemo(() => {
    const copyRevenue = copies.reduce((acc, c) => acc + (c.totalAmount || 0), 0);
    const paidCounselFees = counselFees
      .filter((f) => f.paymentStatus === 'paid')
      .reduce((acc, f) => acc + (f.amountInr || 0), 0);
    const pendingCounselFees = counselFees
      .filter((f) => f.paymentStatus === 'pending')
      .reduce((acc, f) => acc + (f.amountInr || 0), 0);

    const completedCopies = copies.filter(
      (c) =>
        c.status === 'dispatched' ||
        c.status === 'ready_for_pickup' ||
        c.status === 'completed',
    ).length;
    const filedDrafts = drafts.filter(
      (d) => d.status === 'filed' || d.status === 'ready_for_filing',
    ).length;
    const upcomingHearings = hearings.filter((h) => h.status === 'upcoming').length;

    const categoryTotals: Record<string, number> = {
      'Certified Copies': copyRevenue,
    };
    for (const fee of counselFees) {
      if (fee.paymentStatus === 'paid') {
        categoryTotals[fee.matterCategory] =
          (categoryTotals[fee.matterCategory] || 0) + fee.amountInr;
      }
    }

    const chartBars = Object.entries(categoryTotals).map(([label, amount]) => ({
      label,
      amount,
    }));
    const maxBar = Math.max(1000, ...chartBars.map((b) => b.amount));

    return {
      totalCollected: copyRevenue + paidCounselFees,
      copyRevenue,
      paidCounselFees,
      pendingCounselFees,
      copyCompletionPct:
        copies.length > 0 ? Math.round((completedCopies / copies.length) * 100) : 100,
      draftsCount: drafts.length,
      filedDrafts,
      upcomingHearings,
      chartBars,
      maxBar,
    };
  }, [copies, counselFees, drafts, hearings]);

  if (!isChamberTeam) {
    return (
      <div className="bg-white border border-slate-200 p-8 text-sm text-slate-600">
        Pending work queues and analytics are restricted to Advocate Dinesh Chandra Dwivedi and authorized chamber staff.
      </div>
    );
  }

  if (mode === 'analytics' && !isAdmin) {
    return (
      <div className="bg-white border border-slate-200 p-8 text-sm text-slate-600">
        Earnings statements, performance metrics, and staff permissions are strictly restricted to Advocate Admin (Mr. Dinesh Chandra Dwivedi).
      </div>
    );
  }

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!taskTitle.trim()) return;

    const taskId = `TSK-${new Date().getFullYear()}-${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;
    const now = serverTimestamp();

    try {
      await setDoc(doc(db, 'chamber_tasks', taskId), {
        taskId,
        ownerId: user.uid,
        title: taskTitle.trim().slice(0, 160),
        caseReference: taskCaseRef.trim().slice(0, 80),
        priority: taskPriority,
        assignedTo: taskAssignee,
        dueDate: taskDue.slice(0, 32),
        status: 'pending',
        notes: taskNotes.trim().slice(0, 400),
        createdAt: now,
        updatedAt: now,
      });
      setTaskTitle('');
      setTaskCaseRef('');
      setTaskDue('');
      setTaskNotes('');
      setFeedback(`Added priority work item ${taskId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chamber_tasks/${taskId}`);
    }
  }

  async function handleTaskStatus(taskId: string, status: TaskStatus) {
    try {
      await updateDoc(doc(db, 'chamber_tasks', taskId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chamber_tasks/${taskId}`);
    }
  }

  async function handleAddCounselFee(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    const amountNum = Number(feeAmount);
    if (!feeClient.trim() || !feeCaseRef.trim() || !Number.isFinite(amountNum) || amountNum <= 0) {
      setError('Enter valid client name, case reference, and fee amount.');
      return;
    }

    const feeId = `FEE-${new Date().getFullYear()}-${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;
    const now = serverTimestamp();
    try {
      await setDoc(doc(db, 'counsel_fees', feeId), {
        feeId,
        ownerId: user.uid,
        clientName: feeClient.trim().slice(0, 120),
        caseReference: feeCaseRef.trim().slice(0, 80),
        matterCategory: feeCategory.slice(0, 80),
        amountInr: amountNum,
        paymentStatus: feeStatus,
        recordedDate: new Date().toISOString().slice(0, 10),
        createdAt: now,
        updatedAt: now,
      });
      setFeeClient('');
      setFeeCaseRef('');
      setFeedback(`Recorded fee entry ${feeId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `counsel_fees/${feeId}`);
    }
  }

  async function handleAddStenographer(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    const emailClean = staffEmail.trim().toLowerCase();
    if (!emailClean.includes('@') || staffName.trim().length < 2) {
      setError('Enter valid Google email and full name for the stenographer.');
      return;
    }
    const staffId = emailToStaffId(emailClean);
    const now = serverTimestamp();
    try {
      await setDoc(doc(db, 'chamber_staff', staffId), {
        staffId,
        email: emailClean,
        displayName: staffName.trim().slice(0, 120),
        role: 'stenographer',
        active: true,
        addedByUid: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      setStaffEmail('');
      setStaffName('');
      setFeedback(`Authorized stenographer login for ${emailClean}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chamber_staff/${staffId}`);
    }
  }

  if (mode === 'priority') {
    return (
      <div className="space-y-6">
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-300 text-xs text-rose-900">{error}</div>
        )}
        {feedback && (
          <div className="p-3 bg-emerald-50 border border-emerald-300 text-xs text-emerald-900">
            {feedback}
          </div>
        )}

        {/* Live Pending Work Notifications Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 p-4">
            <div className="text-[11px] font-mono uppercase text-slate-500">
              Pending Copy Applications
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-1">
              {liveCounts.pendingCopies}
            </div>
          </div>
          <div className="bg-white border border-slate-200 p-4">
            <div className="text-[11px] font-mono uppercase text-slate-500">
              Unverified Evidence
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-1">
              {liveCounts.unreviewedEvidence}
            </div>
          </div>
          <div className="bg-white border border-slate-200 p-4">
            <div className="text-[11px] font-mono uppercase text-rose-700">
              Blurry Scans Flagged
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-rose-800 mt-1">
              {liveCounts.blurryEvidence}
            </div>
          </div>
          <div className="bg-white border border-slate-200 p-4">
            <div className="text-[11px] font-mono uppercase text-[#9A732E]">
              Urgent Priority Works
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-1">
              {liveCounts.urgentTasks}
            </div>
          </div>
        </div>

        {/* Add Priority Work Form */}
        <form onSubmit={handleAddTask} className="bg-white border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <Bell className="w-4 h-4 text-[#B08639]" />
            <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
              Add Pending Work / Priority Filing Task
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className="sm:col-span-2 block text-xs font-medium text-slate-700">
              Work / Brief Instruction
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Type Counter Affidavit & index Annexures"
                className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Case / Petition Ref
              <input
                type="text"
                value={taskCaseRef}
                onChange={(e) => setTaskCaseRef(e.target.value)}
                placeholder="Writ-A 11420/2025"
                className="mt-1 w-full px-3 py-2 text-xs font-mono bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Priority
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
              >
                <option value="urgent">Urgent (Today)</option>
                <option value="high">High Priority</option>
                <option value="normal">Normal Queue</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="block text-xs font-medium text-slate-700">
              Assigned Desk
              <select
                value={taskAssignee}
                onChange={(e) =>
                  setTaskAssignee(e.target.value as 'advocate_admin' | 'stenographer')
                }
                className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
              >
                <option value="stenographer">Stenographer / Typist</option>
                <option value="advocate_admin">Adv. Dinesh Chandra Dwivedi</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Due Date
              <input
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs font-mono bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#D4AF6A]" />
              Add Priority Item
            </button>
          </div>
        </form>

        {/* Priority Queue */}
        <div className="bg-white border border-slate-200">
          <div className="p-4 bg-[#0F172A] text-white flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-[#D4AF6A]" />
            <span className="text-xs font-mono uppercase tracking-wider text-[#D4AF6A]">
              Chamber Priority Works List ({tasks.length})
            </span>
          </div>
          {tasks.length === 0 ? (
            <p className="p-6 text-sm text-slate-600">No priority tasks logged yet.</p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {tasks.map((t) => (
                <li
                  key={t.taskId}
                  className="p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono text-[#9A732E]">
                      {t.priority.toUpperCase()} · {t.assignedTo.replace('_', ' ')}
                      {t.caseReference ? ` · ${t.caseReference}` : ''}
                      {t.dueDate ? ` · Due ${t.dueDate}` : ''}
                    </div>
                    <div
                      className={`text-sm font-semibold ${
                        t.status === 'done'
                          ? 'line-through text-slate-400'
                          : 'text-[#0F172A]'
                      }`}
                    >
                      {t.title}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={t.status}
                      onChange={(e) =>
                        void handleTaskStatus(t.taskId, e.target.value as TaskStatus)
                      }
                      className="px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-slate-300"
                    >
                      <option value="pending">Pending</option>
                      <option value="in_progress">In Progress</option>
                      <option value="done">Completed</option>
                    </select>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteConfirm({
                            title: 'Delete Priority Work Item',
                            description: `Delete task "${t.title}"? Only Advocate Admin can delete chamber records.`,
                            action: async () => {
                              await deleteDoc(doc(db, 'chamber_tasks', t.taskId));
                              setDeleteConfirm(null);
                            },
                          })
                        }
                        className="p-1.5 border border-rose-300 bg-rose-50 text-rose-800 cursor-pointer"
                        aria-label="Delete task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <ConfirmActionModal
          open={Boolean(deleteConfirm)}
          title={deleteConfirm?.title || ''}
          description={deleteConfirm?.description || ''}
          confirmLabel="Delete"
          danger
          onConfirm={() => deleteConfirm?.action()}
          onCancel={() => setDeleteConfirm(null)}
        />
      </div>
    );
  }

  // mode === 'analytics' (Admin Only)
  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-300 text-xs text-rose-900">{error}</div>
      )}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 text-xs text-emerald-900">
          {feedback}
        </div>
      )}

      {/* Earnings & Performance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0F172A] text-white p-5 border border-slate-800">
          <div className="text-[11px] font-mono uppercase text-[#D4AF6A]">
            Total Collected Revenue
          </div>
          <div className="font-mono text-3xl font-semibold tabular-nums mt-1">
            {formatInr(earningsMetrics.totalCollected)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Copies + Paid Counsel Fees
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5">
          <div className="text-[11px] font-mono uppercase text-slate-500">
            Certified Copy Turnover
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-1">
            {formatInr(earningsMetrics.copyRevenue)}
          </div>
          <div className="text-xs text-emerald-700 mt-1 tabular-nums">
            {earningsMetrics.copyCompletionPct}% Dispatch / Completion Rate
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5">
          <div className="text-[11px] font-mono uppercase text-slate-500">
            Pending Fee Receivables
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-1">
            {formatInr(earningsMetrics.pendingCounselFees)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Across open brief engagements
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5">
          <div className="text-[11px] font-mono uppercase text-slate-500">
            Chamber Litigation Output
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] mt-1">
            {earningsMetrics.filedDrafts} / {earningsMetrics.draftsCount} Drafts
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {earningsMetrics.upcomingHearings} Upcoming Hearings Scheduled
          </div>
        </div>
      </div>

      {/* Category Revenue Bar Chart */}
      <div className="bg-white border border-slate-200 p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <BarChart3 className="w-5 h-5 text-[#B08639]" />
          <div>
            <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
              Earnings Breakdown by Practice & Registry Stream
            </h3>
            <p className="text-xs text-slate-500">
              Private performance telemetry visible exclusively to Advocate Dinesh Chandra Dwivedi.
            </p>
          </div>
        </div>

        <div className="space-y-3 pt-2">
          {earningsMetrics.chartBars.map((bar) => {
            const pct = Math.max(4, Math.round((bar.amount / earningsMetrics.maxBar) * 100));
            return (
              <div key={bar.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#0F172A]">{bar.label}</span>
                  <span className="font-mono tabular-nums text-[#0F172A]">
                    {formatInr(bar.amount)}
                  </span>
                </div>
                <div className="w-full h-3 bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-[#B08639] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Counsel Fee Ledger */}
      <div className="bg-white border border-slate-200 p-6 space-y-5">
        <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
          Record Counsel Brief Fee (Admin Ledger)
        </h3>
        <form onSubmit={handleAddCounselFee} className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
          <label className="block text-[11px] font-medium text-slate-700">
            Client Name
            <input
              type="text"
              required
              value={feeClient}
              onChange={(e) => setFeeClient(e.target.value)}
              placeholder="Client name"
              className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
            />
          </label>
          <label className="block text-[11px] font-medium text-slate-700">
            Case Ref
            <input
              type="text"
              required
              value={feeCaseRef}
              onChange={(e) => setFeeCaseRef(e.target.value)}
              placeholder="Bail 4102/2025"
              className="mt-1 w-full px-3 py-2 text-xs font-mono bg-[#F7F8FA] border border-slate-300"
            />
          </label>
          <label className="block text-[11px] font-medium text-slate-700">
            Category
            <select
              value={feeCategory}
              onChange={(e) => setFeeCategory(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
            >
              <option value="Bail / Criminal">Bail / Criminal</option>
              <option value="Writ Petition">Writ Petition</option>
              <option value="Civil / Appeal">Civil / Appeal</option>
              <option value="Drafting & Consultation">Drafting & Consultation</option>
            </select>
          </label>
          <label className="block text-[11px] font-medium text-slate-700">
            Amount (₹)
            <input
              type="number"
              min={1}
              required
              value={feeAmount}
              onChange={(e) => setFeeAmount(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-xs font-mono bg-[#F7F8FA] border border-slate-300"
            />
          </label>
          <label className="block text-[11px] font-medium text-slate-700">
            Status
            <select
              value={feeStatus}
              onChange={(e) => setFeeStatus(e.target.value as 'paid' | 'pending')}
              className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
            >
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
            </select>
          </label>
          <button
            type="submit"
            className="px-4 py-2 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] cursor-pointer whitespace-nowrap"
          >
            Record Fee
          </button>
        </form>

        {counselFees.length > 0 && (
          <ul className="divide-y divide-slate-200 pt-2">
            {counselFees.map((f) => (
              <li
                key={f.feeId}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#0F172A]">{f.clientName}</span> ·{' '}
                  <span className="font-mono text-[#9A732E]">{f.caseReference}</span> ·{' '}
                  {f.matterCategory}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold tabular-nums">
                    {formatInr(f.amountInr)} ({f.paymentStatus})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteConfirm({
                        title: 'Delete Counsel Fee Entry',
                        description: `Delete fee record ${f.feeId} for ${f.clientName}?`,
                        action: async () => {
                          await deleteDoc(doc(db, 'counsel_fees', f.feeId));
                          setDeleteConfirm(null);
                        },
                      })
                    }
                    className="p-1 text-rose-700 hover:bg-rose-50 cursor-pointer"
                    aria-label="Delete fee"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Verified Razorpay Copy Transactions */}
      <div className="bg-white border border-slate-200 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
              Razorpay Certified Copy Transactions ({copies.length})
            </h3>
            <p className="text-xs text-slate-500">
              Live verified online payments received for High Court certified copy orders.
            </p>
          </div>
          <span className="font-mono text-sm font-semibold tabular-nums text-[#0F172A]">
            Total: {formatInr(earningsMetrics.copyRevenue)}
          </span>
        </div>

        {copies.length === 0 ? (
          <p className="text-xs text-slate-500">No certified copy transactions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-mono uppercase text-[11px]">
                  <th className="py-2.5 pr-4">Payment ID</th>
                  <th className="py-2.5 pr-4">Order ID</th>
                  <th className="py-2.5 pr-4">Application & Case</th>
                  <th className="py-2.5 pr-4">Applicant</th>
                  <th className="py-2.5 pr-4">Method</th>
                  <th className="py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {copies.map((c) => (
                  <tr key={c.applicationId}>
                    <td className="py-2.5 pr-4 font-mono text-[#9A732E]">{c.paymentId}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-600">{c.paymentOrderId}</td>
                    <td className="py-2.5 pr-4">
                      <span className="font-mono font-medium text-[#0F172A]">
                        {c.applicationId}
                      </span>{' '}
                      · {c.caseNumber}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-700">
                      {c.applicantName} ({c.phone})
                    </td>
                    <td className="py-2.5 pr-4 font-mono uppercase text-slate-700">
                      {c.paymentMethod}
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-[#0F172A]">
                      {formatInr(c.totalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Authorized Stenographer & Typist Roster */}
      <div className="bg-white border border-slate-200 p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <ShieldCheck className="w-5 h-5 text-[#B08639]" />
          <div>
            <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
              Stenographer & Typing Writer Login Access
            </h3>
            <p className="text-xs text-slate-500">
              Authorize trusted Google emails for chamber stenographers. They gain drafting, print, Annexure tagging, and Calendar edit access—with zero access to Delete or Earnings.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddStenographer} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <label className="block text-xs font-medium text-slate-700">
            Stenographer Name
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="e.g. Rakesh Verma (Senior Typist)"
              className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Verified Google Email
            <input
              type="email"
              required
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              placeholder="typist@gmail.com"
              className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
            />
          </label>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#B08639] text-white text-xs font-semibold hover:bg-[#96702D] cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Authorize Stenographer
          </button>
        </form>

        {staffList.length > 0 && (
          <ul className="divide-y divide-slate-200 pt-2">
            {staffList.map((st) => (
              <li
                key={st.staffId}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`w-4 h-4 ${st.active ? 'text-emerald-700' : 'text-slate-400'}`}
                  />
                  <div>
                    <span className="font-semibold text-[#0F172A]">{st.displayName}</span> ·{' '}
                    <span className="font-mono text-slate-600">{st.email}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void updateDoc(doc(db, 'chamber_staff', st.staffId), {
                        active: !st.active,
                        updatedAt: serverTimestamp(),
                      })
                    }
                    className="px-2.5 py-1 border border-slate-300 text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    {st.active ? 'Disable Login' : 'Enable Login'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteConfirm({
                        title: 'Remove Stenographer Access',
                        description: `Revoke and delete staff access for ${st.displayName} (${st.email})?`,
                        action: async () => {
                          await deleteDoc(doc(db, 'chamber_staff', st.staffId));
                          setDeleteConfirm(null);
                        },
                      })
                    }
                    className="p-1.5 border border-rose-300 bg-rose-50 text-rose-800 cursor-pointer"
                    aria-label="Remove stenographer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmActionModal
        open={Boolean(deleteConfirm)}
        title={deleteConfirm?.title || ''}
        description={deleteConfirm?.description || ''}
        confirmLabel="Delete"
        danger
        onConfirm={() => deleteConfirm?.action()}
        onCancel={() => setDeleteConfirm(null)}
      />
    </div>
  );
}
