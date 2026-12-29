import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import { loadIndex, loadRegistry } from "../data/client.ts";
import type { Index, RegistryEntry, SchoolEntry } from "../data/client.ts";
import { haversineKm } from "../utils/geo.ts";
import { buildPins, isFristaende, OLDER_RESULT_YEARS } from "../utils/pins.ts";
import type { Pin } from "../utils/pins.ts";
import { BAND_COLORS, NO_DATA_COLOR, percentileColor, percentileRank } from "../utils/score.ts";
import { useAddressSearch } from "../hooks/useAddressSearch.ts";

const GOTHENBURG_CENTER: [number, number] = [57.7089, 11.9746];
const DEFAULT_ZOOM = 12;

const iconCache = new Map<string, L.DivIcon>();
/** current: filled dot; older: ring in the colour of its latest result; none: small gray dot */
function schoolIcon(color: string, kind: Pin["kind"]): L.DivIcon {
  const key = `${kind}|${color}`;
  let icon = iconCache.get(key);
  if (!icon) {
    const style = kind === "older" ? `border-color:${color}` : `background:${color}`;
    icon = L.divIcon({
      className: "",
      html: `<div class="school-dot school-dot--${kind}" style="${style}"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      popupAnchor: [0, -10],
    });
    iconCache.set(key, icon);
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

type Suggestion =
  | { kind: "school"; label: string; sub: string; pin: Pin }
  | { kind: "address"; label: string; lat: number; lng: number };

const PIN_ORDER: Record<Pin["kind"], number> = { current: 0, older: 1, none: 2 };

/** " · resultat från 2025" / " · ingen enkät" — empty for this year's results */
function pinNote(p: Pin, selectedYear: number | null): string {
  if (p.kind === "older") return ` · resultat från ${p.school.year}`;
  if (p.kind === "none") return " · inga enkätresultat";
  return p.school.year === selectedYear ? "" : ` · ${p.school.year}`;
}

function SchoolPopup({
  school: s,
  color,
  selectedYear,
  sorted,
  distanceKm,
}: {
  school: SchoolEntry;
  color: string;
  selectedYear: number | null;
  sorted: number[];
  distanceKm: number | null;
}) {
  const older = s.year !== selectedYear;
  const pct = percentileRank(s.avgNormalized ?? null, sorted);
  return (
    <div className="popup">
      <div className="popup-area">{s.areaName}</div>
      <div className="popup-name">{s.name}</div>
      {older && (
        <div className="popup-older">
          Inget resultat {selectedYear} – visar {s.year}
        </div>
      )}
      {s.avgMean !== null && (
        <div className="popup-score">
          <span className={`popup-dot${older ? " popup-dot--older" : ""}`} style={older ? { borderColor: color } : { background: color }} />
          <strong>{s.avgMean.toFixed(2)}</strong>
          <span className="popup-muted">snitt ({(s.scale ?? "1-5").replace("-", "–")})</span>
          {s.respondents != null && <span className="popup-muted">· {s.respondents} svar</span>}
        </div>
      )}
      {pct !== null && (
        <div className="popup-muted">
          Högre snitt än {Math.round(pct * 100)} % av förskolorna {s.year}
        </div>
      )}
      {distanceKm !== null && <div className="popup-muted">{distanceKm.toFixed(1)} km bort</div>}
      {s.reportId && (
        <Link to={`/school/${s.reportId}`} className="popup-link">
          {older ? `Visa resultat ${s.year} →` : "Visa resultat →"}
        </Link>
      )}
    </div>
  );
}

export function MapHome() {
  const [index, setIndex] = useState<Index | null>(null);
  const [registry, setRegistry] = useState<RegistryEntry[]>([]);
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
    loadRegistry().then(setRegistry).catch(() => setRegistry([]));
  }, []);

  const yearSchools = useMemo(() => {
    if (!index || !selectedYear) return [];
    return index.schools.filter((s) => s.year === selectedYear);
  }, [index, selectedYear]);

  const matchesType = useCallback(
    (fristaende: boolean) => schoolType === "alla" || fristaende === (schoolType === "fristaende"),
    [schoolType],
  );

  const pins = useMemo(
    () => (index && selectedYear && latestYear ? buildPins(index.schools, registry, selectedYear, latestYear) : []),
    [index, registry, selectedYear, latestYear],
  );
  const shownPins = useMemo(() => pins.filter((p) => matchesType(p.fristaende)), [pins, matchesType]);

  // Preschools sharing one point (same building, or an approximate geocode) would
  // hide each other: fan them out on a ~25 m circle so every marker is clickable
  const markerPos = useMemo(() => {
    const groups = new Map<string, Pin[]>();
    for (const p of shownPins) {
      const k = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(p);
    }
    const pos = new Map<string, [number, number]>();
    for (const list of groups.values()) {
      list.forEach((p, i) => {
        if (list.length === 1) return pos.set(p.key, [p.lat, p.lng]);
        const a = (2 * Math.PI * i) / list.length;
        const r = 0.00022; // ≈ 25 m
        pos.set(p.key, [p.lat + r * Math.sin(a), p.lng + (r * Math.cos(a)) / Math.cos((p.lat * Math.PI) / 180)]);
      });
    }
    return pos;
  }, [shownPins]);

  // Colours rank a school among all schools of the year its result is from, whatever the filter
  const sortedByYear = useMemo(() => {
    const m = new Map<number, number[]>();
    for (const s of index?.schools ?? []) {
      if (s.avgNormalized == null) continue;
      if (!m.has(s.year)) m.set(s.year, []);
      m.get(s.year)!.push(s.avgNormalized);
    }
    for (const v of m.values()) v.sort((a, b) => a - b);
    return m;
  }, [index]);

  const pinColor = useCallback(
    (p: Pin) => (p.kind === "none" ? NO_DATA_COLOR : percentileColor(p.school.avgNormalized ?? null, sortedByYear.get(p.school.year) ?? [])),
    [sortedByYear],
  );

  const schoolsWithoutCoords = useMemo(
    () => yearSchools.filter((s) => (s.lat == null || s.lng == null) && matchesType(isFristaende(s))),
    [yearSchools, matchesType],
  );

  const nearbySchools = useMemo(() => {
    if (!userLocation) return [];
    return shownPins
      .map((p) => ({ pin: p, distance: haversineKm(userLocation.lat, userLocation.lng, p.lat, p.lng) }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 20);
  }, [userLocation, shownPins]);

  const markerRefs = useRef(new Map<string, L.Marker>());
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

  const focusPin = useCallback((p: Pin) => {
    setShowSuggestions(false);
    setFlyTarget([p.lat, p.lng]);
    // open the popup once the fly animation has (mostly) finished
    setTimeout(() => markerRefs.current.get(p.key)?.openPopup(), 850);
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
        ? shownPins
            .map((p) => ({
              p,
              alias: p.name.toLowerCase().includes(q) || p.kind === "none" ? null : index?.aliases?.[p.school.id]?.find((a) => a.toLowerCase().includes(q)),
            }))
            .filter(({ p, alias }) => alias || p.name.toLowerCase().includes(q))
            // this year's results first, then older results, then preschools without any
            .sort((a, b) => PIN_ORDER[a.p.kind] - PIN_ORDER[b.p.kind])
            .slice(0, 5)
            .map(({ p, alias }) => {
              const where = p.kind === "none" ? p.reg.address : p.school.areaName;
              const sub = alias ? `Tidigare ”${alias}” · ${where}` : where;
              return { kind: "school", label: p.name, sub: `${sub}${pinNote(p, selectedYear)}`, pin: p };
            })
        : [];
    const addressHits: Suggestion[] = addressResults.map((r) => ({ kind: "address", label: r.displayName, lat: r.lat, lng: r.lng }));
    return [...schoolHits, ...addressHits];
  }, [addressInput, shownPins, addressResults, index, selectedYear]);

  const choose = (sg: Suggestion) => {
    if (sg.kind === "school") focusPin(sg.pin);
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
          <span className="legend-older" title={`Inget resultat ${selectedYear ?? ""} – färgen visar senaste resultatet (högst ${OLDER_RESULT_YEARS} år gammalt)`} />
          <span>Äldre resultat</span>
          <span className="legend-nodata" style={{ background: NO_DATA_COLOR }} title="Inga publicerade enkätresultat" />
          <span>Ingen data</span>
        </div>
      </div>

      {/* Map */}
      <MapContainer center={GOTHENBURG_CENTER} zoom={DEFAULT_ZOOM} style={{ position: "absolute", inset: 0 }}>
        <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} maxZoom={19} />
        <MapController center={flyTarget} />

        {shownPins.map((p) => {
          const color = pinColor(p);
          return (
            <Marker
              key={p.key}
              position={markerPos.get(p.key) ?? [p.lat, p.lng]}
              icon={schoolIcon(color, p.kind)}
              title={p.name}
              alt={p.name}
              zIndexOffset={p.kind === "current" ? 200 : p.kind === "older" ? 100 : 0}
              ref={(m) => {
                if (m) markerRefs.current.set(p.key, m);
                else markerRefs.current.delete(p.key);
              }}
            >
              <Popup autoPanPaddingTopLeft={[16, 150]}>
                {p.kind === "none" ? (
                  <div className="popup">
                    <div className="popup-area">{p.fristaende ? "Fristående förskola" : "Kommunal förskola"}</div>
                    <div className="popup-name">{p.name}</div>
                    {p.reg.address && <div className="popup-muted">{p.reg.address}</div>}
                    <div className="popup-score">
                      <span className="popup-dot" style={{ background: color }} />
                      <span>Inga publicerade enkätresultat</span>
                    </div>
                    {userLocation && (
                      <div className="popup-muted">
                        {haversineKm(userLocation.lat, userLocation.lng, p.lat, p.lng).toFixed(1)} km bort
                      </div>
                    )}
                    {p.lastSchool?.reportId && (
                      <Link to={`/school/${p.lastSchool.reportId}`} className="popup-link">
                        Senaste resultat ({p.lastSchool.year}) →
                      </Link>
                    )}
                    <div className="popup-source">Från SCB:s förskoleregister</div>
                  </div>
                ) : (
                  <SchoolPopup
                    school={p.school}
                    color={color}
                    selectedYear={selectedYear}
                    sorted={sortedByYear.get(p.school.year) ?? []}
                    distanceKm={userLocation ? haversineKm(userLocation.lat, userLocation.lng, p.lat, p.lng) : null}
                  />
                )}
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
            {nearbySchools.map(({ pin: p, distance }) => (
              <li key={p.key}>
                <button type="button" onClick={() => focusPin(p)}>
                  <span
                    className={`popup-dot popup-dot--${p.kind}`}
                    style={p.kind === "older" ? { borderColor: pinColor(p) } : { background: pinColor(p) }}
                  />
                  <span className="nearby-main">
                    <span className="nearby-name">{p.name}</span>
                    <span className="nearby-sub">
                      {p.kind === "none" ? p.reg.address : p.school.areaName}
                      {p.kind !== "none" && p.school.avgMean !== null && ` · snitt ${p.school.avgMean.toFixed(2)}`}
                      {pinNote(p, selectedYear)}
                    </span>
                  </span>
                  <span className="nearby-dist">{distance.toFixed(1)} km</span>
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
