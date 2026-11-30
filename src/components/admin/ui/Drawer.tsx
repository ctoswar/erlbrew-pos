import React, { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  /** Optional action rendered in the drawer footer. */
  footer?: React.ReactNode;
  /** Width preset. */
  size?: "sm" | "md" | "lg";
}

/**
 * Right-hand drawer used for alert details (low stock list, COGS setup).
 * Closes on Escape or backdrop click; never blocks the rest of the app.
 */
export const Drawer: React.FC<Props> = ({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "sm",
}) => {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            className="admin-drawer-backdrop"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
          />
          <motion.aside
            className={`admin-drawer admin-drawer--${size}`}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={reduceMotion ? false : { x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reduceMotion ? undefined : { x: 40, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <header className="admin-drawer-head">
              <div className="min-w-0">
                <h3 className="admin-drawer-title">{title}</h3>
                {description ? <p className="admin-drawer-desc">{description}</p> : null}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="admin-drawer-close"
                aria-label="Close drawer"
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </header>

            <div className="admin-drawer-body scroll-area">{children}</div>

            {footer ? <footer className="admin-drawer-foot">{footer}</footer> : null}
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
};
