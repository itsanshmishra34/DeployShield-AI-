import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  requiredPhrase?: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  requiredPhrase,
  danger = true,
  busy = false,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (open) setTyped('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const phraseMatched = !requiredPhrase || typed.trim() === requiredPhrase.trim();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#151A16]/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-lg border border-[#354D36]/25 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4 text-[#151A16] dark:text-[#EDF0E0]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {danger && (
              <AlertTriangle
                className="h-5 w-5 text-[#B94B49] shrink-0 mt-0.5"
                aria-hidden="true"
              />
            )}
            <h2
              id="confirm-dialog-title"
              className="font-display text-2xl font-bold uppercase tracking-tight"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close confirmation dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded text-[#151A16]/60 dark:text-[#EDF0E0]/60 hover:bg-[#E5E8CE] dark:hover:bg-[#232D24]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm leading-relaxed text-[#151A16]/75 dark:text-[#EDF0E0]/75">
          {description}
        </p>

        {requiredPhrase && (
          <div className="space-y-1.5">
            <label className="block text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75">
              Type <span className="font-mono font-semibold">{requiredPhrase}</span> to confirm:
            </label>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={requiredPhrase}
              className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 bg-white dark:bg-[#111612] px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#B94B49]"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 px-4 py-2 text-xs font-medium hover:bg-[#E5E8CE]/70 dark:hover:bg-[#232D24] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={busy || !phraseMatched}
            className={`rounded-md px-4 py-2 text-xs font-medium text-[#F5F6EC] disabled:opacity-50 transition-colors ${
              danger
                ? 'bg-[#B94B49] hover:bg-[#9c3d3b]'
                : 'bg-[#354D36] hover:bg-[#2a3e2b]'
            }`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
