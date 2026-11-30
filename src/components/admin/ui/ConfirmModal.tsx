import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, X } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  /** The operator must type this exact word to enable the confirm button. */
  confirmWord: string;
  confirmLabel?: string;
  /** Shows a busy state while the action runs. */
  busy?: boolean;
}

/**
 * Type-to-confirm modal for destructive actions.
 *
 * Used by Settings > Danger Zone (reset COGS / reset inventory costs) so a
 * destructive call can never be triggered by a stray tap.
 */
export const ConfirmModal: React.FC<Props> = ({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmWord,
  confirmLabel = "Confirm",
  busy = false,
}) => {
  const reduceMotion = useReducedMotion();
  const [typed, setTyped] = useState("");

  useEffect(() => {
    if (!open) {
      setTyped("");
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, busy]);

  const matches = typed.trim().toUpperCase() === confirmWord.trim().toUpperCase();

  return (
    <AnimatePresence>
      {open ? (
        <div className="admin-modal-root" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div
            className="admin-modal-backdrop"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => !busy && onClose()}
          />
          <motion.div
            className="admin-modal"
            initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <header className="admin-modal-head">
              <span className="admin-modal-icon" aria-hidden="true">
                <AlertTriangle size={20} strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <h3 className="admin-modal-title">{title}</h3>
                <p className="admin-modal-desc">{description}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="admin-drawer-close"
                aria-label="Close"
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </header>

            <div className="admin-modal-body">
              <label className="admin-modal-label" htmlFor="admin-confirm-input">
                Type <strong>{confirmWord}</strong> to continue
              </label>
              <input
                id="admin-confirm-input"
                type="text"
                value={typed}
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={confirmWord}
                className="admin-modal-input num"
              />
            </div>

            <footer className="admin-modal-foot">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="admin-btn admin-btn--ghost"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={!matches || busy}
                className="admin-btn admin-btn--danger"
              >
                {busy ? "Working…" : confirmLabel}
              </button>
            </footer>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
};
