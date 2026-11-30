import React, { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { NAV_SECTIONS, SETTINGS_SECTION, type AdminTab, type NavSection } from "./nav";

const STORAGE_KEY = "erlbrew_admin_nav_sections";

interface Props {
  activeTab: AdminTab;
  onSelect: (tab: AdminTab) => void;
}

/** Reads the persisted expand/collapse state. */
const readStoredState = (): Record<string, boolean> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const persist = (state: Record<string, boolean>) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable — collapse state simply is not persisted */
  }
};

/**
 * Collapsible, grouped admin navigation.
 *
 * - Sections: Sales, Operations, People, Cash, System + Settings.
 * - Single tan Lucide line-icon set (no multicolor icons).
 * - The active item uses a shared `layoutId` so the indicator slides.
 * - Expanded / collapsed state persists in localStorage.
 */
export const AdminSidebarNav: React.FC<Props> = ({ activeTab, onSelect }) => {
  const reduceMotion = useReducedMotion();
  const stored = readStoredState();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    NAV_SECTIONS.forEach((section) => {
      const containsActive = section.items.some((item) => item.value === activeTab);
      initial[section.id] = stored[section.id] ?? containsActive;
    });
    initial[SETTINGS_SECTION.id] = stored[SETTINGS_SECTION.id]
      ?? SETTINGS_SECTION.items.some((item) => item.value === activeTab);
    return initial;
  });

  useEffect(() => {
    persist(openSections);
  }, [openSections]);

  const toggle = useCallback((id: string) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const sections: NavSection[] = [...NAV_SECTIONS, SETTINGS_SECTION];

  return (
    <nav className="admin-nav" aria-label="Admin sections">
      {sections.map((section) => {
        const open = openSections[section.id] ?? false;
        const SectionIcon = section.icon;
        const containsActive = section.items.some((item) => item.value === activeTab);

        return (
          <div key={section.id} className={`admin-nav-group ${containsActive ? "has-active" : ""}`}>
            <button
              type="button"
              onClick={() => toggle(section.id)}
              aria-expanded={open}
              className={`admin-nav-group-head ${containsActive ? "is-current" : ""}`}
            >
              <SectionIcon size={15} strokeWidth={1.6} className="admin-nav-group-icon" />
              <span className="admin-nav-group-label">{section.label}</span>
              <motion.span
                animate={{ rotate: open ? 0 : -90 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="admin-nav-group-chevron"
                aria-hidden="true"
              >
                <ChevronDown size={14} strokeWidth={1.75} />
              </motion.span>
            </button>

            <AnimatePresence initial={false}>
              {open ? (
                <motion.div
                  key={`${section.id}-items`}
                  initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={reduceMotion ? undefined : { height: 0, opacity: 0 }}
                  transition={{ duration: reduceMotion ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="admin-nav-group-items"
                >
                  {section.items.map((item) => {
                    const active = item.value === activeTab;
                    const ItemIcon = item.icon;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => onSelect(item.value)}
                        aria-current={active ? "page" : undefined}
                        className={`admin-nav-item ${active ? "is-active" : ""}`}
                      >
                        {active ? (
                          <motion.span
                            layoutId="admin-nav-active"
                            className="admin-nav-active-bar"
                            transition={
                              reduceMotion
                                ? { duration: 0 }
                                : { type: "spring", stiffness: 520, damping: 40, mass: 0.7 }
                            }
                          />
                        ) : null}
                        <ItemIcon size={16} strokeWidth={1.6} className="admin-nav-item-icon" />
                        <span className="admin-nav-item-label">{item.label}</span>
                      </button>
                    );
                  })}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        );
      })}
    </nav>
  );
};
