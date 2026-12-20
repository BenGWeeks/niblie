import type { ChartType, Plugin } from "chart.js";
declare module "chart.js" {
  interface PluginOptionsByType<TType extends ChartType> {
    targetWeight?: TType extends "line" ? { kilograms: number | null } : never;
  }
}
export const targetWeightPlugin: Plugin<"line", { kilograms: number | null }> =
  {
    id: "targetWeight",
    afterDatasetsDraw(chart, _args, options) {
      if (options.kilograms == null) return;
      const y = chart.scales.y.getPixelForValue(options.kilograms),
        { left, right, top, bottom } = chart.chartArea;
      if (y < top || y > bottom) return;
      const ctx = chart.ctx;
      ctx.save();
      ctx.strokeStyle = "#a16a28";
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.restore();
    },
  };
