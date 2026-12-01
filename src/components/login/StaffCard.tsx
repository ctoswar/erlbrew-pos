import React from "react";
import { m } from "motion/react";
import type { Staff } from "../../types";

/* ── Tweakables ──────────────────────────────────────────────────────────── */
const AVATAR_PULSE_MS = 1.15; // one ring pulse on arrival

interface Props {
  staff: Staff;
  reducedMotion: boolean;
  /** Same id as the scanned NFC card → shared-layout morph between steps. */
  layoutId?: string;
}

/**
 * The recognised identity card. Arrives via shared layout from the NFC card,
 * then pulses its avatar ring exactly once.
 */
export const StaffCard: React.FC<Props> = ({ staff, reducedMotion, layoutId }) => {
  const accent = staff.color?.trim();
  const avatarBackground = accent
    ? `linear-gradient(135deg, ${accent}, ${accent}b3)`
    : "linear-gradient(135deg, var(--login-accent), var(--login-accent-strong))";

  return (
    <m.div className="login-staff-card" layoutId={layoutId}>
      <div className="login-avatar" style={{ background: avatarBackground }} aria-hidden="true">
        {staff.initials}
        {!reducedMotion && (
          <m.span
            className="login-avatar-pulse"
            initial={{ opacity: 0.65, scale: 0.9 }}
            animate={{ opacity: [0.65, 0.25, 0], scale: [0.9, 1.16, 1.3] }}
            transition={{ duration: AVATAR_PULSE_MS, ease: "easeOut" }}
          />
        )}
      </div>

      <div className="min-w-0">
        <div className="login-staff-name">{staff.name}</div>
        <div className="login-staff-role">{staff.role}</div>
      </div>

      <span className="login-staff-verified" aria-hidden="true">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 12.5l5.5 5.5L20 6.5" />
        </svg>
      </span>
    </m.div>
  );
};
