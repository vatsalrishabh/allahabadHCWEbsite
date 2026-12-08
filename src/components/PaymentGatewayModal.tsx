import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Landmark,
  Lock,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { formatInr, type FeeBreakdown, type PaymentMethod } from '../lib/pricing';
import { loadRazorpayCheckoutScript } from '../lib/razorpay';

export interface VerifiedPaymentResult {
  orderId: string;
  paymentId: string;
  paymentMethod: PaymentMethod;
  paymentSignature: string;
  amountInr: number;
}

interface PaymentGatewayModalProps {
  isOpen: boolean;
  onClose: () => void;
  breakdown: FeeBreakdown;
  caseNumber: string;
  applicantName: string;
  applicantEmail?: string;
  applicantPhone?: string;
  onPaymentSuccess: (result: VerifiedPaymentResult) => Promise<void>;
}

export function PaymentGatewayModal({
  isOpen,
  onClose,
  breakdown,
  caseNumber,
  applicantName,
  applicantEmail,
  applicantPhone,
  onPaymentSuccess,
}: PaymentGatewayModalProps) {
  const [keyId, setKeyId] = useState<string>('');
  const [orderId, setOrderId] = useState<string>('');
  const [orderToken, setOrderToken] = useState<string>('');
  const [amountPaise, setAmountPaise] = useState<number>(Math.round(breakdown.totalAmount * 100));
  const [serverBreakdown, setServerBreakdown] = useState<FeeBreakdown>(breakdown);
  const [loadingOrder, setLoadingOrder] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [notConfigured, setNotConfigured] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    async function initOrder() {
      setError(null);
      setNotConfigured(false);
      setStatusMessage(null);
      setOrderId('');
      setOrderToken('');
      setKeyId('');
      setLoadingOrder(true);
      try {
        const user = auth.currentUser;
        if (!user) {
          throw new Error('Please sign in with Google before proceeding to payment.');
        }
        const token = await user.getIdToken();
        const res = await fetch('/api/payments/create-order', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            pageCount: breakdown.pageCount,
            processingTier: breakdown.processingTier,
            deliveryMode: breakdown.deliveryMode,
            includePriorityScan: breakdown.includePriorityScan,
            caseNumber,
          }),
        });
        const data = (await res.json()) as {
          keyId?: string;
          orderId?: string;
          orderToken?: string;
          amountPaise?: number;
          breakdown?: FeeBreakdown;
          code?: string;
          error?: string;
        };
        if (data.code === 'RAZORPAY_NOT_CONFIGURED') {
          if (active) {
            setNotConfigured(true);
            setError(
              data.error ||
                'Razorpay keys are not configured yet on the server.',
            );
          }
          return;
        }
        if (!res.ok || !data.orderId || !data.keyId || !data.breakdown) {
          throw new Error(data.error || 'Unable to create Razorpay order.');
        }
        if (active) {
          setKeyId(data.keyId);
          setOrderId(data.orderId);
          setOrderToken(data.orderToken || '');
          setAmountPaise(data.amountPaise ?? Math.round(data.breakdown.totalAmount * 100));
          setServerBreakdown(data.breakdown);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to initialize Razorpay checkout.');
        }
      } finally {
        if (active) {
          setLoadingOrder(false);
        }
      }
    }

    void initOrder();
    return () => {
      active = false;
    };
  }, [
    isOpen,
    caseNumber,
    breakdown.pageCount,
    breakdown.processingTier,
    breakdown.deliveryMode,
    breakdown.includePriorityScan,
  ]);

  if (!isOpen) return null;

  async function handleOpenRazorpayCheckout() {
    if (!orderId || !keyId) return;
    setError(null);
    setSubmitting(true);
    setStatusMessage('Loading Razorpay secure checkout...');

    try {
      await loadRazorpayCheckoutScript();
      if (!window.Razorpay) {
        throw new Error('Razorpay Checkout SDK could not be initialized.');
      }

      setStatusMessage('Complete your payment inside the Razorpay window...');

      const razorpay = new window.Razorpay({
        key: keyId,
        amount: amountPaise,
        currency: 'INR',
        name: 'Advocate D. C. Dwivedi',
        description: `High Court Certified Copy (${serverBreakdown.pageCount} pages · ${caseNumber})`,
        order_id: orderId,
        prefill: {
          name: applicantName,
          email: applicantEmail || auth.currentUser?.email || '',
          contact: applicantPhone || '',
        },
        notes: {
          case_number: caseNumber.slice(0, 60),
          processing_tier: serverBreakdown.processingTier,
          delivery_mode: serverBreakdown.deliveryMode,
        },
        theme: {
          color: '#0F172A',
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            setStatusMessage(null);
          },
        },
        handler: async (response) => {
          try {
            setStatusMessage('Verifying Razorpay signature & issuing tracking ID...');
            const user = auth.currentUser;
            if (!user) {
              throw new Error('Authentication session expired. Please sign in again.');
            }
            const token = await user.getIdToken();
            const verifyRes = await fetch('/api/payments/verify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                orderId,
                orderToken,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyData = (await verifyRes.json()) as {
              verified?: boolean;
              orderId?: string;
              paymentId?: string;
              paymentMethod?: PaymentMethod;
              paymentSignature?: string;
              amountInr?: number;
              error?: string;
            };
            if (
              !verifyRes.ok ||
              !verifyData.verified ||
              !verifyData.paymentId ||
              !verifyData.paymentSignature ||
              !verifyData.orderId
            ) {
              throw new Error(verifyData.error || 'Razorpay payment verification failed.');
            }

            await onPaymentSuccess({
              orderId: verifyData.orderId,
              paymentId: verifyData.paymentId,
              paymentMethod: verifyData.paymentMethod || 'upi',
              paymentSignature: verifyData.paymentSignature,
              amountInr: verifyData.amountInr ?? serverBreakdown.totalAmount,
            });
          } catch (verifyErr) {
            setError(
              verifyErr instanceof Error
                ? verifyErr.message
                : 'Payment verification failed. Contact chamber if debited.',
            );
          } finally {
            setSubmitting(false);
            setStatusMessage(null);
          }
        },
      });

      razorpay.on('payment.failed', (failure) => {
        setSubmitting(false);
        setStatusMessage(null);
        setError(
          failure.error?.description ||
            'Razorpay payment was declined or cancelled. You may retry.',
        );
      });

      razorpay.open();
    } catch (err) {
      setSubmitting(false);
      setStatusMessage(null);
      setError(err instanceof Error ? err.message : 'Unable to launch Razorpay checkout.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gateway-title"
    >
      <div className="bg-[#F7F8FA] border border-slate-300 w-full max-w-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-[#0F172A] text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#D4AF6A]" />
            <div>
              <h3 id="gateway-title" className="font-serif text-xl font-semibold tracking-tight">
                Razorpay Chamber Fee Checkout
              </h3>
              <p className="text-xs text-slate-300">
                Advocate D. C. Dwivedi · High Court Allahabad
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-2 text-slate-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Close payment gateway"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-600">
              {applicantName} · {caseNumber}
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
              Order: {loadingOrder ? 'Creating Razorpay order...' : orderId || 'Unavailable'} ·{' '}
              {serverBreakdown.pageCount} pages
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500">Total Payable</div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A]">
              {formatInr(serverBreakdown.totalAmount)}
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="bg-white border border-slate-200 p-4 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Accepted via Razorpay Standard Checkout
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs text-[#0F172A]">
              <div className="flex items-center gap-2 p-2.5 bg-[#F7F8FA] border border-slate-200">
                <Smartphone className="w-4 h-4 text-[#B08639] shrink-0" />
                <span>UPI / QR / GPay</span>
              </div>
              <div className="flex items-center gap-2 p-2.5 bg-[#F7F8FA] border border-slate-200">
                <CreditCard className="w-4 h-4 text-[#B08639] shrink-0" />
                <span>Debit / Credit Card</span>
              </div>
              <div className="flex items-center gap-2 p-2.5 bg-[#F7F8FA] border border-slate-200">
                <Landmark className="w-4 h-4 text-[#B08639] shrink-0" />
                <span>NetBanking</span>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your order amount is locked server-side and verified via Razorpay HMAC-SHA256
              signature before generating your live High Court tracking reference.
            </p>
          </div>

          {statusMessage && (
            <div className="p-3 bg-[#0F172A]/5 border border-[#0F172A]/20 text-xs text-[#0F172A]">
              {statusMessage}
            </div>
          )}

          {notConfigured && (
            <div className="p-4 bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Razorpay API Keys Required</span>
              </div>
              <p className="leading-relaxed">
                Set <code className="font-mono bg-amber-100 px-1">RAZORPAY_KEY_ID</code> and{' '}
                <code className="font-mono bg-amber-100 px-1">RAZORPAY_KEY_SECRET</code> in your
                environment secrets (AI Studio Secrets / Vercel Environment Variables) to enable live
                Razorpay checkout.
              </p>
            </div>
          )}

          {error && !notConfigured && (
            <div className="p-3 bg-[#991B1B]/10 border border-[#991B1B]/30 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Lock className="w-3.5 h-3.5" />
              <span>Secured by Razorpay</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2.5 text-xs font-medium text-slate-600 hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleOpenRazorpayCheckout()}
                disabled={loadingOrder || submitting || !orderId || !keyId || notConfigured}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#B08639] text-white text-sm font-medium hover:bg-[#96702D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting
                  ? 'Processing Razorpay...'
                  : `Pay ${formatInr(serverBreakdown.totalAmount)} via Razorpay`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
