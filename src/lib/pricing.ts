export type ProcessingTier = 'standard' | 'urgent';
export type DeliveryMode = 'post' | 'pickup';
export type PaymentMethod = 'upi' | 'card' | 'netbanking';

export interface FeeBreakdown {
  pageCount: number;
  processingTier: ProcessingTier;
  deliveryMode: DeliveryMode;
  baseFee: number;
  perPageFee: number;
  pageTotalFee: number;
  deliveryFee: number;
  totalAmount: number;
  estimatedTurnaround: string;
}

export const FEE_SCHEDULE = {
  standard: {
    label: 'Standard Registry Filing',
    baseFee: 250,
    perPageFee: 25,
    estimatedTurnaround: '5 to 7 High Court working days',
  },
  urgent: {
    label: 'Urgent Priority Filing',
    baseFee: 500,
    perPageFee: 40,
    estimatedTurnaround: '24 to 48 hours (subject to Registry issue)',
  },
  delivery: {
    pickup: {
      label: 'Pickup at Chamber No. 4, High Court Allahabad',
      fee: 0,
    },
    post: {
      label: 'India Post Speed Post Dispatch',
      fee: 120,
    },
  },
} as const;

export function calculateCertifiedCopyFee(
  rawPageCount: number,
  processingTier: ProcessingTier,
  deliveryMode: DeliveryMode,
): FeeBreakdown {
  const clampedPages = Math.max(1, Math.min(500, Math.floor(Number(rawPageCount) || 1)));
  const tierConfig = FEE_SCHEDULE[processingTier];
  const deliveryConfig = FEE_SCHEDULE.delivery[deliveryMode];

  const baseFee = tierConfig.baseFee;
  const perPageFee = tierConfig.perPageFee;
  const pageTotalFee = clampedPages * perPageFee;
  const deliveryFee = deliveryConfig.fee;
  const totalAmount = baseFee + pageTotalFee + deliveryFee;

  return {
    pageCount: clampedPages,
    processingTier,
    deliveryMode,
    baseFee,
    perPageFee,
    pageTotalFee,
    deliveryFee,
    totalAmount,
    estimatedTurnaround: tierConfig.estimatedTurnaround,
  };
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}
