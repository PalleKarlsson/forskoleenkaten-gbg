import { useState, useEffect, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import { loadIndex, loadSchoolDetail } from "../data/client.ts";
import type { Index } from "../data/client.ts";
import { percentileColor, percentileRank } from "../utils/score.ts";
import type { SchoolDetail as SchoolDetailType, MeanEntry, UnitMeanEntry } from "../data/client.ts";
import { ResponseDistribution } from "../components/ResponseDistribution.tsx";
import { RankHistoryChart } from "../components/RankHistoryChart.tsx";
import { TrendChart } from "../components/TrendChart.tsx";
import { GenderSplitChart } from "../components/GenderSplitChart.tsx";
import { DemographicsPanel } from "../components/DemographicsPanel.tsx";

export function SchoolDetail() {
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<SchoolDetailType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reportId, setReportId] = useState<number | null>(null);
  const [visibleAreas, setVisibleAreas] = useState<Set<string> | null>(null);

  // Reset state on id change to avoid stale data
  useEffect(() => {
    setDetail(null);
    setVisibleAreas(null);
    setError(null);
  }, [id]);

  useEffect(() => {
    if (!detail) return;
    const n = (x: string) => x.toLowerCase().replace(/förskolan?|försk\.?|[^a-zåäö0-9]/g, "").slice(0, 14);
    const name = detail.unitName && !n(detail.schoolName).startsWith(n(detail.unitName)) && !n(detail.unitName).startsWith(n(detail.schoolName))
      ? `${detail.unitName}, ${detail.schoolName}`
      : detail.schoolName;
    document.title = `${name} ${detail.year} – Förskoleenkäten Göteborg`;
    return () => {
      document.title = "Förskoleenkäten Göteborg";
    };
  }, [detail]);

  useEffect(() => {
    if (!id) return;
    const schoolId = parseInt(id, 10);

    // Try loading as report ID first
    loadSchoolDetail(schoolId)
      .then((data) => {
        // Excel-era (2007–09) reports have no question areas, and their "NKI …"
        // satisfaction indices are on a 0–100 scale: keep those apart from the questions
        const means = data.means.map((m) =>
          m.area ? m : { ...m, area: /^NKI\b/.test(m.question) ? NKI_AREA : "Övrigt" },
        );
        setDetail({ ...data, means });
        setReportId(schoolId);
      })
      .catch(() => {
        // If that fails, it might be a school ID — we'd need to look up the report
        setError("Rapporten finns inte längre eller så är länken felaktig. Sök upp förskolan på kartan eller i listan.");
      });
  }, [id]);

  const areaNames = useMemo(() => {
    if (!detail) return [];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const m of detail.means) {
      const area = m.area || "Övrigt";
      if (!seen.has(area)) {
        seen.add(area);
        names.push(area);
      }
    }
    return names;
  }, [detail]);

  // The trend chart needs at least two years (Excel-era reports carry no history)
  const hasTrend = useMemo(() => {
    if (!detail) return false;
    const years = new Set<string>([String(detail.year)]);
    for (const m of detail.means) for (const [y, v] of Object.entries(m.history ?? {})) if (v != null) years.add(y);
    return years.size >= 2;
  }, [detail]);

  // Initialize visibleAreas to all areas once data loads
  useEffect(() => {
    if (areaNames.length > 0 && visibleAreas === null) {
      setVisibleAreas(new Set(areaNames));
    }
  }, [areaNames, visibleAreas]);

  // Same school in other years, and this report's standing among the year's schools
  const [index, setIndex] = useState<Index | null>(null);
  useEffect(() => {
    loadIndex().then(setIndex).catch(() => {});
  }, []);

  const otherYears = useMemo(() => {
    if (!index || !detail) return [];
    return index.schools
      .filter((s) => s.id === detail.schoolId && s.reportId)
      .map((s) => ({ year: s.year, reportId: s.reportId! }))
      .sort((a, b) => b.year - a.year);
  }, [index, detail]);

  // On a unit's page, the same unit in other years (matched by name within the school)
  const unitYears = useMemo(() => {
    if (!index || !detail?.unitName) return [];
    const key = (n: string) => n.toLowerCase().replace(/[^a-zåäöé0-9]/g, "");
    const want = key(detail.unitName);
    const out: { year: number; reportId: number }[] = [];
    for (const s of index.schools) {
      if (s.id !== detail.schoolId) continue;
      const u = s.units?.find((x) => x.reportId && key(x.name) === want);
      if (u) out.push({ year: s.year, reportId: u.reportId! });
    }
    return out.sort((a, b) => b.year - a.year);
  }, [index, detail]);

  const standing = useMemo(() => {
    if (!index || !detail) return null;
    if (detail.reportType === "unit" && index.schools.find((x) => x.id === detail.schoolId && x.year === detail.year)?.reportId !== detail.id) return null;
    const me = index.schools.find((s) => s.id === detail.schoolId && s.year === detail.year);
    if (!me || me.avgMean == null || me.avgNormalized == null) return null;
    const sorted = index.schools
      .filter((s) => s.year === detail.year && s.avgNormalized != null)
      .map((s) => s.avgNormalized!)
      .sort((a, b) => a - b);
    const pct = percentileRank(me.avgNormalized, sorted);
    return pct == null ? null : { mean: me.avgMean, pct, color: percentileColor(me.avgNormalized, sorted) };
  }, [index, detail]);

  // The school's standing per year (comparable across scale changes)
  const rankHistory = useMemo(() => {
    if (!index || !detail || !standing) return [];
    const byYear = new Map<number, number[]>();
    for (const s of index.schools) {
      if (s.avgNormalized == null || s.category === "barn") continue;
      if (!byYear.has(s.year)) byYear.set(s.year, []);
      byYear.get(s.year)!.push(s.avgNormalized);
    }
    for (const list of byYear.values()) list.sort((a, b) => a - b);
    return index.schools
      .filter((s) => s.id === detail.schoolId && s.avgNormalized != null && s.category !== "barn")
      .map((s) => ({ year: s.year, pct: Math.round((percentileRank(s.avgNormalized, byYear.get(s.year)!) ?? 0) * 100) }))
      .sort((a, b) => a.year - b.year);
  }, [index, detail, standing]);

  if (error) {
    return (
      <div className="page">
        <Link to="/browse" className="back-link">
          <span aria-hidden="true">←</span> Alla förskolor
        </Link>
        <h2>Rapporten hittades inte</h2>
        <p style={{ color: "var(--muted)" }}>{error}</p>
        <p style={{ display: "flex", gap: 8 }}>
          <Link to="/" className="btn">Till kartan</Link>
          <Link to="/browse" className="btn">Bläddra bland förskolor</Link>
        </p>
      </div>
    );
  }

  if (!detail) return <p className="page" style={{ color: "var(--muted)" }}>Laddar…</p>;

  const toggleArea = (area: string) => {
    setVisibleAreas((prev) => {
      const next = new Set(prev);
      if (next.has(area)) next.delete(area);
      else next.add(area);
      return next;
    });
  };

  // 2007–2009 Excel tables store each school as a "unit" row named after itself
  const norm = (x: string) => x.toLowerCase().replace(/förskolan?|försk\.?|[^a-zåäö0-9]/g, "");
  const isSelf = (unit: string | null) => !!unit && (norm(unit).startsWith(norm(detail.schoolName).slice(0, 14)) || norm(detail.schoolName).startsWith(norm(unit).slice(0, 14)));
  const shownUnit = detail.unitName && !isSelf(detail.unitName) ? detail.unitName : null;
  const scaleMax = Number(detail.scale?.match(/(\d+)\s*$/)?.[1]) || 5;

  // Stable pill order: whole school first, then avdelningar alphabetically
  const categoryLabel = (c: string | null | undefined) => (c === "foralder" ? "Föräldrarnas svar" : c === "barn" ? "Barnens svar" : "Hela förskolan");
  const hasBothCategories = new Set([detail.reportCategory, ...(detail.relatedReports ?? []).map((r) => r.category)].filter(Boolean)).size > 1;
  const wholeLabel = (c: string | null | undefined) => (hasBothCategories ? categoryLabel(c) : "Hela förskolan");
  const reportPills = [
    { reportId: detail.id, label: shownUnit || wholeLabel(detail.reportCategory), isUnit: !!shownUnit },
    ...(detail.relatedReports ?? []).map((r) => {
      const u = r.unitName && !isSelf(r.unitName) ? r.unitName : null;
      return { reportId: r.reportId, label: u || wholeLabel(r.category), isUnit: !!u };
    }),
  ].sort((x, y) => (x.isUnit === y.isUnit ? x.label.localeCompare(y.label, "sv") : x.isUnit ? 1 : -1));

  return (
    <div className="page detail">
      <Link to="/browse" className="back-link">
        <span aria-hidden="true">←</span> Alla förskolor
      </Link>

      <header className="detail-hero fade-in">
        <div className="eyebrow">
          {detail.areaName} · {detail.year}
        </div>
        <h2>
          {shownUnit ? (
            <>
              {shownUnit} <span className="detail-hero__of">på {detail.schoolName}</span>
            </>
          ) : (
            detail.schoolName
          )}
        </h2>

        {standing && (
          <p className="detail-standing">
            <span className="school-dot school-dot--inline" style={{ background: standing.color }} />
            <span>
              Snitt <strong>{standing.mean.toFixed(2)}</strong> av {scaleMax} – högre än{" "}
              <strong>{Math.round(standing.pct * 100)} %</strong> av förskolorna i Göteborg {detail.year}
            </span>
          </p>
        )}

        {(unitYears.length > 1 ? unitYears : otherYears).length > 1 && (
          <div className="chip-row detail-years" role="group" aria-label="Andra år">
            {(unitYears.length > 1 ? unitYears : otherYears).map((y) => (
              <Link
                key={y.year}
                to={`/school/${y.reportId}`}
                className={`chip${y.year === detail.year ? " chip--active" : ""}`}
                aria-current={y.year === detail.year ? "page" : undefined}
              >
                {y.year}
              </Link>
            ))}
          </div>
        )}

        <div className="detail-meta">
          {detail.metadata && (
            <div className="stat-row">
              {detail.metadata.responseRate !== null && <Stat label="Svarsfrekvens" value={`${detail.metadata.responseRate} %`} />}
              {detail.metadata.respondents !== null && <Stat label="Antal svar" value={String(detail.metadata.respondents)} />}
              {detail.metadata.totalInvited !== null && <Stat label="Inbjudna" value={String(detail.metadata.totalInvited)} />}
            </div>
          )}
          <div className="detail-actions">
            {reportId && (
              <Link to={`/compare/build?from=${reportId}`} className="btn">
                Jämför med andra förskolor
              </Link>
            )}
            {detail.pdfUrl && (
              <a href={detail.pdfUrl} target="_blank" rel="noopener noreferrer" className="btn btn--ghost">
                Originalrapport (PDF) ↗
              </a>
            )}
            {reportId && <ShareButton schoolId={detail.schoolId} reportId={reportId} name={detail.schoolName} />}
          </div>
        </div>

        {reportPills.length > 1 && (
          <div className="detail-units">
            <span className="detail-units__label">Visa resultat för</span>
            <div className="chip-row">
              {reportPills.map((r) => (
                <Link
                  key={r.reportId}
                  to={`/school/${r.reportId}`}
                  className={`chip chip--small${r.reportId === detail.id ? " chip--active" : ""}`}
                  aria-current={r.reportId === detail.id ? "page" : undefined}
                >
                  {r.label}
                </Link>
              ))}
            </div>
          </div>
        )}
      </header>

      <div style={{ marginTop: 8 }}>
        {detail.means.length > 0 && (
          <Section title="Frågeområden jämfört med Göteborg">
            <AreaScoreCards means={detail.means} scaleMin={scaleMinOf(detail.scale)} scaleMax={scaleMaxOf(detail.scale)} />
          </Section>
        )}

        {rankHistory.length >= 2 && (
          <Section title="Placering över tid">
            <p className="section-lead">
              Andel av årets förskolor i Göteborg som fick ett lägre snittbetyg. Skalan har bytts flera gånger, men
              placeringen går att jämföra mellan åren.
            </p>
            <RankHistoryChart points={rankHistory} currentYear={detail.year} />
          </Section>
        )}

        {hasTrend && (
          <Section title="Utveckling över tid">
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", marginBottom: 12 }}>
              {areaNames.map((area) => (
                <label
                  key={area}
                  style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--text)", cursor: "pointer" }}
                >
                  <input
                    type="checkbox"
                    checked={visibleAreas?.has(area) ?? true}
                    onChange={() => toggleArea(area)}
                    style={{ accentColor: "var(--accent)" }}
                  />
                  {area}
                </label>
              ))}
            </div>
            <TrendChart means={detail.means} currentYear={detail.year} visibleAreas={visibleAreas ?? undefined} />
          </Section>
        )}

        {detail.responses.length > 0 && (
          <Section title="Svarsfördelning">
            <ResponseDistribution responses={detail.responses} scale={detail.scale} />
          </Section>
        )}

        {detail.genderSplit.length > 0 && (
          <Section title="Andel positiva svar">
            <GenderSplitChart data={detail.genderSplit} means={detail.means} />
          </Section>
        )}

        {detail.metadata && hasDemographics(detail.metadata) && (
          <Section title="Bakgrund">
            <DemographicsPanel
              birthYearDistribution={detail.metadata.birthYearDistribution}
              childGenderDistribution={detail.metadata.childGenderDistribution}
              parentGenderDistribution={
                detail.metadata.parentGenderDistribution
              }
            />
          </Section>
        )}

        {detail.importantQuestions.length > 0 && (
          <Section title="Viktigaste frågorna">
            <ol style={{ color: "var(--text)" }}>
              {detail.importantQuestions.map((q) => (
                <li key={q.rank} style={{ marginBottom: 4 }}>
                  {q.question}
                  {q.pct !== null && (
                    <span style={{ color: "var(--muted)", marginLeft: 8 }}>
                      {q.pct}%
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </Section>
        )}

        {detail.unitMeans.length > 0 && (
          <Section title="Frågeområde per enhet">
            <UnitMeansTable unitMeans={detail.unitMeans} />
          </Section>
        )}

        {detail.means.length > 0 && (
          <Section title="Alla medelvärden">
            <MeansTable means={detail.means} comparisonName={detail.comparisonName} />
          </Section>
        )}
      </div>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card detail-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <div className="stat__value">{value}</div>
      <div className="stat__label">{label}</div>
    </div>
  );
}

function MeansTable({ means, comparisonName }: { means: SchoolDetailType["means"]; comparisonName?: string | null }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          fontSize: 13,
        }}
      >
        <thead>
          <tr style={{ borderBottom: "2px solid var(--border)" }}>
            <th style={{ textAlign: "left", padding: "6px 8px", color: "var(--text)" }}>Fråga</th>
            <th style={{ textAlign: "left", padding: "6px 8px", color: "var(--text)" }}>Område</th>
            <th style={{ textAlign: "right", padding: "6px 8px", color: "var(--text)" }}>Skola</th>
            <th style={{ textAlign: "right", padding: "6px 8px", color: "var(--text)" }}>GR</th>
            <th style={{ textAlign: "right", padding: "6px 8px", color: "var(--text)" }}>Göteborg</th>
            <th style={{ textAlign: "right", padding: "6px 8px", color: "var(--text)" }}>{comparisonName ?? "Stadsdel"}</th>
          </tr>
        </thead>
        <tbody>
          {means.map((m, i) => (
            <tr
              key={i}
              style={{
                borderBottom: "1px solid var(--border-subtle)",
                background: i % 2 === 0 ? "var(--surface)" : "transparent",
              }}
            >
              <td style={{ padding: "6px 8px", color: "var(--text)" }}>{m.question}</td>
              <td style={{ padding: "6px 8px", color: "var(--muted)" }}>{m.area}</td>
              <td
                style={{
                  padding: "6px 8px",
                  textAlign: "right",
                  fontWeight: 600,
                  color: "var(--text)",
                }}
              >
                {m.school?.toFixed(2) ?? "—"}
              </td>
              <td style={{ padding: "6px 8px", textAlign: "right", color: "var(--muted)" }}>
                {m.gr?.toFixed(2) ?? "—"}
              </td>
              <td style={{ padding: "6px 8px", textAlign: "right", color: "var(--muted)" }}>
                {m.goteborg?.toFixed(2) ?? "—"}
              </td>
              <td style={{ padding: "6px 8px", textAlign: "right", color: "var(--muted)" }}>
                {m.district?.toFixed(2) ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Shares /f/<schoolId>/?r=<reportId>: a static page with the preschool's own link
 * preview (see scripts/share-pages.mjs) that forwards to this report.
 */
function ShareButton({ schoolId, reportId, name }: { schoolId: number; reportId: number; name: string }) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/f/${schoolId}/?r=${reportId}`;
  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // share sheet dismissed or clipboard blocked — nothing to do
    }
  };
  return (
    <button type="button" className="btn btn--ghost" onClick={share} aria-live="polite">
      {copied ? "Länk kopierad ✓" : "Dela"}
    </button>
  );
}

const NKI_AREA = "Nöjd-Kund-Index (0–100)";
const scaleMinOf = (scale: string | undefined) => Number(scale?.match(/^\s*(\d+)/)?.[1]) || 1;
const scaleMaxOf = (scale: string | undefined) => Number(scale?.match(/(\d+)\s*$/)?.[1]) || 5;

function AreaScoreCards({ means, scaleMin, scaleMax }: { means: MeanEntry[]; scaleMin: number; scaleMax: number }) {
  const areas = useMemo(() => {
    const map = new Map<string, { schoolVals: number[]; goteborgVals: number[] }>();
    for (const m of means) {
      const area = m.area || "Övrigt";
      if (!map.has(area)) map.set(area, { schoolVals: [], goteborgVals: [] });
      const entry = map.get(area)!;
      if (m.school !== null) entry.schoolVals.push(m.school);
      if (m.goteborg !== null) entry.goteborgVals.push(m.goteborg);
    }
    return [...map.entries()].map(([name, { schoolVals, goteborgVals }]) => {
      const schoolAvg = schoolVals.length > 0
        ? schoolVals.reduce((a, b) => a + b, 0) / schoolVals.length
        : null;
      const goteborgAvg = goteborgVals.length > 0
        ? goteborgVals.reduce((a, b) => a + b, 0) / goteborgVals.length
        : null;
      const delta = schoolAvg !== null && goteborgAvg !== null ? schoolAvg - goteborgAvg : null;
      const [min, max] = name === NKI_AREA ? [0, 100] : [scaleMin, scaleMax];
      return { name, schoolAvg, delta, min, max };
    });
  }, [means, scaleMin, scaleMax]);

  // Top half of the scale (3–5 on 1–5), where nearly all schools are; markers clamp at the ends
  const pos = (v: number, min: number, max: number) => {
    const mid = (min + max) / 2;
    return `${Math.max(0, Math.min(100, ((v - mid) / (max - mid)) * 100))}%`;
  };
  return (
    <div className="area-cards">
      {areas.map((a) => (
        <div key={a.name} className="area-card">
          <div className="area-card__name">{a.name}</div>
          <div className="area-card__value">{a.schoolAvg !== null ? a.schoolAvg.toFixed(a.max === 100 ? 1 : 2) : "—"}</div>
          {a.delta !== null && (
            <div className={`area-card__delta ${a.delta >= 0 ? "pos" : "neg"}`}>
              {a.delta >= 0 ? "+" : "−"}
              {Math.abs(a.delta).toFixed(2)} mot Göteborg
            </div>
          )}
          {a.schoolAvg !== null && a.delta !== null && (
            <div className="area-card__scale" aria-hidden="true">
              <span className="area-card__gbg" style={{ left: pos(a.schoolAvg - a.delta, a.min, a.max) }} title="Göteborg" />
              <span className={`area-card__me ${a.delta >= 0 ? "pos" : "neg"}`} style={{ left: pos(a.schoolAvg, a.min, a.max) }} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function UnitMeansTable({ unitMeans }: { unitMeans: UnitMeanEntry[] }) {
  const { units, areas } = useMemo(() => {
    const areaSet = new Set<string>();
    const unitMap = new Map<string, Map<string, number | null>>();
    for (const um of unitMeans) {
      areaSet.add(um.area);
      if (!unitMap.has(um.unit)) unitMap.set(um.unit, new Map());
      unitMap.get(um.unit)!.set(um.area, um.mean);
    }
    return {
      areas: [...areaSet],
      units: [...unitMap.entries()].map(([name, areaMap]) => ({ name, areaMap })),
    };
  }, [unitMeans]);

  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ borderBottom: "2px solid var(--border)" }}>
            <th style={{ textAlign: "left", padding: "6px 8px", color: "var(--text)" }}>Enhet</th>
            {areas.map((a) => (
              <th key={a} style={{ textAlign: "right", padding: "6px 8px", color: "var(--text)" }}>{a}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {units.map((u, i) => (
            <tr
              key={u.name}
              style={{
                borderBottom: "1px solid var(--border-subtle)",
                background: i % 2 === 0 ? "var(--surface)" : "transparent",
              }}
            >
              <td style={{ padding: "6px 8px", color: "var(--text)" }}>{u.name}</td>
              {areas.map((a) => {
                const val = u.areaMap.get(a);
                return (
                  <td key={a} style={{ padding: "6px 8px", textAlign: "right", fontWeight: 600, color: "var(--text)" }}>
                    {val != null ? val.toFixed(2) : "—"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function hasDemographics(m: NonNullable<SchoolDetailType["metadata"]>): boolean {
  return [m.birthYearDistribution, m.childGenderDistribution, m.parentGenderDistribution].some(
    (d) => d != null && Object.keys(d).length > 0,
  );
}
