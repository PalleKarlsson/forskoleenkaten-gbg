import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import { loadIndex } from "../data/client.ts";
import type { Index, SchoolEntry } from "../data/client.ts";
import { haversineKm } from "../utils/geo.ts";
import { useAddressSearch } from "../hooks/useAddressSearch.ts";

const GOTHENBURG_CENTER: [number, number] = [57.7089, 11.9746];
const DEFAULT_ZOOM = 12;

/** Five bands from lowest to highest, relative to the selected year's schools. */
const BAND_COLORS = ["var(--danger)", "#f0883e", "#d29922", "#9cc94b", "var(--good)"];
const NO_DATA_COLOR = "var(--faint)";

/**
 * Most schools score high in absolute terms (median ~83/100), so a fixed
 * threshold paints nearly every marker green. Colour by percentile instead.
 */
/** Share of the year's schools scoring strictly lower (0..1), or null without data. */
function percentileRank(value: number | null, sorted: number[]): number | null {
  if (value === null || sorted.length === 0) return null;
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo / sorted.length;
}

function percentileColor(value: number | null, sorted: number[]): string {
  const pct = percentileRank(value, sorted);
  if (pct === null) return NO_DATA_COLOR;
  return BAND_COLORS[Math.min(BAND_COLORS.length - 1, Math.floor(pct * BAND_COLORS.length))];
}

