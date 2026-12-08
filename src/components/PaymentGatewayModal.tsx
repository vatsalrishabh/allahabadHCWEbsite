import { useEffect, useState } from 'react';
import { CreditCard, Landmark, Lock, ShieldCheck, Smartphone, X, CheckCircle2 } from 'lucide-react';
import { auth } from '../firebase';
import { formatInr, type FeeBreakdown, type PaymentMethod } from '../lib/pricing';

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
  onPaymentSuccess: (result: VerifiedPaymentResult) => Promise<void>;
}

export function PaymentGatewayModal({
  isOpen,
  onClose,
  breakdown,
  caseNumber,
  applicantName,
  onPaymentSuccess,
}: PaymentGatewayModalProps) {
  const [orderId, setOrderId] = useState<string>('');
  const [orderToken, setOrderToken] = useState<string>('');
  const [serverBreakdown, setServerBreakdown] = useState<FeeBreakdown>(breakdown);
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [upiId, setUpiId] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [bankName, setBankName] = useState('State Bank of India');
  const [loadingOrder, setLoadingOrder] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    async function initOrder() {
      setError(null);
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
          }),
        });
        const data = (await res.json()) as {
          orderId?: string;
          orderToken?: string;
          breakdown?: FeeBreakdown;
          error?: string;
        };
        if (!res.ok || !data.orderId || !data.breakdown) {
          throw new Error(data.error || 'Unable to create payment order.');
        }
        if (active) {
          setOrderId(data.orderId);
          setOrderToken(data.orderToken || '');
          setServerBreakdown(data.breakdown);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to initialize checkout.');
        }
      } finally {
        if (active) {
          setLoadingOrder(false);
        }
      }
    }

    initOrder();
    return () => {
      active = false;
    };
  }, [
    isOpen,
    breakdown.pageCount,
    breakdown.processingTier,
    breakdown.deliveryMode,
    breakdown.includePriorityScan,
  ]);

  if (!isOpen) return null;

  async function handleConfirmPayment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    let instrumentRef = '';
    if (method === 'upi') {
      const trimmedUpi = upiId.trim();
      if (!/^[a-zA-Z0-9._\-]{2,}@[a-zA-Z]{2,}$/.test(trimmedUpi)) {
        setError('Enter a valid UPI ID (for example: name@okaxis or mobile@ybl).');
        return;
      }
      instrumentRef = trimmedUpi;
    } else if (method === 'card') {
      const digits = cardNumber.replace(/\s+/g, '');
      if (digits.length < 12 || digits.length > 19 || !/^\d+$/.test(digits)) {
        setError('Enter a valid 12–19 digit debit or credit card number.');
        return;
      }
      if (!/^\d{2}\/\d{2}$/.test(cardExpiry.trim())) {
        setError('Enter card expiry in MM/YY format.');
        return;
      }
      if (!/^\d{3,4}$/.test(cardCvv.trim())) {
        setError('Enter a valid 3 or 4 digit security code.');
        return;
      }
      instrumentRef = `CARD-XXXX-${digits.slice(-4)}`;
    } else {
      instrumentRef = `NB-${bankName.toUpperCase().replace(/\s+/g, '-')}`;
    }

    setSubmitting(true);
    try {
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
          paymentMethod: method,
          instrumentRef,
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
        throw new Error(verifyData.error || 'Payment verification failed.');
      }

      await onPaymentSuccess({
        orderId: verifyData.orderId,
        paymentId: verifyData.paymentId,
        paymentMethod: verifyData.paymentMethod || method,
        paymentSignature: verifyData.paymentSignature,
        amountInr: verifyData.amountInr ?? serverBreakdown.totalAmount,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment could not be completed.');
    } finally {
      setSubmitting(false);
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
                Chamber Online Fee Gateway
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
              Order: {orderId || 'Initializing...'} · {serverBreakdown.pageCount} pages
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500">Total Payable</div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A]">
              {formatInr(serverBreakdown.totalAmount)}
            </div>
          </div>
        </div>

        <form onSubmit={handleConfirmPayment} className="p-6 space-y-5">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setMethod('upi')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                method === 'upi'
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#0F172A] border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              UPI / BHIM
            </button>
            <button
              type="button"
              onClick={() => setMethod('card')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                method === 'card'
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#0F172A] border-slate-300 hover:bg-slate-100'
              }`}
            >
              <CreditCard className="w-4 h-4 shrink-0" />
              Card
            </button>
            <button
              type="button"
              onClick={() => setMethod('netbanking')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                method === 'netbanking'
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#0F172A] border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Landmark className="w-4 h-4 shrink-0" />
              NetBanking
            </button>
          </div>

          {method === 'upi' && (
            <div className="bg-white border border-slate-200 p-4 space-y-3">
              <label className="block text-xs font-medium text-slate-700">
                Enter UPI ID (Google Pay, PhonePe, Paytm, BHIM)
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="applicant@okaxis"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                />
              </label>
              <p className="text-xs text-slate-500">
                A cryptographic payment signature will be issued immediately upon verification.
              </p>
            </div>
          )}

          {method === 'card' && (
            <div className="bg-white border border-slate-200 p-4 space-y-3">
              <label className="block text-xs font-medium text-slate-700">
                Card Number
                <input
                  type="text"
                  inputMode="numeric"
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  placeholder="4532 0192 8473 1104"
                  maxLength={23}
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-slate-700">
                  Expiry (MM/YY)
                  <input
                    type="text"
                    value={cardExpiry}
                    onChange={(e) => setCardExpiry(e.target.value)}
                    placeholder="08/29"
                    maxLength={5}
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  CVV / CVC
                  <input
                    type="password"
                    inputMode="numeric"
                    value={cardCvv}
                    onChange={(e) => setCardCvv(e.target.value)}
                    placeholder="123"
                    maxLength={4}
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                  />
                </label>
              </div>
            </div>
          )}

          {method === 'netbanking' && (
            <div className="bg-white border border-slate-200 p-4 space-y-3">
              <label className="block text-xs font-medium text-slate-700">
                Select Issuing Bank
                <select
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                >
                  <option value="State Bank of India">State Bank of India</option>
                  <option value="HDFC Bank">HDFC Bank</option>
                  <option value="ICICI Bank">ICICI Bank</option>
                  <option value="Punjab National Bank">Punjab National Bank</option>
                  <option value="Bank of Baroda">Bank of Baroda</option>
                  <option value="Axis Bank">Axis Bank</option>
                </select>
              </label>
              <p className="text-xs text-slate-500">
                Authorizes direct NEFT/IMPS chamber fee settlement with instant receipt generation.
              </p>
            </div>
          )}

          {error && (
            <div className="p-3 bg-[#991B1B]/10 border border-[#991B1B]/30 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Lock className="w-3.5 h-3.5" />
              <span>HMAC-SHA256 Verified</span>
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
                type="submit"
                disabled={loadingOrder || submitting || !orderId}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#B08639] text-white text-sm font-medium hover:bg-[#96702D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting
                  ? 'Verifying Payment...'
                  : `Pay ${formatInr(serverBreakdown.totalAmount)}`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
