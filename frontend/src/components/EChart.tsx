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
  TitleComponent,
  TooltipComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

echarts.use([
  BarChart,
  LineChart,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  CanvasRenderer,
]);

/**
 * Series palette of the ECharts 5 dark theme. ECharts 6 ships a new default
 * palette that includes a dark grey nearly invisible on our background, so
 * pin the previous one for charts that don't set their own colours.
 */
const PALETTE = ["#4992ff", "#7cffb2", "#fddd60", "#ff6e76", "#58d9f9", "#05c091", "#ff8a45", "#8d48e3", "#dd79ff"];

export default function ReactECharts(props: Omit<EChartsReactProps, "echarts">) {
  const option = props.option?.color ? props.option : { color: PALETTE, ...props.option };
  return <ReactEChartsCore echarts={echarts} {...props} option={option} />;
}
