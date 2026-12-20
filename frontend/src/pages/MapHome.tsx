import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import { loadIndex } from "../data/client.ts";
import type { Index, SchoolEntry } from "../data/client.ts";
import { haversineKm } from "../utils/geo.ts";
import { BAND_COLORS, NO_DATA_COLOR, percentileColor, percentileRank } from "../utils/score.ts";
import { useAddressSearch } from "../hooks/useAddressSearch.ts";

const GOTHENBURG_CENTER: [number, number] = [57.7089, 11.9746];
const DEFAULT_ZOOM = 12;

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

type SchoolType = "alla" | "kommunal" | "fristaende";

/** Independent (non-municipal) preschools are filed under a "Fristående …" area. */
function isFristaende(s: SchoolEntry): boolean {
  return /fristående/i.test(s.areaName);
}

type Suggestion =
  | { kind: "school"; label: string; sub: string; school: SchoolEntry }
  | { kind: "address"; label: string; lat: number; lng: number };

export function MapHome() {
  const [index, setIndex] = useState<Index | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const urlYear = Number(searchParams.get("ar")) || null;
  const [latestYear, setLatestYear] = useState<number | null>(null);
  const selectedYear = urlYear ?? latestYear;
  const typeParam = searchParams.get("typ");
  const schoolType: SchoolType = typeParam === "kommunal" || typeParam === "fristaende" ? typeParam : "alla";
  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  };
  const setSelectedYear = (year: number) => updateParams({ ar: year === latestYear ? null : String(year) });
  const setSchoolType = (t: SchoolType) => updateParams({ typ: t === "alla" ? null : t });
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

  // Colours rank a school among all of the year's schools, whatever the filter
  const shownSchools = useMemo(
    () => (schoolType === "alla" ? yearSchools : yearSchools.filter((s) => isFristaende(s) === (schoolType === "fristaende"))),
    [yearSchools, schoolType],
  );

  const schoolsWithCoords = useMemo(
    () => shownSchools.filter((s) => s.lat != null && s.lng != null),
    [shownSchools],
  );

  // Preschools sharing one point (same building, or an approximate geocode) would
  // hide each other: fan them out on a ~25 m circle so every marker is clickable
  const markerPos = useMemo(() => {
    const groups = new Map<string, SchoolEntry[]>();
    for (const s of schoolsWithCoords) {
      const k = `${s.lat!.toFixed(5)},${s.lng!.toFixed(5)}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(s);
    }
    const pos = new Map<number, [number, number]>();
    for (const list of groups.values()) {
      list.forEach((s, i) => {
        if (list.length === 1) return pos.set(s.id, [s.lat!, s.lng!]);
        const a = (2 * Math.PI * i) / list.length;
        const r = 0.00022; // ≈ 25 m
        pos.set(s.id, [s.lat! + r * Math.sin(a), s.lng! + (r * Math.cos(a)) / Math.cos((s.lat! * Math.PI) / 180)]);
      });
    }
    return pos;
  }, [schoolsWithCoords]);

  const sortedScores = useMemo(
    () =>
      yearSchools
        .map((s) => s.avgNormalized)
        .filter((v): v is number => v != null)
        .sort((a, b) => a - b),
    [yearSchools],
  );

  const schoolsWithoutCoords = useMemo(
    () => shownSchools.filter((s) => s.lat == null || s.lng == null),
    [shownSchools],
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
            .map((s) => ({
              s,
              alias: s.name.toLowerCase().includes(q) ? null : index?.aliases?.[s.id]?.find((a) => a.toLowerCase().includes(q)),
            }))
            .filter(({ s, alias }) => alias || s.name.toLowerCase().includes(q))
            .slice(0, 5)
            .map(({ s, alias }) => ({
              kind: "school",
              label: s.name,
              sub: alias ? `Tidigare ”${alias}” · ${s.areaName}` : s.areaName,
              school: s,
            }))
        : [];
    const addressHits: Suggestion[] = addressResults.map((r) => ({ kind: "address", label: r.displayName, lat: r.lat, lng: r.lng }));
    return [...schoolHits, ...addressHits];
  }, [addressInput, schoolsWithCoords, addressResults, index]);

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
              role="combobox"
              aria-controls="map-suggestions"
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
            <ul id="map-suggestions" className="map-overlay suggestions" role="listbox">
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

        <select
          className="map-overlay year-select"
          value={schoolType}
          onChange={(e) => setSchoolType(e.target.value as SchoolType)}
          aria-label="Visa kommunala eller fristående förskolor"
        >
          <option value="alla">Alla förskolor</option>
          <option value="kommunal">Kommunala</option>
          <option value="fristaende">Fristående</option>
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
              position={markerPos.get(s.id) ?? [s.lat!, s.lng!]}
              icon={schoolIcon(color)}
              title={s.name}
              alt={s.name}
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
                      <span className="popup-muted">snitt ({(s.scale ?? "1-5").replace("-", "–")})</span>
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
