import React, { useEffect, useRef, useState } from "react";
import type { Location } from "../../types";

interface Props {
  locations: Location[];
  loading: boolean;
  onConfigure: (locationId: number) => void;
}

/**
 * Pre-login terminal setup gate (unchanged behaviour from the original
 * LoginScreen): pick the branch once, then persist it to this device.
 */
export const BranchSetup: React.FC<Props> = ({ locations, loading, onConfigure }) => {
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [menuOpen]);

  const activeLocations = locations.filter((location) => location.is_active);
  const resolvedId =
    selectedLocationId ||
    String(activeLocations.find((location) => location.is_default)?.id ?? activeLocations[0]?.id ?? "");
  const selectedLocation = activeLocations.find((location) => String(location.id) === resolvedId);

  return (
    <div className="login-setup">
      <div className="login-setup-card">
        <div className="login-brand-tile" style={{ margin: "0 auto 1.1rem" }}>
          <svg width="30" height="30" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="10" y="19" width="21" height="18" rx="4" />
            <path d="M31 23c5.2 0 7.2 3.6 5.4 6.6-1.7 2.7-5.4 2.8-5.4 2.8" />
          </svg>
        </div>

        <p className="login-label" style={{ marginBottom: "0.5rem" }}>
          Terminal setup
        </p>
        <h1 className="login-title" style={{ marginBottom: "0.6rem" }}>
          Choose this branch
        </h1>
        <p className="login-helper" style={{ marginBottom: "1.5rem", maxWidth: 330 }}>
          Set this device&apos;s branch once. Managers can switch branches later; staff accounts
          remain locked to their assigned branch.
        </p>

        {loading ? (
          <p className="login-helper">Loading branches&hellip;</p>
        ) : activeLocations.length === 0 ? (
          <p className="login-helper" style={{ color: "var(--login-danger)" }}>
            No active branches are configured. Ask a manager to add one.
          </p>
        ) : (
          <>
            <div ref={menuRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setMenuOpen(false);
                  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    setMenuOpen(true);
                  }
                }}
                className="login-select"
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", textAlign: "left" }}
              >
                <span className="truncate">{selectedLocation?.name ?? "Select a branch"}</span>
                <span aria-hidden="true" style={{ color: "var(--login-accent)", transform: menuOpen ? "rotate(180deg)" : undefined, transition: "transform 200ms" }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </span>
              </button>

              {menuOpen && (
                <div
                  role="listbox"
                  aria-label="Choose branch"
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    top: "calc(100% + 8px)",
                    zIndex: 30,
                    overflow: "hidden",
                    padding: 6,
                    border: "1px solid var(--login-border)",
                    borderRadius: 14,
                    background: "var(--login-surface-elevated)",
                    boxShadow: "var(--login-shadow-card)",
                  }}
                >
                  {activeLocations.map((location) => {
                    const isSelected = String(location.id) === resolvedId;
                    return (
                      <button
                        key={location.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          setSelectedLocationId(String(location.id));
                          setMenuOpen(false);
                        }}
                        className="login-select"
                        style={{
                          minHeight: 44,
                          marginBottom: 4,
                          border: "1px solid",
                          borderColor: isSelected ? "var(--login-accent-line)" : "transparent",
                          background: isSelected ? "var(--login-accent-soft)" : "transparent",
                          color: isSelected ? "var(--login-accent)" : "var(--login-text-secondary)",
                          textAlign: "left",
                        }}
                      >
                        {location.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              className="login-setup-button"
              onClick={() => onConfigure(Number(resolvedId))}
              disabled={!resolvedId}
            >
              Save terminal branch
            </button>
          </>
        )}
      </div>
    </div>
  );
};
