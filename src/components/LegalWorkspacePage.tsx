import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Calendar,
  FileCheck2,
  FileText,
  KeyRound,
  LogIn,
  MessageSquare,
  Shield,
} from 'lucide-react';
import { signInWithGoogleWorkspace } from '../firebase';
import type { ChamberRole } from '../types/legal';
import { EvidenceReviewPanel } from './EvidenceReviewPanel';
import { HearingsAndMeetPanel } from './HearingsAndMeetPanel';
import { LitigationDraftsWorkspace } from './LitigationDraftsWorkspace';
import { PriorityWorkAndAnalytics } from './PriorityWorkAndAnalytics';
import { WorkspaceCommsPanel } from './WorkspaceCommsPanel';

interface LegalWorkspacePageProps {
  user: User | null;
  authReady: boolean;
  role: ChamberRole;
  workspaceToken: string | null;
  onRequireSignIn: () => Promise<User | null>;
}

type WorkspaceTab =
  | 'drafts'
  | 'hearings'
  | 'evidence'
  | 'comms'
  | 'priority'
  | 'analytics';

const ROLE_LABELS: Record<ChamberRole, { title: string; scopeNote: string }> = {
  advocate_admin: {
    title: 'Advocate Admin · Mr. Dinesh Chandra Dwivedi',
    scopeNote:
      'Full remote edit, Google Docs/Drive control, delete authority, staff management & earnings analytics.',
  },
  stenographer: {
    title: 'Chamber Stenographer / Typing Writer',
    scopeNote:
      'Litigation draft editing, print, Google Docs sync, evidence renaming, Annexure tagging, blurry marking & court calendar.',
  },
  client: {
    title: 'Client Brief & Order Portal',
    scopeNote:
      'Private access to your own briefs (View-Only unless unlocked by Counsel), upcoming court dates, Meet rooms, and Annexure review.',
  },
};

