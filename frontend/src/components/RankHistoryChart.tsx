import ReactECharts from "./EChart.tsx";

export interface RankPoint {
  year: number;
  /** Share of that year's preschools with a lower score, 0–100 */
  pct: number;
}

/**
 * A preschool's standing among Göteborg's preschools per survey year. Unlike the
 * averages, the ranking is comparable across the scale changes (1–10 → 1–7 → 1–5).
 */
export function RankHistoryChart({ points, currentYear }: { points: RankPoint[]; currentYear: number }) {
  const option = {
    backgroundColor: "transparent",
    grid: { left: 10, right: 20, top: 16, bottom: 10, containLabel: true },
    tooltip: {
      trigger: "axis",
      valueFormatter: (v: number) => `högre än ${v} % av förskolorna`,
    },
    xAxis: {
      type: "category",
      data: points.map((p) => String(p.year)),
      boundaryGap: false,
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      min: 0,
      max: 100,
      interval: 25,
      axisLabel: { formatter: "{value} %" },
      splitLine: { lineStyle: { color: "var(--border-subtle)" } },
    },
    series: [
      {
        name: "Placering",
        type: "line",
        data: points.map((p) => ({
          value: p.pct,
          symbolSize: p.year === currentYear ? 11 : 7,
          itemStyle: p.year === currentYear ? { color: "var(--accent)", borderColor: "var(--surface)", borderWidth: 2 } : undefined,
        })),
        color: "var(--accent)",
        lineStyle: { width: 2.5 },
        areaStyle: { opacity: 0.08 },
        markLine: {
          silent: true,
          symbol: "none",
          label: { formatter: "mitten", position: "insideEndTop", color: "var(--faint)", fontSize: 11 },
          lineStyle: { type: "dashed", color: "var(--border-strong)" },
          data: [{ yAxis: 50 }],
        },
      },
    ],
  };
  return <ReactECharts option={option} style={{ height: 220 }} />;
}
