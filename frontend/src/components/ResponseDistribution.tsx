import ReactECharts from "./EChart.tsx";
import type { ResponseEntry } from "../data/client.tsx";

interface Props {
  responses: ResponseEntry[];
  /** Answer scale, e.g. "1-5"; 2007–09 reports group answers into low / middle / high */
  scale?: string;
}

const COLORS = {
  stronglyAgree: "#2f7d4f",
  agree: "#8cc26d",
  neither: "#e6c45c",
  disagree: "#e3825a",
  stronglyDisagree: "#b4412c",
  dontKnow: "var(--faint)",
};

type Key = keyof typeof COLORS;

export function labelsFor(scale: string | undefined): Record<Key, string> {
  if (scale === "1-10")
    return { stronglyAgree: "Högt (8–10)", agree: "", neither: "Mellan (5–7)", disagree: "", stronglyDisagree: "Lågt (1–4)", dontKnow: "Ej svar" };
  if (scale === "1-3")
    return { stronglyAgree: "Högt (3)", agree: "", neither: "Mellan (2)", disagree: "", stronglyDisagree: "Lågt (1)", dontKnow: "Ej svar" };
  return {
    stronglyAgree: "Instämmer helt",
    agree: "Instämmer",
    neither: "Varken eller",
    disagree: "Instämmer inte",
    stronglyDisagree: "Instämmer inte alls",
    dontKnow: "Vet inte",
  };
}

export function ResponseDistribution({ responses, scale }: Props) {
  if (responses.length === 0) return null;

  const questions = responses.map((r) => r.question);
  const labels = labelsFor(scale);
  // Only categories this report actually has (2007–09: three groups)
  const keys = (Object.keys(COLORS) as Key[]).filter((k) => labels[k] && responses.some((r) => r[k] != null));

  const option = {
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
    },
    legend: {
      data: keys.map((k) => labels[k]),
      bottom: 0,
      textStyle: { fontSize: 11 },
    },
    grid: {
      left: 10,
      right: 30,
      top: 10,
      bottom: 60,
      containLabel: true,
    },
    xAxis: {
      type: "value",
      max: 100,
      axisLabel: { formatter: "{value}%" },
    },
    yAxis: {
      type: "category",
      data: questions,
      inverse: true,
      axisLabel: {
        fontSize: 11,
        width: 300,
        overflow: "break",
      },
    },
    series: keys.map((k) => ({
      name: labels[k],
      type: "bar",
      stack: "total",
      color: COLORS[k],
      data: responses.map((r) => r[k]),
    })),
  };

  const height = Math.max(300, responses.length * 50 + 100);

  return <ReactECharts option={option} style={{ height }} />;
}
