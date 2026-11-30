import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown, Download, FileSpreadsheet, FileText, Printer, Sheet } from "lucide-react";

export interface ExportAction {
  id: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  onSelect: () => void;
}

interface Props {
  actions: ExportAction[];
  label?: string;
  disabled?: boolean;
  className?: string;
}

const DEFAULT_ICONS: Record<string, React.ReactNode> = {
  csv: <Sheet size={16} strokeWidth={1.75} />,
  pdf: <FileText size={16} strokeWidth={1.75} />,
  excel: <FileSpreadsheet size={16} strokeWidth={1.75} />,
  print: <Printer size={16} strokeWidth={1.75} />,
};

/**
 * Groups every export affordance (CSV / PDF / Excel / Print) into a single
 * dropdown so the report header stays calm.
 */
export const ExportMenu: React.FC<Props> = ({
  actions,
  label = "Export",
  disabled = false,
  className,
}) => {
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className={`admin-export ${className ?? ""}`} ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        className="admin-btn admin-btn--outline"
      >
        <Download size={15} strokeWidth={1.75} />
        <span>{label}</span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.18 }}
          className="admin-export-chevron"
          aria-hidden="true"
        >
          <ChevronDown size={14} strokeWidth={1.75} />
        </motion.span>
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            role="menu"
            className="admin-export-menu"
            initial={reduceMotion ? false : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  action.onSelect();
                }}
                className="admin-export-item"
              >
                <span className="admin-export-item-icon" aria-hidden="true">
                  {action.icon ?? DEFAULT_ICONS[action.id] ?? <Download size={16} strokeWidth={1.75} />}
                </span>
                <span className="admin-export-item-text">
                  <span className="admin-export-item-label">{action.label}</span>
                  {action.description ? (
                    <span className="admin-export-item-desc">{action.description}</span>
                  ) : null}
                </span>
              </button>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};
