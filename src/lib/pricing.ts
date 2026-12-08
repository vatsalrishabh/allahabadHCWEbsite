export type ProcessingTier = 'standard' | 'urgent';
export type DeliveryMode = 'post' | 'pickup';
export type PaymentMethod = 'upi' | 'card' | 'netbanking';

export interface FeeBreakdown {
  pageCount: number;
  processingTier: ProcessingTier;
  deliveryMode: DeliveryMode;
  includePriorityScan: boolean;
  /** Unified document & processing service fee (opaque to client) */
  serviceFee: number;
  /** Stored fields for ledger/schema compatibility */
  baseFee: number;
  perPageFee: number;
  pageTotalFee: number;
  /** Dynamic India Post fee based on page count/parcel weight */
  postageFee: number;
  priorityScanFee: number;
  deliveryFee: number;
  totalAmount: number;
  estimatedTurnaround: string;
  outstationSavings: number;
}

export const FEE_SCHEDULE = {
  standard: {
    label: 'Standard Processing',
    chamberFee: 299,
    baseSlab10Pages: 20,
    extraSlabRate: 10,
    estimatedTurnaround: '5 to 7 High Court working days',
  },
  urgent: {
    label: 'Urgent Priority Processing',
    chamberFee: 599,
    baseSlab10Pages: 70,
    extraSlabRate: 15,
    estimatedTurnaround: '24 to 48 hours priority track',
  },
  priorityScanFee: 99,
  typicalTravelCostInr: 2800,
} as const;

export function calculatePostalCharge(pageCount: number, deliveryMode: DeliveryMode): number {
  if (deliveryMode === 'pickup') return 0;
  if (pageCount <= 30) return 99;
  if (pageCount <= 80) return 149;
  if (pageCount <= 160) return 219;
  return 299;
}

export function calculateCertifiedCopyFee(
  rawPageCount: number,
  processingTier: ProcessingTier,
  deliveryMode: DeliveryMode,
  includePriorityScan = false,
): FeeBreakdown {
  const clampedPages = Math.max(1, Math.min(500, Math.floor(Number(rawPageCount) || 1)));
  const tierConfig = FEE_SCHEDULE[processingTier];

  const extraPages = Math.max(0, clampedPages - 10);
  const extraSlabCount = extraPages === 0 ? 0 : Math.ceil(extraPages / 5);
  const extraSlabRate = tierConfig.extraSlabRate;
  const pageTotalFee = tierConfig.baseSlab10Pages + extraSlabCount * extraSlabRate;

  const baseFee = tierConfig.chamberFee;
  const serviceFee = baseFee + pageTotalFee;

  const postageFee = calculatePostalCharge(clampedPages, deliveryMode);
  const priorityScanFee = includePriorityScan ? FEE_SCHEDULE.priorityScanFee : 0;
  const deliveryFee = postageFee + priorityScanFee;
  const totalAmount = serviceFee + deliveryFee;
  const outstationSavings = Math.max(0, FEE_SCHEDULE.typicalTravelCostInr - totalAmount);

  return {
    pageCount: clampedPages,
    processingTier,
    deliveryMode,
    includePriorityScan,
    serviceFee,
    baseFee,
    perPageFee: extraSlabRate,
    pageTotalFee,
    postageFee,
    priorityScanFee,
    deliveryFee,
    totalAmount,
    estimatedTurnaround: tierConfig.estimatedTurnaround,
    outstationSavings,
  };
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}
