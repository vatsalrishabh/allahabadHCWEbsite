import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  MessageCircle,
  PhoneCall,
  Scale,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  getOfficialWhatsAppHref,
  OFFICIAL_PHONE_DISPLAY,
  OFFICIAL_PHONE_NUMBER,
  OFFICIAL_TEL_HREF,
} from '../lib/contact';
import { ADVOCATE_PROFILE, CHAMBER_ADDRESSES } from '../lib/chamberConfig';
import {
  calculateCertifiedCopyFee,
  FEE_SCHEDULE,
  formatInr,
  type DeliveryMode,
  type ProcessingTier,
} from '../lib/pricing';
import type { AppRoute } from '../lib/router';

interface HomeOverviewPageProps {
  onNavigate: (route: AppRoute) => void;
  onStartCopyWithPreset: (preset: {
    pageCount: number;
    processingTier: ProcessingTier;
    deliveryMode: DeliveryMode;
  }) => void;
}

const SLIDES = [
  {
    src: '/src/assets/images/hero_high_court_1796726369233.jpg',
    alt: 'High Court of Judicature at Allahabad sandstone facade',
    caption: 'High Court of Judicature at Allahabad · Chamber No. 4',
    title: 'Direct High Court Chamber Representation',
  },
  {
    src: '/src/assets/images/law_library_briefs_1796727971329.jpg',
    alt: 'High Court chamber law library and tied legal briefs',
    caption: 'Brief Preparation & Statutory Research · Since 2008',
    title: 'Bail, Writ, Criminal, Civil & Appellate Counsel',
  },
  {
    src: '/src/assets/images/legal_order_dispatch_1796727971480.jpg',
    alt: 'Sealed certified order documents prepared for Speed Post dispatch',
    caption: 'Tamper-Proof Sealing & India Post Speed Post',
    title: 'Certified Copies Dispatched Across India',
  },
  {
    src: '/src/assets/images/advocate_portrait_1796726368734.jpg',
    alt: 'Advocate Dinesh Chandra Dwivedi in law library',
    caption: 'Mr. Dinesh Chandra Dwivedi · Bar Council of U.P. 5471/2008',
    title: 'Roll No. 10545 · AOR A/D0646/2013',
  },
];

const FAQ_ITEMS = [
  {
    q: 'What details do I need to apply for a certified copy of an Allahabad High Court order?',
    a: 'Provide your matter type, bail or case application number, order date, approximate page count, party names, whether you are applying as Petitioner or Respondent, and FIR or Sessions Trial (S.T.) number with Police Station and District when applicable.',
  },
  {
    q: 'Why apply online through Chamber No. 4 instead of travelling to Prayagraj?',
    a: 'An outstation round-trip to Prayagraj, local transport, and waiting in queues typically costs ₹2,500–₹4,000 plus lost workdays. Applying online with live tracking delivers your stamped order directly via India Post or readies it for pickup at Chamber No. 4.',
  },
  {
    q: 'How are postal charges calculated for larger orders?',
    a: 'If you choose Home Delivery via India Post, postage and waterproof packaging scale automatically based on document page volume so multi-page bundles ship safely with an official consignment number. Chamber No. 4 Pickup carries ₹0 delivery fee.',
  },
  {
    q: 'Does Mr. Dinesh Chandra Dwivedi handle Writ-B (DDC), Writ-C (Rent Control), PIL, Company & Tribunal matters?',
    a: `Yes. Enrolled with the Bar Council of U.P. since ${ADVOCATE_PROFILE.enrolmentDate} (Reg. ${ADVOCATE_PROFILE.barCouncilReg}, Roll ${ADVOCATE_PROFILE.rollNumber}, AOR ${ADVOCATE_PROFILE.aorNumber}), he handles Writ-A (Service), Writ-B (Land Disputes & DDC Consolidation), Writ-C (Rent Control, DRT, Electricity, Police Protection & University), Division Bench PILs, Company/NCLT cases, Tribunals (CAT, DRT, AFT, UPPST, RERA), Bail, Criminal & Civil appeals.`,
  },
];

