import ReactECharts from "./EChart.tsx";
import type { SchoolDetail } from "../data/client.tsx";

interface Props {
  schools: SchoolDetail[];
  colorMap?: Map<number, string>;
}

export function SchoolCompare({ schools, colorMap }: Props) {
  if (schools.length < 2) return null;

  // Build area-level comparison
  const areaNames = new Set<string>();
  const schoolAreaMeans = schools.map((s) => {
    const map = new Map<string, number[]>();
    for (const m of s.means) {
      const area = m.area || "Övrigt";
      areaNames.add(area);
      if (!map.has(area)) map.set(area, []);
      if (m.school !== null) map.get(area)!.push(m.school);
    }
    return map;
  });

  const areas = [...areaNames];
  const avg = (arr: number[]) =>
    arr.length > 0
      ? parseFloat((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2))
      : 0;

  const option = {
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
    },
    legend: {
      data: schools.map((s) => s.schoolName),
      bottom: 0,
    },
    grid: {
      left: 10,
      containLabel: true,
      right: 30,
      top: 10,
      bottom: 60,
    },
    xAxis: {
      type: "value",
      min: (v: { min: number }) => Math.max(1, Math.floor((v.min - 0.2) * 2) / 2),
      max: (v: { max: number }) => (v.max > 7 ? 10 : v.max > 5 ? 7 : 5),
    },
    yAxis: {
      type: "category",
      data: areas,
      inverse: true,
    },
    series: schools.map((s, i) => ({
      name: s.schoolName,
      type: "bar",
      data: areas.map((a) => avg(schoolAreaMeans[i].get(a) || [])),
      ...(colorMap?.get(s.id) ? { itemStyle: { color: colorMap.get(s.id) } } : {}),
    })),
  };

  return <ReactECharts option={option} style={{ height: 350 }} />;
}
