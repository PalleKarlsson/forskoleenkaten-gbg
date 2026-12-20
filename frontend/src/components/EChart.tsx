/**
 * Tree-shaken ECharts wrapper: registers only what the site uses (bar and line
 * series, grid/legend/title/tooltip) instead of pulling in the full library.
 * Drop-in replacement for the default export of "echarts-for-react".
 */
import ReactEChartsCore from "echarts-for-react/lib/core";
import type { EChartsReactProps } from "echarts-for-react/lib/types";
import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
// ECharts 6 ignores grid.containLabel unless this is registered; our charts rely on it
import { LegacyGridContainLabel } from "echarts/features";
import { useMemo } from "react";
import { cssVar, useTheme } from "../theme.ts";

echarts.use([
  BarChart,
  LineChart,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
  CanvasRenderer,
  LegacyGridContainLabel,
]);

/**
 * Series palettes per theme for charts that don't set their own colours.
 * (ECharts 6's default palette includes a grey that disappears on dark.)
 */
const PALETTE_DARK = ["#5cc4c0", "#e8a060", "#a9c97c", "#ef7b5c", "#8fb4ff", "#d9b44a", "#c49bd9", "#6fd3a0", "#f09ac0"];
const PALETTE_LIGHT = ["#0f6e72", "#c4702f", "#5d8a3a", "#c24a2c", "#3e6fc4", "#a88416", "#8a5aa6", "#2f8f62", "#b34d7a"];

/** Deep-copy an option object, resolving "var(--x)" colour strings for canvas rendering. */
function resolveVars<T>(v: T): T {
  if (typeof v === "string") return cssVar(v) as T;
  if (Array.isArray(v)) return v.map(resolveVars) as T;
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, resolveVars(x)])) as T;
  }
  return v;
}

export default function ReactECharts(props: Omit<EChartsReactProps, "echarts">) {
  const mode = useTheme();
  const option = useMemo(() => {
    const base = props.option?.color ? props.option : { color: mode === "dark" ? PALETTE_DARK : PALETTE_LIGHT, ...props.option };
    return resolveVars({
      textStyle: { fontFamily: "'Figtree Variable', Figtree, system-ui, sans-serif" },
      ...base,
      backgroundColor: "transparent",
    });
    // mode: re-resolve CSS variables when the theme changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.option, mode]);
  return (
    <ReactEChartsCore
      key={mode}
      echarts={echarts}
      {...props}
      theme={mode === "dark" ? "dark" : undefined}
      option={option}
    />
  );
}
