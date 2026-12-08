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
  where,
} from 'firebase/firestore';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ExternalLink,
  FileText,
  FolderSearch,
  Lock,
  PencilLine,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  createLitigationGoogleDoc,
  deleteDriveFile,
  fetchContentFromGoogleDoc,
  searchClientDriveFiles,
  syncContentToGoogleDoc,
  updateDriveFilePermission,
  WorkspaceApiError,
  type DriveFileSummary,
} from '../lib/workspaceApi';
import {
  DRAFT_TYPE_OPTIONS,
  type ChamberRole,
  type DraftStatus,
  type DraftType,
  type LitigationDraftRecord,
} from '../types/legal';
import { ConfirmActionModal } from './ConfirmActionModal';

interface LitigationDraftsWorkspaceProps {
  user: User;
  role: ChamberRole;
  workspaceToken: string | null;
  onConnectWorkspace: () => Promise<string | null>;
}

interface PendingConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  action: () => Promise<void>;
}

const DRAFT_STATUS_LABELS: Record<DraftStatus, string> = {
  drafting: 'Drafting in Progress',
  under_review: 'Under Counsel Review',
  ready_for_filing: 'Ready for Filing',
  filed: 'Filed in High Court',
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function openPrintableBrief(draft: LitigationDraftRecord) {
  const win = window.open('', '_blank', 'width=900,height=780');
  if (!win) {
    window.print();
    return;
  }
  win.document.write(`<!doctype html>
<html>
<head>
  <title>${escapeHtml(draft.petitionNumber)} - ${escapeHtml(draft.title)}</title>
  <style>
    body { font-family: Georgia, serif; color: #0f172a; margin: 40px; line-height: 1.65; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 24px; }
    .meta { font-family: monospace; font-size: 12px; color: #475569; margin-top: 6px; }
    .body { white-space: pre-wrap; font-size: 14px; }
    @media print { body { margin: 20mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div><strong>IN THE HIGH COURT OF JUDICATURE AT ALLAHABAD</strong></div>
    <div style="font-size:18px;margin-top:4px;">${escapeHtml(draft.draftType)} — ${escapeHtml(draft.title)}</div>
    <div class="meta">Petition / Case Ref: ${escapeHtml(draft.petitionNumber)} | Client: ${escapeHtml(draft.clientName)} (${escapeHtml(draft.clientPhone)})</div>
    <div class="meta">Chamber No. 4 · Adv. Dinesh Chandra Dwivedi · Bar Council of U.P. 5471/2008 · Roll 10545</div>
  </div>
  <div class="body">${escapeHtml(draft.draftContent)}</div>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`);
  win.document.close();
}

export function LitigationDraftsWorkspace({
  user,
  role,
  workspaceToken,
  onConnectWorkspace,
}: LitigationDraftsWorkspaceProps) {
  const isChamberTeam = role === 'advocate_admin' || role === 'stenographer';
  const isAdmin = role === 'advocate_admin';
  const normalizedUserEmail = (user.email || '').trim().toLowerCase();

  const [drafts, setDrafts] = useState<LitigationDraftRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDraftId, setSelectedDraftId] = useState<string>('');

  // New Draft Form State (Admin & Stenographer)
  const [showNewForm, setShowNewForm] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');
  const [newPetitionNo, setNewPetitionNo] = useState('');
  const [newDraftType, setNewDraftType] = useState<DraftType>('Writ Petition');
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newAllowClientEdit, setNewAllowClientEdit] = useState(false);
  const [createInGoogleDocs, setCreateInGoogleDocs] = useState(true);

  // Active Draft Editor State
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editStatus, setEditStatus] = useState<DraftStatus>('drafting');
  const [editPetitionNo, setEditPetitionNo] = useState('');

  // Google Drive Search State
  const [driveSearchTerm, setDriveSearchTerm] = useState('');
  const [driveResults, setDriveResults] = useState<DriveFileSummary[]>([]);
  const [driveSearching, setDriveSearching] = useState(false);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<PendingConfirmState | null>(null);

  useEffect(() => {
    const q = isChamberTeam
      ? query(collection(db, 'litigation_drafts'), limit(60))
      : query(
          collection(db, 'litigation_drafts'),
          where('clientEmail', '==', normalizedUserEmail),
          limit(30),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as LitigationDraftRecord)
          .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        setDrafts(rows);
        if (rows.length > 0 && !selectedDraftId) {
          setSelectedDraftId(rows[0].draftId);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'litigation_drafts');
      },
    );
    return unsub;
  }, [isChamberTeam, normalizedUserEmail]);

  const filteredDrafts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return drafts;
    return drafts.filter(
      (d) =>
        d.clientName.toLowerCase().includes(q) ||
        d.petitionNumber.toLowerCase().includes(q) ||
        d.clientPhone.toLowerCase().includes(q) ||
        d.clientEmail.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.draftType.toLowerCase().includes(q),
    );
  }, [drafts, searchQuery]);

  const activeDraft = useMemo(
    () => drafts.find((d) => d.draftId === selectedDraftId) ?? filteredDrafts[0] ?? null,
    [drafts, selectedDraftId, filteredDrafts],
  );

  useEffect(() => {
    if (!activeDraft) return;
    setEditTitle(activeDraft.title);
    setEditContent(activeDraft.draftContent);
    setEditStatus(activeDraft.status);
    setEditPetitionNo(activeDraft.petitionNumber);
  }, [activeDraft?.draftId, activeDraft?.updatedAt?.seconds]);

  const canEditActiveDraft = Boolean(
    activeDraft &&
      (isChamberTeam ||
        (activeDraft.clientEmail.toLowerCase() === normalizedUserEmail &&
          activeDraft.allowClientEdit === true &&
          activeDraft.status !== 'filed')),
  );

  async function ensureToken(): Promise<string> {
    if (workspaceToken) return workspaceToken;
    const next = await onConnectWorkspace();
    if (!next) {
      throw new Error('Google Workspace permission is required to access Docs & Drive.');
    }
    return next;
  }

  async function handleCreateDraftSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    if (!newClientName.trim() || !newPetitionNo.trim() || !newTitle.trim()) {
      setError('Client name, petition/case number, and draft title are required.');
      return;
    }
    if (!/^[0-9+\-\s]{8,20}$/.test(newClientPhone.trim())) {
      setError('Valid client mobile number is required for search & brief indexing.');
      return;
    }
    if (!newClientEmail.includes('@')) {
      setError('Valid client email is required to isolate their access.');
      return;
    }

    setConfirmState({
      title: createInGoogleDocs
        ? 'Create Client Folder & Google Doc Draft'
        : 'Create Chamber Litigation Draft',
      description: createInGoogleDocs
        ? `This will create a private Drive folder for ${newClientName} (${newPetitionNo}), generate a Google Doc for this ${newDraftType}, and index it in Chamber records.`
        : `Save this ${newDraftType} draft inside Chamber records for ${newClientName}.`,
      confirmLabel: 'Create Draft',
      action: async () => {
        setBusy(true);
        try {
          let googleDocId = '';
          let googleDocUrl = '';
          let driveFolderId = '';

          if (createInGoogleDocs) {
            const token = await ensureToken();
            const docRes = await createLitigationGoogleDoc(token, {
              title: newTitle.trim(),
              content: newContent.trim(),
              clientName: newClientName.trim(),
              clientEmail: newClientEmail.trim().toLowerCase(),
              petitionNumber: newPetitionNo.trim(),
              draftType: newDraftType,
              allowClientEdit: newAllowClientEdit,
            });
            googleDocId = docRes.googleDocId;
            googleDocUrl = docRes.googleDocUrl;
            driveFolderId = docRes.driveFolderId;
          }

          const draftId = `DRF-${new Date().getFullYear()}-${Math.random()
            .toString(36)
            .slice(2, 8)
            .toUpperCase()}`;
          const now = serverTimestamp();

          await setDoc(doc(db, 'litigation_drafts', draftId), {
            draftId,
            ownerId: user.uid,
            clientName: newClientName.trim().slice(0, 120),
            clientPhone: newClientPhone.trim().slice(0, 20),
            clientEmail: newClientEmail.trim().toLowerCase().slice(0, 160),
            petitionNumber: newPetitionNo.trim().slice(0, 80),
            draftType: newDraftType,
            title: newTitle.trim().slice(0, 160),
            draftContent: newContent.trim().slice(0, 12000),
            googleDocId,
            googleDocUrl,
            driveFolderId,
            allowClientEdit: newAllowClientEdit,
            status: 'drafting',
            lastEditedByEmail: normalizedUserEmail,
            createdAt: now,
            updatedAt: now,
          });

          setSelectedDraftId(draftId);
          setShowNewForm(false);
          setNewClientName('');
          setNewClientPhone('');
          setNewClientEmail('');
          setNewPetitionNo('');
          setNewTitle('');
          setNewContent('');
          setNewAllowClientEdit(false);
          setFeedback(
            googleDocId
              ? `Draft ${draftId} created and linked with Google Docs & client Drive folder.`
              : `Draft ${draftId} saved to chamber workspace.`,
          );
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not create draft.');
        } finally {
          setBusy(false);
          setConfirmState(null);
        }
      },
    });
  }

  function requestSaveDraft(syncToDoc: boolean) {
    if (!activeDraft || !canEditActiveDraft) return;
    setError(null);
    setFeedback(null);

    setConfirmState({
      title: syncToDoc ? 'Save & Sync to Google Docs' : 'Save Draft Changes',
      description: syncToDoc
        ? `Update chamber text and overwrite the linked Google Doc (${activeDraft.googleDocId}) with your edited ${activeDraft.draftType}?`
        : `Save edits to "${editTitle}" in the chamber portal?`,
      confirmLabel: syncToDoc ? 'Save & Push to Google Docs' : 'Save Draft',
      action: async () => {
        setBusy(true);
        try {
          if (syncToDoc && activeDraft.googleDocId) {
            const token = await ensureToken();
            await syncContentToGoogleDoc(token, activeDraft.googleDocId, editContent);
          }

          if (isChamberTeam) {
            await updateDoc(doc(db, 'litigation_drafts', activeDraft.draftId), {
              title: editTitle.trim().slice(0, 160),
              petitionNumber: editPetitionNo.trim().slice(0, 80),
              draftContent: editContent.slice(0, 12000),
              status: editStatus,
              lastEditedByEmail: normalizedUserEmail,
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(doc(db, 'litigation_drafts', activeDraft.draftId), {
              title: editTitle.trim().slice(0, 160),
              draftContent: editContent.slice(0, 12000),
              lastEditedByEmail: normalizedUserEmail,
              updatedAt: serverTimestamp(),
            });
          }

          setFeedback(
            syncToDoc
              ? 'Draft saved and synchronized to Google Docs.'
              : 'Draft changes saved.',
          );
        } catch (err) {
          if (err instanceof WorkspaceApiError && err.needsReconnect) {
            setError('Google Workspace token expired. Click "Connect Google Workspace" above and retry.');
          } else {
            setError(err instanceof Error ? err.message : 'Unable to save draft.');
          }
        } finally {
          setBusy(false);
          setConfirmState(null);
        }
      },
    });
  }

  async function handlePullFromGoogleDocs() {
    if (!activeDraft?.googleDocId) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      const token = await ensureToken();
      const docData = await fetchContentFromGoogleDoc(token, activeDraft.googleDocId);
      setEditContent(docData.content.slice(0, 12000));
      setFeedback('Pulled latest text from Google Docs into editor. Review and click Save.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to pull Google Doc content.');
    } finally {
      setBusy(false);
    }
  }

  function requestToggleClientEdit(draft: LitigationDraftRecord) {
    if (!isChamberTeam) return;
    const nextVal = !draft.allowClientEdit;
    setConfirmState({
      title: nextVal ? 'Grant Client Edit Access' : 'Restrict Client to View-Only',
      description: nextVal
        ? `Allow ${draft.clientName} (${draft.clientEmail}) to modify this ${draft.draftType} in both the portal and Google Docs?`
        : `Revert ${draft.clientName} (${draft.clientEmail}) to strict View-Only access for this draft?`,
      confirmLabel: nextVal ? 'Allow Client Edit' : 'Set View-Only',
      action: async () => {
        setBusy(true);
        try {
          if (draft.googleDocId && workspaceToken) {
            await updateDriveFilePermission(
              workspaceToken,
              draft.googleDocId,
              draft.clientEmail,
              nextVal,
            ).catch(() => {});
          }
          await updateDoc(doc(db, 'litigation_drafts', draft.draftId), {
            allowClientEdit: nextVal,
            lastEditedByEmail: normalizedUserEmail,
            updatedAt: serverTimestamp(),
          });
          setFeedback(
            nextVal
              ? `Client edit enabled for ${draft.clientName}.`
              : `Client access set to View-Only for ${draft.clientName}.`,
          );
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to update permission.');
        } finally {
          setBusy(false);
          setConfirmState(null);
        }
      },
    });
  }

  function requestDeleteDraft(draft: LitigationDraftRecord) {
    if (!isAdmin) return;
    setConfirmState({
      title: 'Permanently Delete Litigation Draft',
      description: `Only Advocate Dinesh Chandra Dwivedi can delete litigation files. Permanently delete "${draft.title}" (${draft.petitionNumber}) for ${draft.clientName}?`,
      confirmLabel: 'Delete Permanently',
      danger: true,
      action: async () => {
        setBusy(true);
        try {
          if (draft.googleDocId && workspaceToken) {
            await deleteDriveFile(workspaceToken, draft.googleDocId).catch(() => {});
          }
          await deleteDoc(doc(db, 'litigation_drafts', draft.draftId));
          setSelectedDraftId('');
          setFeedback(`Deleted draft ${draft.draftId}.`);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `litigation_drafts/${draft.draftId}`);
        } finally {
          setBusy(false);
          setConfirmState(null);
        }
      },
    });
  }

  async function handleSearchDrive(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setDriveSearching(true);
    try {
      const token = await ensureToken();
      const files = await searchClientDriveFiles(token, driveSearchTerm);
      setDriveResults(files);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to search Google Drive.');
    } finally {
      setDriveSearching(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex-1 min-w-[240px] relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search drafts by client name, petition number, mobile number, or draft type..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isChamberTeam && (
            <button
              type="button"
              onClick={() => setShowNewForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] border border-[#B08639]/40 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#D4AF6A]" />
              {showNewForm ? 'Close New Draft Form' : 'New Client Litigation Draft'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-300 text-xs text-rose-900">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-300 text-xs text-emerald-900">
          {feedback}
        </div>
      )}

      {/* New Client Draft Creator (Admin & Stenographer Only) */}
      {isChamberTeam && showNewForm && (
        <form
          onSubmit={handleCreateDraftSubmit}
          className="bg-white border border-[#B08639] p-6 space-y-5 shadow-sm"
        >
          <div className="border-b border-slate-200 pb-3">
            <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
              Create Client-Separated Writ / Bail / Petition Draft
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Each client file is stored separately under their email & Drive folder and indexed by name, petition number, and mobile number.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Client Full Name
              <input
                type="text"
                required
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                placeholder="e.g. Rajesh Kumar Singh"
                className="mt-1.5 w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Client Mobile Number
              <input
                type="tel"
                required
                value={newClientPhone}
                onChange={(e) => setNewClientPhone(e.target.value)}
                placeholder="9839000000"
                className="mt-1.5 w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Client Google Email (Access Key)
              <input
                type="email"
                required
                value={newClientEmail}
                onChange={(e) => setNewClientEmail(e.target.value)}
                placeholder="client@gmail.com"
                className="mt-1.5 w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-300"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Petition / Case Number
              <input
                type="text"
                required
                value={newPetitionNo}
                onChange={(e) => setNewPetitionNo(e.target.value)}
                placeholder="e.g. WRIT-A No. 11420/2025"
                className="mt-1.5 w-full px-3 py-2 text-sm font-mono bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Pleading / Draft Type
              <select
                value={newDraftType}
                onChange={(e) => setNewDraftType(e.target.value as DraftType)}
                className="mt-1.5 w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-300"
              >
                {DRAFT_TYPE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Brief Title / Prayer Heading
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Bail Application u/s 439 CrPC"
                className="mt-1.5 w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-300"
              />
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Initial Draft Text (Paragraphs, Grounds & Prayer)
            <textarea
              rows={5}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="IN THE HIGH COURT OF JUDICATURE AT ALLAHABAD..."
              className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-serif bg-[#F7F8FA] border border-slate-300"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createInGoogleDocs}
                  onChange={(e) => setCreateInGoogleDocs(e.target.checked)}
                />
                <span>Generate linked Google Doc & Client Drive Folder</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAllowClientEdit}
                  onChange={(e) => setNewAllowClientEdit(e.target.checked)}
                />
                <span>Allow Client to Modify Draft (default View-Only)</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 bg-[#B08639] text-white text-xs font-semibold hover:bg-[#96702D] cursor-pointer whitespace-nowrap"
            >
              Create Litigation Draft
            </button>
          </div>
        </form>
      )}

      {/* Main Split View: Client Files Roster + Draft Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 bg-white border border-slate-200 divide-y divide-slate-200">
          <div className="p-4 bg-[#0F172A] text-white flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-[#D4AF6A]">
              {isChamberTeam ? `Client Files (${filteredDrafts.length})` : `Your Briefs (${filteredDrafts.length})`}
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              {isChamberTeam ? 'Chamber Access' : 'Client Isolated'}
            </span>
          </div>

          {filteredDrafts.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 leading-relaxed">
              {isChamberTeam
                ? 'No drafts match your search criteria. Create a client draft above.'
                : 'No formal writs or bail drafts have been shared with your email yet.'}
            </div>
          ) : (
            <ul className="max-h-[540px] overflow-y-auto divide-y divide-slate-200">
              {filteredDrafts.map((d) => {
                const selected = activeDraft?.draftId === d.draftId;
                return (
                  <li key={d.draftId}>
                    <button
                      type="button"
                      onClick={() => setSelectedDraftId(d.draftId)}
                      className={`w-full p-4 text-left transition-colors cursor-pointer ${
                        selected ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#9A732E]">
                        <span className="truncate">{d.petitionNumber}</span>
                        <span>{d.draftType}</span>
                      </div>
                      <div className="text-sm font-semibold text-[#0F172A] mt-0.5 truncate">
                        {d.title}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        {d.clientName} · <span className="font-mono">{d.clientPhone}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                        <span>{DRAFT_STATUS_LABELS[d.status]}</span>
                        <span className="font-mono">
                          {d.allowClientEdit ? 'Client: Editable' : 'Client: View-Only'}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <div className="lg:col-span-8 bg-white border border-slate-200 p-6 space-y-5">
          {!activeDraft ? (
            <div className="py-12 text-center space-y-2">
              <FileText className="w-8 h-8 text-[#B08639] mx-auto" />
              <p className="font-serif text-xl font-semibold text-[#0F172A]">
                Select a Litigation File to Inspect or Draft
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Each client brief keeps its own separate petition details, Google Doc sync link, Drive folder, and role-enforced edit permissions.
              </p>
            </div>
          ) : (
            <>
              <div className="border-b border-slate-200 pb-4 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-mono text-[#9A732E]">
                    {activeDraft.draftId} · {activeDraft.draftType} · {activeDraft.clientName}
                  </div>
                  <h3 className="font-serif text-2xl font-semibold text-[#0F172A]">
                    {activeDraft.title}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Email: {activeDraft.clientEmail} · Mobile:{' '}
                    <span className="font-mono">{activeDraft.clientPhone}</span> · Last edited by:{' '}
                    {activeDraft.lastEditedByEmail}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openPrintableBrief(activeDraft)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 text-xs font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Brief
                  </button>

                  {activeDraft.googleDocUrl && (
                    <a
                      href={activeDraft.googleDocUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#D4AF6A]" />
                      Open in Google Docs
                    </a>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => requestDeleteDraft(activeDraft)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-rose-300 bg-rose-50 text-xs font-medium text-rose-800 hover:bg-rose-100 cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>

              {/* Client Access Permission Strip */}
              <div className="p-3.5 bg-[#F7F8FA] border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-slate-700">
                  {activeDraft.allowClientEdit ? (
                    <PencilLine className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 text-[#B08639] shrink-0" />
                  )}
                  <span>
                    {activeDraft.allowClientEdit
                      ? 'Client Permission: Authorized to Modify Draft'
                      : 'Client Permission: Strict View-Only & Print'}
                  </span>
                </div>

                {isChamberTeam && (
                  <button
                    type="button"
                    onClick={() => requestToggleClientEdit(activeDraft)}
                    className="px-3 py-1.5 bg-white border border-slate-300 text-xs font-medium text-[#0F172A] hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                  >
                    {activeDraft.allowClientEdit
                      ? 'Switch Client to View-Only'
                      : 'Allow Client to Edit'}
                  </button>
                )}
              </div>

              {/* Editable / View-Only Drafting Area */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="sm:col-span-2 block text-xs font-medium text-slate-700">
                    Draft Title
                    <input
                      type="text"
                      value={editTitle}
                      disabled={!canEditActiveDraft}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-300 disabled:bg-slate-100 disabled:text-slate-600"
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    Petition / Case Number
                    <input
                      type="text"
                      value={editPetitionNo}
                      disabled={!isChamberTeam}
                      onChange={(e) => setEditPetitionNo(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm font-mono bg-[#F7F8FA] border border-slate-300 disabled:bg-slate-100 disabled:text-slate-600"
                    />
                  </label>
                </div>

                {isChamberTeam && (
                  <label className="block text-xs font-medium text-slate-700 max-w-xs">
                    Filing Stage
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as DraftStatus)}
                      className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
                    >
                      {(Object.keys(DRAFT_STATUS_LABELS) as DraftStatus[]).map((st) => (
                        <option key={st} value={st}>
                          {DRAFT_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="block text-xs font-medium text-slate-700">
                  Formal Petition / Writ / Bail Content
                  <textarea
                    rows={12}
                    value={editContent}
                    readOnly={!canEditActiveDraft}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="mt-1.5 w-full px-4 py-3 text-sm font-serif leading-relaxed bg-[#F7F8FA] border border-slate-300 read-only:bg-slate-50 focus:outline-none focus:border-[#0F172A]"
                  />
                </label>

                {canEditActiveDraft && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {activeDraft.googleDocId && isChamberTeam && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePullFromGoogleDocs()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 text-xs font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5 text-[#B08639]" />
                          Pull Latest from Google Docs
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => requestSaveDraft(false)}
                        className="px-4 py-2 border border-slate-300 bg-white text-xs font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                      >
                        Save Portal Draft
                      </button>
                      {activeDraft.googleDocId && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => requestSaveDraft(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B08639] text-white text-xs font-semibold hover:bg-[#96702D] cursor-pointer whitespace-nowrap"
                        >
                          <ArrowUpFromLine className="w-3.5 h-3.5" />
                          Save & Sync to Google Docs
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Google Drive Per-Client Archive Search (Admin & Stenographer) */}
      {isChamberTeam && (
        <div className="bg-white border border-slate-200 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-[#9A732E]">
                Google Drive Chamber Archive
              </p>
              <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
                Search Remote Client Folders & Docs in Google Drive
              </h3>
            </div>
            <form onSubmit={handleSearchDrive} className="flex items-center gap-2">
              <input
                type="text"
                value={driveSearchTerm}
                onChange={(e) => setDriveSearchTerm(e.target.value)}
                placeholder="Client name or petition no..."
                className="px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300 w-56"
              />
              <button
                type="submit"
                disabled={driveSearching}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] cursor-pointer whitespace-nowrap"
              >
                <FolderSearch className="w-3.5 h-3.5 text-[#D4AF6A]" />
                {driveSearching ? 'Searching...' : 'Search Drive'}
              </button>
            </form>
          </div>

          {driveResults.length > 0 && (
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
              {driveResults.map((f) => (
                <li
                  key={f.id}
                  className="p-3.5 border border-slate-200 bg-[#F7F8FA] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">{f.name}</div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                      {f.mimeType.includes('folder') ? 'Client Folder' : 'Google Doc / File'}
                    </div>
                  </div>
                  {f.webViewLink && (
                    <a
                      href={f.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-[#9A732E] hover:underline shrink-0"
                    >
                      Open →
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        busy={busy}
        onConfirm={() => confirmState?.action()}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
