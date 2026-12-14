// Chart pieces shared by the pages: Vega-Lite specs in the site's colors and type, drawn from rows
// the page already has (so a failed query shows the friendly message, never raw error text).
import React, { useEffect, useRef, useState } from "react";
import Plotly from "plotly.js-dist-min";
import { VegaChart, useQuery } from "@malloyyo/dashboard";
import { C } from "./ui.jsx";
import { isPending } from "./budget.jsx";

// Rows from a query, with errors kept for <FriendlyError>. While a Max rent's ZIP codes are still
// loading (isPending), the query waits: no rows and loading, never the zeros of an empty filter.
const NO_ROWS = [];
export function useRows(query, givens) {
  const wait = isPending(givens);
  const q = useQuery(givens ? { query, givens, skip: wait } : { query });
  // No answer yet (no result, no error) counts as loading too (see useBudgetQuery in budget.jsx).
  return wait ? { rows: NO_ROWS, loading: true, error: undefined } : { rows: q.rows || [], loading: q.loading || (!q.result && !q.error), error: q.error };
}

export const chartConfig = {
  view: { stroke: null },
  font: "system-ui, -apple-system, Segoe UI, sans-serif",
  axis: { labelColor: C.sub, titleColor: C.sub, gridColor: C.line, domainColor: C.border, tickColor: C.border, labelFontSize: 12, titleFontWeight: 500 },
  legend: { labelColor: C.text, labelFontSize: 12, orient: "top", title: null },
};

// Instant hover box for Vega charts. malloyyo's <VegaChart> puts a chart's tooltip into the browser's
// native `title` attribute, which shows late or not at all. This catches that text the moment Vega sets
// it, removes it, and shows the same lines right away in a box beside the mouse (as in my NYC dashboard).
export function TipBox({ children }) {
  const ref = useRef(null);
  const [tip, setTip] = useState(null);
  const [pos, setPos] = useState({ x: 0, y: 0, w: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const mo = new MutationObserver((ms) => {
      for (const m of ms) {
        const v = m.target.getAttribute("title");
        if (v === null) continue;
        setTip(v === "" ? null : v.split("\n"));
        m.target.removeAttribute("title");
      }
    });
    mo.observe(el, { subtree: true, attributes: true, attributeFilter: ["title"] });
    return () => mo.disconnect();
  }, []);
  const move = (e) => { const r = ref.current.getBoundingClientRect(); setPos({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width }); };
  const flip = pos.x > pos.w - 260;
  return (
    <div ref={ref} style={{ position: "relative" }} onMouseMove={move} onMouseLeave={() => setTip(null)}>
      {children}
      {tip ? (
        <div className="rh-hover" style={{ top: pos.y + 14, ...(flip ? { right: pos.w - pos.x + 14 } : { left: pos.x + 14 }) }}>
          {tip.map((line, i) => {
            const k = line.indexOf(": ");
            const label = k < 0 ? "" : line.slice(0, k).trim();
            return k < 0 ? <div key={i}><b>{line}</b></div>
              : <div key={i}>{label ? <span style={{ color: C.sub }}>{label}: </span> : null}<b>{line.slice(k + 2)}</b></div>;
          })}
        </div>
      ) : null}
    </div>
  );
}

// A chart from rows, with instant hover numbers: nothing (not raw errors) while loading or on failure.
export function Chart({ spec, rows }) {
  const chart = React.useMemo(() => (rows && rows.length ? <VegaChart spec={spec} data={rows} /> : null), [spec, rows]);
  if (!chart) return <div style={{ height: spec.height || 200, background: C.line, borderRadius: 6 }} />;
  return <TipBox>{chart}</TipBox>;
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

// A Vega-Lite chart that gets a numeric width from its box, for specs that can't use
// width "container" (vconcat, facet). make(width) returns the spec.
export function SizedChart({ make, rows, height = 300 }) {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const set = () => setW(Math.floor(el.getBoundingClientRect().width));
    set();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const chart = React.useMemo(() => (w > 0 && rows && rows.length ? <VegaChart spec={make(w)} data={rows} /> : null), [w, rows, make]);
  return <div ref={ref} style={{ width: "100%", minHeight: height }}>{chart ? <TipBox>{chart}</TipBox> : null}</div>;
}

// A plain Plotly chart (not a map), e.g. a treemap. Errors become a short message.
export function PlotlyBox({ data, layout, height = 420, ariaLabel }) {
  const ref = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !data || !data.length) return;
    Plotly.react(el, data, { height, margin: { l: 0, r: 0, t: 0, b: 0 }, paper_bgcolor: "rgba(0,0,0,0)",
      font: { family: "system-ui, -apple-system, Segoe UI, sans-serif", color: C.text }, ...layout },
      { responsive: true, displaylogo: false, displayModeBar: false })
      .then(() => setFailed(false)).catch((e) => { console.error("[chart]", e); setFailed(true); });
  }, [data, layout, height]);
  useEffect(() => () => { if (ref.current) Plotly.purge(ref.current); }, []);
  return (
    <div>
      <div ref={ref} role="img" aria-label={ariaLabel} style={{ width: "100%", height }} />
      {failed ? <p className="rh-note">This chart didn't load. Please reload the page.</p> : null}
    </div>
  );
}
