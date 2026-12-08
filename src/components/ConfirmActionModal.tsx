import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmActionModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm Action',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmActionModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-300 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 bg-[#0F172A] text-white">
          <div className="flex items-center gap-2.5">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${danger ? 'text-rose-400' : 'text-[#D4AF6A]'}`}
            />
            <h3 id="confirm-modal-title" className="font-serif text-lg font-semibold">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="p-1 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close confirmation dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">{description}</p>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="px-4 py-2 border border-slate-300 text-xs font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void onConfirm()}
              disabled={busy}
              className={`px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                danger
                  ? 'bg-[#991B1B] hover:bg-rose-800'
                  : 'bg-[#0F172A] hover:bg-[#1E293B] border border-[#B08639]/50'
              }`}
            >
              {busy ? 'Processing...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
