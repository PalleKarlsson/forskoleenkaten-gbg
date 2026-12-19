/**
 * Cookie-free visitor counting with GoatCounter (https://www.goatcounter.com).
 *
 * - No cookies, no localStorage, nothing stored on the visitor's device.
 * - GoatCounter does not store IP addresses; unique visits are estimated from
 *   a hash that rotates and is discarded.
 * - Disabled when GOATCOUNTER_CODE is empty, and count.js skips localhost.
 *
 * The site uses HashRouter, so GoatCounter's automatic page-load count would
 * record every page as "/". Instead we count each route change ourselves,
 * using the hash route as the path (e.g. "/school/311").
 */

/** Your GoatCounter site code: the "xxx" in https://xxx.goatcounter.com */
export const GOATCOUNTER_CODE = "forskoleenkaten-gbg";

interface GoatCounter {
  count: (vars: { path: string; title?: string; event?: boolean }) => void;
  no_onload?: boolean;
}

declare global {
  interface Window {
    goatcounter?: GoatCounter;
  }
}

let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    // Tell count.js not to count the initial load — we count routes ourselves.
    window.goatcounter = { ...(window.goatcounter ?? {}), no_onload: true } as GoatCounter;
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://gc.zgo.at/count.js";
    s.dataset.goatcounter = `https://${GOATCOUNTER_CODE}.goatcounter.com/count`;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("goatcounter failed to load"));
    document.head.appendChild(s);
  });
  return loading;
}

export function trackPageView(hashPath: string): void {
  if (!GOATCOUNTER_CODE || typeof window === "undefined") return;
  loadScript()
    .then(() => window.goatcounter?.count?.({ path: hashPath || "/", title: document.title }))
    .catch(() => {
      /* blocked by an ad blocker or offline — ignore */
    });
}
