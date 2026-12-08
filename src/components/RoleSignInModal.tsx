import { useEffect, useState } from 'react';
import { Briefcase, LogIn, Shield, UserCheck, X } from 'lucide-react';
import { ADMIN_EMAIL } from '../firebase';
import type { ChamberRole } from '../types/legal';

export interface RoleSignInRequest {
  selectedRole: ChamberRole;
  loginHint: string;
  includeWorkspaceScopes: boolean;
}

interface RoleSignInModalProps {
  isOpen: boolean;
  submitting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (request: RoleSignInRequest) => void;
}

const ROLE_OPTIONS: Array<{
  id: ChamberRole;
  title: string;
  subtitle: string;
  accessRule: string;
  icon: typeof Shield;
}> = [
  {
    id: 'client',
    title: 'Client Access',
    subtitle:
      'Apply for certified copies, pay via Razorpay, track application status, upload case evidence, and view authorized case drafts & court dates.',
    accessRule: 'Open to any verified Google account.',
    icon: UserCheck,
  },
  {
    id: 'stenographer',
    title: 'Chamber Stenographer / Typing Writer',
    subtitle:
      'Edit and print litigation drafts, sync Google Docs/Drive, tag Annexures, mark blurry scans, and manage court hearing calendars.',
    accessRule: 'Requires Google email authorized in the Chamber Stenographer roster.',
    icon: Briefcase,
  },
  {
    id: 'advocate_admin',
    title: 'Advocate Admin',
    subtitle:
      'Full chamber administration: transactions, certified copy registry updates, earnings analytics, staff roster, and deletion authority.',
    accessRule: `Restricted exclusively to ${ADMIN_EMAIL}.`,
    icon: Shield,
  },
];

export function RoleSignInModal({
  isOpen,
  submitting,
  error,
  onCancel,
  onConfirm,
}: RoleSignInModalProps) {
  const [selectedRole, setSelectedRole] = useState<ChamberRole>('client');
  const [loginHint, setLoginHint] = useState('');
  const [includeWorkspaceScopes, setIncludeWorkspaceScopes] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setIncludeWorkspaceScopes(selectedRole !== 'client');
  }, [selectedRole, isOpen]);

  if (!isOpen) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onConfirm({
      selectedRole,
      loginHint: loginHint.trim(),
      includeWorkspaceScopes,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-signin-title"
    >
      <div className="bg-[#F7F8FA] border border-slate-300 w-full max-w-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-[#0F172A] text-white">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#D4AF6A]" />
            <div>
              <h3 id="role-signin-title" className="font-serif text-xl font-semibold tracking-tight">
                Select Google Sign-In Role
              </h3>
              <p className="text-xs text-slate-300">
                Choose which portal role your Google Mail ID is signing in for
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="p-2 text-slate-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Close sign-in dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-2.5">
            {ROLE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = selectedRole === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedRole(opt.id)}
                  className={`w-full text-left p-4 border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-white border-[#0F172A] ring-1 ring-[#B08639]'
                      : 'bg-white/80 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`p-2 border shrink-0 ${
                        selected
                          ? 'bg-[#0F172A] border-[#0F172A] text-[#D4AF6A]'
                          : 'bg-[#F7F8FA] border-slate-200 text-slate-600'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="space-y-1 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif text-base font-semibold text-[#0F172A]">
                          {opt.title}
                        </span>
                        <span
                          className={`w-3.5 h-3.5 border rounded-full flex items-center justify-center ${
                            selected ? 'border-[#0F172A]' : 'border-slate-400'
                          }`}
                        >
                          {selected && <span className="w-2 h-2 bg-[#B08639] rounded-full" />}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{opt.subtitle}</p>
                      <p className="text-[11px] font-mono text-[#9A732E]">{opt.accessRule}</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Specific Google Mail ID (optional — pre-selects account in Google Sign-In)
            <input
              type="email"
              value={loginHint}
              onChange={(e) => setLoginHint(e.target.value)}
              placeholder={
                selectedRole === 'advocate_admin'
                  ? ADMIN_EMAIL
                  : 'example@gmail.com'
              }
              className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 focus:outline-none focus:border-[#0F172A]"
            />
          </label>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer bg-white border border-slate-200 p-3">
            <input
              type="checkbox"
              checked={includeWorkspaceScopes}
              onChange={(e) => setIncludeWorkspaceScopes(e.target.checked)}
              className="mt-0.5 accent-[#0F172A]"
            />
            <span>
              Connect Google Workspace permissions (Docs, Drive, Calendar, Meet, Chat, Photos & Contacts) during sign-in.
            </span>
          </label>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-300 text-xs text-rose-900">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-[#0F172A] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F172A] text-white text-xs font-semibold hover:bg-[#1E293B] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-4 h-4 text-[#D4AF6A]" />
              {submitting ? 'Opening Google Sign-In...' : 'Continue with Google'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
