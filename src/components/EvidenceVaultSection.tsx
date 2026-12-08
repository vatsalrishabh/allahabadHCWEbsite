import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Download,
  FileLock2,
  FileUp,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  EVIDENCE_STATUS_LABELS,
  type EvidenceSubmissionRecord,
} from '../types/legal';

interface EvidenceVaultSectionProps {
  user: User | null;
  authReady: boolean;
  onRequireSignIn: () => Promise<User | null>;
}

const EVIDENCE_CATEGORIES = [
  'Writ Petition Annexures',
  'FIR / Charge Sheet / Bail Papers',
  'Civil Plaint / Written Statement',
  'Lower Court Impugned Order',
  'Property Deed / Revenue Record',
  'Service / Employment Record',
  'Matrimonial / Family Evidence',
  'Affidavit & Vakalatnama',
];

const ACCEPTED_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

export async function downloadAuthenticatedEvidence(
  storageKey: string,
  fileName: string,
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to download case evidence.');
  }
  const token = await currentUser.getIdToken();
  const res = await fetch(`/api/evidence/file/${encodeURIComponent(storageKey)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Unable to download evidence document.');
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(blobUrl);
}

export function EvidenceVaultSection({
  user,
  authReady,
  onRequireSignIn,
}: EvidenceVaultSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploaderName, setUploaderName] = useState(user?.displayName || '');
  const [uploaderPhone, setUploaderPhone] = useState('');
  const [uploaderEmail, setUploaderEmail] = useState(user?.email || '');
  const [caseReference, setCaseReference] = useState('');
  const [caseCategory, setCaseCategory] = useState(EVIDENCE_CATEGORIES[0]);
  const [documentTitle, setDocumentTitle] = useState('');
  const [documentDescription, setDocumentDescription] = useState('');

  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    evidenceId: string;
    sha256Hash: string;
  } | null>(null);

  const [myEvidence, setMyEvidence] = useState<EvidenceSubmissionRecord[]>([]);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setMyEvidence([]);
      return;
    }

    const q = query(
      collection(db, 'evidence_submissions'),
      where('ownerId', '==', uid),
      limit(25),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const rows = snapshot.docs
          .map((d) => d.data() as EvidenceSubmissionRecord)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setMyEvidence(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'evidence_submissions');
      },
    );

    return unsubscribe;
  }, [authReady, uid]);

  function handleFilePicked(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError('Unsupported file format. Please upload a PDF, JPG, PNG, or DOCX file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('File exceeds the 10 MB chamber upload limit.');
      return;
    }
    setSelectedFile(file);
    if (!documentTitle) {
      setDocumentTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 100));
    }
  }

  async function handleSubmitEvidence(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessInfo(null);

    if (!selectedFile) {
      setError('Please select an evidence document file first.');
      return;
    }

    const effectiveName = (uploaderName || user?.displayName || '').trim();
    const effectiveEmail = (uploaderEmail || user?.email || '').trim();
    if (effectiveName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[0-9+\-\s]{8,20}$/.test(uploaderPhone.trim())) {
      setError('Please enter a valid mobile number.');
      return;
    }
    if (caseReference.trim().length < 2 || documentTitle.trim().length < 2) {
      setError('Case reference and document title are required.');
      return;
    }

    let activeUser = user;
    if (!activeUser) {
      activeUser = await onRequireSignIn();
      if (!activeUser) {
        setError('Verified Google Sign-In is required to upload confidential case evidence.');
        return;
      }
      if (!uploaderName && activeUser.displayName) setUploaderName(activeUser.displayName);
      if (!uploaderEmail && activeUser.email) setUploaderEmail(activeUser.email);
    }

    setUploading(true);
    try {
      const token = await activeUser.getIdToken();
      const formData = new FormData();
      formData.append('file', selectedFile);

      const uploadRes = await fetch('/api/evidence/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const uploadData = (await uploadRes.json()) as {
        storageKey?: string;
        sha256Hash?: string;
        originalFileName?: string;
        mimeType?: string;
        fileSizeBytes?: number;
        error?: string;
      };

      if (
        !uploadRes.ok ||
        !uploadData.storageKey ||
        !uploadData.sha256Hash ||
        !uploadData.originalFileName ||
        !uploadData.mimeType ||
        !uploadData.fileSizeBytes
      ) {
        throw new Error(uploadData.error || 'Document upload verification failed.');
      }

      const evidenceId = `EVD-${new Date().getFullYear()}-${Math.random()
        .toString(36)
        .slice(2, 8)
        .toUpperCase()}`;

      const now = serverTimestamp();
      try {
        await setDoc(doc(db, 'evidence_submissions', evidenceId), {
          evidenceId,
          ownerId: activeUser.uid,
          uploaderName: effectiveName.slice(0, 120),
          uploaderPhone: uploaderPhone.trim().slice(0, 20),
          uploaderEmail: effectiveEmail.slice(0, 160),
          caseReference: caseReference.trim().slice(0, 120),
          caseCategory: caseCategory.slice(0, 60),
          documentTitle: documentTitle.trim().slice(0, 160),
          documentDescription: documentDescription.trim().slice(0, 600),
          originalFileName: uploadData.originalFileName.slice(0, 180),
          mimeType: uploadData.mimeType,
          fileSizeBytes: uploadData.fileSizeBytes,
          sha256Hash: uploadData.sha256Hash,
          storageKey: uploadData.storageKey,
          reviewStatus: 'submitted',
          chamberRemarks: '',
          createdAt: now,
          updatedAt: now,
        });
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.CREATE, `evidence_submissions/${evidenceId}`);
      }

      setSuccessInfo({
        evidenceId,
        sha256Hash: uploadData.sha256Hash,
      });
      setSelectedFile(null);
      setDocumentTitle('');
      setDocumentDescription('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload document.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <section id="evidence-vault" className="py-20 border-t border-[#E5DFD5]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="max-w-3xl mb-12">
          <p className="text-xs font-mono tracking-widest uppercase text-[#7C1D26] mb-3">
            Confidential Brief & Evidence Submission
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#181614] tracking-tight text-balance">
            Secure Document Upload for Case Evidence
          </h2>
          <p className="mt-3 text-base text-[#57524C] leading-relaxed">
            Transmit annexures, certified lower-court orders, FIR copies, property deeds, or affidavits directly to Advocate Dinesh Chandra Dwivedi’s chamber. Every file undergoes server-side format validation and receives an immutable SHA-256 fingerprint.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <form
            onSubmit={handleSubmitEvidence}
            className="lg:col-span-7 bg-white border border-[#E5DFD5] p-6 sm:p-8 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-[#E5DFD5] pb-4">
              <div className="flex items-center gap-2.5">
                <FileLock2 className="w-5 h-5 text-[#7C1D26]" />
                <h3 className="font-serif text-2xl font-semibold text-[#181614]">
                  Submit Case Annexure
                </h3>
              </div>
              <span className="text-xs font-mono text-[#6B655E]">
                PDF · JPG · PNG · DOCX (Max 10 MB)
              </span>
            </div>

            {/* File Drop Zone */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFilePicked(e.dataTransfer.files?.[0]);
              }}
              className="border border-dashed border-[#B7AEA0] bg-[#FAF8F4] p-6 text-center space-y-3"
            >
              <FileUp className="w-7 h-7 text-[#7C1D26] mx-auto" />
              <div>
                <p className="text-sm font-medium text-[#181614]">
                  {selectedFile
                    ? selectedFile.name
                    : 'Drag and drop evidence file here, or browse from device'}
                </p>
                <p className="text-xs font-mono tabular-nums text-[#6B655E] mt-1">
                  {selectedFile
                    ? `${(selectedFile.size / 1024).toFixed(1)} KB · ${selectedFile.type}`
                    : 'Magic-byte verified · Encrypted transit · Access restricted to you and Chamber No. 4'}
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.docx"
                onChange={(e) => handleFilePicked(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 bg-white border border-[#D8D0C3] text-xs font-medium text-[#181614] hover:bg-[#F1ECE3] transition-colors cursor-pointer whitespace-nowrap"
              >
                {selectedFile ? 'Replace File' : 'Choose Document File'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-medium text-[#3F3A35]">
                Case Reference / Matter Name
                <input
                  type="text"
                  required
                  value={caseReference}
                  onChange={(e) => setCaseReference(e.target.value)}
                  placeholder="e.g. Bail Appl. 4102/2025 or New Civil Suit"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                />
              </label>
              <label className="block text-xs font-medium text-[#3F3A35]">
                Evidence Category
                <select
                  value={caseCategory}
                  onChange={(e) => setCaseCategory(e.target.value)}
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                >
                  {EVIDENCE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-xs font-medium text-[#3F3A35]">
              Document Title
              <input
                type="text"
                required
                value={documentTitle}
                onChange={(e) => setDocumentTitle(e.target.value)}
                placeholder="e.g. Certified Sale Deed dated 14-03-2019"
                className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
              />
            </label>

            <label className="block text-xs font-medium text-[#3F3A35]">
              Context / Indexing Note for Counsel (Optional)
              <textarea
                rows={2}
                value={documentDescription}
                onChange={(e) => setDocumentDescription(e.target.value)}
                placeholder="Relevant page numbers, annexure sequence, or factual context..."
                className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block text-xs font-medium text-[#3F3A35]">
                Your Name
                <input
                  type="text"
                  required
                  value={uploaderName}
                  onChange={(e) => setUploaderName(e.target.value)}
                  placeholder="Full name"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                />
              </label>
              <label className="block text-xs font-medium text-[#3F3A35]">
                Mobile Number
                <input
                  type="tel"
                  required
                  value={uploaderPhone}
                  onChange={(e) => setUploaderPhone(e.target.value)}
                  placeholder="9935761632"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                />
              </label>
              <label className="block text-xs font-medium text-[#3F3A35]">
                Email Address
                <input
                  type="email"
                  required
                  value={uploaderEmail}
                  onChange={(e) => setUploaderEmail(e.target.value)}
                  placeholder="client@example.com"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                />
              </label>
            </div>

            {error && (
              <div className="p-3.5 bg-[#7C1D26]/10 border border-[#7C1D26]/30 text-xs text-[#7C1D26]">
                {error}
              </div>
            )}

            {successInfo && (
              <div className="p-4 bg-[#14532D]/10 border border-[#14532D]/30 text-xs text-[#14532D] space-y-1">
                <div className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Evidence Recorded: {successInfo.evidenceId}</span>
                </div>
                <div className="font-mono break-all text-[11px]">
                  SHA-256: {successInfo.sha256Hash}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-1.5 text-xs text-[#6B655E]">
                <Lock className="w-3.5 h-3.5" />
                <span>Private to Uploader & Chamber No. 4</span>
              </div>
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#7C1D26] text-white text-sm font-medium hover:bg-[#63161D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4" />
                {uploading ? 'Encrypting & Uploading...' : 'Upload Evidence Securely'}
              </button>
            </div>
          </form>

          {/* Uploaded Evidence Ledger */}
          <aside className="lg:col-span-5 bg-white border border-[#E5DFD5] p-6 sm:p-8 space-y-5">
            <div className="border-b border-[#E5DFD5] pb-4">
              <p className="text-xs font-mono uppercase tracking-wider text-[#6B655E]">
                Client Evidence Register
              </p>
              <h3 className="font-serif text-2xl font-semibold text-[#181614] mt-1">
                Submitted Case Documents
              </h3>
            </div>

            {!user && (
              <div className="py-6 space-y-3">
                <p className="text-sm text-[#57524C] leading-relaxed">
                  Sign in with Google to inspect your confidential uploads, verify SHA-256 integrity hashes, and download chamber-reviewed copies.
                </p>
                <button
                  type="button"
                  onClick={() => void onRequireSignIn()}
                  className="px-4 py-2.5 bg-[#181614] text-white text-xs font-medium hover:bg-[#332E29] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Sign In with Google
                </button>
              </div>
            )}

            {user && myEvidence.length === 0 && (
              <p className="text-sm text-[#57524C] py-6 leading-relaxed">
                No case evidence documents uploaded from this account yet.
              </p>
            )}

            {user && myEvidence.length > 0 && (
              <ul className="divide-y divide-[#E5DFD5]">
                {myEvidence.map((item) => (
                  <li key={item.evidenceId} className="py-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-mono text-[#7C1D26]">
                          {item.evidenceId} · {item.caseReference}
                        </div>
                        <div className="text-sm font-semibold text-[#181614] truncate mt-0.5">
                          {item.documentTitle}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={downloadingKey === item.storageKey}
                        onClick={async () => {
                          setDownloadingKey(item.storageKey);
                          try {
                            await downloadAuthenticatedEvidence(
                              item.storageKey,
                              item.originalFileName,
                            );
                          } catch (err) {
                            setError(
                              err instanceof Error ? err.message : 'Download failed.',
                            );
                          } finally {
                            setDownloadingKey(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#D8D0C3] text-xs font-medium text-[#181614] hover:bg-[#F1ECE3] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingKey === item.storageKey ? 'Fetching...' : 'Download'}
                      </button>
                    </div>

                    <div className="text-xs text-[#57524C]">
                      <span>{EVIDENCE_STATUS_LABELS[item.reviewStatus]}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">
                        {(item.fileSizeBytes / 1024).toFixed(1)} KB
                      </span>
                    </div>

                    <div className="text-[11px] font-mono text-[#6B655E] truncate">
                      SHA-256: {item.sha256Hash}
                    </div>

                    {item.chamberRemarks && (
                      <div className="text-xs text-[#3F3A35] bg-[#FAF8F4] border border-[#E5DFD5] p-2.5">
                        Chamber Note: {item.chamberRemarks}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
