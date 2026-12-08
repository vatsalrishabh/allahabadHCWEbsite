import { useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import { LogIn, LogOut, Menu, X } from 'lucide-react';
import { ADMIN_EMAIL, auth } from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeOverviewPage } from './components/HomeOverviewPage';
import { CertifiedCopyPortal } from './components/CertifiedCopyPortal';
import { LiveTrackerSection } from './components/LiveTrackerSection';
import { EvidenceVaultSection } from './components/EvidenceVaultSection';
import { PracticeAndCounselSection } from './components/PracticeAndCounselSection';
import { ChamberLocationPage } from './components/ChamberLocationPage';
import { useAppRoute, type AppRoute } from './lib/router';
import type { DeliveryMode, ProcessingTier } from './lib/pricing';

const NAV_ITEMS: Array<{ route: AppRoute; label: string }> = [
  { route: '/practice', label: 'Practice' },
  { route: '/certified-copies', label: 'Certified Copies' },
  { route: '/track-status', label: 'Track Status' },
  { route: '/evidence-vault', label: 'Evidence Vault' },
  { route: '/chamber', label: 'Chamber' },
];

function AdvocatePortalApp() {
  const [route, navigate] = useAppRoute();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [latestTrackingId, setLatestTrackingId] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copyPreset, setCopyPreset] = useState<{
    pageCount: number;
    processingTier: ProcessingTier;
    deliveryMode: DeliveryMode;
  } | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  async function handleGoogleSignIn(): Promise<User | null> {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      return cred.user;
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or blocked.',
      );
      return null;
    }
  }

  async function handleSignOut() {
    await signOut(auth);
  }

  const isAdmin = Boolean(
    user && user.email === ADMIN_EMAIL && user.emailVerified,
  );

  function go(target: AppRoute) {
    setMobileMenuOpen(false);
    navigate(target);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#0F172A]">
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
            {NAV_ITEMS.map((item) => (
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

      {/* Account & Session Strip (below top bar, never cluttering header) */}
      <div className="border-b border-slate-200 bg-slate-100/80">
        <div className="max-w-7xl mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            {authReady && user ? (
              <span>
                Portal Session:{' '}
                <strong className="text-[#0F172A]">{user.displayName || user.email}</strong>
                {isAdmin && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={() => go('/chamber')}
                      className="text-[#9A732E] font-medium underline cursor-pointer"
                    >
                      Open Chamber Admin Desk
                    </button>
                  </>
                )}
              </span>
            ) : (
              <span>
                High Court Chamber No. 4 · Office: 8A/2, Salori, Allahabad · Direct: 9935761632
              </span>
            )}
            {authError && (
              <span className="block text-rose-700 mt-0.5">{authError}</span>
            )}
          </div>

          <div>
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
              Mr. Dinesh Chandra Dwivedi, Advocate
            </span>
            <span aria-hidden="true"> · </span>
            <span>S/o Parmanand Dwivedi</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono text-[#D4AF6A]">Bar Council of U.P. 5471/2008</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono">10545 · A/D0646/2013</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono">9935761632</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            {NAV_ITEMS.map((item) => (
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
