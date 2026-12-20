import { Component, useEffect, lazy, Suspense } from "react";
import type { ReactNode } from "react";
import { HashRouter, Routes, Route, Link, useLocation } from "react-router-dom";
import { trackPageView } from "./analytics.ts";
import { setTheme, useTheme } from "./theme.ts";
import { About } from "./pages/About.tsx";
import { Home } from "./pages/Home.tsx";

// Chart-heavy pages (ECharts) are split out so the map loads fast.
const SchoolDetail = lazy(() => import("./pages/SchoolDetail.tsx").then((m) => ({ default: m.SchoolDetail })));
const Compare = lazy(() => import("./pages/Compare.tsx").then((m) => ({ default: m.Compare })));
const ComparePicker = lazy(() => import("./pages/ComparePicker.tsx").then((m) => ({ default: m.ComparePicker })));
import { MapHome } from "./pages/MapHome.tsx";

function NavHeader() {
  const location = useLocation();
  const path = location.pathname;
  const navClass = (active: boolean) => `nav-link${active ? " nav-link--active" : ""}`;

  return (
    <header className="site-header">
      <Link to="/" className="site-title" aria-label="Förskoleenkäten Göteborg – startsida">
        <LogoMark />
        <h1>
          Förskole<em>enkäten</em>
          <span className="site-title__city"> Göteborg</span>
        </h1>
      </Link>
      <nav className="site-nav">
        <Link to="/" className={navClass(path === "/")} aria-current={path === "/" ? "page" : undefined}>
          Karta
        </Link>
        <Link to="/browse" className={navClass(path === "/browse")} aria-current={path === "/browse" ? "page" : undefined}>
          Bläddra
        </Link>
        <Link to="/om" className={navClass(path === "/om")} aria-current={path === "/om" ? "page" : undefined}>
          Om
        </Link>
      </nav>
      <div className="site-header__meta">
        <a
          className="site-source"
          href="https://enkater.goteborg.se/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Källa: Göteborgs Regionen / Institutet för kvalitetsindikatorer
        </a>
        <ThemeToggle />
        <a
          className="site-github icon-button"
          href="https://github.com/PalleKarlsson/forskoleenkaten-gbg"
          target="_blank"
          rel="noopener noreferrer"
          title="GitHub"
          aria-label="Källkod på GitHub"
        >
          <svg height="18" width="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
          </svg>
        </a>
      </div>
    </header>
  );
}

/** A small house whose window is a speech bubble: preschool + parents' voices. */
function LogoMark() {
  return (
    <svg className="site-title__mark" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M4 14.5 16 4l12 10.5V27a1.5 1.5 0 0 1-1.5 1.5h-21A1.5 1.5 0 0 1 4 27z" fill="var(--accent)" />
      <path
        d="M11 14.5h10a2 2 0 0 1 2 2v4.2a2 2 0 0 1-2 2h-4.6l-3.4 2.8v-2.8H11a2 2 0 0 1-2-2v-4.2a2 2 0 0 1 2-2z"
        fill="var(--surface)"
      />
      <circle cx="13" cy="18.6" r="1.1" fill="var(--accent)" />
      <circle cx="16" cy="18.6" r="1.1" fill="var(--accent)" />
      <circle cx="19" cy="18.6" r="1.1" fill="var(--accent)" />
    </svg>
  );
}

function ThemeToggle() {
  const mode = useTheme();
  const next = mode === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="icon-button"
      onClick={() => setTheme(next)}
      title={next === "dark" ? "Mörkt läge" : "Ljust läge"}
      aria-label={next === "dark" ? "Byt till mörkt läge" : "Byt till ljust läge"}
    >
      {mode === "dark" ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
        </svg>
      )}
    </button>
  );
}

function PageViewTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    trackPageView(pathname);
    window.scrollTo(0, 0); // new page starts at the top (HashRouter doesn't restore)
  }, [pathname]);
  return null;
}

/** Keeps a crash in one page from blanking the whole site. */
class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="page" style={{ textAlign: "center", paddingTop: 64 }}>
        <h2>Något gick fel</h2>
        <p style={{ color: "var(--muted)" }}>Sidan kunde inte visas. Prova att ladda om, eller gå tillbaka till kartan.</p>
        <p>
          <Link to="/" className="btn">Till kartan</Link>
        </p>
      </div>
    );
  }
}

function NotFound() {
  return (
    <div className="page" style={{ textAlign: "center", paddingTop: 64 }}>
      <h2>Sidan finns inte</h2>
      <p style={{ color: "var(--muted)" }}>Länken kan vara felskriven eller gammal.</p>
      <p style={{ display: "flex", gap: 8, justifyContent: "center" }}>
        <Link to="/" className="btn">Till kartan</Link>
        <Link to="/browse" className="btn">Bläddra bland förskolor</Link>
      </p>
    </div>
  );
}

function RoutedContent() {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary resetKey={pathname}>
      <Suspense fallback={<p className="page" style={{ color: "var(--muted)" }}>Laddar…</p>}>
        <Routes>
          <Route path="/" element={<MapHome />} />
          <Route path="/browse" element={<Home />} />
          <Route path="/school/:id" element={<SchoolDetail />} />
          <Route path="/compare/build" element={<ComparePicker />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/om" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

function DataNotice() {
  return (
    <aside className="data-notice" aria-label="Om uppgifterna">
      Uppgifterna har tolkats automatiskt från PDF/XLS-rapporter och kan innehålla fel.{" "}
      <a
        href="https://github.com/PalleKarlsson/forskoleenkaten-gbg/issues/new?template=data_error.md"
        target="_blank"
        rel="noopener noreferrer"
      >
        Rapportera ett datafel
      </a>
    </aside>
  );
}

export function App() {
  return (
    <HashRouter>
      <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <PageViewTracker />
      <NavHeader />
      <DataNotice />
      <main style={{ flex: 1, position: "relative", minWidth: 0 }}>
        <RoutedContent />
      </main>
      </div>
    </HashRouter>
  );
}
