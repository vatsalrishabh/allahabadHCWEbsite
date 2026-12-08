import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  MapPin,
  Package,
  Search,
  Truck,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatInr } from '../lib/pricing';
import {
  COPY_STATUS_LABELS,
  type CopyStatus,
  type TrackingStatusRecord,
} from '../types/legal';

interface LiveTrackerSectionProps {
  user: User | null;
  authReady: boolean;
  initialTrackingId?: string;
}

const POST_STEPS: Array<{ key: CopyStatus; label: string }> = [
  { key: 'received', label: 'Application Received' },
  { key: 'applied_at_registry', label: 'Applied at Registry' },
  { key: 'copy_prepared', label: 'Copy Prepared & Stamped' },
  { key: 'dispatched', label: 'Dispatched via Post' },
  { key: 'completed', label: 'Delivered' },
];

const PICKUP_STEPS: Array<{ key: CopyStatus; label: string }> = [
  { key: 'received', label: 'Application Received' },
  { key: 'applied_at_registry', label: 'Applied at Registry' },
  { key: 'copy_prepared', label: 'Copy Prepared & Stamped' },
  { key: 'ready_for_pickup', label: 'Ready at Chamber No. 4' },
  { key: 'completed', label: 'Collected' },
];

export function LiveTrackerSection({
  user,
  authReady,
  initialTrackingId,
}: LiveTrackerSectionProps) {
  const [inputTrackingId, setInputTrackingId] = useState(initialTrackingId || '');
  const [activeTrackingId, setActiveTrackingId] = useState(initialTrackingId || '');
  const [liveRecord, setLiveRecord] = useState<TrackingStatusRecord | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);

  const [myApplications, setMyApplications] = useState<TrackingStatusRecord[]>([]);

  useEffect(() => {
    if (initialTrackingId) {
      setInputTrackingId(initialTrackingId);
      setActiveTrackingId(initialTrackingId);
    }
  }, [initialTrackingId]);

  // Real-time subscription to the selected trackingId document
  useEffect(() => {
    const cleanId = activeTrackingId.trim().toUpperCase();
    if (!cleanId) {
      setLiveRecord(null);
      setLookupError(null);
      return;
    }

    if (!/^[a-zA-Z0-9_\-]{8,32}$/.test(cleanId)) {
      setLiveRecord(null);
      setLookupError('Enter a valid Tracking Reference ID (for example: AHC-CC-2026-XXXXX).');
      return;
    }

    setLoadingLookup(true);
    setLookupError(null);

    const path = `tracking_status/${cleanId}`;
    const unsubscribe = onSnapshot(
      doc(db, 'tracking_status', cleanId),
      (snap) => {
        setLoadingLookup(false);
        if (!snap.exists()) {
          setLiveRecord(null);
          setLookupError(`No application found for reference ${cleanId}.`);
          return;
        }
        setLiveRecord(snap.data() as TrackingStatusRecord);
      },
      (error) => {
        setLoadingLookup(false);
        handleFirestoreError(error, OperationType.GET, path);
      },
    );

    return unsubscribe;
  }, [activeTrackingId]);

  // Real-time subscription to signed-in user's own applications
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setMyApplications([]);
      return;
    }

    const q = query(
      collection(db, 'tracking_status'),
      where('ownerId', '==', uid),
      limit(25),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const rows = snapshot.docs
          .map((d) => d.data() as TrackingStatusRecord)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setMyApplications(rows);
        if (!activeTrackingId && rows.length > 0) {
          setActiveTrackingId(rows[0].trackingId);
          setInputTrackingId(rows[0].trackingId);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'tracking_status');
      },
    );

    return unsubscribe;
  }, [authReady, uid]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setActiveTrackingId(inputTrackingId.trim().toUpperCase());
  }

  const steps = liveRecord?.deliveryMode === 'pickup' ? PICKUP_STEPS : POST_STEPS;
  const activeStepIndex = liveRecord
    ? Math.max(
        0,
        steps.findIndex((s) => s.key === liveRecord.status),
      )
    : -1;

  return (
    <section id="track-status" className="py-20 border-t border-[#E5DFD5] bg-[#F4F0E8]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-wrap items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-mono tracking-widest uppercase text-[#7C1D26] mb-3">
              Real-Time Status Synchronization
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#181614] tracking-tight text-balance">
              Track Certified Copy Application Live
            </h2>
            <p className="mt-3 text-base text-[#57524C] leading-relaxed">
              Enter your application reference to watch live registry progress, India Post consignment numbers, or Chamber No. 4 pickup readiness without refreshing.
            </p>
          </div>

          <form onSubmit={handleSearch} className="flex w-full sm:w-auto gap-2">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-[#6B655E] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inputTrackingId}
                onChange={(e) => setInputTrackingId(e.target.value)}
                placeholder="AHC-CC-2026-XXXXX"
                className="w-full pl-10 pr-4 py-2.5 text-sm font-mono uppercase bg-white border border-[#D8D0C3] focus:outline-none focus:border-[#7C1D26]"
                aria-label="Tracking Reference ID"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#181614] text-white text-sm font-medium hover:bg-[#332E29] transition-colors cursor-pointer whitespace-nowrap"
            >
              Track Live
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Live Status Card */}
          <div className="lg:col-span-8 bg-white border border-[#E5DFD5] p-6 sm:p-8">
            {loadingLookup && (
              <div className="py-12 text-center text-sm text-[#6B655E]">
                Connecting to real-time chamber status stream...
              </div>
            )}

            {!loadingLookup && lookupError && (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-medium text-[#7C1D26]">{lookupError}</p>
                <p className="text-xs text-[#6B655E]">
                  Verify the reference ID printed on your filing receipt (e.g. AHC-CC-2026-XXXXX).
                </p>
              </div>
            )}

            {!loadingLookup && !lookupError && !liveRecord && (
              <div className="py-12 text-center space-y-3">
                <Clock className="w-8 h-8 text-[#8A6A2C] mx-auto" />
                <h3 className="font-serif text-2xl font-semibold text-[#181614]">
                  Enter a Tracking Reference Above
                </h3>
                <p className="text-sm text-[#57524C] max-w-md mx-auto">
                  Submit a certified copy request above or sign in with Google to view your live tracked applications automatically.
                </p>
              </div>
            )}

            {!loadingLookup && liveRecord && (
              <div className="space-y-8">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-[#E5DFD5]">
                  <div>
                    <div className="text-xs font-mono text-[#6B655E]">
                      {liveRecord.trackingId} · {liveRecord.caseType}
                    </div>
                    <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#181614] mt-1">
                      {liveRecord.caseNumber}
                    </h3>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#57524C]">
                      <span>Order Date: {liveRecord.orderDate}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {liveRecord.pageCount} pages
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Fee Paid: {formatInr(liveRecord.totalAmount)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {liveRecord.deliveryMode === 'post'
                          ? 'India Post Speed Post'
                          : 'Chamber No. 4 Pickup'}
                      </span>
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className="text-xs text-[#6B655E]">Current Stage</div>
                    <div className="text-sm font-semibold text-[#7C1D26] mt-0.5">
                      {COPY_STATUS_LABELS[liveRecord.status]}
                    </div>
                    {liveRecord.updatedAt && (
                      <div className="text-[11px] font-mono tabular-nums text-[#6B655E] mt-1">
                        Updated:{' '}
                        {liveRecord.updatedAt.toDate().toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* 5-Stage Progress Stepper */}
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
                  {steps.map((step, idx) => {
                    const isCompleted = idx <= activeStepIndex;
                    const isCurrent = idx === activeStepIndex;
                    return (
                      <div
                        key={step.key}
                        className={`p-3.5 border transition-colors ${
                          isCurrent
                            ? 'border-[#7C1D26] bg-[#7C1D26]/5'
                            : isCompleted
                              ? 'border-[#14532D]/30 bg-[#FAF8F4]'
                              : 'border-[#E5DFD5] bg-white opacity-60'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-mono text-xs tabular-nums text-[#6B655E]">
                            0{idx + 1}
                          </span>
                          {isCompleted ? (
                            <CheckCircle2
                              className={`w-4 h-4 ${
                                isCurrent ? 'text-[#7C1D26]' : 'text-[#14532D]'
                              }`}
                            />
                          ) : (
                            <Clock className="w-4 h-4 text-[#A8A095]" />
                          )}
                        </div>
                        <div className="text-xs font-medium text-[#181614] leading-snug">
                          {step.label}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Dispatch / Chamber Instructions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="p-4 bg-[#FAF8F4] border border-[#E5DFD5]">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#181614] mb-1.5">
                      {liveRecord.deliveryMode === 'post' ? (
                        <Truck className="w-4 h-4 text-[#7C1D26]" />
                      ) : (
                        <MapPin className="w-4 h-4 text-[#7C1D26]" />
                      )}
                      <span>
                        {liveRecord.deliveryMode === 'post'
                          ? 'Speed Post Consignment'
                          : 'Chamber Pickup Location'}
                      </span>
                    </div>
                    {liveRecord.deliveryMode === 'post' ? (
                      <p className="text-xs font-mono text-[#57524C]">
                        {liveRecord.postalTrackingCode
                          ? `India Post ID: ${liveRecord.postalTrackingCode}`
                          : 'Consignment number will appear here once dispatched.'}
                      </p>
                    ) : (
                      <p className="text-xs text-[#57524C]">
                        Chamber No. 4, High Court of Judicature at Allahabad (10:30 AM – 4:30 PM)
                      </p>
                    )}
                  </div>

                  <div className="p-4 bg-[#FAF8F4] border border-[#E5DFD5]">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#181614] mb-1.5">
                      <FileCheck2 className="w-4 h-4 text-[#7C1D26]" />
                      <span>Chamber Clerk Remarks</span>
                    </div>
                    <p className="text-xs text-[#57524C]">
                      {liveRecord.chamberNote ||
                        'Application queued with Advocate Dinesh Chandra Dwivedi’s High Court clerk.'}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Signed-in User Recent Applications */}
          <aside className="lg:col-span-4 bg-white border border-[#E5DFD5] p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5DFD5] mb-4">
              <h3 className="font-serif text-xl font-semibold text-[#181614]">
                Your Filed Applications
              </h3>
              <Package className="w-4 h-4 text-[#7C1D26]" />
            </div>

            {!user && (
              <p className="text-xs text-[#57524C] leading-relaxed">
                Sign in with Google to view your personal certified copy history and receive live status updates automatically.
              </p>
            )}

            {user && myApplications.length === 0 && (
              <p className="text-xs text-[#57524C] leading-relaxed">
                No certified copy applications submitted from this account yet.
              </p>
            )}

            {user && myApplications.length > 0 && (
              <ul className="divide-y divide-[#E5DFD5]">
                {myApplications.map((app) => {
                  const selected = app.trackingId === activeTrackingId;
                  return (
                    <li key={app.trackingId}>
                      <button
                        type="button"
                        onClick={() => {
                          setInputTrackingId(app.trackingId);
                          setActiveTrackingId(app.trackingId);
                        }}
                        className={`w-full text-left py-3 px-2.5 transition-colors cursor-pointer ${
                          selected ? 'bg-[#7C1D26]/5' : 'hover:bg-[#FAF8F4]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-medium text-[#7C1D26]">
                            {app.trackingId}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-[#57524C]">
                            {formatInr(app.totalAmount)}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-[#181614] truncate mt-0.5">
                          {app.caseNumber}
                        </div>
                        <div className="text-xs text-[#6B655E] mt-0.5">
                          {COPY_STATUS_LABELS[app.status]}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
