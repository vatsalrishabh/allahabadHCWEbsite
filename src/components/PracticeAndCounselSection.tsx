import { useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { CheckCircle2, MessageCircle, PhoneCall, Scale, Send } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  getOfficialWhatsAppHref,
  OFFICIAL_PHONE_DISPLAY,
  OFFICIAL_PHONE_NUMBER,
  OFFICIAL_TEL_HREF,
} from '../lib/contact';

interface PracticeAndCounselSectionProps {
  user: User | null;
  onRequireSignIn: () => Promise<User | null>;
}

const PRACTICE_AREAS = [
  {
    index: '01',
    title: 'Constitutional & Writ Jurisdiction',
    detail:
      'Article 226 & 227 petitions before the Allahabad High Court challenging arbitrary administrative action, detention, licensing, and statutory orders.',
  },
  {
    index: '02',
    title: 'Criminal Appeals, Bail & Quashing',
    detail:
      'Regular & anticipatory bail applications, Section 482 CrPC / BNSS quashing petitions, criminal revisions, and trial-to-High-Court appellate defence.',
  },
  {
    index: '03',
    title: 'Civil Litigation, First & Second Appeals',
    detail:
      'Title suits, injunctions, specific performance, partition, execution proceedings, and civil appeals across High Court and District Courts.',
  },
  {
    index: '04',
    title: 'Service, Education & Departmental Matters',
    detail:
      'Representation for government employees, teachers, police personnel, and institutional staff in transfer, dismissal, pension, and promotion disputes.',
  },
  {
    index: '05',
    title: 'Land Acquisition, Revenue & Consolidation',
    detail:
      'U.P. Revenue Code disputes, consolidation writs, mutation appeals, compensation enhancement, and agricultural land title litigation.',
  },
  {
    index: '06',
    title: 'Matrimonial, Family & Commercial Disputes',
    detail:
      'Matrimonial appeals, maintenance, guardianship, arbitration petitions, cheque dishonour (NI Act), and contractual recovery matters.',
  },
];

