import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { loadIndex } from "../data/client.ts";
import type { Index, SchoolEntry, AreaEntry } from "../data/client.ts";
import { SchoolSearch } from "../components/SchoolSearch.tsx";

export function Home() {
  const [index, setIndex] = useState<Index | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    loadIndex()
      .then((data) => {
        setIndex(data);
        const latest = Math.max(...data.schools.map((s) => s.year));
        if (Number.isFinite(latest)) setSelectedYear(latest);
      })
      .catch((err) => setError(err.message));
  }, []);

  const yearAreas = useMemo(() => {
    if (!index || !selectedYear) return [];
    // Hide summary/category areas that contain no schools ("Göteborg GR (total)")
    const withSchools = new Set(index.schools.map((s) => s.areaId));
    return index.areas.filter((a) => a.year === selectedYear && withSchools.has(a.id));
  }, [index, selectedYear]);

  // Only offer years that actually have school data
  const years = useMemo(() => {
    if (!index) return [];
    const withData = new Set(index.schools.map((s) => s.year));
    return index.years.filter((y) => withData.has(y.year));
  }, [index]);

  const yearSchools = useMemo(() => {
    if (!index || !selectedYear) return [];
    return index.schools.filter((s) => s.year === selectedYear);
  }, [index, selectedYear]);

  const schoolsByArea = useMemo(() => {
    const map = new Map<number, SchoolEntry[]>();
    for (const s of yearSchools) {
      if (!map.has(s.areaId)) map.set(s.areaId, []);
      map.get(s.areaId)!.push(s);
    }
    return map;
  }, [yearSchools]);

  if (error) {
    return (
      <div>
        <h2>Kunde inte ladda data</h2>
        <p style={{ color: "var(--danger)" }}>{error}</p>
        <p style={{ color: "var(--muted)" }}>
          Har du kört pipeline och exporterat data? Se README.md.
        </p>
      </div>
    );
  }

  if (!index) return <p>Laddar...</p>;

  function handleSchoolSelect(school: SchoolEntry, unitReportId?: number) {
    const targetId = unitReportId ?? school.reportId;
    if (targetId) {
      navigate(`/school/${targetId}`);
    }
  }

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", padding: "16px 16px 0" }}>
      <div style={{ marginBottom: 24 }}>
        <SchoolSearch
          schools={index.schools}
          onSelect={handleSchoolSelect}
        />
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        {years.map((y) => (
          <button
            key={y.year}
            onClick={() => setSelectedYear(y.year)}
            style={{
              padding: "8px 16px",
              border: y.year === selectedYear ? "1px solid var(--accent)" : "1px solid var(--border)",
              borderRadius: 6,
              background: y.year === selectedYear ? "var(--accent)" : "var(--surface)",
              color: y.year === selectedYear ? "var(--bg)" : "var(--text)",
              cursor: "pointer",
              fontSize: 14,
              fontWeight: y.year === selectedYear ? 600 : 400,
              transition: "background 0.15s, border-color 0.15s",
            }}
          >
            {y.year}
          </button>
        ))}
      </div>

      {selectedYear && (
        <>
          <h2 style={{ fontSize: 20, marginBottom: 16 }}>
            {selectedYear} — {yearAreas.length} områden, {yearSchools.length} förskolor
          </h2>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
              gap: 16,
            }}
          >
            {yearAreas.map((area) => (
              <AreaCard
                key={area.id}
                area={area}
                schools={schoolsByArea.get(area.id) || []}
                onSchoolClick={(s) => handleSchoolSelect(s)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function AreaCard({
  area,
  schools,
  onSchoolClick,
}: {
  area: AreaEntry;
  schools: SchoolEntry[];
  onSchoolClick: (s: SchoolEntry) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const avgMean =
    schools.filter((s) => s.avgMean !== null).length > 0
      ? (
          schools
            .filter((s) => s.avgMean !== null)
            .reduce((sum, s) => sum + s.avgMean!, 0) /
          schools.filter((s) => s.avgMean !== null).length
        ).toFixed(2)
      : "—";

  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: 8,
        padding: 16,
        background: "var(--surface)",
        transition: "border-color 0.15s",
      }}
    >
      <div
        onClick={() => setExpanded(!expanded)}
        style={{ cursor: "pointer" }}
      >
        <h3 style={{ margin: "0 0 4px", fontSize: 16, color: "var(--text)" }}>{area.name}</h3>
        <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>
          {schools.length} förskolor · Snitt: {avgMean}
        </p>
      </div>

      {expanded && (
        <ul
          style={{
            margin: "12px 0 0",
            padding: 0,
            listStyle: "none",
            maxHeight: 400,
            overflow: "auto",
          }}
        >
          {schools
            .sort((a, b) => a.name.localeCompare(b.name, "sv"))
            .map((s) => (
              <SchoolItem key={s.id} school={s} onSchoolClick={onSchoolClick} />
            ))}
        </ul>
      )}
    </div>
  );
}

function SchoolItem({
  school,
  onSchoolClick,
}: {
  school: SchoolEntry;
  onSchoolClick: (s: SchoolEntry) => void;
}) {
  const [unitsExpanded, setUnitsExpanded] = useState(false);
  const navigate = useNavigate();
  const hasUnits = school.units && school.units.length > 0;

  return (
    <li>
      <div
        style={{
          padding: "6px 8px",
          cursor: school.reportId ? "pointer" : "default",
          borderRadius: 4,
          fontSize: 14,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          opacity: school.reportId ? 1 : 0.5,
          color: "var(--text)",
          transition: "background 0.1s",
        }}
        onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-2)")}
        onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
      >
        <span
          onClick={() => school.reportId && onSchoolClick(school)}
          style={{ cursor: school.reportId ? "pointer" : "default", flex: 1 }}
        >
          {school.name}
        </span>
        <span style={{ color: "var(--muted)", fontSize: 12, display: "flex", alignItems: "center", gap: 8 }}>
          {school.avgMean !== null ? school.avgMean.toFixed(2) : "—"}
          {school.respondents !== null && ` · ${school.respondents} svar`}
          {hasUnits && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setUnitsExpanded(!unitsExpanded);
              }}
              style={{
                padding: "2px 6px",
                fontSize: 11,
                border: "1px solid var(--border)",
                borderRadius: 4,
                background: unitsExpanded ? "var(--surface-2)" : "transparent",
                color: "var(--muted)",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {school.units!.length} enheter {unitsExpanded ? "▾" : "▸"}
            </button>
          )}
        </span>
      </div>
      {hasUnits && unitsExpanded && (
        <ul style={{ margin: 0, padding: "0 0 0 16px", listStyle: "none" }}>
          {school.units!.map((unit, i) => (
            <li
              key={unit.reportId ?? i}
              onClick={() => unit.reportId && navigate(`/school/${unit.reportId}`)}
              style={{
                padding: "4px 8px",
                cursor: unit.reportId ? "pointer" : "default",
                borderRadius: 4,
                fontSize: 13,
                display: "flex",
                justifyContent: "space-between",
                opacity: unit.reportId ? 1 : 0.5,
                color: "var(--text-2)",
                transition: "background 0.1s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-2)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              <span>{unit.name}</span>
              <span style={{ color: "var(--muted)", fontSize: 11 }}>
                {unit.avgMean !== null ? unit.avgMean.toFixed(2) : "—"}
                {unit.respondents !== null && ` · ${unit.respondents} svar`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
