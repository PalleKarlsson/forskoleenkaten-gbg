import { useState, useMemo } from "react";
import type { SchoolEntry } from "../data/client.ts";

interface SearchResult {
  school: SchoolEntry;
  unitReportId?: number;
  displayName: string;
  subtitle: string;
}

interface Props {
  schools: SchoolEntry[];
  /** Earlier names per school id (index.aliases) */
  aliases?: Record<string, string[]>;
  onSelect: (school: SchoolEntry, unitReportId?: number) => void;
}

export function SchoolSearch({ schools, aliases, onSelect }: Props) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.toLowerCase();
    const results: SearchResult[] = [];

    for (const s of schools) {
      // Match school name, area name or an earlier name of the school
      const alias = s.name.toLowerCase().includes(q) ? undefined : aliases?.[s.id]?.find((a) => a.toLowerCase().includes(q));
      if (s.name.toLowerCase().includes(q) || s.areaName.toLowerCase().includes(q) || alias) {
        results.push({
          school: s,
          displayName: s.name,
          subtitle: `${alias ? `Tidigare ”${alias}” · ` : ""}${s.areaName} · ${s.year}${s.avgMean !== null ? ` · Snitt ${s.avgMean.toFixed(2)}` : ""}`,
        });
      }

      // Also search within units
      if (s.units) {
        for (const unit of s.units) {
          if (unit.name.toLowerCase().includes(q)) {
            results.push({
              school: s,
              unitReportId: unit.reportId ?? undefined,
              displayName: unit.name,
              subtitle: `${s.name} · ${s.areaName} · ${s.year}`,
            });
          }
        }
      }

      if (results.length >= 20) break;
    }

    return results.slice(0, 20);
  }, [search, schools, aliases]);

  return (
    <div style={{ position: "relative" }}>
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Sök förskola eller enhet..."
        style={{
          width: "100%",
          padding: "10px 14px",
          fontSize: 16,
          border: "1px solid var(--border)",
          borderRadius: 8,
          boxSizing: "border-box",
          background: "var(--surface)",
          color: "var(--text)",
        }}
      />
      {filtered.length > 0 && (
        <ul
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            right: 0,
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderTop: "none",
            borderRadius: "0 0 8px 8px",
            listStyle: "none",
            margin: 0,
            padding: 0,
            maxHeight: 400,
            overflow: "auto",
            zIndex: 10,
            boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
          }}
        >
          {filtered.map((r, i) => (
            <li
              key={`${r.school.id}-${r.unitReportId ?? "s"}-${i}`}
              onClick={() => {
                onSelect(r.school, r.unitReportId);
                setSearch("");
              }}
              style={{
                padding: "10px 14px",
                cursor: "pointer",
                borderBottom: "1px solid var(--border-subtle)",
                color: "var(--text)",
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.background = "var(--surface-2)")
              }
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              <strong>{r.displayName}</strong>
              <span style={{ color: "var(--muted)", marginLeft: 8, fontSize: 13 }}>
                {r.subtitle}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
