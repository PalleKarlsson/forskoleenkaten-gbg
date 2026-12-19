import ReactECharts from "./EChart.tsx";
import type { ResponseEntry } from "../data/client.tsx";

interface Props {
  responses: ResponseEntry[];
}

const COLORS = {
  stronglyAgree: "#2f7d4f",
  agree: "#8cc26d",
  neither: "#e6c45c",
  disagree: "#e3825a",
  stronglyDisagree: "#b4412c",
  dontKnow: "var(--faint)",
};

export function ResponseDistribution({ responses }: Props) {
  if (responses.length === 0) return null;

  const questions = responses.map((r) => r.question);

  const option = {
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
    },
    legend: {
      data: [
        "Instämmer helt",
        "Instämmer",
        "Varken eller",
        "Instämmer inte",
        "Instämmer inte alls",
        "Vet inte",
      ],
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
    series: [
      {
        name: "Instämmer helt",
        type: "bar",
        stack: "total",
        color: COLORS.stronglyAgree,
        data: responses.map((r) => r.stronglyAgree),
      },
      {
        name: "Instämmer",
        type: "bar",
        stack: "total",
        color: COLORS.agree,
        data: responses.map((r) => r.agree),
      },
      {
        name: "Varken eller",
        type: "bar",
        stack: "total",
        color: COLORS.neither,
        data: responses.map((r) => r.neither),
      },
      {
        name: "Instämmer inte",
        type: "bar",
        stack: "total",
        color: COLORS.disagree,
        data: responses.map((r) => r.disagree),
      },
      {
        name: "Instämmer inte alls",
        type: "bar",
        stack: "total",
        color: COLORS.stronglyDisagree,
        data: responses.map((r) => r.stronglyDisagree),
      },
      {
        name: "Vet inte",
        type: "bar",
        stack: "total",
        color: COLORS.dontKnow,
        data: responses.map((r) => r.dontKnow),
      },
    ],
  };

  const height = Math.max(300, responses.length * 50 + 100);

  return <ReactECharts option={option} style={{ height }} />;
}