export function LegalWorkspacePage({
  user,
  authReady,
  role,
  workspaceToken,
  onRequireSignIn,
}: LegalWorkspacePageProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('drafts');
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  async function handleConnectWorkspace(): Promise<string | null> {
    setConnectError(null);
    setConnecting(true);
    try {
      const res = await signInWithGoogleWorkspace(true);
      if (!res.accessToken) {
        setConnectError(
          'Google sign-in completed without Workspace permissions. Please allow Docs, Drive, Calendar, Meet, Chat, Photos & Contacts permissions when prompted.',
        );
      }
      return res.accessToken;
    } catch (err) {
      setConnectError(
        err instanceof Error ? err.message : 'Unable to connect Google Workspace.',
      );
      return null;
    } finally {
      setConnecting(false);
    }
  }

  const tabs: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof FileText;
    visible: boolean;
  }> = [
    { id: 'drafts', label: 'Litigation Drafts (Docs/Drive)', icon: FileText, visible: true },
    { id: 'hearings', label: 'Hearings & Google Meet', icon: Calendar, visible: true },
    { id: 'evidence', label: 'Evidence & Annexures', icon: FileCheck2, visible: true },
    { id: 'comms', label: 'Chat & Contacts', icon: MessageSquare, visible: true },
    {
      id: 'priority',
      label: 'Priority Works',
      icon: Bell,
      visible: role === 'advocate_admin' || role === 'stenographer',
    },
    {
      id: 'analytics',
      label: 'Earnings & Staff Roster',
      icon: BarChart3,
      visible: role === 'advocate_admin',
    },
  ];

  const visibleTabs = tabs.filter((t) => t.visible);
  const effectiveTab = visibleTabs.some((t) => t.id === activeTab) ? activeTab : 'drafts';

  if (authReady && !user) {
    return (
      <section className="py-20 bg-[#F7F8FA]">
        <div className="max-w-3xl mx-auto px-6 bg-white border border-slate-200 p-10 text-center space-y-5 shadow-sm">
          <Shield className="w-10 h-10 text-[#B08639] mx-auto" />
          <p className="text-xs font-mono uppercase tracking-widest text-[#9A732E]">
            Role-Protected Google Workspace Portal
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#0F172A]">
            Chamber No. 4 Litigation & Client Workspace
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed max-w-xl mx-auto">
            Sign in with your Google account to enter your authorized portal view—Advocate Admin, Chamber Stenographer, or Client Brief Portal—with integrated Google Docs, Drive, Calendar, Meet, Chat, Photos, and Contacts.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => void onRequireSignIn()}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#0F172A] text-white text-sm font-medium hover:bg-[#1E293B] border border-[#B08639]/40 cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-4 h-4 text-[#D4AF6A]" />
              Sign In with Google Workspace
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="py-20 max-w-7xl mx-auto px-6 text-sm text-slate-500">
        Verifying chamber credentials...
      </section>
    );
  }

  const roleMeta = ROLE_LABELS[role];

  return (
    <section className="py-12 bg-[#F7F8FA]">
      <div className="max-w-7xl mx-auto px-6 space-y-8">
        {/* Role & Workspace Authorization Header */}
        <div className="bg-[#0F172A] text-white border border-slate-800 p-6 sm:p-8 flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-mono uppercase tracking-widest text-[#D4AF6A]">
              {roleMeta.title}
            </div>
            <h1 className="font-serif text-3xl font-semibold text-white">
              Litigation Drafting, Briefs & Chamber Operations
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">{roleMeta.scopeNote}</p>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-2">
            {workspaceToken ? (
              <div className="px-3.5 py-2 bg-emerald-950/70 border border-emerald-700/60 text-xs font-mono text-emerald-200">
                Google Workspace Connected (Docs · Drive · Meet · Chat · Photos · Contacts)
              </div>
            ) : (
              <button
                type="button"
                disabled={connecting}
                onClick={() => void handleConnectWorkspace()}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#B08639] text-[#0F172A] text-xs font-semibold hover:bg-[#D4AF6A] transition-colors cursor-pointer whitespace-nowrap"
              >
                <KeyRound className="w-4 h-4" />
                {connecting
                  ? 'Connecting Workspace...'
                  : 'Connect Google Workspace (Docs / Drive / Meet / Chat)'}
              </button>
            )}
            <span className="text-[11px] font-mono text-slate-400">
              Active Login: {user.email}
            </span>
          </div>
        </div>

        {connectError && (
          <div className="p-3.5 bg-rose-50 border border-rose-300 text-xs text-rose-900">
            {connectError}
          </div>
        )}

        {/* Role-Filtered Workspace Sub-Navigation */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 pb-3">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const active = effectiveTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#D4AF6A]' : 'text-[#B08639]'}`} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Active Workspace Section */}
        {effectiveTab === 'drafts' && (
          <LitigationDraftsWorkspace
            user={user}
            role={role}
            workspaceToken={workspaceToken}
            onConnectWorkspace={handleConnectWorkspace}
          />
        )}

        {effectiveTab === 'hearings' && (
          <HearingsAndMeetPanel
            user={user}
            role={role}
            workspaceToken={workspaceToken}
            onConnectWorkspace={handleConnectWorkspace}
          />
        )}

        {effectiveTab === 'evidence' && (
          <EvidenceReviewPanel user={user} role={role} />
        )}

        {effectiveTab === 'comms' && (
          <WorkspaceCommsPanel
            user={user}
            role={role}
            workspaceToken={workspaceToken}
            onConnectWorkspace={handleConnectWorkspace}
          />
        )}

        {effectiveTab === 'priority' && (
          <PriorityWorkAndAnalytics user={user} role={role} mode="priority" />
        )}

        {effectiveTab === 'analytics' && (
          <PriorityWorkAndAnalytics user={user} role={role} mode="analytics" />
        )}
      </div>
    </section>
  );
}
