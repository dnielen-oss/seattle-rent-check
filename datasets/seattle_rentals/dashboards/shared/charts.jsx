// Chart pieces shared by the pages: Vega-Lite specs in the site's colors and type, drawn from rows
// the page already has (so a failed query shows the friendly message, never raw error text).
import React from "react";
import { VegaChart, useQuery } from "@malloyyo/dashboard";
import { C } from "./ui.jsx";

// Rows from a query, with errors kept for <FriendlyError>.
export function useRows(query, givens) {
  const q = useQuery(givens ? { query, givens } : { query });
  return { rows: q.rows || [], loading: q.loading, error: q.error };
}

export const chartConfig = {
  view: { stroke: null },
  font: "system-ui, -apple-system, Segoe UI, sans-serif",
  axis: { labelColor: C.sub, titleColor: C.sub, gridColor: "#E6E9EE", domainColor: "#D0D5DD", tickColor: "#D0D5DD", labelFontSize: 12, titleFontWeight: 500 },
  legend: { labelColor: C.text, labelFontSize: 12, orient: "top", title: null },
};

// A chart from rows: nothing (not raw errors) while loading or on failure.
export function Chart({ spec, rows }) {
  if (!rows || !rows.length) return <div style={{ height: spec.height || 200, background: "#F6F7F9", borderRadius: 6 }} />;
  return <VegaChart spec={spec} data={rows} />;
}

// One line over time. x: a temporal field ("month") or ordinal ("opened_in").
export function lineSpec({ x, xType = "temporal", y, color, height = 200, title, tooltipX = "Month", yTitle = null, xFormat }) {
  const temporal = xType === "temporal";
  return {
    width: "container", height,
    autosize: { type: "fit", contains: "padding", resize: true },
    config: chartConfig,
    ...(temporal ? { transform: [{ calculate: `toDate(slice(datum.${x}, 0, 10))`, as: "_x" }] } : {}),
    layer: [
      { mark: { type: "area", color, opacity: 0.12 } },
      { mark: { type: "line", color, strokeWidth: 2.5 } },
      { mark: { type: "point", filled: true, size: 30, color }, encoding: { tooltip: [
        temporal ? { field: "_x", type: "temporal", title: tooltipX, format: "%B %Y", scale: { type: "utc" } } : { field: x, title: tooltipX },
        { field: y, title, format: "," }] } },
    ],
    encoding: {
      x: temporal
        ? { field: "_x", type: "temporal", title: null, scale: { type: "utc" }, axis: { format: xFormat || "%b %Y", labelAngle: 0, tickCount: 6 } }
        : { field: x, type: "ordinal", title: null, axis: { labelAngle: 0 } },
      y: { field: y, type: "quantitative", title: yTitle, axis: { tickCount: 4 } },
    },
  };
}

// Ranked horizontal bars. Rows need `label`, the value field, and `picked` (true = amber).
// avg: draws a dashed "Seattle average" line.
export function barSpec({ value, color, title, format = ",.0f", avg = null, avgLabel = "Seattle average", height, labelWidth = 170 }) {
  const layers = [
    { mark: { type: "bar", cornerRadiusEnd: 3, height: { band: 0.72 } },
      encoding: {
        color: { condition: { test: "datum.picked", value: C.picked }, value: color },
        tooltip: [{ field: "label", title: " " }, { field: value, title, format }],
      } },
    { mark: { type: "text", align: "left", dx: 4, fontSize: 12, color: C.text }, encoding: { text: { field: value, format } } },
  ];
  if (avg != null) {
    layers.push({ data: { values: [{ avg }] }, mark: { type: "rule", strokeDash: [4, 3], color: C.text, strokeWidth: 1.2 },
      encoding: { x: { field: "avg", type: "quantitative" }, y: null } });
    layers.push({ data: { values: [{ avg, t: avgLabel }] }, mark: { type: "text", align: "left", dx: 4, dy: -6, fontSize: 11, color: C.sub, baseline: "bottom" },
      encoding: { x: { field: "avg", type: "quantitative" }, y: { value: 0 }, text: { field: "t" } } });
  }
  return {
    width: "container", height,
    autosize: { type: "fit", contains: "padding", resize: true },
    config: chartConfig,
    encoding: {
      y: { field: "label", type: "nominal", sort: null, title: null, axis: { labelLimit: labelWidth, labelFontSize: 12.5, labelColor: C.text, ticks: false, domain: false } },
      x: { field: value, type: "quantitative", title: null, axis: { grid: true, labels: false, ticks: false, domain: false } },
    },
    layer: layers,
  };
}

// Last 12 months vs the 12 before: "about the same as last year", "down 5%", "up 8%".
export function trendWords(rows, type) {
  const list = rows.filter((r) => r.crime_type === type).sort((a, b) => String(a.month_start).localeCompare(String(b.month_start)));
  if (list.length < 24) return null;
  const sum = (xs) => xs.reduce((s, r) => s + Number(r.offense_count), 0);
  const last = sum(list.slice(-12)), prev = sum(list.slice(-24, -12));
  if (!prev) return null;
  const p = Math.round((100 * (last - prev)) / prev);
  return Math.abs(p) < 3 ? "about the same as last year" : p < 0 ? `down ${-p}%` : `up ${p}%`;
}
// Two totals in words: "down 20%", "up 15%", "about the same".
export function changeWords(now, before) {
  if (!before) return null;
  const p = Math.round((100 * (now - before)) / before);
  return Math.abs(p) < 3 ? "about the same" : p < 0 ? `down ${-p}%` : `up ${p}%`;
}
