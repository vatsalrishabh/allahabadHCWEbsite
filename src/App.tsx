import { useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { ArrowRight, Building2, LogIn, LogOut, MapPin, Phone, Scale } from 'lucide-react';
import { ADMIN_EMAIL, auth } from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CertifiedCopyPortal } from './components/CertifiedCopyPortal';
import { LiveTrackerSection } from './components/LiveTrackerSection';
import { EvidenceVaultSection } from './components/EvidenceVaultSection';
import { PracticeAndCounselSection } from './components/PracticeAndCounselSection';
import { ChamberAdminDesk } from './components/ChamberAdminDesk';

function AdvocatePortalApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [heroImageFailed, setHeroImageFailed] = useState(false);
  const [latestTrackingId, setLatestTrackingId] = useState<string>('');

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

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#181614]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-[#E5DFD5] bg-[#FAF8F4]/95 backdrop-blur-sm sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#"
            className="font-serif text-xl font-bold tracking-tight text-[#181614] whitespace-nowrap shrink-0"
          >
            D. C. Dwivedi, Advocate
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#57524C]">
            <a
              href="#practice"
              className="hover:text-[#7C1D26] transition-colors whitespace-nowrap shrink-0"
            >
              Practice
            </a>
            <a
              href="#certified-copies"
              className="hover:text-[#7C1D26] transition-colors whitespace-nowrap shrink-0"
            >
              Certified Copies
            </a>
            <a
              href="#track-status"
              className="hover:text-[#7C1D26] transition-colors whitespace-nowrap shrink-0"
            >
              Track Status
            </a>
            <a
              href="#evidence-vault"
              className="hover:text-[#7C1D26] transition-colors whitespace-nowrap shrink-0"
            >
              Evidence Vault
            </a>
            <a
              href="#chamber"
              className="hover:text-[#7C1D26] transition-colors whitespace-nowrap shrink-0"
            >
              Chamber
            </a>
          </nav>

          <div className="shrink-0">
            <a
              href="#certified-copies"
              className="inline-flex items-center px-4 py-2 bg-[#7C1D26] text-white text-xs font-medium hover:bg-[#63161D] transition-colors whitespace-nowrap shrink-0"
            >
              Apply for Copy
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Split Section */}
        <section className="max-w-7xl mx-auto px-6 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <p className="text-xs font-mono tracking-widest uppercase text-[#7C1D26]">
                  Allahabad High Court · Chamber No. 4 · Enrolled 2008
                </p>
                <h1 className="font-serif text-[clamp(2.25rem,4vw,3.75rem)] font-semibold leading-[1.08] tracking-tight text-[#181614] text-balance">
                  High Court Counsel, Litigation & Certified Order Registry
                </h1>
                <p className="text-base sm:text-lg text-[#57524C] leading-relaxed max-w-xl">
                  Practice of Mr. Dinesh Chandra Dwivedi, Advocate (Bar Council of U.P. Reg. 5471/2008 · Roll 10545 · A/D0646/2013). Full-spectrum representation across Civil, Criminal, Writ, Service, Family, and Revenue matters, alongside online certified copy filing and secure evidence submission.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-2">
                <a
                  href="#certified-copies"
                  className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#7C1D26] text-white text-sm font-medium hover:bg-[#63161D] transition-colors whitespace-nowrap shrink-0"
                >
                  Apply for Certified Copy
                  <ArrowRight className="w-4 h-4" />
                </a>
                <a
                  href="#consult"
                  className="inline-flex items-center gap-2 px-5 py-3.5 border border-[#D8D0C3] bg-white text-sm font-medium text-[#181614] hover:bg-[#F1ECE3] transition-colors whitespace-nowrap shrink-0"
                >
                  Consult on a Case
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <figure className="h-full bg-white border border-[#E5DFD5] p-2.5 flex flex-col">
                {heroImageFailed ? (
                  <div className="flex-1 min-h-[320px] bg-[#F1ECE3] flex flex-col items-center justify-center p-8 text-center">
                    <Scale className="w-12 h-12 text-[#7C1D26] mb-3" />
                    <p className="font-serif text-2xl font-semibold text-[#181614]">
                      High Court of Judicature at Allahabad
                    </p>
                    <p className="text-xs text-[#6B655E] mt-1">
                      Chamber No. 4 · Prayagraj, Uttar Pradesh
                    </p>
                  </div>
                ) : (
                  <img
                    src="/src/assets/images/hero_high_court_1796726369233.jpg"
                    alt="High Court of Judicature at Allahabad architectural facade"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImageFailed(true)}
                    className="w-full h-72 sm:h-96 lg:h-full object-cover"
                  />
                )}
                <figcaption className="pt-2.5 px-1 text-xs font-serif italic text-[#6B655E]">
                  High Court of Judicature at Allahabad · Chamber No. 4 · Office: 8A/2, Salori
                </figcaption>
              </figure>
            </div>
          </div>

          {/* 4-Column Credentials & Chamber Strip below Hero Split */}
          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#E5DFD5] bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#E5DFD5]">
            <div className="p-5 space-y-1">
              <div className="text-xs text-[#6B655E]">Bar Council of U.P.</div>
              <div className="font-mono text-sm font-semibold tabular-nums text-[#181614]">
                Reg. 5471/2008 · 05-11-2008
              </div>
            </div>
            <div className="p-5 space-y-1">
              <div className="text-xs text-[#6B655E]">High Court Roll & AOR</div>
              <div className="font-mono text-sm font-semibold tabular-nums text-[#181614]">
                10545 · A/D0646/2013
              </div>
            </div>
            <div className="p-5 space-y-1">
              <div className="text-xs text-[#6B655E]">High Court Chamber</div>
              <div className="text-sm font-semibold text-[#181614]">
                Chamber No. 4, High Court Allahabad
              </div>
            </div>
            <div className="p-5 space-y-1">
              <div className="text-xs text-[#6B655E]">Salori Office & Direct Mobile</div>
              <div className="font-mono text-sm font-semibold tabular-nums text-[#7C1D26]">
                9935761632 · 8A/2, Salori
              </div>
            </div>
          </div>

          {/* Client Sign-In & Workspace Toolbar (below fold/hero, outside header) */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 bg-[#F1ECE3] border border-[#E5DFD5]">
            <div className="text-xs text-[#57524C]">
              {authReady && user ? (
                <span>
                  Authenticated Portal Session:{' '}
                  <strong className="text-[#181614]">{user.displayName || user.email}</strong>
                  {isAdmin && (
                    <>
                      {' · '}
                      <a href="#chamber-desk" className="text-[#7C1D26] font-medium underline">
                        Open Chamber Desk
                      </a>
                    </>
                  )}
                </span>
              ) : (
                <span>
                  Sign in with Google to file certified copy orders, pay online, or upload confidential case evidence.
                </span>
              )}
              {authError && (
                <span className="block text-[#7C1D26] mt-1">{authError}</span>
              )}
            </div>

            <div>
              {user ? (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white border border-[#D8D0C3] text-xs font-medium text-[#181614] hover:bg-[#FAF8F4] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#181614] text-white text-xs font-medium hover:bg-[#332E29] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign In with Google
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Certified Copy Portal + Dynamic Page Pricing + Payment Gateway */}
        <CertifiedCopyPortal
          user={user}
          onRequireSignIn={handleGoogleSignIn}
          onApplicationCreated={(trackingId) => setLatestTrackingId(trackingId)}
        />

        {/* Real-Time Status Tracker */}
        <LiveTrackerSection
          user={user}
          authReady={authReady}
          initialTrackingId={latestTrackingId}
        />

        {/* Secure Case Evidence Document Upload */}
        <EvidenceVaultSection
          user={user}
          authReady={authReady}
          onRequireSignIn={handleGoogleSignIn}
        />

        {/* Advocate Profile, All Case Types & Consultation */}
        <PracticeAndCounselSection user={user} onRequireSignIn={handleGoogleSignIn} />

        {/* Advocate Chamber Administrative Desk (Verified Admin only) */}
        <ChamberAdminDesk isAdmin={isAdmin} />

        {/* Chamber & Office Directory */}
        <section id="chamber" className="py-16 border-t border-[#E5DFD5] bg-[#F4F0E8]">
          <div className="max-w-7xl mx-auto px-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="bg-white border border-[#E5DFD5] p-6 space-y-2">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#7C1D26]">
                  <Building2 className="w-4 h-4" />
                  <span>Chamber in High Court</span>
                </div>
                <h3 className="font-serif text-xl font-semibold text-[#181614]">
                  Chamber No. 4, High Court Allahabad
                </h3>
                <p className="text-sm text-[#57524C] leading-relaxed">
                  High Court of Judicature at Allahabad, Prayagraj, Uttar Pradesh. Primary desk for High Court filings and certified copy pickups.
                </p>
              </div>

              <div className="bg-white border border-[#E5DFD5] p-6 space-y-2">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#7C1D26]">
                  <MapPin className="w-4 h-4" />
                  <span>Residence & Salori Office</span>
                </div>
                <h3 className="font-serif text-xl font-semibold text-[#181614]">
                  8A/2, Salori, Allahabad
                </h3>
                <p className="text-sm text-[#57524C] leading-relaxed">
                  Prayagraj, Uttar Pradesh. Evening client conferences, brief drafting, and document inspection by prior schedule.
                </p>
              </div>

              <div className="bg-white border border-[#E5DFD5] p-6 space-y-2">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#7C1D26]">
                  <Phone className="w-4 h-4" />
                  <span>Office & Mobile Contact</span>
                </div>
                <h3 className="font-serif text-xl font-semibold font-mono tabular-nums text-[#181614]">
                  +91 9935761632
                </h3>
                <p className="text-sm text-[#57524C] leading-relaxed">
                  Direct chamber office & mobile telephone for urgent High Court mentions, certified copy dispatch queries, and appointments.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E5DFD5] bg-[#FAF8F4] py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#6B655E]">
          <div>
            <span className="font-serif text-sm font-semibold text-[#181614]">
              Mr. Dinesh Chandra Dwivedi, Advocate
            </span>
            <span aria-hidden="true"> · </span>
            <span>S/o Parmanand Dwivedi</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono">Bar Council of U.P. 5471/2008</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono">10545 · A/D0646/2013</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#practice" className="hover:text-[#181614]">
              Practice
            </a>
            <a href="#certified-copies" className="hover:text-[#181614]">
              Certified Copies
            </a>
            <a href="#track-status" className="hover:text-[#181614]">
              Track Status
            </a>
            <a href="#evidence-vault" className="hover:text-[#181614]">
              Evidence Vault
            </a>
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