export function HomeOverviewPage({
  onNavigate,
  onStartCopyWithPreset,
}: HomeOverviewPageProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedSlides, setFailedSlides] = useState<Record<number, boolean>>({});

  const [quotePages, setQuotePages] = useState<number>(8);
  const [quoteTier, setQuoteTier] = useState<ProcessingTier>('standard');
  const [quoteDelivery, setQuoteDelivery] = useState<DeliveryMode>('post');

  useEffect(() => {
    if (paused) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % SLIDES.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [paused]);

  const quote = useMemo(
    () => calculateCertifiedCopyFee(quotePages, quoteTier, quoteDelivery, false),
    [quotePages, quoteTier, quoteDelivery],
  );

  const activeSlide = SLIDES[slideIndex];

  return (
    <div>
      {/* Midnight Judicial Slate Hero + Interactive Slideshow */}
      <section className="bg-[#0F172A] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <p className="text-xs font-mono tracking-widest uppercase text-[#D4AF6A]">
                  High Court of Judicature at Allahabad · Chamber No. 4 · Since 2008
                </p>
                <h1 className="font-serif text-[clamp(2.25rem,4vw,3.75rem)] font-semibold leading-[1.08] tracking-tight text-white text-balance">
                  High Court Counsel & Certified Order Registry Portal
                </h1>
                <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                  Practice of <strong className="font-semibold text-white">Mr. Dinesh Chandra Dwivedi, Advocate</strong> (Bar Council of U.P. 5471/2008 · Roll 10545 · A/D0646/2013). Full-spectrum High Court representation alongside online certified copy filing, India Post dispatch, and encrypted case evidence submission.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/certified-copies')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#B08639] text-white text-sm font-medium hover:bg-[#96702D] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Apply for Certified Copy
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/track-status')}
                  className="inline-flex items-center gap-2 px-5 py-3.5 border border-slate-600 bg-slate-900/60 text-sm font-medium text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Search className="w-4 h-4 text-[#D4AF6A]" />
                  Track Application Live
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/workspace')}
                  className="inline-flex items-center gap-2 px-5 py-3.5 border border-[#D4AF6A]/40 bg-slate-900/80 text-sm font-medium text-[#D4AF6A] hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Client & Chamber Workspace
                </button>
              </div>
            </div>

            {/* Interactive 4-Slide Showcase */}
            <div
              className="lg:col-span-6"
              onMouseEnter={() => setPaused(true)}
              onMouseLeave={() => setPaused(false)}
            >
              <div className="h-full bg-slate-900 border border-slate-800 p-2.5 flex flex-col">
                <div className="relative flex-1 min-h-[280px] sm:min-h-[360px] overflow-hidden bg-slate-950">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={slideIndex}
                      initial={{ opacity: 0, scale: 1.02 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0"
                    >
                      {failedSlides[slideIndex] ? (
                        <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-slate-900">
                          <Scale className="w-12 h-12 text-[#D4AF6A] mb-3" />
                          <p className="font-serif text-2xl font-semibold text-white">
                            {activeSlide.title}
                          </p>
                          <p className="text-xs text-slate-400 mt-1">{activeSlide.caption}</p>
                        </div>
                      ) : (
                        <img
                          src={activeSlide.src}
                          alt={activeSlide.alt}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedSlides((prev) => ({ ...prev, [slideIndex]: true }))
                          }
                          className="w-full h-full object-cover object-top"
                        />
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent p-5">
                        <div className="text-[11px] font-mono text-[#D4AF6A]">
                          {activeSlide.caption}
                        </div>
                        <div className="font-serif text-xl sm:text-2xl font-semibold text-white mt-0.5">
                          {activeSlide.title}
                        </div>
                      </div>
                    </motion.div>
                  </AnimatePresence>

                  {/* Slide Controls */}
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length)
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 bg-slate-950/75 text-white border border-slate-700 hover:bg-slate-900 transition-colors cursor-pointer"
                    aria-label="Previous slide"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIndex((prev) => (prev + 1) % SLIDES.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 bg-slate-950/75 text-white border border-slate-700 hover:bg-slate-900 transition-colors cursor-pointer"
                    aria-label="Next slide"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Slide Selector Strip */}
                <div className="pt-2.5 px-1 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 flex-1">
                    {SLIDES.map((slide, idx) => (
                      <button
                        key={slide.src}
                        type="button"
                        onClick={() => setSlideIndex(idx)}
                        aria-label={`View slide ${idx + 1}: ${slide.title}`}
                        className={`h-1.5 flex-1 transition-colors cursor-pointer ${
                          idx === slideIndex
                            ? 'bg-[#D4AF6A]'
                            : 'bg-slate-700 hover:bg-slate-600'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                    0{slideIndex + 1} / 0{SLIDES.length}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Credentials & Chamber Strip */}
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-800 bg-slate-900/70 divide-y sm:divide-y-0 sm:divide-x divide-slate-800">
            <div className="p-5 space-y-1">
              <div className="text-xs text-slate-400">Bar Council of U.P.</div>
              <div className="font-mono text-sm font-semibold tabular-nums text-white">
                Reg. 5471/2008 · 05-11-2008
              </div>
            </div>
            <div className="p-5 space-y-1">
              <div className="text-xs text-slate-400">High Court Roll & AOR</div>
              <div className="font-mono text-sm font-semibold tabular-nums text-white">
                10545 · A/D0646/2013
              </div>
            </div>
            <div className="p-5 space-y-1">
              <div className="text-xs text-slate-400">High Court Chamber</div>
              <div className="text-sm font-semibold text-white">
                Chamber No. 4, High Court Allahabad
              </div>
            </div>
            <div className="p-5 space-y-1">
              <div className="text-xs text-slate-400">Chamber Address & Direct Mobile</div>
              <div className="text-xs font-medium text-white">
                {CHAMBER_ADDRESSES.officeChamber.name}
              </div>
              <div className="font-mono text-sm font-semibold tabular-nums text-[#D4AF6A] flex flex-wrap items-center gap-2">
                <a href={OFFICIAL_TEL_HREF} className="hover:underline">
                  {OFFICIAL_PHONE_NUMBER}
                </a>
                <span className="text-slate-500">·</span>
                <a
                  href={getOfficialWhatsAppHref()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-400 hover:underline font-sans text-xs"
                >
                  WhatsApp
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Instant Quote & Travel Savings Comparison */}
      <section className="py-16 bg-[#F7F8FA]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-mono tracking-widest uppercase text-[#B08639]">
                Transparent Page-Based Service
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#0F172A] tracking-tight text-balance">
                Save Time & Outstation Travel on Certified Order Copies
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                Whether you need a bail order, writ stay order, or final judgment, calculate your complete fee upfront based on order page length and delivery preference—avoiding costly round-trips to Prayagraj.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="bg-white border border-slate-200 p-4 space-y-1">
                  <div className="text-xs text-slate-500">Typical Outstation Visit</div>
                  <div className="font-mono text-xl font-semibold tabular-nums text-slate-500 line-through">
                    {formatInr(FEE_SCHEDULE.typicalTravelCostInr)}+
                  </div>
                  <p className="text-xs text-slate-500">Travel fare, lodging & full workday lost</p>
                </div>
                <div className="bg-white border border-[#B08639] p-4 space-y-1">
                  <div className="text-xs text-[#96702D] font-medium">
                    Online Chamber Filing ({quotePages} pages)
                  </div>
                  <div className="font-mono text-xl font-semibold tabular-nums text-[#0F172A]">
                    {formatInr(quote.totalAmount)}
                  </div>
                  <p className="text-xs text-emerald-700 font-medium">
                    You save approx. {formatInr(quote.outstationSavings)}
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 bg-white border border-slate-200 p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-[#0F172A]">
                    Instant Certified Copy Estimator
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Adjust page count and delivery preference to see your exact payable total
                  </p>
                </div>
                <FileText className="w-5 h-5 text-[#B08639]" />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-[#0F172A]">Order Page Count</span>
                  <span className="font-mono font-semibold tabular-nums text-[#0F172A]">
                    {quotePages} {quotePages === 1 ? 'page' : 'pages'}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={180}
                  value={quotePages}
                  onChange={(e) => setQuotePages(Number(e.target.value))}
                  className="w-full accent-[#0F172A] cursor-pointer"
                  aria-label="Estimate page count"
                />
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                  <span>1–10 pages</span>
                  <span>30 pages</span>
                  <span>80 pages</span>
                  <span>180 pages</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setQuoteTier('standard')}
                  className={`p-3 text-left border cursor-pointer transition-colors ${
                    quoteTier === 'standard'
                      ? 'border-[#0F172A] bg-slate-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#0F172A]">Standard (5–7 days)</div>
                  <div className="text-xs text-slate-500 mt-0.5">Regular registry queue</div>
                </button>
                <button
                  type="button"
                  onClick={() => setQuoteTier('urgent')}
                  className={`p-3 text-left border cursor-pointer transition-colors ${
                    quoteTier === 'urgent'
                      ? 'border-[#0F172A] bg-slate-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#0F172A]">Urgent Priority (24–48h)</div>
                  <div className="text-xs text-slate-500 mt-0.5">Expedited bail/stay track</div>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setQuoteDelivery('post')}
                  className={`py-2.5 px-3 text-xs font-medium border cursor-pointer ${
                    quoteDelivery === 'post'
                      ? 'border-[#0F172A] bg-[#0F172A] text-white'
                      : 'border-slate-200 bg-white text-[#0F172A]'
                  }`}
                >
                  India Post Home Delivery
                </button>
                <button
                  type="button"
                  onClick={() => setQuoteDelivery('pickup')}
                  className={`py-2.5 px-3 text-xs font-medium border cursor-pointer ${
                    quoteDelivery === 'pickup'
                      ? 'border-[#0F172A] bg-[#0F172A] text-white'
                      : 'border-slate-200 bg-white text-[#0F172A]'
                  }`}
                >
                  Chamber No. 4 Pickup (₹0)
                </button>
              </div>

              <dl className="pt-3 border-t border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-600">
                    Document & Chamber Processing ({quotePages} pages)
                  </dt>
                  <dd className="font-mono tabular-nums text-[#0F172A]">
                    {formatInr(quote.serviceFee)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">
                    {quoteDelivery === 'post'
                      ? 'India Post Speed Post & Packaging'
                      : 'Chamber No. 4 In-Person Pickup'}
                  </dt>
                  <dd className="font-mono tabular-nums text-[#0F172A]">
                    {quote.postageFee === 0 ? '₹0' : formatInr(quote.postageFee)}
                  </dd>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-semibold">
                  <dt className="font-serif text-lg text-[#0F172A]">Estimated Total</dt>
                  <dd className="font-mono tabular-nums text-[#0F172A]">
                    {formatInr(quote.totalAmount)}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() =>
                  onStartCopyWithPreset({
                    pageCount: quotePages,
                    processingTier: quoteTier,
                    deliveryMode: quoteDelivery,
                  })
                }
                className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#B08639] text-white text-sm font-medium hover:bg-[#96702D] transition-colors cursor-pointer whitespace-nowrap"
              >
                Continue to Application with {quotePages} Pages
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Core Chamber Portals */}
      <section className="py-16 border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-mono tracking-widest uppercase text-[#B08639] mb-2">
              Dedicated Digital Portals
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#0F172A] text-balance">
              Everything Required for High Court Matters in One Chamber
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-[#F7F8FA] border border-slate-200 p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="text-xs font-mono text-[#B08639]">01.</div>
                <h3 className="font-serif text-2xl font-semibold text-[#0F172A]">
                  Certified Copies & Live Tracking
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Apply online with complete FIR, S.T., and bail particulars, pay via UPI or Card, and follow real-time dispatch or Chamber No. 4 pickup status.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/certified-copies')}
                className="inline-flex items-center gap-2 text-sm font-medium text-[#0F172A] hover:text-[#B08639] transition-colors cursor-pointer"
              >
                Open Copy Application
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#F7F8FA] border border-slate-200 p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="text-xs font-mono text-[#B08639]">02.</div>
                <h3 className="font-serif text-2xl font-semibold text-[#0F172A]">
                  High Court, Writ & Tribunal Counsel
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Representation in Writ-A, Writ-B (Land & DDC Consolidation), Writ-C (Rent Control, DRT, Electricity & Police Protection), PIL, Company/NCLT, Tribunals (CAT, AFT, UPPST, RERA), Bail, Criminal & Civil appeals.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/practice')}
                className="inline-flex items-center gap-2 text-sm font-medium text-[#0F172A] hover:text-[#B08639] transition-colors cursor-pointer"
              >
                Explore Practice & Consult
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#F7F8FA] border border-slate-200 p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="text-xs font-mono text-[#B08639]">03.</div>
                <h3 className="font-serif text-2xl font-semibold text-[#0F172A]">
                  Litigation Workspace, Docs & Google Meet
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Role-isolated client briefs and Writ/Bail drafts synced with Google Docs & Drive, upcoming court hearing calendars, Google Meet links, and Annexure evidence review.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('/workspace')}
                  className="inline-flex items-center gap-2 text-sm font-medium text-[#0F172A] hover:text-[#B08639] transition-colors cursor-pointer"
                >
                  Open Workspace
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/evidence-vault')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0F172A] transition-colors cursor-pointer"
                >
                  Upload Evidence →
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SEO FAQ */}
      <section className="py-16 border-t border-slate-200 bg-[#F7F8FA]">
        <div className="max-w-5xl mx-auto px-6">
          <div className="mb-10">
            <p className="text-xs font-mono tracking-widest uppercase text-[#B08639] mb-2">
              Frequently Asked Questions
            </p>
            <h2 className="font-serif text-3xl font-semibold text-[#0F172A]">
              Allahabad High Court Certified Copy & Practice Guide
            </h2>
          </div>

          <div className="space-y-4">
            {FAQ_ITEMS.map((item) => (
              <div key={item.q} className="bg-white border border-slate-200 p-6 space-y-2">
                <h3 className="font-serif text-xl font-semibold text-[#0F172A] flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-[#B08639] shrink-0 mt-0.5" />
                  <span>{item.q}</span>
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed pl-7.5">{item.a}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 p-6">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-[#B08639] shrink-0" />
              <span className="text-sm text-[#0F172A] font-medium">
                Direct assistance available at Chamber No. 4 or {OFFICIAL_PHONE_DISPLAY}.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={OFFICIAL_TEL_HREF}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] transition-colors whitespace-nowrap"
              >
                <PhoneCall className="w-3.5 h-3.5 text-[#D4AF6A]" />
                Call Now
              </a>
              <a
                href={getOfficialWhatsAppHref()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              <button
                type="button"
                onClick={() => onNavigate('/chamber')}
                className="px-4 py-2 border border-slate-300 text-xs font-medium text-[#0F172A] hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                Chamber Locations & Map
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
