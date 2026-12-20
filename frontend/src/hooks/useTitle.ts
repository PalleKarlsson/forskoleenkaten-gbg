import { useEffect } from "react";

const SITE = "Förskoleenkäten Göteborg";

/** Sets the tab title ("<title> – Förskoleenkäten Göteborg") while the page is shown. */
export function useTitle(title: string | null) {
  useEffect(() => {
    document.title = title ? `${title} – ${SITE}` : SITE;
    return () => {
      document.title = SITE;
    };
  }, [title]);
}