const iconCache = new Map<string, L.DivIcon>();
function schoolIcon(color: string): L.DivIcon {
  let icon = iconCache.get(color);
  if (!icon) {
    icon = L.divIcon({
      className: "",
      html: `<div class="school-dot" style="background:${color}"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      popupAnchor: [0, -10],
    });
    iconCache.set(color, icon);
  }
  return icon;
}

const userIcon = L.divIcon({
  className: "",
  html: `<div class="user-dot"></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

function MapController({ center, zoom }: { center: [number, number] | null; zoom?: number }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.flyTo(center, zoom ?? 14, { duration: 0.8 });
    }
  }, [center, zoom, map]);
  return null;
}

// Standard OSM tiles, tinted per theme with CSS filters (.leaflet-tile-pane in index.css)
const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

type Suggestion =
  | { kind: "school"; label: string; sub: string; school: SchoolEntry }
  | { kind: "address"; label: string; lat: number; lng: number };

export function MapHome() {
  const [index, setIndex] = useState<Index | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const urlYear = Number(searchParams.get("ar")) || null;
  const [latestYear, setLatestYear] = useState<number | null>(null);
  const selectedYear = urlYear ?? latestYear;
  const setSelectedYear = (year: number) =>
    setSearchParams(year === latestYear ? {} : { ar: String(year) }, { replace: true });
  const [error, setError] = useState<string | null>(null);
  const [addressInput, setAddressInput] = useState("");
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [flyTarget, setFlyTarget] = useState<[number, number] | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showNearby, setShowNearby] = useState(false);
  const [showNoCoords, setShowNoCoords] = useState(false);

  const { results: addressResults, loading: addressLoading } = useAddressSearch(addressInput);

  useEffect(() => {
    loadIndex()
      .then((data) => {
        setIndex(data);
        const latest = Math.max(...data.schools.map((s) => s.year));
        if (Number.isFinite(latest)) setLatestYear(latest);
      })
      .catch((err) => setError(err.message));
  }, []);

  const yearSchools = useMemo(() => {
    if (!index || !selectedYear) return [];
    return index.schools.filter((s) => s.year === selectedYear);
  }, [index, selectedYear]);

  const schoolsWithCoords = useMemo(
    () => yearSchools.filter((s) => s.lat != null && s.lng != null),
    [yearSchools],
  );

  const sortedScores = useMemo(
    () =>
      yearSchools
        .map((s) => s.avgNormalized)
        .filter((v): v is number => v != null)
        .sort((a, b) => a - b),
    [yearSchools],
  );

  const schoolsWithoutCoords = useMemo(
    () => yearSchools.filter((s) => s.lat == null || s.lng == null),
    [yearSchools],
  );

  const nearbySchools = useMemo(() => {
    if (!userLocation) return [];
    return schoolsWithCoords
      .map((s) => ({
        ...s,
        distance: haversineKm(userLocation.lat, userLocation.lng, s.lat!, s.lng!),
      }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 20);
  }, [userLocation, schoolsWithCoords]);

  const markerRefs = useRef(new Map<number, L.Marker>());
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [locating, setLocating] = useState(false);

  const handleAddressSelect = useCallback(
    (lat: number, lng: number) => {
      setUserLocation({ lat, lng });
      setFlyTarget([lat, lng]);
      setShowSuggestions(false);
      setShowNearby(true);
    },
    [],
  );

  const focusSchool = useCallback((s: SchoolEntry) => {
    if (s.lat == null || s.lng == null) return;
    setShowSuggestions(false);
    setFlyTarget([s.lat, s.lng]);
    // open the popup once the fly animation has (mostly) finished
    setTimeout(() => markerRefs.current.get(s.id)?.openPopup(), 850);
  }, []);

  const locateMe = useCallback(() => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        handleAddressSelect(pos.coords.latitude, pos.coords.longitude);
      },
      () => setLocating(false),
      { enableHighAccuracy: false, timeout: 10000 },
    );
  }, [handleAddressSelect]);

  // Schools matching the query by name (instant), then geocoded addresses
  const suggestions: Suggestion[] = useMemo(() => {
    const q = addressInput.trim().toLowerCase();
    const schoolHits: Suggestion[] =
      q.length >= 2
        ? schoolsWithCoords
            .filter((s) => s.name.toLowerCase().includes(q))
            .slice(0, 5)
            .map((s) => ({ kind: "school", label: s.name, sub: s.areaName, school: s }))
        : [];
    const addressHits: Suggestion[] = addressResults.map((r) => ({ kind: "address", label: r.displayName, lat: r.lat, lng: r.lng }));
    return [...schoolHits, ...addressHits];
  }, [addressInput, schoolsWithCoords, addressResults]);

  const choose = (sg: Suggestion) => {
    if (sg.kind === "school") focusSchool(sg.school);
    else handleAddressSelect(sg.lat, sg.lng);
  };

  if (error) {
    return (
      <div className="page" style={{ textAlign: "center" }}>
        <h2>Kunde inte ladda data</h2>
        <p style={{ color: "var(--danger)" }}>{error}</p>
      </div>
    );
  }

  if (!index) return <p className="page" style={{ color: "var(--muted)" }}>Laddar karta…</p>;

  const years = index.years.filter((y) => index.schools.some((s) => s.year === y.year));

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {/* Search & controls overlay */}
      <div className="map-controls">
        <div className="map-search">
          <div className="map-overlay search-box">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={addressInput}
              onChange={(e) => {
                setAddressInput(e.target.value);
                setShowSuggestions(true);
                setActiveSuggestion(-1);
              }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
              onKeyDown={(e) => {
                if (!suggestions.length) return;
                if (e.key === "ArrowDown") { e.preventDefault(); setActiveSuggestion((i) => Math.min(suggestions.length - 1, i + 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setActiveSuggestion((i) => Math.max(0, i - 1)); }
                else if (e.key === "Enter") { e.preventDefault(); choose(suggestions[Math.max(0, activeSuggestion)]); }
                else if (e.key === "Escape") setShowSuggestions(false);
              }}
              placeholder="Sök adress eller förskola…"
              aria-label="Sök adress eller förskola"
              aria-autocomplete="list"
              aria-expanded={showSuggestions && suggestions.length > 0}
            />
            <button
              type="button"
              className="locate-button"
              onClick={locateMe}
              title="Visa förskolor nära mig"
              aria-label="Visa förskolor nära min position"
              disabled={locating}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3.5" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
              </svg>
              <span>{locating ? "Söker…" : "Nära mig"}</span>
            </button>
          </div>
          {showSuggestions && (suggestions.length > 0 || addressLoading) && (
            <ul className="map-overlay suggestions" role="listbox">
              {suggestions.map((sg, i) => (
                <li
                  key={`${sg.kind}-${i}`}
                  role="option"
                  aria-selected={i === activeSuggestion}
                  className={i === activeSuggestion ? "active" : undefined}
                  onMouseDown={(e) => { e.preventDefault(); choose(sg); }}
                  onMouseEnter={() => setActiveSuggestion(i)}
                >
                  <span className={`suggestion-kind suggestion-kind--${sg.kind}`}>{sg.kind === "school" ? "Förskola" : "Adress"}</span>
                  <span className="suggestion-label">
                    {sg.label}
                    {sg.kind === "school" && <span className="suggestion-sub"> · {sg.sub}</span>}
                  </span>
                </li>
              ))}
              {addressLoading && <li className="suggestion-loading">Söker adresser…</li>}
            </ul>
          )}
        </div>

        <select
          className="map-overlay year-select"
          value={selectedYear ?? ""}
          onChange={(e) => setSelectedYear(Number(e.target.value))}
          aria-label="Välj år"
        >
          {years.map((y) => (
            <option key={y.year} value={y.year}>
              {y.year}
            </option>
          ))}
        </select>

        <div className="map-overlay legend" title="Färg efter placering bland årets förskolor (femtedelar av snittbetyget)">
          <span>Lägre</span>
          <span className="legend-scale">
            {BAND_COLORS.map((c) => (
              <span key={c} style={{ background: c }} />
            ))}
          </span>
          <span>Högre</span>
          <span className="legend-sep" />
          <span className="legend-nodata" style={{ background: NO_DATA_COLOR }} />
          <span>Ingen data</span>
        </div>
      </div>

      {/* Map */}
      <MapContainer center={GOTHENBURG_CENTER} zoom={DEFAULT_ZOOM} style={{ position: "absolute", inset: 0 }}>
        <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} maxZoom={19} />
        <MapController center={flyTarget} />

        {schoolsWithCoords.map((s) => {
          const pct = percentileRank(s.avgNormalized ?? null, sortedScores);
          const color = percentileColor(s.avgNormalized ?? null, sortedScores);
          return (
            <Marker
              key={s.id}
              position={[s.lat!, s.lng!]}
              icon={schoolIcon(color)}
              ref={(m) => {
                if (m) markerRefs.current.set(s.id, m);
                else markerRefs.current.delete(s.id);
              }}
            >
              <Popup>
                <div className="popup">
                  <div className="popup-area">{s.areaName}</div>
                  <div className="popup-name">{s.name}</div>
                  {s.avgMean !== null && (
                    <div className="popup-score">
                      <span className="popup-dot" style={{ background: color }} />
                      <strong>{s.avgMean.toFixed(2)}</strong>
                      <span className="popup-muted">snitt (1–5)</span>
                      {s.respondents != null && <span className="popup-muted">· {s.respondents} svar</span>}
                    </div>
                  )}
                  {pct !== null && (
                    <div className="popup-muted">
                      Högre snitt än {Math.round(pct * 100)} % av förskolorna {selectedYear}
                    </div>
                  )}
                  {userLocation && (
                    <div className="popup-muted">
                      {haversineKm(userLocation.lat, userLocation.lng, s.lat!, s.lng!).toFixed(1)} km bort
                    </div>
                  )}
                  {s.reportId && (
                    <Link to={`/school/${s.reportId}`} className="popup-link">
                      Visa resultat →
                    </Link>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}

        {userLocation && (
          <Marker position={[userLocation.lat, userLocation.lng]} icon={userIcon}>
            <Popup>Din plats</Popup>
          </Marker>
        )}
      </MapContainer>

      {/* Nearby panel */}
      {showNearby && nearbySchools.length > 0 && (
        <div className="map-overlay map-panel nearby">
          <div className="nearby-head">
            <strong>Närmaste förskolor</strong>
            <button type="button" className="icon-button" onClick={() => setShowNearby(false)} aria-label="Stäng listan">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <ol className="nearby-list">
            {nearbySchools.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => focusSchool(s)}>
                  <span className="popup-dot" style={{ background: percentileColor(s.avgNormalized ?? null, sortedScores) }} />
                  <span className="nearby-main">
                    <span className="nearby-name">{s.name}</span>
                    <span className="nearby-sub">
                      {s.areaName}
                      {s.avgMean !== null && ` · snitt ${s.avgMean.toFixed(2)}`}
                    </span>
                  </span>
                  <span className="nearby-dist">{s.distance.toFixed(1)} km</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Schools without coordinates */}
      {schoolsWithoutCoords.length > 0 && !showNearby && (
        <div className="map-overlay no-coords">
          <button type="button" className="no-coords-toggle" onClick={() => setShowNoCoords(!showNoCoords)} aria-expanded={showNoCoords}>
            {schoolsWithoutCoords.length} {schoolsWithoutCoords.length === 1 ? "förskola" : "förskolor"} saknas på kartan
            <span aria-hidden="true">{showNoCoords ? "▾" : "▸"}</span>
          </button>
          {showNoCoords && (
            <ul>
              {schoolsWithoutCoords.map((s) => (
                <li key={s.id}>
                  {s.reportId ? <Link to={`/school/${s.reportId}`}>{s.name}</Link> : <span>{s.name}</span>}
                  <span className="popup-muted"> · {s.areaName}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
