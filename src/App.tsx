import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, getDoc, limit, onSnapshot, query } from 'firebase/firestore';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Bell,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  PhoneCall,
  X,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  db,
  emailToStaffId,
  getWorkspaceAccessToken,
  signInWithGoogleWorkspace,
  signOutChamberSession,
  subscribeWorkspaceToken,
} from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeOverviewPage } from './components/HomeOverviewPage';
import { CertifiedCopyPortal } from './components/CertifiedCopyPortal';
import { LiveTrackerSection } from './components/LiveTrackerSection';
import { EvidenceVaultSection } from './components/EvidenceVaultSection';
import { PracticeAndCounselSection } from './components/PracticeAndCounselSection';
import { ChamberLocationPage } from './components/ChamberLocationPage';
import { LegalWorkspacePage } from './components/LegalWorkspacePage';
import { RoleSignInModal, type RoleSignInRequest } from './components/RoleSignInModal';
import { ADVOCATE_PROFILE, CHAMBER_ADDRESSES } from './lib/chamberConfig';
import {
  getOfficialWhatsAppHref,
  OFFICIAL_PHONE_DISPLAY,
  OFFICIAL_PHONE_NUMBER,
  OFFICIAL_TEL_HREF,
} from './lib/contact';
import { useAppRoute, type AppRoute } from './lib/router';
import type { DeliveryMode, ProcessingTier } from './lib/pricing';
import type { ChamberRole, ChamberTaskRecord } from './types/legal';

// Strict 3-Zone Top Bar: 5 clean single-line navigation links
const NAV_ITEMS: Array<{ route: AppRoute; label: string }> = [
  { route: '/practice', label: 'Practice' },
  { route: '/certified-copies', label: 'Certified Copies' },
  { route: '/track-status', label: 'Track Status' },
  { route: '/workspace', label: 'Workspace' },
  { route: '/chamber', label: 'Chamber' },
];

const FOOTER_LINKS: Array<{ route: AppRoute; label: string }> = [
  ...NAV_ITEMS,
  { route: '/evidence-vault', label: 'Evidence Vault' },
];