export function PracticeAndCounselSection({
  user,
  onRequireSignIn,
}: PracticeAndCounselSectionProps) {
  const [portraitFailed, setPortraitFailed] = useState(false);

  const [clientName, setClientName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [caseCategory, setCaseCategory] = useState(PRACTICE_AREAS[0].title);
  const [courtLevel, setCourtLevel] = useState('High Court of Judicature at Allahabad');
  const [preferredMode, setPreferredMode] = useState<'chamber_visit' | 'phone_call' | 'office_salori'>(
    'chamber_visit',
  );
  const [summary, setSummary] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  async function handleSubmitInquiry(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmittedId(null);

    const effectiveName = (clientName || user?.displayName || '').trim();
    const effectiveEmail = (email || user?.email || '').trim();

    if (effectiveName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[0-9+\-\s]{8,20}$/.test(phone.trim())) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (summary.trim().length < 10) {
      setError('Please provide a brief summary of your case (at least 10 characters).');
      return;
    }

    let activeUser = user;
    if (!activeUser) {
      activeUser = await onRequireSignIn();
      if (!activeUser) {
        setError('Please sign in with Google to record your consultation request.');
        return;
      }
      if (!clientName && activeUser.displayName) setClientName(activeUser.displayName);
      if (!email && activeUser.email) setEmail(activeUser.email);
    }

    setSubmitting(true);
    const inquiryId = `INQ-${new Date().getFullYear()}-${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;

    try {
      const now = serverTimestamp();
      await setDoc(doc(db, 'case_inquiries', inquiryId), {
        inquiryId,
        ownerId: activeUser.uid,
        clientName: effectiveName.slice(0, 120),
        phone: phone.trim().slice(0, 20),
        email: effectiveEmail.slice(0, 160),
        caseCategory: caseCategory.slice(0, 80),
        courtLevel: courtLevel.slice(0, 80),
        summary: summary.trim().slice(0, 1200),
        preferredMode,
        status: 'new',
        createdAt: now,
        updatedAt: now,
      });
      setSubmittedId(inquiryId);
      setSummary('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `case_inquiries/${inquiryId}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section id="practice" className="py-16 border-t border-slate-200 bg-[#F7F8FA]">
      <div className="max-w-7xl mx-auto px-6 space-y-16">
        {/* Practice Areas + Advocate Profile */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Portrait & Statutory Credentials */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white border border-slate-200 p-3 shadow-sm">
              {portraitFailed ? (
                <div className="aspect-[3/4] bg-slate-100 flex flex-col items-center justify-center p-6 text-center">
                  <Scale className="w-10 h-10 text-[#B08639] mb-3" />
                  <p className="font-serif text-xl font-semibold text-[#0F172A]">
                    Mr. Dinesh Chandra Dwivedi
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Advocate · High Court Allahabad
                  </p>
                </div>
              ) : (
                <img
                  src="/src/assets/images/advocate_portrait_1796726368734.jpg"
                  alt="Portrait of Advocate Dinesh Chandra Dwivedi in law library"
                  referrerPolicy="no-referrer"
                  onError={() => setPortraitFailed(true)}
                  className="w-full aspect-[3/4] object-cover"
                />
              )}
              <div className="pt-4 px-2 pb-2 space-y-2">
                <h3 className="font-serif text-2xl font-semibold text-[#0F172A]">
                  Mr. Dinesh Chandra Dwivedi
                </h3>
                <p className="text-xs text-slate-600">
                  S/o Parmanand Dwivedi · Practicing Advocate since 05-11-2008
                </p>
                <dl className="pt-3 border-t border-slate-200 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Bar Council</dt>
                    <dd className="font-mono text-[#0F172A]">Bar Council of U.P.</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Bar Registration</dt>
                    <dd className="font-mono tabular-nums text-[#0F172A]">5471/2008</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Roll / AOR No.</dt>
                    <dd className="font-mono tabular-nums text-[#0F172A]">10545 · A/D0646/2013</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">High Court Chamber</dt>
                    <dd className="font-mono text-[#0F172A]">Chamber No. 4</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Office & Residence</dt>
                    <dd className="text-right text-[#0F172A]">8A/2, Salori, Allahabad</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Direct Phone</dt>
                    <dd className="font-mono tabular-nums text-[#9A732E] font-medium">
                      <a href={OFFICIAL_TEL_HREF} className="hover:underline">
                        {OFFICIAL_PHONE_NUMBER}
                      </a>
                    </dd>
                  </div>
                </dl>
                <div className="pt-3 grid grid-cols-2 gap-2">
                  <a
                    href={OFFICIAL_TEL_HREF}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] transition-colors"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-[#D4AF6A]" />
                    Call Now
                  </a>
                  <a
                    href={getOfficialWhatsAppHref()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* All Kinds of Cases Practice Grid */}
          <div className="lg:col-span-8 space-y-8">
            <div className="max-w-2xl">
              <p className="text-xs font-mono tracking-widest uppercase text-[#9A732E] mb-3">
                Comprehensive Litigation Counsel
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#0F172A] tracking-tight text-balance">
                Representation Across All Civil, Criminal, Writ & Appellate Matters
              </h2>
              <p className="mt-3 text-base text-slate-600 leading-relaxed">
                Enrolled with the Bar Council of Uttar Pradesh on 05-11-2008 and Advocate-on-Record at the High Court of Judicature at Allahabad (A/D0646/2013), Mr. Dinesh Chandra Dwivedi accepts briefs across all branches of litigation and advisory work.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {PRACTICE_AREAS.map((area) => (
                <div
                  key={area.index}
                  className="bg-white border border-slate-200 p-6 space-y-2.5 hover:border-[#B08639] transition-colors"
                >
                  <div className="text-xs font-mono text-[#9A732E]">{area.index}.</div>
                  <h3 className="font-serif text-xl font-semibold text-[#0F172A]">
                    {area.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{area.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Case Consultation / Brief Engagement Form */}
        <div
          id="consult"
          className="bg-white border border-slate-200 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start shadow-sm"
        >
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-mono tracking-widest uppercase text-[#9A732E]">
              Brief Engagement & Consultation
            </p>
            <h3 className="font-serif text-3xl font-semibold text-[#0F172A] text-balance">
              Schedule a Legal Consultation for Any Case
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Submit your case summary to arrange an in-person meeting at Chamber No. 4 (High Court Allahabad), at the Salori Office (8A/2, Salori, Allahabad), or a direct telephone consultation.
            </p>
            <div className="pt-4 border-t border-slate-200 space-y-3 text-sm text-[#0F172A]">
              <div className="flex items-center gap-2 font-mono tabular-nums">
                <PhoneCall className="w-4 h-4 text-[#B08639]" />
                <a href={OFFICIAL_TEL_HREF} className="hover:text-[#9A732E] transition-colors">
                  Office & Mobile: {OFFICIAL_PHONE_DISPLAY}
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={OFFICIAL_TEL_HREF}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] transition-colors"
                >
                  <PhoneCall className="w-3.5 h-3.5 text-[#D4AF6A]" />
                  Call {OFFICIAL_PHONE_NUMBER}
                </a>
                <a
                  href={getOfficialWhatsAppHref(
                    'Namaste Advocate Dinesh Chandra Dwivedi Ji, I want to schedule a legal consultation for my case.',
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp Brief
                </a>
              </div>
              <p className="text-xs text-slate-500">
                High Court Chamber Hours: 10:00 AM – 4:30 PM · Salori Office Evening: 6:00 PM – 9:00 PM
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmitInquiry} className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Case Category
                <select
                  value={caseCategory}
                  onChange={(e) => setCaseCategory(e.target.value)}
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 focus:outline-none focus:border-[#B08639]"
                >
                  {PRACTICE_AREAS.map((area) => (
                    <option key={area.index} value={area.title}>
                      {area.title}
                    </option>
                  ))}
                  <option value="Other Legal / Advisory Matter">
                    Other Legal / Advisory Matter
                  </option>
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Court / Forum
                <select
                  value={courtLevel}
                  onChange={(e) => setCourtLevel(e.target.value)}
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 focus:outline-none focus:border-[#B08639]"
                >
                  <option value="High Court of Judicature at Allahabad">
                    High Court of Judicature at Allahabad
                  </option>
                  <option value="District & Sessions Court, Prayagraj">
                    District & Sessions Court, Prayagraj
                  </option>
                  <option value="Tribunal / Board of Revenue U.P.">
                    Tribunal / Board of Revenue U.P.
                  </option>
                  <option value="Pre-Litigation / Advisory">
                    Pre-Litigation / Advisory
                  </option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Your Full Name
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Full name"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 focus:outline-none focus:border-[#B08639]"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Mobile Number
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9935761632"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-50 border border-slate-300 focus:outline-none focus:border-[#B08639]"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Consultation Mode
                <select
                  value={preferredMode}
                  onChange={(e) =>
                    setPreferredMode(
                      e.target.value as 'chamber_visit' | 'phone_call' | 'office_salori',
                    )
                  }
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 focus:outline-none focus:border-[#B08639]"
                >
                  <option value="chamber_visit">High Court Chamber No. 4</option>
                  <option value="office_salori">Salori Office (8A/2, Salori)</option>
                  <option value="phone_call">Telephone Consultation</option>
                </select>
              </label>
            </div>

            <label className="block text-xs font-medium text-slate-700">
              Email Address
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@example.com"
                className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 focus:outline-none focus:border-[#B08639]"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Brief Summary of Matter & Urgency
              <textarea
                rows={3}
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Describe the nature of the dispute, existing case number (if any), and relief sought..."
                className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 focus:outline-none focus:border-[#B08639]"
              />
            </label>

            {error && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {error}
              </div>
            )}

            {submittedId && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Consultation request <strong className="font-mono">{submittedId}</strong> recorded with Chamber No. 4.
                </span>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#0F172A] text-white text-sm font-medium hover:bg-[#1E293B] border border-[#B08639]/40 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Send className="w-4 h-4 text-[#D4AF6A]" />
                {submitting ? 'Submitting Request...' : 'Request Chamber Consultation'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
