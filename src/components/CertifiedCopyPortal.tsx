import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FileScan,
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
import type { AppRoute } from '../lib/router';
import type { ApplicantRole, ReferenceType } from '../types/legal';
import { PaymentGatewayModal, type VerifiedPaymentResult } from './PaymentGatewayModal';

interface CertifiedCopyPortalProps {
  user: User | null;
  onRequireSignIn: () => Promise<User | null>;
  onApplicationCreated: (trackingId: string) => void;
  onNavigate?: (route: AppRoute) => void;
  initialPreset?: {
    pageCount: number;
    processingTier: ProcessingTier;
    deliveryMode: DeliveryMode;
  } | null;
}

const MATTER_TYPES = [
  'Bail Application',
  'Writ-A (Service & Employment)',
  'Writ-B (Land / Consolidation / DDC)',
  'Writ-C (Rent Control / Civil Writ / DRT)',
  'Public Interest Litigation (PIL)',
  'Company Petition / NCLT Matter',
  'Tribunal Order (CAT / DRT / AFT / RERA)',
  'Criminal Appeal',
  'Application U/S 482 CrPC / BNSS',
  'Civil Suit / First Appeal',
  'Second Appeal',
  'Family & Matrimonial',
  'Revision / Misc Application',
];

export function CertifiedCopyPortal({
  user,
  onRequireSignIn,
  onApplicationCreated,
  onNavigate,
  initialPreset,
}: CertifiedCopyPortalProps) {
  const [caseType, setCaseType] = useState(MATTER_TYPES[0]);
  const [caseNumber, setCaseNumber] = useState('');
  const [orderDate, setOrderDate] = useState('');
  const [pageCount, setPageCount] = useState<number>(initialPreset?.pageCount ?? 8);

  const [referenceType, setReferenceType] = useState<ReferenceType>('FIR');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [policeStation, setPoliceStation] = useState('');
  const [district, setDistrict] = useState('');

  const [partyNames, setPartyNames] = useState('');
  const [applicantRole, setApplicantRole] = useState<ApplicantRole>('Petitioner');

  const [applicantName, setApplicantName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(user?.email || '');

  const [processingTier, setProcessingTier] = useState<ProcessingTier>(
    initialPreset?.processingTier ?? 'standard',
  );
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>(
    initialPreset?.deliveryMode ?? 'post',
  );
  const [includePriorityScan, setIncludePriorityScan] = useState<boolean>(false);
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

  useEffect(() => {
    if (initialPreset) {
      setPageCount(initialPreset.pageCount);
      setProcessingTier(initialPreset.processingTier);
      setDeliveryMode(initialPreset.deliveryMode);
    }
  }, [initialPreset]);

  const breakdown = useMemo(
    () =>
      calculateCertifiedCopyFee(
        pageCount,
        processingTier,
        deliveryMode,
        includePriorityScan,
      ),
    [pageCount, processingTier, deliveryMode, includePriorityScan],
  );

  function updatePageCount(nextVal: number) {
    const clamped = Math.max(1, Math.min(500, Math.floor(nextVal || 1)));
    setPageCount(clamped);
  }

  const step1Done =
    caseNumber.trim().length >= 2 &&
    orderDate.trim().length >= 4 &&
    partyNames.trim().length >= 2 &&
    (referenceType === 'None' ||
      (referenceNumber.trim().length >= 1 &&
        policeStation.trim().length >= 2 &&
        district.trim().length >= 2));
  const step2Done = pageCount >= 1;
  const step3Done =
    deliveryMode === 'pickup' ||
    (postalAddress.trim().length >= 5 && cityState.trim().length >= 2 && pinCode.trim().length >= 6);

  async function handleProceedToPayment(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const effectiveName = (applicantName || user?.displayName || '').trim();
    const effectiveEmail = (email || user?.email || '').trim();

    if (caseNumber.trim().length < 2) {
      setFormError('Please enter the Bail / Case Application Number.');
      return;
    }
    if (orderDate.trim().length < 4) {
      setFormError('Please select or enter the High Court Order Date.');
      return;
    }
    if (referenceType !== 'None') {
      if (referenceNumber.trim().length < 1) {
        setFormError(`Please enter the ${referenceType} Number.`);
        return;
      }
      if (policeStation.trim().length < 2) {
        setFormError('Please enter the Police Station (P.S.) name.');
        return;
      }
      if (district.trim().length < 2) {
        setFormError('Please enter the District name.');
        return;
      }
    }
    if (partyNames.trim().length < 2) {
      setFormError('Please enter the Party Name / Cause Title.');
      return;
    }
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
    if (deliveryMode === 'post') {
      if (postalAddress.trim().length < 5 || cityState.trim().length < 2 || pinCode.trim().length < 6) {
        setFormError('Full postal address, city/state, and 6-digit PIN code are required for India Post home delivery.');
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
      applicantRole,
      phone: phone.trim().slice(0, 20),
      email: effectiveEmail,
      caseType: caseType.slice(0, 60),
      caseNumber: caseNumber.trim().slice(0, 80),
      orderDate: orderDate.trim().slice(0, 32),
      partyNames: partyNames.trim().slice(0, 240),
      referenceType,
      referenceNumber: referenceType === 'None' ? '' : referenceNumber.trim().slice(0, 80),
      policeStation: referenceType === 'None' ? '' : policeStation.trim().slice(0, 100),
      district: referenceType === 'None' ? '' : district.trim().slice(0, 80),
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
      chamberNote: includePriorityScan ? 'Priority pre-dispatch scanned PDF requested.' : '',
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
      chamberNote: includePriorityScan ? 'Priority pre-dispatch scanned PDF requested.' : '',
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
    <section id="certified-copies" className="py-14 bg-[#F7F8FA]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="max-w-3xl mb-8">
          <p className="text-xs font-mono tracking-widest uppercase text-[#B08639] mb-3">
            High Court of Judicature at Allahabad · Chamber No. 4
          </p>
          <h1 className="font-serif text-3xl sm:text-5xl font-semibold text-[#0F172A] tracking-tight text-balance">
            Apply for Certified Copies of High Court Orders
          </h1>
          <p className="mt-3 text-base text-slate-600 leading-relaxed">
            Complete the case particulars below to request stamped copies of Allahabad High Court orders, delivered directly to your address via India Post or held for collection at Chamber No. 4.
          </p>
        </div>

        {/* Progress Strip */}
        <div className="mb-10 grid grid-cols-2 sm:grid-cols-4 border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className={`p-3.5 text-xs ${step1Done ? 'bg-slate-50' : ''}`}>
            <span className="font-mono text-[#B08639]">01.</span>{' '}
            <span className="font-medium text-[#0F172A]">Matter, FIR/ST & Party</span>
          </div>
          <div className={`p-3.5 text-xs ${step2Done ? 'bg-slate-50' : ''}`}>
            <span className="font-mono text-[#B08639]">02.</span>{' '}
            <span className="font-medium text-[#0F172A]">Pages & Urgency</span>
          </div>
          <div className={`p-3.5 text-xs ${step3Done ? 'bg-slate-50' : ''}`}>
            <span className="font-mono text-[#B08639]">03.</span>{' '}
            <span className="font-medium text-[#0F172A]">India Post or Pickup</span>
          </div>
          <div className={`p-3.5 text-xs ${completedReceipt ? 'bg-emerald-50' : ''}`}>
            <span className="font-mono text-[#B08639]">04.</span>{' '}
            <span className="font-medium text-[#0F172A]">Payment & Tracking ID</span>
          </div>
        </div>

        {completedReceipt && (
          <div className="mb-10 bg-white border border-emerald-700/30 p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-emerald-700 text-sm font-medium">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Application Filed & Online Payment Verified</span>
                </div>
                <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
                  Tracking Reference:{' '}
                  <span className="font-mono text-[#B08639] tabular-nums">
                    {completedReceipt.applicationId}
                  </span>
                </h2>
                <p className="text-sm text-slate-600">
                  Payment ID <span className="font-mono">{completedReceipt.paymentId}</span> ·{' '}
                  <span className="font-mono tabular-nums">
                    {completedReceipt.pageCount} pages
                  </span>{' '}
                  · {formatInr(completedReceipt.totalAmount)} ·{' '}
                  {completedReceipt.deliveryMode === 'post'
                    ? 'India Post Home Delivery'
                    : 'Chamber No. 4 Pickup'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate('/track-status')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F172A] text-white text-sm font-medium hover:bg-[#1E293B] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Track Live Status
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCompletedReceipt(null)}
                  className="px-4 py-2.5 border border-slate-300 text-sm text-[#0F172A] hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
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
            className="lg:col-span-7 bg-white border border-slate-200 p-6 sm:p-8 space-y-6"
          >
            <div>
              <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
                Case & Certified Copy Particulars
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Enter accurate High Court order details to avoid registry delays.
              </p>
            </div>

            {/* Matter & Bail / Application Number */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Matter / Case Type
                <select
                  value={caseType}
                  onChange={(e) => setCaseType(e.target.value)}
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                >
                  {MATTER_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Bail / Case Application Number
                <input
                  type="text"
                  required
                  value={caseNumber}
                  onChange={(e) => setCaseNumber(e.target.value)}
                  placeholder="e.g. Crl. Misc. Bail Appl. 14208 of 2025"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                />
              </label>
            </div>

            {/* Order Date & Party Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Order Date
                <input
                  type="date"
                  required
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Party Name (Cause Title)
                <input
                  type="text"
                  required
                  value={partyNames}
                  onChange={(e) => setPartyNames(e.target.value)}
                  placeholder="e.g. Rajesh Kumar vs. State of U.P."
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                />
              </label>
            </div>

            {/* Who Is Applying: Petitioner or Respondent */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">
                Applying As
              </span>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setApplicantRole('Petitioner')}
                  className={`py-2.5 px-4 text-sm font-medium border transition-colors cursor-pointer ${
                    applicantRole === 'Petitioner'
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-[#F7F8FA] text-[#0F172A] border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Petitioner / Applicant
                </button>
                <button
                  type="button"
                  onClick={() => setApplicantRole('Respondent')}
                  className={`py-2.5 px-4 text-sm font-medium border transition-colors cursor-pointer ${
                    applicantRole === 'Respondent'
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-[#F7F8FA] text-[#0F172A] border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Respondent / Opposite Party
                </button>
              </div>
            </div>

            {/* FIR or S.T. Number Selector */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700">
                  FIR or Sessions Trial (S.T.) Details
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setReferenceType('FIR')}
                    className={`py-2 px-3 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      referenceType === 'FIR'
                        ? 'bg-[#0F172A] text-white border-[#0F172A]'
                        : 'bg-[#F7F8FA] text-[#0F172A] border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    FIR Number
                  </button>
                  <button
                    type="button"
                    onClick={() => setReferenceType('ST')}
                    className={`py-2 px-3 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      referenceType === 'ST'
                        ? 'bg-[#0F172A] text-white border-[#0F172A]'
                        : 'bg-[#F7F8FA] text-[#0F172A] border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    S.T. Number
                  </button>
                  <button
                    type="button"
                    onClick={() => setReferenceType('None')}
                    className={`py-2 px-3 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      referenceType === 'None'
                        ? 'bg-[#0F172A] text-white border-[#0F172A]'
                        : 'bg-[#F7F8FA] text-[#0F172A] border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    Not Applicable
                  </button>
                </div>
              </div>

              {referenceType !== 'None' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-[#F7F8FA] border border-slate-200">
                  <label className="block text-xs font-medium text-slate-700">
                    {referenceType === 'FIR' ? 'FIR / Crime Number' : 'S.T. Number & Year'}
                    <input
                      type="text"
                      required
                      value={referenceNumber}
                      onChange={(e) => setReferenceNumber(e.target.value)}
                      placeholder={referenceType === 'FIR' ? 'e.g. 0241/2024' : 'e.g. S.T. 118/2024'}
                      className="mt-1.5 w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    Police Station (P.S.)
                    <input
                      type="text"
                      required
                      value={policeStation}
                      onChange={(e) => setPoliceStation(e.target.value)}
                      placeholder="e.g. Colonelganj"
                      className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    District
                    <input
                      type="text"
                      required
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="e.g. Prayagraj"
                      className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Number of Pages */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="block text-sm font-medium text-[#0F172A]">
                    Number of Pages in Order
                  </span>
                  <span className="text-xs text-slate-500">
                    Processing & postal parcel charges adjust smoothly as page count increases
                  </span>
                </div>
                <div className="flex items-center border border-slate-300 bg-[#F7F8FA]">
                  <button
                    type="button"
                    onClick={() => updatePageCount(pageCount - 1)}
                    className="p-2.5 text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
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
                    className="p-2.5 text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
                    aria-label="Increase page count"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={1}
                max={200}
                value={Math.min(200, pageCount)}
                onChange={(e) => updatePageCount(Number(e.target.value))}
                className="w-full accent-[#0F172A] cursor-pointer"
                aria-label="Page count slider"
              />
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                <span>1–10 pages</span>
                <span>40 pages</span>
                <span>100 pages</span>
                <span>200+ pages</span>
              </div>
            </div>

            {/* Processing Speed */}
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <span className="block text-xs font-medium text-slate-700">
                Processing Track
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setProcessingTier('standard')}
                  className={`p-4 text-left border transition-colors cursor-pointer ${
                    processingTier === 'standard'
                      ? 'border-[#0F172A] bg-slate-50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">
                      Standard · Most Chosen
                    </span>
                    <span className="text-xs font-mono text-[#B08639] font-semibold">
                      5–7 days
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Regular High Court copying track with live status updates
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setProcessingTier('urgent')}
                  className={`p-4 text-left border transition-colors cursor-pointer ${
                    processingTier === 'urgent'
                      ? 'border-[#0F172A] bg-slate-50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">
                      Urgent Priority
                    </span>
                    <span className="text-xs font-mono text-[#B08639] font-semibold">
                      24–48 hrs
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Expedited priority track for bail, stay & urgent orders
                  </p>
                </button>
              </div>
            </div>

            {/* Optional Priority Scan Add-on */}
            <label className="flex items-start gap-3 p-4 bg-[#F7F8FA] border border-slate-200 cursor-pointer hover:border-slate-400 transition-colors">
              <input
                type="checkbox"
                checked={includePriorityScan}
                onChange={(e) => setIncludePriorityScan(e.target.checked)}
                className="mt-0.5 accent-[#0F172A] w-4 h-4 shrink-0"
              />
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F172A]">
                    <FileScan className="w-4 h-4 text-[#B08639]" />
                    Instant Scanned Preview Before Physical Dispatch
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#0F172A]">
                    +{formatInr(FEE_SCHEDULE.priorityScanFee)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Receive a scanned preview the same day the copy is ready, ahead of Speed Post arrival.
                </p>
              </div>
            </label>

            {/* Pickup vs Home Delivery (India Post) */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <span className="block text-xs font-medium text-slate-700">
                Delivery Option
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setDeliveryMode('post')}
                  className={`p-3.5 text-left border transition-colors cursor-pointer ${
                    deliveryMode === 'post'
                      ? 'border-[#0F172A] bg-slate-50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F172A]">
                      <Package className="w-4 h-4 text-[#B08639]" />
                      Home Delivery (India Post)
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#0F172A]">
                      {formatInr(
                        calculateCertifiedCopyFee(pageCount, processingTier, 'post').postageFee,
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Speed Post parcel charge scales with page volume
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDeliveryMode('pickup')}
                  className={`p-3.5 text-left border transition-colors cursor-pointer ${
                    deliveryMode === 'pickup'
                      ? 'border-[#0F172A] bg-slate-50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F172A]">
                      <Building2 className="w-4 h-4 text-[#B08639]" />
                      Pickup at Chamber No. 4
                    </span>
                    <span className="font-mono text-xs tabular-nums text-emerald-700 font-semibold">
                      ₹0
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Collect in person from High Court Chamber No. 4
                  </p>
                </button>
              </div>

              {deliveryMode === 'post' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <label className="sm:col-span-2 block text-xs font-medium text-slate-700">
                    Complete Home / Postal Address
                    <input
                      type="text"
                      required
                      value={postalAddress}
                      onChange={(e) => setPostalAddress(e.target.value)}
                      placeholder="House / Flat No., Mohalla / Street, Landmark"
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    City & State
                    <input
                      type="text"
                      required
                      value={cityState}
                      onChange={(e) => setCityState(e.target.value)}
                      placeholder="Prayagraj, Uttar Pradesh"
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    PIN Code
                    <input
                      type="text"
                      required
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value)}
                      placeholder="211001"
                      maxLength={10}
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                    />
                  </label>
                </div>
              ) : (
                <div className="p-4 bg-[#F7F8FA] border border-slate-200 text-xs text-slate-600 leading-relaxed">
                  Collect from <strong className="text-[#0F172A]">Chamber No. 4, High Court of Judicature at Allahabad</strong> between 10:30 AM and 4:30 PM on court working days. Carry your digital Tracking ID and photo ID.
                </div>
              )}
            </div>

            {/* Applicant Contact */}
            <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Applicant Full Name
                <input
                  type="text"
                  required
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder="Full legal name"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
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
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Email Address
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="client@example.com"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                />
              </label>
            </div>

            {formError && (
              <div className="p-3.5 bg-[#991B1B]/10 border border-[#991B1B]/30 text-xs text-[#991B1B]">
                {formError}
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs text-slate-500">
                {user
                  ? `Signed in as ${user.email}`
                  : 'Google Sign-In required at next step for verified receipt'}
              </span>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#B08639] text-white text-sm font-medium hover:bg-[#96702D] transition-colors cursor-pointer whitespace-nowrap"
              >
                <IndianRupee className="w-4 h-4" />
                {user
                  ? `Proceed to Pay ${formatInr(breakdown.totalAmount)}`
                  : `Sign In & Pay ${formatInr(breakdown.totalAmount)}`}
              </button>
            </div>
          </form>

          {/* Clean Client-Facing Fee Ledger (No Internal Breakdown Exposed) */}
          <aside className="lg:col-span-5 bg-white border border-slate-200 p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
                  Order Summary
                </p>
                <h3 className="font-serif text-2xl font-semibold text-[#0F172A] mt-1">
                  Application Fee Summary
                </h3>
              </div>
              <FileText className="w-5 h-5 text-[#B08639] shrink-0" />
            </div>

            <dl className="space-y-3.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-600">
                  Document & Processing ({breakdown.pageCount}{' '}
                  {breakdown.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                  {breakdown.processingTier === 'urgent' ? 'Urgent' : 'Standard'})
                </dt>
                <dd className="font-mono tabular-nums font-medium text-[#0F172A]">
                  {formatInr(breakdown.serviceFee)}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-600">
                  {breakdown.deliveryMode === 'post'
                    ? 'India Post Speed Post & Packaging'
                    : 'Chamber No. 4 In-Person Pickup'}
                </dt>
                <dd className="font-mono tabular-nums font-medium text-[#0F172A]">
                  {breakdown.postageFee === 0 ? '₹0' : formatInr(breakdown.postageFee)}
                </dd>
              </div>

              {breakdown.includePriorityScan && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-600">Instant Scanned Preview</dt>
                  <dd className="font-mono tabular-nums font-medium text-[#0F172A]">
                    {formatInr(breakdown.priorityScanFee)}
                  </dd>
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 flex items-baseline justify-between">
                <dt className="font-serif text-xl font-semibold text-[#0F172A]">
                  Total Payable
                </dt>
                <dd className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A]">
                  {formatInr(breakdown.totalAmount)}
                </dd>
              </div>
            </dl>

            <div className="bg-[#F7F8FA] border border-slate-200 p-4 space-y-2 text-xs text-slate-600">
              <div className="font-medium text-[#0F172A]">
                Estimated Turnaround: {breakdown.estimatedTurnaround}
              </div>
              <div className="text-emerald-700 font-medium">
                Outstation Savings: Approx. {formatInr(breakdown.outstationSavings)} saved compared to travelling to Prayagraj.
              </div>
              {deliveryMode === 'post' && (
                <p className="leading-relaxed">
                  India Post charges adjust automatically for document volume and waterproof packaging so larger briefs arrive undamaged.
                </p>
              )}
            </div>

            <div className="flex items-start gap-2.5 text-xs text-slate-500 pt-2">
              <ShieldCheck className="w-4 h-4 text-[#B08639] shrink-0 mt-0.5" />
              <span>
                Every paid application generates a live tracking reference (`AHC-CC-...`) and verified digital receipt immediately.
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
        applicantEmail={(email || user?.email || '').trim()}
        applicantPhone={phone.trim()}
        onPaymentSuccess={handlePaymentVerified}
      />
    </section>
  );
}
