import { useEffect, lazy, Suspense } from "react";
import { HashRouter, Routes, Route, Link, useLocation } from "react-router-dom";
import { trackPageView } from "./analytics.ts";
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
      <Link to="/" className="site-title">
        <h1>Förskoleenkäten Göteborg</h1>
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
        <a
          className="site-github"
          href="https://github.com/PalleKarlsson/forskoleenkaten-gbg"
          target="_blank"
          rel="noopener noreferrer"
          title="GitHub"
          aria-label="Källkod på GitHub"
        >
          <svg height="20" width="20" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
          </svg>
        </a>
      </div>
    </header>
  );
}

function PageViewTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    trackPageView(pathname);
  }, [pathname]);
  return null;
}

function DataNotice() {
  return (
    <div
      style={{
        padding: "6px 16px",
        background: "#1c2128",
        borderBottom: "1px solid #30363d",
        fontSize: 12,
        color: "#848d97",
        textAlign: "center",
      }}
    >
      Uppgifterna har tolkats automatiskt från PDF/XLS-rapporter och kan innehålla fel.
      {" "}
      <a
        href="https://github.com/PalleKarlsson/forskoleenkaten-gbg/issues/new?template=data_error.md"
        target="_blank"
        rel="noopener noreferrer"
        style={{ color: "#58a6ff", textDecoration: "none" }}
      >
        Rapportera ett datafel
      </a>
    </div>
  );
}

export function App() {
  return (
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <PageViewTracker />
      <NavHeader />
      <DataNotice />
      <main style={{ flex: 1, position: "relative", minWidth: 0 }}>
      <Suspense fallback={<p style={{ padding: 32, color: "#8b949e" }}>Laddar...</p>}>
      <Routes>
        <Route path="/" element={<MapHome />} />
        <Route path="/browse" element={<Home />} />
        <Route path="/school/:id" element={<SchoolDetail />} />
        <Route path="/compare/build" element={<ComparePicker />} />
        <Route path="/compare" element={<Compare />} />
        <Route path="/om" element={<About />} />
      </Routes>
      </Suspense>
      </main>
      </div>
    </HashRouter>
  );
}
