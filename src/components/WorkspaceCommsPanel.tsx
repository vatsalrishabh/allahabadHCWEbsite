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
  setDoc,
  where,
} from 'firebase/firestore';
import {
  Contact2,
  Info,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  createGoogleContact,
  listGoogleChatMessages,
  listGoogleChatSpaces,
  listOrSearchGoogleContacts,
  sendGoogleChatMessage,
  WorkspaceApiError,
  type GoogleChatMessageItem,
  type GoogleChatSpace,
  type GoogleContactSummary,
} from '../lib/workspaceApi';
import type { ChamberMessageRecord, ChamberRole } from '../types/legal';
import { ConfirmActionModal } from './ConfirmActionModal';

interface WorkspaceCommsPanelProps {
  user: User;
  role: ChamberRole;
  workspaceToken: string | null;
  onConnectWorkspace: () => Promise<string | null>;
}

export function WorkspaceCommsPanel({
  user,
  role,
  workspaceToken,
  onConnectWorkspace,
}: WorkspaceCommsPanelProps) {
  const isChamberTeam = role === 'advocate_admin' || role === 'stenographer';
  const isAdmin = role === 'advocate_admin';
  const normalizedEmail = (user.email || '').trim().toLowerCase();

  // Direct Chamber Thread (Firestore)
  const [messages, setMessages] = useState<ChamberMessageRecord[]>([]);
  const [threadClientEmail, setThreadClientEmail] = useState('');
  const [threadCaseRef, setThreadCaseRef] = useState('');
  const [threadBody, setThreadBody] = useState('');

  // Google Chat API
  const [chatSpaces, setChatSpaces] = useState<GoogleChatSpace[]>([]);
  const [selectedSpace, setSelectedSpace] = useState<string>('');
  const [chatMessages, setChatMessages] = useState<GoogleChatMessageItem[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [chatBusy, setChatBusy] = useState(false);

  // Google Contacts API (Chamber Team only)
  const [contacts, setContacts] = useState<GoogleContactSummary[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactNote, setNewContactNote] = useState('');
  const [contactsBusy, setContactsBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    action: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    const q = isChamberTeam
      ? query(collection(db, 'chamber_messages'), limit(60))
      : query(
          collection(db, 'chamber_messages'),
          where('clientEmail', '==', normalizedEmail),
          limit(40),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as ChamberMessageRecord)
          .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
        setMessages(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'chamber_messages');
      },
    );
    return unsub;
  }, [isChamberTeam, normalizedEmail]);

  async function ensureToken(): Promise<string> {
    if (workspaceToken) return workspaceToken;
    const t = await onConnectWorkspace();
    if (!t) throw new Error('Google Workspace token is required.');
    return t;
  }

  async function handleSendChamberMessage(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const targetEmail = isChamberTeam
      ? threadClientEmail.trim().toLowerCase()
      : normalizedEmail;

    if (!targetEmail || !targetEmail.includes('@')) {
      setError('Enter the client email address to address this chamber message.');
      return;
    }
    if (!threadBody.trim()) return;

    const messageId = `MSG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    try {
      await setDoc(doc(db, 'chamber_messages', messageId), {
        messageId,
        ownerId: user.uid,
        clientEmail: targetEmail.slice(0, 160),
        senderName: (user.displayName || user.email || 'Chamber User').slice(0, 120),
        senderRole: role,
        caseReference: threadCaseRef.trim().slice(0, 80),
        body: threadBody.trim().slice(0, 1500),
        createdAt: serverTimestamp(),
      });
      setThreadBody('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chamber_messages/${messageId}`);
    }
  }

  async function handleLoadChatSpaces() {
    setError(null);
    setChatNotice(null);
    setChatBusy(true);
    try {
      const token = await ensureToken();
      const spaces = await listGoogleChatSpaces(token);
      setChatSpaces(spaces);
      if (spaces.length > 0) {
        const first = spaces[0].name;
        setSelectedSpace(first);
        const msgs = await listGoogleChatMessages(token, first);
        setChatMessages(msgs);
      } else {
        setChatNotice('No Google Chat spaces found on this Google account yet.');
      }
    } catch (err) {
      if (err instanceof WorkspaceApiError && err.isChatSetupRequired) {
        setChatNotice(
          'Google Chat REST Spaces API requires a Google Workspace domain account and an active Chat app configuration in Google Cloud Console (APIs & Services > Google Chat API). Personal @gmail.com users can use the live Chamber Direct Thread alongside seamlessly.',
        );
      } else {
        setError(err instanceof Error ? err.message : 'Could not load Google Chat spaces.');
      }
    } finally {
      setChatBusy(false);
    }
  }

  async function handleSelectSpace(spaceName: string) {
    setSelectedSpace(spaceName);
    if (!spaceName) return;
    setChatBusy(true);
    try {
      const token = await ensureToken();
      const msgs = await listGoogleChatMessages(token, spaceName);
      setChatMessages(msgs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load chat messages.');
    } finally {
      setChatBusy(false);
    }
  }

  function handleSendGoogleChat(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSpace || !chatInput.trim()) return;
    const textToSend = chatInput.trim();
    setConfirmState({
      title: 'Send Google Chat Message',
      description: `Post this message to Google Chat space (${selectedSpace})?`,
      confirmLabel: 'Send to Google Chat',
      action: async () => {
        setChatBusy(true);
        try {
          const token = await ensureToken();
          await sendGoogleChatMessage(token, selectedSpace, textToSend);
          setChatInput('');
          const refreshed = await listGoogleChatMessages(token, selectedSpace);
          setChatMessages(refreshed);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to send Google Chat message.');
        } finally {
          setChatBusy(false);
          setConfirmState(null);
        }
      },
    });
  }

  async function handleLoadContacts(queryText?: string) {
    setError(null);
    setContactsBusy(true);
    try {
      const token = await ensureToken();
      const rows = await listOrSearchGoogleContacts(token, queryText);
      setContacts(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Google Contacts.');
    } finally {
      setContactsBusy(false);
    }
  }

  function handleCreateGoogleContact(e: React.FormEvent) {
    e.preventDefault();
    if (!newContactName.trim()) return;
    setConfirmState({
      title: 'Save Client to Google Contacts',
      description: `Create a new Google Contact for ${newContactName.trim()} (${newContactPhone || newContactEmail}) in Advocate Chamber directory?`,
      confirmLabel: 'Save Contact',
      action: async () => {
        setContactsBusy(true);
        try {
          const token = await ensureToken();
          const saved = await createGoogleContact(token, {
            name: newContactName.trim(),
            email: newContactEmail.trim(),
            phone: newContactPhone.trim(),
            caseNote: newContactNote.trim(),
          });
          setContacts((prev) => [saved, ...prev]);
          setNewContactName('');
          setNewContactEmail('');
          setNewContactPhone('');
          setNewContactNote('');
          setFeedback(`Saved ${saved.name} to Google Contacts.`);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not save Google Contact.');
        } finally {
          setContactsBusy(false);
          setConfirmState(null);
        }
      },
    });
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-300 text-xs text-rose-900">{error}</div>
      )}
      {feedback && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-300 text-xs text-emerald-900">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Direct Chamber Case Messaging */}
        <div className="lg:col-span-6 bg-white border border-slate-200 flex flex-col">
          <div className="p-4 bg-[#0F172A] text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#D4AF6A]" />
              <span className="text-xs font-mono uppercase tracking-wider text-[#D4AF6A]">
                Chamber Direct Case Thread
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-400">Encrypted Portal</span>
          </div>

          <div className="p-4 max-h-80 overflow-y-auto space-y-3 bg-[#F7F8FA]">
            {messages.length === 0 ? (
              <p className="text-xs text-slate-500">
                No direct case messages recorded yet. Start a thread below.
              </p>
            ) : (
              messages.map((m) => (
                <div
                  key={m.messageId}
                  className={`p-3 border text-xs space-y-1 ${
                    m.senderRole === 'client'
                      ? 'bg-white border-slate-200'
                      : 'bg-slate-900 text-slate-100 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {m.senderName} ({m.senderRole.replace('_', ' ')})
                    </span>
                    <div className="flex items-center gap-2">
                      {m.caseReference && (
                        <span className="font-mono text-[10px] text-[#B08639]">
                          {m.caseReference}
                        </span>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            void deleteDoc(doc(db, 'chamber_messages', m.messageId))
                          }
                          className="text-rose-400 hover:text-rose-300 cursor-pointer"
                          aria-label="Delete message"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="leading-relaxed">{m.body}</p>
                  {isChamberTeam && (
                    <div className="text-[10px] font-mono text-slate-400">
                      Client thread: {m.clientEmail}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSendChamberMessage} className="p-4 border-t border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {isChamberTeam && (
                <input
                  type="email"
                  required
                  value={threadClientEmail}
                  onChange={(e) => setThreadClientEmail(e.target.value)}
                  placeholder="Client email (e.g. client@gmail.com)"
                  className="px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
                />
              )}
              <input
                type="text"
                value={threadCaseRef}
                onChange={(e) => setThreadCaseRef(e.target.value)}
                placeholder="Case / Petition ref (optional)"
                className={`px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300 ${
                  isChamberTeam ? '' : 'sm:col-span-2'
                }`}
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={threadBody}
                onChange={(e) => setThreadBody(e.target.value)}
                placeholder="Write a brief update or instruction..."
                className="flex-1 px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B08639] text-white text-xs font-semibold hover:bg-[#96702D] cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            </div>
          </form>
        </div>

        {/* Google Chat Spaces Panel */}
        <div className="lg:col-span-6 bg-white border border-slate-200 flex flex-col">
          <div className="p-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-[#9A732E]">
                Google Chat Integration
              </p>
              <h3 className="font-serif text-lg font-semibold text-[#0F172A]">
                Workspace Spaces & Live Chat
              </h3>
            </div>
            <button
              type="button"
              disabled={chatBusy}
              onClick={() => void handleLoadChatSpaces()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#D4AF6A] ${chatBusy ? 'animate-spin' : ''}`} />
              Sync Google Chat
            </button>
          </div>

          <div className="p-4 space-y-3">
            {chatNotice && (
              <div className="p-3 bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2 leading-relaxed">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#9A732E]" />
                <span>{chatNotice}</span>
              </div>
            )}

            {chatSpaces.length > 0 && (
              <div className="space-y-3">
                <select
                  value={selectedSpace}
                  onChange={(e) => void handleSelectSpace(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
                >
                  {chatSpaces.map((sp) => (
                    <option key={sp.name} value={sp.name}>
                      {sp.displayName || sp.name} ({sp.spaceType || sp.type || 'SPACE'})
                    </option>
                  ))}
                </select>

                <div className="max-h-56 overflow-y-auto space-y-2 p-3 bg-[#F7F8FA] border border-slate-200">
                  {chatMessages.length === 0 ? (
                    <p className="text-xs text-slate-500">No messages in this Google Chat space.</p>
                  ) : (
                    chatMessages.map((cm) => (
                      <div key={cm.name} className="p-2.5 bg-white border border-slate-200 text-xs">
                        <div className="font-semibold text-[#0F172A]">
                          {cm.sender?.displayName || 'Workspace Member'}
                        </div>
                        <p className="text-slate-700 mt-0.5">{cm.text}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendGoogleChat} className="flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Message this Google Chat space..."
                    className="flex-1 px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
                  />
                  <button
                    type="submit"
                    disabled={chatBusy}
                    className="px-4 py-2 bg-[#0F172A] text-white text-xs font-medium cursor-pointer"
                  >
                    Post
                  </button>
                </form>
              </div>
            )}

            {chatSpaces.length === 0 && !chatNotice && (
              <p className="text-xs text-slate-600 leading-relaxed">
                Click <strong>Sync Google Chat</strong> to inspect your Workspace Chat spaces or message staff and clients configured in Google Chat.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Google Contacts Panel (Advocate Admin & Stenographer Only) */}
      {isChamberTeam && (
        <div className="bg-white border border-slate-200 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-2.5">
              <Contact2 className="w-5 h-5 text-[#B08639]" />
              <div>
                <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
                  Google Contacts Client Directory
                </h3>
                <p className="text-xs text-slate-500">
                  Search existing Google Contacts or save new litigants directly into your synced Google Contacts book.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  placeholder="Search contacts..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-[#F7F8FA] border border-slate-300 w-48"
                />
              </div>
              <button
                type="button"
                disabled={contactsBusy}
                onClick={() => void handleLoadContacts(contactSearch)}
                className="px-3.5 py-1.5 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] cursor-pointer whitespace-nowrap"
              >
                {contactsBusy ? 'Loading...' : contactSearch ? 'Search Contacts' : 'Load Contacts'}
              </button>
            </div>
          </div>

          <form onSubmit={handleCreateGoogleContact} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <label className="block text-[11px] font-medium text-slate-700">
              Client Name
              <input
                type="text"
                required
                value={newContactName}
                onChange={(e) => setNewContactName(e.target.value)}
                placeholder="Full name"
                className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-[11px] font-medium text-slate-700">
              Mobile Number
              <input
                type="tel"
                value={newContactPhone}
                onChange={(e) => setNewContactPhone(e.target.value)}
                placeholder="9935761632"
                className="mt-1 w-full px-3 py-2 text-xs font-mono bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-[11px] font-medium text-slate-700">
              Email Address
              <input
                type="email"
                value={newContactEmail}
                onChange={(e) => setNewContactEmail(e.target.value)}
                placeholder="client@gmail.com"
                className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-[11px] font-medium text-slate-700">
              Case / Petition Note
              <input
                type="text"
                value={newContactNote}
                onChange={(e) => setNewContactNote(e.target.value)}
                placeholder="Writ / Bail ref"
                className="mt-1 w-full px-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <button
              type="submit"
              disabled={contactsBusy}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#B08639] text-white text-xs font-semibold hover:bg-[#96702D] cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Save to Contacts
            </button>
          </form>

          {contacts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
              {contacts.map((c) => (
                <div
                  key={c.resourceName || c.name + c.phone}
                  className="p-3.5 bg-[#F7F8FA] border border-slate-200 space-y-1 text-xs"
                >
                  <div className="font-semibold text-[#0F172A]">{c.name}</div>
                  {c.phone && <div className="font-mono text-slate-700">{c.phone}</div>}
                  {c.email && <div className="text-slate-600 truncate">{c.email}</div>}
                  {c.organization && (
                    <div className="text-[11px] text-[#9A732E]">{c.organization}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        busy={chatBusy || contactsBusy}
        onConfirm={() => confirmState?.action()}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
