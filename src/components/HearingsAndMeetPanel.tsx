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
  updateDoc,
  where,
} from 'firebase/firestore';
import { Calendar, Plus, Trash2, Video } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  createCalendarHearingEvent,
  createGoogleMeetSpace,
} from '../lib/workspaceApi';
import type { ChamberRole, CourtHearingRecord, HearingStatus } from '../types/legal';
import { ConfirmActionModal } from './ConfirmActionModal';

interface HearingsAndMeetPanelProps {
  user: User;
  role: ChamberRole;
  workspaceToken: string | null;
  onConnectWorkspace: () => Promise<string | null>;
}

export function HearingsAndMeetPanel({
  user,
  role,
  workspaceToken,
  onConnectWorkspace,
}: HearingsAndMeetPanelProps) {
  const isChamberTeam = role === 'advocate_admin' || role === 'stenographer';
  const isAdmin = role === 'advocate_admin';
  const normalizedEmail = (user.email || '').trim().toLowerCase();

  const [hearings, setHearings] = useState<CourtHearingRecord[]>([]);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [petitionNumber, setPetitionNumber] = useState('');
  const [caseTitle, setCaseTitle] = useState('');
  const [hearingDateIso, setHearingDateIso] = useState('');
  const [courtRoom, setCourtRoom] = useState('Court No. 14 · Allahabad High Court');
  const [purpose, setPurpose] = useState('Hearing / Client Conference');
  const [syncGoogleCalendar, setSyncGoogleCalendar] = useState(true);
  const [attachGoogleMeet, setAttachGoogleMeet] = useState(true);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    action: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    const q = isChamberTeam
      ? query(collection(db, 'court_hearings'), limit(50))
      : query(
          collection(db, 'court_hearings'),
          where('clientEmail', '==', normalizedEmail),
          limit(30),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as CourtHearingRecord)
          .sort((a, b) => a.hearingDateIso.localeCompare(b.hearingDateIso));
        setHearings(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'court_hearings');
      },
    );
    return unsub;
  }, [isChamberTeam, normalizedEmail]);

  async function ensureToken(): Promise<string> {
    if (workspaceToken) return workspaceToken;
    const t = await onConnectWorkspace();
    if (!t) throw new Error('Google Calendar & Meet permissions are required.');
    return t;
  }

  function handleScheduleHearing(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    if (!clientName.trim() || !clientEmail.includes('@') || !petitionNumber.trim() || !hearingDateIso) {
      setError('Client name, valid client email, petition number, and date/time are required.');
      return;
    }

    setConfirmState({
      title: 'Schedule Court Date / Client Meet',
      description: `Schedule "${petitionNumber}" (${caseTitle || purpose}) for ${clientName} on ${hearingDateIso.replace('T', ' ')}${
        attachGoogleMeet ? ' with a Google Meet room' : ''
      }${syncGoogleCalendar ? ' and sync to Google Calendar' : ''}?`,
      confirmLabel: 'Schedule & Sync',
      action: async () => {
        setBusy(true);
        try {
          let meetLink = '';
          let googleEventId = '';

          if (attachGoogleMeet || syncGoogleCalendar) {
            const token = await ensureToken();
            if (attachGoogleMeet) {
              const space = await createGoogleMeetSpace(token);
              meetLink = space.meetingUri;
            }
            if (syncGoogleCalendar) {
              const ev = await createCalendarHearingEvent(token, {
                summary: `[High Court] ${petitionNumber.trim()} — ${caseTitle.trim() || clientName.trim()}`,
                description: `Adv. Dinesh Chandra Dwivedi (Chamber No. 4)\nClient: ${clientName.trim()} (${clientPhone.trim()})\nCourt: ${courtRoom.trim()}\nPurpose: ${purpose.trim()}`,
                location: courtRoom.trim(),
                startIso: hearingDateIso,
                attendeeEmail: clientEmail.trim().toLowerCase(),
                meetUri: meetLink || undefined,
              });
              googleEventId = ev.eventId;
              if (!meetLink && ev.hangoutLink) {
                meetLink = ev.hangoutLink;
              }
            }
          }

          const hearingId = `HRG-${new Date().getFullYear()}-${Math.random()
            .toString(36)
            .slice(2, 8)
            .toUpperCase()}`;
          const now = serverTimestamp();

          await setDoc(doc(db, 'court_hearings', hearingId), {
            hearingId,
            ownerId: user.uid,
            clientName: clientName.trim().slice(0, 120),
            clientEmail: clientEmail.trim().toLowerCase().slice(0, 160),
            clientPhone: clientPhone.trim().slice(0, 20),
            petitionNumber: petitionNumber.trim().slice(0, 80),
            caseTitle: (caseTitle.trim() || `${clientName.trim()} vs State`).slice(0, 180),
            hearingDateIso: hearingDateIso.slice(0, 40),
            courtRoom: courtRoom.trim().slice(0, 80),
            purpose: purpose.trim().slice(0, 300),
            meetLink,
            googleEventId,
            status: 'upcoming',
            createdAt: now,
            updatedAt: now,
          });

          setClientName('');
          setClientEmail('');
          setClientPhone('');
          setPetitionNumber('');
          setCaseTitle('');
          setHearingDateIso('');
          setFeedback(`Hearing ${hearingId} scheduled${meetLink ? ' with Google Meet' : ''}.`);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to schedule hearing.');
        } finally {
          setBusy(false);
          setConfirmState(null);
        }
      },
    });
  }

  async function handleStatusChange(hearingId: string, status: HearingStatus) {
    try {
      await updateDoc(doc(db, 'court_hearings', hearingId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `court_hearings/${hearingId}`);
    }
  }

  function requestDeleteHearing(h: CourtHearingRecord) {
    if (!isAdmin) return;
    setConfirmState({
      title: 'Delete Court Hearing Entry',
      description: `Permanently remove hearing entry ${h.petitionNumber} (${h.hearingDateIso}) from Chamber records?`,
      confirmLabel: 'Delete Hearing',
      danger: true,
      action: async () => {
        setBusy(true);
        try {
          await deleteDoc(doc(db, 'court_hearings', h.hearingId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `court_hearings/${h.hearingId}`);
        } finally {
          setBusy(false);
          setConfirmState(null);
        }
      },
    });
  }

  return (
    <div className="space-y-6">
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

      {isChamberTeam && (
        <form
          onSubmit={handleScheduleHearing}
          className="bg-white border border-slate-200 p-6 space-y-5"
        >
          <div className="border-b border-slate-200 pb-3 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-[#B08639]" />
            <div>
              <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
                Schedule High Court Date & Client Google Meet
              </h3>
              <p className="text-xs text-slate-500">
                Synchronize upcoming court dates and pre-hearing video conferences to Google Calendar & Google Meet for Dinesh ji and the client.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Client Name
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Client full name"
                className="mt-1 w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Client Email (Calendar & Portal)
              <input
                type="email"
                required
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="client@gmail.com"
                className="mt-1 w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Client Mobile
              <input
                type="tel"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="9935761632"
                className="mt-1 w-full px-3 py-2 text-sm font-mono bg-[#F7F8FA] border border-slate-300"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Petition / Case Number
              <input
                type="text"
                required
                value={petitionNumber}
                onChange={(e) => setPetitionNumber(e.target.value)}
                placeholder="Bail Appl. 4102/2025"
                className="mt-1 w-full px-3 py-2 text-sm font-mono bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Cause Title
              <input
                type="text"
                value={caseTitle}
                onChange={(e) => setCaseTitle(e.target.value)}
                placeholder="Applicant vs State of U.P."
                className="mt-1 w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Date & Time (IST)
              <input
                type="datetime-local"
                required
                value={hearingDateIso}
                onChange={(e) => setHearingDateIso(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm font-mono bg-[#F7F8FA] border border-slate-300"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Court Room / Bench
              <input
                type="text"
                required
                value={courtRoom}
                onChange={(e) => setCourtRoom(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-300"
              />
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Agenda / Purpose
            <input
              type="text"
              required
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-300"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attachGoogleMeet}
                  onChange={(e) => setAttachGoogleMeet(e.target.checked)}
                />
                <span>Generate Instant Google Meet Room</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncGoogleCalendar}
                  onChange={(e) => setSyncGoogleCalendar(e.target.checked)}
                />
                <span>Send Google Calendar Invite</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#B08639] text-white text-xs font-semibold hover:bg-[#96702D] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Schedule Date & Meet
            </button>
          </div>
        </form>
      )}

      {/* Upcoming Dates & Meet List */}
      <div className="bg-white border border-slate-200">
        <div className="p-4 bg-[#0F172A] text-white flex items-center justify-between">
          <span className="text-xs font-mono uppercase tracking-wider text-[#D4AF6A]">
            {isChamberTeam
              ? `Upcoming Court Dates & Meets (${hearings.length})`
              : `Your Scheduled Court Dates & Video Conferences (${hearings.length})`}
          </span>
        </div>

        {hearings.length === 0 ? (
          <p className="p-6 text-sm text-slate-600">
            No upcoming court dates or Google Meet sessions scheduled yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {hearings.map((h) => (
              <li
                key={h.hearingId}
                className="p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-xs font-mono text-[#9A732E]">
                    {h.hearingDateIso.replace('T', ' · ')} · {h.courtRoom} · {h.status.toUpperCase()}
                  </div>
                  <div className="font-serif text-xl font-semibold text-[#0F172A]">
                    {h.petitionNumber} — {h.caseTitle}
                  </div>
                  <div className="text-xs text-slate-600">
                    Client: {h.clientName} ({h.clientEmail}) · Purpose: {h.purpose}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {h.meetLink && (
                    <a
                      href={h.meetLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] whitespace-nowrap"
                    >
                      <Video className="w-3.5 h-3.5 text-[#D4AF6A]" />
                      Join Google Meet
                    </a>
                  )}

                  {isChamberTeam && (
                    <select
                      value={h.status}
                      onChange={(e) =>
                        void handleStatusChange(h.hearingId, e.target.value as HearingStatus)
                      }
                      className="px-2.5 py-2 text-xs bg-[#F7F8FA] border border-slate-300"
                    >
                      <option value="upcoming">Upcoming</option>
                      <option value="adjourned">Adjourned</option>
                      <option value="completed">Completed</option>
                    </select>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => requestDeleteHearing(h)}
                      className="p-2 border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 cursor-pointer"
                      aria-label="Delete hearing"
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
