import React from "react";
import { m } from "motion/react";
import { ClockDisplay } from "./ClockDisplay";
import { formatDate } from "../../utils";

/** Tweakables */
const APP_VERSION = "V2.0";
const SIDEBAR_SPRING = { type: "spring", stiffness: 120, damping: 20, mass: 0.9 } as const;
const SIDEBAR_ENTER_OFFSET = -22;

interface Props {
  companyName: string;
  companyLogo: string;
  companyAddress: string;
  time: Date;
  reducedMotion: boolean;
}

export const CoffeeMark: React.FC = () => (
  <svg
    width="34"
    height="34"
    viewBox="0 0 48 48"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <g className="login-steam" strokeWidth="1.2" opacity="0.9">
      <path d="M18 15.5c-2.4-2.4 2.4-4.6 0-7" />
      <path d="M24 14.5c-2.4-2.4 2.4-4.6 0-7" />
      <path d="M30 15.5c-2.4-2.4 2.4-4.6 0-7" />
    </g>
    <rect x="10" y="19" width="21" height="18" rx="4" />
    <path d="M31 23c5.2 0 7.2 3.6 5.4 6.6-1.7 2.7-5.4 2.8-5.4 2.8" />
  </svg>
);

/**
 * Brand rail shared by both steps and both themes: logo with rising steam,
 * wordmark, kicker, rolling clock, address and version stamp.
 */
export const BrandSidebar: React.FC<Props> = ({
  companyName,
  companyLogo,
  companyAddress,
  time,
  reducedMotion,
}) => (
  <m.aside
    className="login-sidebar"
    initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: SIDEBAR_ENTER_OFFSET }}
    animate={reducedMotion ? { opacity: 1 } : { opacity: 1, x: 0 }}
    transition={reducedMotion ? { duration: 0.3 } : { ...SIDEBAR_SPRING, delay: 0.04 }}
  >
    <div className="login-sidebar-glow" aria-hidden="true" />
    <div className="login-sidebar-rule login-sidebar-rule--top" aria-hidden="true" />

    <div className="login-brand">
      {companyLogo ? (
        <img src={companyLogo} alt="" className="login-brand-logo" />
      ) : (
        <div className="login-brand-tile">
          <CoffeeMark />
        </div>
      )}

      <h1 className="login-brand-name">{companyName || "Erlbrew"}</h1>
      <p className="login-kicker">Point of Sale</p>
    </div>

    <div className="login-clock-block">
      <ClockDisplay time={time} reducedMotion={reducedMotion} />
      <p className="login-clock-date">{formatDate(time)}</p>
    </div>

    {companyAddress ? (
      <>
        <div className="login-sidebar-divider" aria-hidden="true" />
        <p className="login-address">{companyAddress}</p>
      </>
    ) : null}

    <p className="login-version">{APP_VERSION}</p>

    <div className="login-sidebar-rule login-sidebar-rule--bottom" aria-hidden="true" />
  </m.aside>
);
