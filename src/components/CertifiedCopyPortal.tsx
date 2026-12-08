import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FileText,
  IndianRupee,
  Minus,
  Package,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  calculateCertifiedCopyFee,
  FEE_SCHEDULE,
  formatInr,
  type DeliveryMode,
  type ProcessingTier,
} from '../lib/pricing';
import { PaymentGatewayModal, type VerifiedPaymentResult } from './PaymentGatewayModal';

interface CertifiedCopyPortalProps {
  user: User | null;
  onRequireSignIn: () => Promise<User | null>;
  onApplicationCreated: (trackingId: string) => void;
}

const CASE_TYPES = [
  'Writ Petition (Civil / Criminal)',
  'Criminal Appeal',
  'Bail Application',
  'Civil Suit / First Appeal',
  'Second Appeal',
  'Service & Employment Matter',
  'Family & Matrimonial',
  'Land & Revenue Matter',
  'Revision / Misc Application',
];

export function CertifiedCopyPortal({
  user,
  onRequireSignIn,
  onApplicationCreated,
}: CertifiedCopyPortalProps) {
  const [applicantName, setApplicantName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [caseType, setCaseType] = useState(CASE_TYPES[0]);
  const [caseNumber, setCaseNumber] = useState('');
  const [orderDate, setOrderDate] = useState('');
  const [partyNames, setPartyNames] = useState('');
  const [pageCount, setPageCount] = useState<number>(12);
  const [processingTier, setProcessingTier] = useState<ProcessingTier>('standard');
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('post');
  const [postalAddress, setPostalAddress] = useState('');
  const [cityState, setCityState] = useState('');
  const [pinCode, setPinCode] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [completedReceipt, setCompletedReceipt] = useState<{
    applicationId: string;
    paymentId: string;
    totalAmount: number;
    pageCount: number;
    deliveryMode: DeliveryMode;
  } | null>(null);

  const breakdown = useMemo(
    () => calculateCertifiedCopyFee(pageCount, processingTier, deliveryMode),
    [pageCount, processingTier, deliveryMode],
  );

  function updatePageCount(nextVal: number) {
    const clamped = Math.max(1, Math.min(500, Math.floor(nextVal || 1)));
    setPageCount(clamped);
  }

  async function handleProceedToPayment(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const effectiveName = (applicantName || user?.displayName || '').trim();
    const effectiveEmail = (email || user?.email || '').trim();

    if (effectiveName.length < 2) {
      setFormError('Please enter the applicant full name.');
      return;
    }
    if (!/^[0-9+\-\s]{8,20}$/.test(phone.trim())) {
      setFormError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (effectiveEmail.length < 5 || !effectiveEmail.includes('@')) {
      setFormError('Please enter a valid email address for receipt delivery.');
      return;
    }
    if (caseNumber.trim().length < 2) {
      setFormError('Please enter the Allahabad High Court Case Number and Year.');
      return;
    }
    if (orderDate.trim().length < 4) {
      setFormError('Please select or enter the High Court Order Date.');
      return;
    }
    if (partyNames.trim().length < 2) {
      setFormError('Please enter the cause title / party names.');
      return;
    }
    if (deliveryMode === 'post') {
      if (postalAddress.trim().length < 5 || cityState.trim().length < 2 || pinCode.trim().length < 6) {
        setFormError('Full postal address, city/state, and 6-digit PIN code are required for Speed Post delivery.');
        return;
      }
    }

    let activeUser = user;
    if (!activeUser) {
      activeUser = await onRequireSignIn();
      if (!activeUser) {
        setFormError('Google Sign-In is required to verify applicant identity before online payment.');
        return;
      }
      if (!applicantName && activeUser.displayName) setApplicantName(activeUser.displayName);
      if (!email && activeUser.email) setEmail(activeUser.email);
    }

    setPaymentOpen(true);
  }

  async function handlePaymentVerified(payment: VerifiedPaymentResult) {
    const activeUser = user || (await onRequireSignIn());
    if (!activeUser) {
      throw new Error('Authentication session lost.');
    }

    const year = new Date().getFullYear();
    const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
    const applicationId = `AHC-CC-${year}-${suffix}`;

    const effectiveName = (applicantName || activeUser.displayName || 'Applicant').trim().slice(0, 120);
    const effectiveEmail = (email || activeUser.email || '').trim().slice(0, 160);

    const batch = writeBatch(db);
    const appRef = doc(db, 'copy_applications', applicationId);
    const trackRef = doc(db, 'tracking_status', applicationId);

    const now = serverTimestamp();

    batch.set(appRef, {
      applicationId,
      ownerId: activeUser.uid,
      applicantName: effectiveName,
      phone: phone.trim().slice(0, 20),
      email: effectiveEmail,
      caseType: caseType.slice(0, 60),
      caseNumber: caseNumber.trim().slice(0, 80),
      orderDate: orderDate.trim().slice(0, 32),
      partyNames: partyNames.trim().slice(0, 240),
      pageCount: breakdown.pageCount,
      processingTier: breakdown.processingTier,
      deliveryMode: breakdown.deliveryMode,
      postalAddress: deliveryMode === 'post' ? postalAddress.trim().slice(0, 400) : '',
      cityState: deliveryMode === 'post' ? cityState.trim().slice(0, 120) : '',
      pinCode: deliveryMode === 'post' ? pinCode.trim().slice(0, 12) : '',
      baseFee: breakdown.baseFee,
      perPageFee: breakdown.perPageFee,
      pageTotalFee: breakdown.pageTotalFee,
      deliveryFee: breakdown.deliveryFee,
      totalAmount: payment.amountInr,
      paymentOrderId: payment.orderId,
      paymentId: payment.paymentId,
      paymentMethod: payment.paymentMethod,
      paymentSignature: payment.paymentSignature,
      paymentStatus: 'verified',
      status: 'received',
      postalTrackingCode: '',
      chamberNote: '',
      createdAt: now,
      updatedAt: now,
    });

    batch.set(trackRef, {
      trackingId: applicationId,
      ownerId: activeUser.uid,
      caseType: caseType.slice(0, 60),
      caseNumber: caseNumber.trim().slice(0, 80),
      orderDate: orderDate.trim().slice(0, 32),
      pageCount: breakdown.pageCount,
      processingTier: breakdown.processingTier,
      deliveryMode: breakdown.deliveryMode,
      totalAmount: payment.amountInr,
      paymentStatus: 'verified',
      status: 'received',
      postalTrackingCode: '',
      chamberNote: '',
      createdAt: now,
      updatedAt: now,
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `copy_applications/${applicationId}`);
    }

    setPaymentOpen(false);
    setCompletedReceipt({
      applicationId,
      paymentId: payment.paymentId,
      totalAmount: payment.amountInr,
      pageCount: breakdown.pageCount,
      deliveryMode: breakdown.deliveryMode,
    });
    onApplicationCreated(applicationId);
  }

  return (
    <section id="certified-copies" className="py-20 border-t border-[#E5DFD5]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="max-w-3xl mb-12">
          <p className="text-xs font-mono tracking-widest uppercase text-[#7C1D26] mb-3">
            High Court Registry Filing · Chamber No. 4
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#181614] tracking-tight text-balance">
            Apply for Certified Copies of High Court Orders
          </h2>
          <p className="mt-3 text-base text-[#57524C] leading-relaxed">
            Request official stamped copies of orders or judgments passed by the High Court of Judicature at Allahabad. Fees adjust dynamically by page count and delivery preference—either dispatched via India Post Speed Post or held for collection at Chamber No. 4.
          </p>
        </div>

        {completedReceipt && (
          <div className="mb-10 bg-white border border-[#14532D]/30 p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[#14532D] text-sm font-medium">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Application Filed & Online Payment Verified</span>
                </div>
                <h3 className="font-serif text-2xl font-semibold text-[#181614]">
                  Tracking Reference:{' '}
                  <span className="font-mono text-[#7C1D26] tabular-nums">
                    {completedReceipt.applicationId}
                  </span>
                </h3>
                <p className="text-sm text-[#57524C]">
                  Payment ID <span className="font-mono">{completedReceipt.paymentId}</span> ·{' '}
                  <span className="font-mono tabular-nums">
                    {completedReceipt.pageCount} pages
                  </span>{' '}
                  · {formatInr(completedReceipt.totalAmount)} ·{' '}
                  {completedReceipt.deliveryMode === 'post'
                    ? 'India Post Speed Post Dispatch'
                    : 'Chamber No. 4 Pickup'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href="#track-status"
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#7C1D26] text-white text-sm font-medium hover:bg-[#63161D] transition-colors whitespace-nowrap"
                >
                  Track Live Status
                  <ArrowRight className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setCompletedReceipt(null)}
                  className="px-4 py-2.5 border border-[#D8D0C3] text-sm text-[#181614] hover:bg-[#F1ECE3] transition-colors cursor-pointer whitespace-nowrap"
                >
                  New Application
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Application Form */}
          <form
            onSubmit={handleProceedToPayment}
            className="lg:col-span-7 bg-white border border-[#E5DFD5] p-6 sm:p-8 space-y-6"
          >
            <div>
              <h3 className="font-serif text-2xl font-semibold text-[#181614]">
                Order & Applicant Particulars
              </h3>
              <p className="text-xs text-[#6B655E] mt-1">
                All certified copy applications are filed directly with the Allahabad High Court Copying Section.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-medium text-[#3F3A35]">
                Case Jurisdiction / Category
                <select
                  value={caseType}
                  onChange={(e) => setCaseType(e.target.value)}
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                >
                  {CASE_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-[#3F3A35]">
                Case Number & Year
                <input
                  type="text"
                  required
                  value={caseNumber}
                  onChange={(e) => setCaseNumber(e.target.value)}
                  placeholder="e.g. WRIT-A No. 14208 of 2025"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-medium text-[#3F3A35]">
                Date of High Court Order
                <input
                  type="date"
                  required
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                />
              </label>

              <label className="block text-xs font-medium text-[#3F3A35]">
                Cause Title / Party Names
                <input
                  type="text"
                  required
                  value={partyNames}
                  onChange={(e) => setPartyNames(e.target.value)}
                  placeholder="Petitioner vs. State of U.P. & Ors."
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                />
              </label>
            </div>

            {/* Dynamic Page Count Selector */}
            <div className="pt-4 border-t border-[#E5DFD5] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="block text-sm font-medium text-[#181614]">
                    Estimated Order Page Count
                  </span>
                  <span className="text-xs text-[#6B655E]">
                    Adjusting page count updates copying & stamp charges in real time ({formatInr(breakdown.perPageFee)}/page)
                  </span>
                </div>
                <div className="flex items-center border border-[#D8D0C3] bg-[#FAF8F4]">
                  <button
                    type="button"
                    onClick={() => updatePageCount(pageCount - 1)}
                    className="p-2.5 text-[#3F3A35] hover:bg-[#EAE3D7] transition-colors cursor-pointer"
                    aria-label="Decrease page count"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={pageCount}
                    onChange={(e) => updatePageCount(Number(e.target.value))}
                    className="w-16 text-center font-mono text-sm font-semibold tabular-nums bg-transparent focus:outline-none"
                    aria-label="Number of pages"
                  />
                  <button
                    type="button"
                    onClick={() => updatePageCount(pageCount + 1)}
                    className="p-2.5 text-[#3F3A35] hover:bg-[#EAE3D7] transition-colors cursor-pointer"
                    aria-label="Increase page count"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={1}
                max={150}
                value={Math.min(150, pageCount)}
                onChange={(e) => updatePageCount(Number(e.target.value))}
                className="w-full accent-[#7C1D26] cursor-pointer"
                aria-label="Page count slider"
              />
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#6B655E]">
                <span>1 page</span>
                <span>25 pages</span>
                <span>50 pages</span>
                <span>100 pages</span>
                <span>150+ pages</span>
              </div>
            </div>

            {/* Processing Speed */}
            <div className="pt-4 border-t border-[#E5DFD5] space-y-2.5">
              <span className="block text-xs font-medium text-[#3F3A35]">
                Filing Urgency
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setProcessingTier('standard')}
                  className={`p-3.5 text-left border transition-colors cursor-pointer ${
                    processingTier === 'standard'
                      ? 'border-[#7C1D26] bg-[#7C1D26]/5'
                      : 'border-[#D8D0C3] bg-[#FAF8F4] hover:bg-[#F1ECE3]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-[#181614]">Standard Filing</span>
                    <span className="font-mono text-xs tabular-nums text-[#7C1D26]">
                      ₹{FEE_SCHEDULE.standard.perPageFee}/page
                    </span>
                  </div>
                  <p className="text-xs text-[#6B655E] mt-1">
                    ₹{FEE_SCHEDULE.standard.baseFee} base · 5–7 working days
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setProcessingTier('urgent')}
                  className={`p-3.5 text-left border transition-colors cursor-pointer ${
                    processingTier === 'urgent'
                      ? 'border-[#7C1D26] bg-[#7C1D26]/5'
                      : 'border-[#D8D0C3] bg-[#FAF8F4] hover:bg-[#F1ECE3]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-[#181614]">Urgent Priority</span>
                    <span className="font-mono text-xs tabular-nums text-[#7C1D26]">
                      ₹{FEE_SCHEDULE.urgent.perPageFee}/page
                    </span>
                  </div>
                  <p className="text-xs text-[#6B655E] mt-1">
                    ₹{FEE_SCHEDULE.urgent.baseFee} base · 24–48 hrs expedited
                  </p>
                </button>
              </div>
            </div>

            {/* Delivery Mode */}
            <div className="pt-4 border-t border-[#E5DFD5] space-y-3">
              <span className="block text-xs font-medium text-[#3F3A35]">
                Collection / Dispatch Preference
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setDeliveryMode('post')}
                  className={`p-3.5 text-left border transition-colors cursor-pointer ${
                    deliveryMode === 'post'
                      ? 'border-[#7C1D26] bg-[#7C1D26]/5'
                      : 'border-[#D8D0C3] bg-[#FAF8F4] hover:bg-[#F1ECE3]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#181614]">
                      <Package className="w-4 h-4 text-[#7C1D26]" />
                      Registered Post
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#7C1D26]">
                      +{formatInr(FEE_SCHEDULE.delivery.post.fee)}
                    </span>
                  </div>
                  <p className="text-xs text-[#6B655E] mt-1">
                    Speed Post dispatch to your address with tracking number
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDeliveryMode('pickup')}
                  className={`p-3.5 text-left border transition-colors cursor-pointer ${
                    deliveryMode === 'pickup'
                      ? 'border-[#7C1D26] bg-[#7C1D26]/5'
                      : 'border-[#D8D0C3] bg-[#FAF8F4] hover:bg-[#F1ECE3]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#181614]">
                      <Building2 className="w-4 h-4 text-[#7C1D26]" />
                      Chamber No. 4 Pickup
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#14532D]">
                      ₹0
                    </span>
                  </div>
                  <p className="text-xs text-[#6B655E] mt-1">
                    Collect in person at Chamber No. 4, High Court Allahabad
                  </p>
                </button>
              </div>

              {deliveryMode === 'post' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <label className="sm:col-span-2 block text-xs font-medium text-[#3F3A35]">
                    Complete Postal Address (House No., Street, Locality)
                    <input
                      type="text"
                      required
                      value={postalAddress}
                      onChange={(e) => setPostalAddress(e.target.value)}
                      placeholder="House / Flat No., Street, Landmark"
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#3F3A35]">
                    City & State
                    <input
                      type="text"
                      required
                      value={cityState}
                      onChange={(e) => setCityState(e.target.value)}
                      placeholder="Prayagraj, Uttar Pradesh"
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#3F3A35]">
                    PIN Code
                    <input
                      type="text"
                      required
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value)}
                      placeholder="211001"
                      maxLength={10}
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                    />
                  </label>
                </div>
              ) : (
                <div className="p-4 bg-[#FAF8F4] border border-[#E5DFD5] text-xs text-[#57524C] leading-relaxed">
                  Collect from <strong className="text-[#181614]">Chamber No. 4, High Court of Judicature at Allahabad</strong> between 10:30 AM and 4:30 PM on court working days. Carry your digital Tracking ID and photo ID.
                </div>
              )}
            </div>

            {/* Applicant Contact */}
            <div className="pt-4 border-t border-[#E5DFD5] grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block text-xs font-medium text-[#3F3A35]">
                Applicant Full Name
                <input
                  type="text"
                  required
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder="Full legal name"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                />
              </label>
              <label className="block text-xs font-medium text-[#3F3A35]">
                Mobile Number
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9935761632"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                />
              </label>
              <label className="block text-xs font-medium text-[#3F3A35]">
                Email Address
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="client@example.com"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                />
              </label>
            </div>

            {formError && (
              <div className="p-3.5 bg-[#7C1D26]/10 border border-[#7C1D26]/30 text-xs text-[#7C1D26]">
                {formError}
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs text-[#6B655E]">
                {user
                  ? `Signed in as ${user.email}`
                  : 'Google Sign-In required at next step for verified receipt'}
              </span>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#7C1D26] text-white text-sm font-medium hover:bg-[#63161D] transition-colors cursor-pointer whitespace-nowrap"
              >
                <IndianRupee className="w-4 h-4" />
                {user
                  ? `Proceed to Pay ${formatInr(breakdown.totalAmount)}`
                  : `Sign In & Pay ${formatInr(breakdown.totalAmount)}`}
              </button>
            </div>
          </form>

          {/* Live Fee Ledger */}
          <aside className="lg:col-span-5 bg-white border border-[#E5DFD5] p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#E5DFD5] pb-4">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-[#6B655E]">
                  Itemized Judicial Fee Estimate
                </p>
                <h3 className="font-serif text-2xl font-semibold text-[#181614] mt-1">
                  Certified Copy Ledger
                </h3>
              </div>
              <FileText className="w-5 h-5 text-[#7C1D26] shrink-0" />
            </div>

            <dl className="space-y-3.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-[#57524C]">
                  {FEE_SCHEDULE[breakdown.processingTier].label}
                </dt>
                <dd className="font-mono tabular-nums font-medium text-[#181614]">
                  {formatInr(breakdown.baseFee)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#57524C]">
                  Copying Charges ({breakdown.pageCount}{' '}
                  {breakdown.pageCount === 1 ? 'page' : 'pages'} ×{' '}
                  {formatInr(breakdown.perPageFee)})
                </dt>
                <dd className="font-mono tabular-nums font-medium text-[#181614]">
                  {formatInr(breakdown.pageTotalFee)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#57524C]">
                  {breakdown.deliveryMode === 'post'
                    ? 'India Post Speed Post & Docket'
                    : 'Chamber No. 4 In-Person Pickup'}
                </dt>
                <dd className="font-mono tabular-nums font-medium text-[#181614]">
                  {breakdown.deliveryFee === 0 ? '₹0' : formatInr(breakdown.deliveryFee)}
                </dd>
              </div>
              <div className="pt-4 border-t border-[#E5DFD5] flex items-baseline justify-between">
                <dt className="font-serif text-xl font-semibold text-[#181614]">
                  Total Payable
                </dt>
                <dd className="font-mono text-2xl font-semibold tabular-nums text-[#7C1D26]">
                  {formatInr(breakdown.totalAmount)}
                </dd>
              </div>
            </dl>

            <div className="bg-[#FAF8F4] border border-[#E5DFD5] p-4 space-y-2 text-xs text-[#57524C]">
              <div className="font-medium text-[#181614]">
                Estimated Turnaround: {breakdown.estimatedTurnaround}
              </div>
              <p className="leading-relaxed">
                Final fee is computed server-side from your selected page count and urgency tier. If the High Court Copying Section issues a substantially longer order than estimated, Chamber No. 4 notifies you on your live tracker.
              </p>
            </div>

            <div className="flex items-start gap-2.5 text-xs text-[#6B655E] pt-2">
              <ShieldCheck className="w-4 h-4 text-[#7C1D26] shrink-0 mt-0.5" />
              <span>
                Every paid application generates a real-time tracking reference (`AHC-CC-...`) and cryptographic payment receipt immediately.
              </span>
            </div>
          </aside>
        </div>
      </div>

      <PaymentGatewayModal
        isOpen={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        breakdown={breakdown}
        caseNumber={caseNumber || 'New Filing'}
        applicantName={applicantName || user?.displayName || 'Applicant'}
        onPaymentSuccess={handlePaymentVerified}
      />
    </section>
  );
}