function AdvocatePortalApp() {
  const [route, navigate] = useAppRoute();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [role, setRole] = useState<ChamberRole>('client');
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(() =>
    getWorkspaceAccessToken(),
  );
  const [pendingWorkCount, setPendingWorkCount] = useState<number>(0);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [latestTrackingId, setLatestTrackingId] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copyPreset, setCopyPreset] = useState<{
    pageCount: number;
    processingTier: ProcessingTier;
    deliveryMode: DeliveryMode;
  } | null>(null);

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleModalSubmitting, setRoleModalSubmitting] = useState(false);
  const [roleModalError, setRoleModalError] = useState<string | null>(null);
  const [sessionPreferredRole, setSessionPreferredRole] = useState<ChamberRole | null>(null);
  const pendingSignInResolverRef = useRef<((user: User | null) => void) | null>(null);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setSessionPreferredRole(null);
      }
      setAuthReady(true);
    });
    const unsubToken = subscribeWorkspaceToken((token) => {
      setWorkspaceToken(token);
    });
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);

    return () => {
      unsubAuth();
      unsubToken();
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
    };
  }, []);

  // Resolve 3-tier RBAC Role (Only vatsalrishabh00@gmail.com can ever be Advocate Admin)
  useEffect(() => {
    let cancelled = false;
    async function resolveChamberRole() {
      if (!user || !user.emailVerified || !user.email) {
        if (!cancelled) setRole('client');
        return;
      }
      if (user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        if (!cancelled) {
          setRole(sessionPreferredRole === 'client' ? 'client' : 'advocate_admin');
        }
        return;
      }
      if (sessionPreferredRole === 'client') {
        if (!cancelled) setRole('client');
        return;
      }
      try {
        const staffRef = doc(db, 'chamber_staff', emailToStaffId(user.email));
        const staffSnap = await getDoc(staffRef);
        if (!cancelled) {
          const data = staffSnap.data() as { active?: boolean; role?: string } | undefined;
          if (staffSnap.exists() && data?.active === true && data?.role === 'stenographer') {
            setRole('stenographer');
          } else {
            setRole('client');
          }
        }
      } catch {
        if (!cancelled) setRole('client');
      }
    }
    void resolveChamberRole();
    return () => {
      cancelled = true;
    };
  }, [user, sessionPreferredRole]);

  // Live Pending Work Notifications counter for Advocate Admin & Stenographers
  useEffect(() => {
    if (role !== 'advocate_admin' && role !== 'stenographer') {
      setPendingWorkCount(0);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'chamber_tasks'), limit(50)),
      (snap) => {
        const openCount = snap.docs
          .map((d) => d.data() as ChamberTaskRecord)
          .filter((t) => t.status !== 'done').length;
        setPendingWorkCount(openCount);
      },
      () => {
        setPendingWorkCount(0);
      },
    );
    return unsub;
  }, [role]);

  function handleGoogleSignIn(): Promise<User | null> {
    setAuthError(null);
    setRoleModalError(null);
    setRoleModalOpen(true);

    if (pendingSignInResolverRef.current) {
      pendingSignInResolverRef.current(null);
      pendingSignInResolverRef.current = null;
    }

    return new Promise<User | null>((resolve) => {
      pendingSignInResolverRef.current = resolve;
    });
  }

  function handleCancelRoleModal() {
    setRoleModalOpen(false);
    setRoleModalSubmitting(false);
    setRoleModalError(null);
    if (pendingSignInResolverRef.current) {
      pendingSignInResolverRef.current(null);
      pendingSignInResolverRef.current = null;
    }
  }

  async function handleConfirmRoleSignIn(req: RoleSignInRequest) {
    setRoleModalError(null);
    setAuthError(null);
    setRoleModalSubmitting(true);

    try {
      const res = await signInWithGoogleWorkspace(req.includeWorkspaceScopes, req.loginHint);
      const signedInUser = res.user;
      const signedInEmail = (signedInUser.email || '').trim().toLowerCase();

      if (!signedInEmail || !signedInUser.emailVerified) {
        await signOutChamberSession();
        setRoleModalError('A verified Google email address is required to sign in.');
        return;
      }

      if (req.selectedRole === 'advocate_admin') {
        if (signedInEmail !== ADMIN_EMAIL.toLowerCase()) {
          await signOutChamberSession();
          setRoleModalError(
            `Admin access is strictly restricted to ${ADMIN_EMAIL}. Signed out "${signedInEmail}"—choose Client Access or Stenographer instead.`,
          );
          return;
        }
        setSessionPreferredRole('advocate_admin');
      } else if (req.selectedRole === 'stenographer') {
        if (signedInEmail !== ADMIN_EMAIL.toLowerCase()) {
          const staffRef = doc(db, 'chamber_staff', emailToStaffId(signedInEmail));
          const staffSnap = await getDoc(staffRef);
          const data = staffSnap.data() as { active?: boolean; role?: string } | undefined;
          if (!staffSnap.exists() || data?.active !== true || data?.role !== 'stenographer') {
            await signOutChamberSession();
            setRoleModalError(
              `"${signedInEmail}" is not authorized in the active Chamber Stenographer roster. Ask Advocate Admin (${ADMIN_EMAIL}) to register it, or sign in under Client Access.`,
            );
            return;
          }
        }
        setSessionPreferredRole('stenographer');
      } else {
        setSessionPreferredRole('client');
      }

      setRoleModalOpen(false);
      if (pendingSignInResolverRef.current) {
        pendingSignInResolverRef.current(signedInUser);
        pendingSignInResolverRef.current = null;
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or blocked.';
      setRoleModalError(msg);
      setAuthError(msg);
    } finally {
      setRoleModalSubmitting(false);
    }
  }

  async function handleSignOut() {
    setSessionPreferredRole(null);
    await signOutChamberSession();
  }

  const isAdmin = role === 'advocate_admin';
  const isChamberTeam = role === 'advocate_admin' || role === 'stenographer';

  function go(target: AppRoute) {
    setMobileMenuOpen(false);
    navigate(target);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#0F172A]">
      {mapsQuotaExceeded && (
        <div className="bg-amber-950 text-amber-100 px-6 py-2.5 text-xs flex items-center justify-between gap-4 border-b border-amber-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#D4AF6A] shrink-0" />
            <span>
              Interactive Google Maps preview has reached its daily demo quota. Chamber address navigation and external Google Maps direction links remain available.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            className="underline text-amber-200 hover:text-white cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur-sm sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              go('/');
            }}
            className="font-serif text-xl font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            D. C. Dwivedi, Advocate
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            {NAV_ITEMS.map((item) => {
              const active = route === item.route;
              return (
                <a
                  key={item.route}
                  href={item.route}
                  onClick={(e) => {
                    e.preventDefault();
                    go(item.route);
                  }}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#B08639] text-[#0F172A]'
                      : 'border-transparent hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => go('/certified-copies')}
              className="hidden sm:inline-flex items-center px-4 py-2 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] border border-[#B08639]/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Apply for Copy
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden p-2 border border-slate-300 text-[#0F172A] cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-6 py-4 space-y-2">
            {FOOTER_LINKS.map((item) => (
              <a
                key={item.route}
                href={item.route}
                onClick={(e) => {
                  e.preventDefault();
                  go(item.route);
                }}
                className={`block py-2 text-sm font-medium ${
                  route === item.route ? 'text-[#9A732E]' : 'text-[#0F172A]'
                }`}
              >
                {item.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => go('/certified-copies')}
              className="w-full mt-2 px-4 py-2.5 bg-[#0F172A] text-white text-xs font-medium text-center cursor-pointer"
            >
              Apply for Copy
            </button>
          </div>
        )}
      </header>

      {/* Account, Role & Pending Work Strip */}
      <div className="border-b border-slate-200 bg-slate-100/80">
        <div className="max-w-7xl mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
            {authReady && user ? (
              <>
                <span>
                  Session:{' '}
                  <strong className="text-[#0F172A]">{user.displayName || user.email}</strong>
                  {' · '}
                  <span className="font-mono text-[#9A732E]">
                    {role === 'advocate_admin'
                      ? 'Advocate Admin'
                      : role === 'stenographer'
                        ? 'Chamber Stenographer'
                        : 'Client Access'}
                  </span>
                </span>

                {isChamberTeam && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => go('/workspace')}
                      className="inline-flex items-center gap-1 text-[#0F172A] font-medium hover:text-[#9A732E] cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5 text-[#B08639]" />
                      <span className="tabular-nums">
                        Pending Works ({pendingWorkCount})
                      </span>
                    </button>
                  </>
                )}

                {isAdmin && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => go('/chamber')}
                      className="text-[#9A732E] font-medium underline cursor-pointer"
                    >
                      Chamber Admin Desk
                    </button>
                  </>
                )}
              </>
            ) : (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>
                  {CHAMBER_ADDRESSES.highCourtChamber.name} · {CHAMBER_ADDRESSES.officeChamber.name}
                </span>
                <span aria-hidden="true">·</span>
                <a
                  href={OFFICIAL_TEL_HREF}
                  className="inline-flex items-center gap-1 font-mono font-medium text-[#0F172A] hover:text-[#9A732E] transition-colors"
                >
                  <PhoneCall className="w-3 h-3 text-[#B08639]" />
                  {OFFICIAL_PHONE_NUMBER}
                </a>
              </span>
            )}
            {authError && (
              <span className="block w-full text-rose-700 mt-0.5">{authError}</span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href={OFFICIAL_TEL_HREF}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-300 text-xs font-medium text-[#0F172A] hover:border-[#B08639] hover:text-[#9A732E] transition-colors whitespace-nowrap"
              aria-label={`Call Advocate Dinesh Chandra Dwivedi at ${OFFICIAL_PHONE_DISPLAY}`}
            >
              <PhoneCall className="w-3.5 h-3.5 text-[#B08639]" />
              <span>Call</span>
            </a>
            <a
              href={getOfficialWhatsAppHref()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] transition-colors whitespace-nowrap"
              aria-label={`WhatsApp Advocate Dinesh Chandra Dwivedi at ${OFFICIAL_PHONE_DISPLAY}`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => go('/evidence-vault')}
              className="hidden sm:inline-block text-xs font-medium text-[#0F172A] hover:text-[#9A732E] cursor-pointer whitespace-nowrap ml-1"
            >
              Upload Evidence
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-slate-300 text-xs font-medium text-[#0F172A] hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 text-[#D4AF6A]" />
                Sign In with Google
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Page Animated Viewport */}
      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={route}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {route === '/' && (
              <HomeOverviewPage
                onNavigate={go}
                onStartCopyWithPreset={(preset) => {
                  setCopyPreset(preset);
                  go('/certified-copies');
                }}
              />
            )}

            {route === '/certified-copies' && (
              <CertifiedCopyPortal
                user={user}
                onRequireSignIn={handleGoogleSignIn}
                onApplicationCreated={(trackingId) => setLatestTrackingId(trackingId)}
                onNavigate={go}
                initialPreset={copyPreset}
              />
            )}

            {route === '/track-status' && (
              <LiveTrackerSection
                user={user}
                authReady={authReady}
                initialTrackingId={latestTrackingId}
                onNavigate={go}
              />
            )}

            {route === '/workspace' && (
              <LegalWorkspacePage
                user={user}
                authReady={authReady}
                role={role}
                workspaceToken={workspaceToken}
                onRequireSignIn={handleGoogleSignIn}
              />
            )}

            {route === '/evidence-vault' && (
              <EvidenceVaultSection
                user={user}
                authReady={authReady}
                onRequireSignIn={handleGoogleSignIn}
              />
            )}

            {route === '/practice' && (
              <PracticeAndCounselSection
                user={user}
                onRequireSignIn={handleGoogleSignIn}
              />
            )}

            {route === '/chamber' && (
              <ChamberLocationPage isAdmin={isAdmin} onNavigate={go} />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="border-t border-slate-200 bg-[#0F172A] text-slate-300 py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-serif text-sm font-semibold text-white">
              {ADVOCATE_PROFILE.fullName}, Advocate
            </span>
            <span aria-hidden="true"> · </span>
            <span>S/o {ADVOCATE_PROFILE.fatherName}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono text-[#D4AF6A]">
              Bar Council of U.P. {ADVOCATE_PROFILE.barCouncilReg}
            </span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono">
              {ADVOCATE_PROFILE.rollNumber} · {ADVOCATE_PROFILE.aorNumber}
            </span>
            <span aria-hidden="true"> · </span>
            <span>{CHAMBER_ADDRESSES.officeChamber.name}</span>
            <span aria-hidden="true"> · </span>
            <a href={OFFICIAL_TEL_HREF} className="font-mono hover:text-white underline-offset-2 hover:underline">
              {OFFICIAL_PHONE_NUMBER}
            </a>
            <span aria-hidden="true"> · </span>
            <a
              href={getOfficialWhatsAppHref()}
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-400 hover:text-emerald-300 underline-offset-2 hover:underline"
            >
              WhatsApp Chamber
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            {FOOTER_LINKS.map((item) => (
              <a
                key={item.route}
                href={item.route}
                onClick={(e) => {
                  e.preventDefault();
                  go(item.route);
                }}
                className="hover:text-white transition-colors"
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>
      </footer>

      {/* Persistent One-Click Call & WhatsApp Floating Quick Dock */}
      <div
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2 shadow-xl"
        role="region"
        aria-label="Direct Call and WhatsApp Actions"
      >
        <a
          href={OFFICIAL_TEL_HREF}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0F172A] text-white border border-[#B08639]/60 text-xs font-medium hover:bg-[#1E293B] transition-colors whitespace-nowrap"
          aria-label={`One-click call ${OFFICIAL_PHONE_DISPLAY}`}
        >
          <PhoneCall className="w-4 h-4 text-[#D4AF6A] shrink-0" />
          <span className="font-mono tabular-nums">{OFFICIAL_PHONE_NUMBER}</span>
        </a>
        <a
          href={getOfficialWhatsAppHref()}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#15803D] text-white border border-emerald-500/40 text-xs font-medium hover:bg-[#166534] transition-colors whitespace-nowrap"
          aria-label={`One-click WhatsApp ${OFFICIAL_PHONE_DISPLAY}`}
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span>WhatsApp</span>
        </a>
      </div>

      <RoleSignInModal
        isOpen={roleModalOpen}
        submitting={roleModalSubmitting}
        error={roleModalError}
        onCancel={handleCancelRoleModal}
        onConfirm={(req) => void handleConfirmRoleSignIn(req)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AdvocatePortalApp />
    </ErrorBoundary>
  );
}
