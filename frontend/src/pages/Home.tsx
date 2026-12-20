import { useState, useEffect, useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { loadIndex } from "../data/client.ts";
import type { Index, SchoolEntry } from "../data/client.ts";
import { SchoolSearch } from "../components/SchoolSearch.tsx";
import { useTitle } from "../hooks/useTitle.ts";
import { percentileColor, percentileRank } from "../utils/score.ts";

type SortKey = "score" | "name" | "svar";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "score", label: "Högst snitt" },
  { key: "name", label: "Namn" },
  { key: "svar", label: "Flest svar" },
];

export function Home() {
  useTitle("Bläddra bland förskolor");
  const [index, setIndex] = useState<Index | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    loadIndex()
      .then(setIndex)
      .catch((err) => setError(err.message));
  }, []);

  const years = useMemo(() => {
    if (!index) return [];
    const withData = new Set(index.schools.map((s) => s.year));
    return index.years.filter((y) => withData.has(y.year)).map((y) => y.year);
  }, [index]);

  const selectedYear = Number(params.get("ar")) || years[0] || null;
  const selectedArea = params.get("omrade") ? Number(params.get("omrade")) : null;
  const sort = (params.get("sortera") as SortKey) || "score";

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const yearSchools = useMemo(
    () => (index && selectedYear ? index.schools.filter((s) => s.year === selectedYear) : []),
    [index, selectedYear],
  );

  const sortedScores = useMemo(
    () => yearSchools.map((s) => s.avgNormalized).filter((v): v is number => v != null).sort((a, b) => a - b),
    [yearSchools],
  );

  const areas = useMemo(() => {
    if (!index || !selectedYear) return [];
    return index.areas
      .filter((a) => a.year === selectedYear)
      .map((a) => {
        const list = yearSchools.filter((s) => s.areaId === a.id);
        const withMean = list.filter((s) => s.avgMean != null);
        // 2007–09 mixed a 1–3 and a 1–10 scale; an average across both means nothing
        const oneScale = new Set(withMean.map((s) => s.scale)).size === 1;
        const avg = withMean.length && oneScale ? withMean.reduce((x, s) => x + s.avgMean!, 0) / withMean.length : null;
        return { ...a, count: list.length, avg };
      })
      .filter((a) => a.count > 0)
      .sort((a, b) => a.name.localeCompare(b.name, "sv"));
  }, [index, selectedYear, yearSchools]);

  const visible = useMemo(() => {
    const list = selectedArea ? yearSchools.filter((s) => s.areaId === selectedArea) : yearSchools;
    return [...list].sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name, "sv");
      if (sort === "svar") return (b.respondents ?? -1) - (a.respondents ?? -1);
      return (b.avgNormalized ?? -1) - (a.avgNormalized ?? -1);
    });
  }, [yearSchools, selectedArea, sort]);

  if (error) {
    return (
      <div className="page">
        <h2>Kunde inte ladda data</h2>
        <p style={{ color: "var(--danger)" }}>{error}</p>
      </div>
    );
  }

  if (!index) return <p className="page" style={{ color: "var(--muted)" }}>Laddar…</p>;

  const areaName = areas.find((a) => a.id === selectedArea)?.name;

  return (
    <div className="page browse">
      <header className="browse-hero fade-in">
        <div className="eyebrow">Vårdnadshavarenkäten {years[years.length - 1]}–{years[0]}</div>
        <h2>Hur nöjda är föräldrarna med sin förskola?</h2>
        <p>
          Varje år svarar vårdnadshavare i Göteborg på frågor om trygghet, lärande, inflytande och kontakten med
          förskolan. Här finns svaren för {index.schools.filter((s) => s.year === years[0]).length} förskolor i år –
          sök, sortera eller jämför.
        </p>
        <div className="browse-search">
          <SchoolSearch
            schools={index.schools}
            aliases={index.aliases}
            onSelect={(school, unitReportId) => {
              const id = unitReportId ?? school.reportId;
              if (id) navigate(`/school/${id}`);
            }}
          />
        </div>
      </header>

      <section className="browse-controls fade-in fade-in-1" aria-label="Filter">
        <div className="chip-row" role="group" aria-label="År">
          {years.map((y) => (
            <button
              key={y}
              type="button"
              className={`chip${y === selectedYear ? " chip--active" : ""}`}
              aria-pressed={y === selectedYear}
              onClick={() => update({ ar: y === years[0] ? null : String(y), omrade: null })}
            >
              {y}
            </button>
          ))}
        </div>

        {yearNote(selectedYear, yearSchools) && <p className="year-note">{yearNote(selectedYear, yearSchools)}</p>}

        <div className="area-grid" role="group" aria-label="Område">
          <button
            type="button"
            className={`area-chip${selectedArea === null ? " area-chip--active" : ""}`}
            onClick={() => update({ omrade: null })}
          >
            <span className="area-chip__name">Alla områden</span>
            <span className="area-chip__meta">{yearSchools.length} förskolor</span>
          </button>
          {areas.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`area-chip${a.id === selectedArea ? " area-chip--active" : ""}`}
              onClick={() => update({ omrade: a.id === selectedArea ? null : String(a.id) })}
            >
              <span className="area-chip__name">{a.name}</span>
              <span className="area-chip__meta">
                {a.count} st{a.avg != null && ` · snitt ${a.avg.toFixed(2)}`}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="card school-table fade-in fade-in-2">
        <div className="school-table__head">
          <h3>
            {areaName ?? "Alla förskolor"} <span className="muted">· {selectedYear} · {visible.length} st</span>
          </h3>
          <div className="segmented" role="group" aria-label="Sortera">
            {SORTS.map((s) => (
              <button
                key={s.key}
                type="button"
                aria-pressed={sort === s.key}
                className={sort === s.key ? "active" : undefined}
                onClick={() => update({ sortera: s.key === "score" ? null : s.key })}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <ol className="school-rows">
          {visible.map((s) => (
            <SchoolRow key={s.id} school={s} sortedScores={sortedScores} showArea={!selectedArea} />
          ))}
        </ol>
      </section>
    </div>
  );
}

/** Explains years whose coverage or scale differs from the rest. */
function yearNote(year: number | null, schools: SchoolEntry[]): string | null {
  if (!year || schools.length === 0) return null;
  if (schools.every((s) => /fristående/i.test(s.areaName)))
    return `${year} publicerade staden bara resultat för fristående förskolor.`;
  if (year <= 2009)
    return `${year} besvarades enkäten på en skala 1–10 (barnens egen enkät 1–3). Jämför helst förskolor inom samma år.`;
  if (year <= 2018) return `${year} besvarades enkäten på en skala 1–7. Från 2020 används skalan 1–5.`;
  return null;
}

function SchoolRow({ school, sortedScores, showArea }: { school: SchoolEntry; sortedScores: number[]; showArea: boolean }) {
  const [open, setOpen] = useState(false);
  const units = school.units ?? [];
  const color = percentileColor(school.avgNormalized ?? null, sortedScores);
  const pct = percentileRank(school.avgNormalized ?? null, sortedScores);
  // Bar spans the top half of the scale (3.0–5.0 on 1–5), where nearly all schools fall
  const norm = school.avgNormalized;
  const bar = norm != null ? Math.max(0, Math.min(1, (norm - 50) / 50)) : 0;
  const scaleMax = school.scale && school.scale !== "1-5" ? school.scale.split("-")[1] : null;

  return (
    <li className="school-row">
      <div className="school-row__main">
        <span className="school-dot school-dot--inline" style={{ background: color }} title={pct != null ? `Högre snitt än ${Math.round(pct * 100)} % av årets förskolor` : "Ingen data"} />
        <div className="school-row__name">
          {school.reportId ? <Link to={`/school/${school.reportId}`}>{school.name}</Link> : <span>{school.name}</span>}
          <span className="school-row__sub">
            {showArea && school.areaName}
            {showArea && school.respondents != null && " · "}
            {school.respondents != null && `${school.respondents} svar`}
            {school.responseRate != null && ` (${school.responseRate} %)`}
            {school.category === "barn" && (
              <span className="tag-few" title="Bara barnenkäten finns för den här förskolan det här året">barnenkät</span>
            )}
            {school.respondents != null && school.respondents < 10 && (
              <span className="tag-few" title="Snittet bygger på få svar och kan svänga mycket mellan åren">få svar</span>
            )}
          </span>
        </div>
        <div className="score-cell" aria-label={school.avgMean != null ? `Snitt ${school.avgMean.toFixed(2)}${scaleMax ? ` av ${scaleMax}` : ""}` : "Ingen data"}>
          <span className="score-bar">
            <span style={{ width: `${bar * 100}%`, background: color }} />
          </span>
          <strong>
            {school.avgMean != null ? school.avgMean.toFixed(2) : "—"}
            {school.avgMean != null && scaleMax && <small className="score-scale">/{scaleMax}</small>}
          </strong>
        </div>
        {units.length > 0 ? (
          <button type="button" className="units-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
            {units.length} avd. <span aria-hidden="true">{open ? "▾" : "▸"}</span>
          </button>
        ) : (
          <span className="units-toggle units-toggle--empty" />
        )}
      </div>
      {open && (
        <ul className="unit-rows">
          {units.map((u, i) => (
            <li key={u.reportId ?? i}>
              {u.reportId ? <Link to={`/school/${u.reportId}`}>{u.name}</Link> : <span>{u.name}</span>}
              <span className="muted">
                {u.avgMean != null ? u.avgMean.toFixed(2) : "—"}
                {u.respondents != null && ` · ${u.respondents} svar`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
