import { useEffect, useState } from "react";

/**
 * Tracks `document.hidden`. Continuous animations (blobs, rings, float loops)
 * are paused while the tab is hidden so a back office browser tab or a
 * backgrounded kiosk does not burn CPU.
 */
export function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState<boolean>(() =>
    typeof document === "undefined" ? true : !document.hidden
  );

  useEffect(() => {
    const sync = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  return visible;
}
