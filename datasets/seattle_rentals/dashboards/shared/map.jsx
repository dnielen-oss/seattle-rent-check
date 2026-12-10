// A Plotly street map (choroplethmap on CARTO's free "positron" tiles, no Mapbox token) that is safe
// against "Style is not done loading":
//   - the map is created once, empty, and data is only added after its style has loaded;
//   - every later update (new filter, new switch value) waits for the style again, and updates run
//     one after another, never on top of each other;
//   - if drawing still fails, visitors see a short message; the details go to the console.
// Hovering a shape calls onHover(id, {x, y}) with the mouse position inside the map, or onHover(null).
import React, { useEffect, useRef, useState } from "react";
import Plotly from "plotly.js-dist-min";
import { boundsOf } from "./ranked.jsx";
import { C, rgba } from "./ui.jsx";

// Resolve when the map's style has loaded (or after 10 s, so a missing basemap can't block forever).
function styleReady(el) {
  return new Promise((resolve) => {
    const m = el && el._fullLayout && el._fullLayout.map && el._fullLayout.map._subplot && el._fullLayout.map._subplot.map;
    const ok = () => !m || !m.isStyleLoaded || m.isStyleLoaded();
    if (ok()) return resolve();
    // Check often, and also on the map's own "idle" event; give up waiting after 10 s.
    let finished = false;
    const done = () => { if (finished) return; finished = true; clearInterval(poll); clearTimeout(t); resolve(); };
    const poll = setInterval(() => { if (ok()) done(); }, 100);
    const t = setTimeout(done, 10000);
    m.once("idle", done);
  });
}

// Clicking a shape calls onClick(id). Hovering a shape calls onHover(id, {x, y}) or onHover(null).
export function SafeMap({ traces, view, height, viewKey, onHover, onClick, ariaLabel }) {
  const ref = useRef(null);
  const queue = useRef(Promise.resolve());
  const created = useRef(false);
  const lastKey = useRef(null);
  const hover = useRef(onHover);
  hover.current = onHover;
  const click = useRef(onClick);
  click.current = onClick;
  // Plotly's map hover events don't carry the mouse position, so track it here.
  const mouse = useRef(null);
  const onMove = (e) => {
    const r = ref.current && ref.current.getBoundingClientRect();
    if (r) mouse.current = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  };
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const layout = {
      height,
      margin: { l: 0, r: 0, t: 0, b: 0 },
      paper_bgcolor: "rgba(0,0,0,0)",
      showlegend: false,
      map: { style: "carto-voyager", ...view },
      uirevision: viewKey, // keep the visitor's pan/zoom until the selection changes
    };
    const config = { responsive: true, displaylogo: false, scrollZoom: false, modeBarButtonsToRemove: ["toImage", "select2d", "lasso2d"] };
    // Only traces with data (an empty trace can leave a hidden map layer behind).
    // An empty point layer keeps the map (and its style) in place even before any shape has data;
    // without a map-type trace Plotly would draw ordinary chart axes instead.
    const anchor = { type: "scattermap", lat: [], lon: [], hoverinfo: "skip", showlegend: false };
    // Shaded areas (choroplethmap, by feature id) or point layers (scattermap dots, densitymap glow,
    // by lat/lon; their id for hover and click is in customdata).
    const data = [anchor, ...traces.filter((t) => (t.locations && t.locations.length) || (t.lat && t.lat.length))
      .map((t) => (t.type === "scattermap" || t.type === "densitymap" ? { showlegend: false, ...t }
        : { type: "choroplethmap", below: "", featureidkey: "id", showscale: false, ...t }))];
    queue.current = queue.current.then(async () => {
      if (!created.current) {
        await Plotly.newPlot(el, [anchor], layout, config);
        created.current = true;
        const at = (e) => {
          const r = el.getBoundingClientRect();
          const ev = e && e.event;
          return ev && ev.clientX != null ? { x: ev.clientX - r.left, y: ev.clientY - r.top, w: r.width, h: r.height } : mouse.current;
        };
        el.on("plotly_hover", (e) => {
          const p = e && e.points && e.points[0];
          const id = p ? (p.location != null ? p.location : p.customdata) : null;
          hover.current && hover.current(id != null ? id : null, at(e), p ? p.data.name : null);
        });
        el.on("plotly_unhover", () => hover.current && hover.current(null));
        el.on("plotly_click", (e) => {
          const p = e && e.points && e.points[0];
          const id = p ? (p.location != null ? p.location : p.customdata) : null;
          if (id != null && click.current) click.current(id, p.data.name);
        });
      }
      await styleReady(el);
      await Plotly.react(el, data, layout, config);
      // A new selection (e.g. a ZIP picked or cleared) always moves the map to the new view,
      // even if the visitor had panned or zoomed before.
      if (lastKey.current !== viewKey) {
        lastKey.current = viewKey;
        await Plotly.relayout(el, { "map.center": view.center, "map.zoom": view.zoom });
      }
      setFailed(false);
    }).catch((err) => {
      console.error("[map]", err);
      setFailed(true);
    });
  }, [traces, view, height, viewKey]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => { if (el._fullLayout) Plotly.Plots.resize(el); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => { if (ref.current) Plotly.purge(ref.current); }, []);

  return (
    <div style={{ position: "relative" }} onMouseMove={onMove}>
      <div ref={ref} role="img" aria-label={ariaLabel} style={{ width: "100%", height, borderRadius: 8, overflow: "hidden", background: C.chrome }} />
      {failed ? (
        <div style={{ position: "absolute", left: 12, right: 12, top: 12, background: C.card, border: `1px solid ${C.border}`, borderLeft: `6px solid ${C.none}`,
          borderRadius: 8, padding: "8px 12px", fontSize: 14 }}>
          The map didn't load. Please reload the page.
        </div>
      ) : null}
    </div>
  );
}

// Seattle's city limits (with a little margin): the map opens on these, taller than wide.
export const SEATTLE_BOUNDS = { lat0: 47.493, lat1: 47.737, lon0: -122.438, lon1: -122.226 };

// Center and zoom that fit a box into a map of width x height pixels. Web maps use 512-pixel
// tiles: at zoom z one pixel is 360 / (512 * 2^z) degrees of longitude, and a degree of latitude
// is 1 / cos(latitude) times longer on screen.
export function fitBounds({ lat0, lat1, lon0, lon1 }, width, height, pad = 1.08) {
  const lat = (lat0 + lat1) / 2;
  const lonSpan = Math.max(lon1 - lon0, 0.004) * pad, latSpan = Math.max(lat1 - lat0, 0.003) * pad;
  const zLon = Math.log2((360 * width) / (512 * lonSpan));
  const zLat = Math.log2((360 * height * Math.cos((lat * Math.PI) / 180)) / (512 * latSpan));
  return { center: { lat, lon: (lon0 + lon1) / 2 }, zoom: Math.max(9.5, Math.min(15, zLon, zLat)) };
}

// A sequential color scale for Plotly, from a light to a dark color (square-root spacing so a few
// very high values don't wash out the rest).
export function scale(light, dark) {
  const a = hex(light), b = hex(dark);
  return Array.from({ length: 11 }, (_, i) => {
    const t = Math.sqrt(i / 10);
    const c = a.map((v, k) => Math.round(v + (b[k] - v) * t));
    return [i / 10, `rgb(${c[0]},${c[1]},${c[2]})`];
  });
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function gradient(light, dark) {
  return `linear-gradient(90deg, ${scale(light, dark).map(([t, c]) => `${c} ${t * 100}%`).join(", ")})`;
}

// ── A shaded map of areas (ZIP codes or police areas) ────────────────────────────────────────
// rows: [{ id, shape (GeoJSON text), value (number or null), ...anything the hover card needs }].
// Rows with value == null are drawn gray (e.g. "too few rentals"); picked ids get an amber outline.
// hover(row) returns the card's content. The map opens on Seattle, taller than wide.
// zmin/colorscale: optional, e.g. rent (starts near the lowest rent, straight color steps).
// focus: id hovered in the list next to the map (navy outline). pick: id clicked in that list (amber
// outline, the map zooms to it and pins its details); "" = all of Seattle. See shared/ranked.jsx.
// onPick(id): clicking an area on the map picks it (clicking the picked one again clears it). Its details
// show in the "Your selection" panel under the filter bar (shared/selection.jsx).
// dimShapes: [{ id, shape }] drawn on top in a pale veil (ZIP codes above the "Max rent" budget).
export function AreaMap({ rows, light, dark, zmax, zmin = 0, colorscale, picked = [], hover, height = 640, width = 560, ariaLabel, opacity = 0.75, focus = null, pick = "", onPick, dimShapes = [] }) {
  const [hov, setHov] = React.useState(null);
  const geo = React.useMemo(() => ({
    type: "FeatureCollection",
    features: [...rows.map((r) => ({ type: "Feature", id: r.id, properties: {}, geometry: JSON.parse(r.shape) })),
      ...dimShapes.map((d) => ({ type: "Feature", id: `dim:${d.id}`, properties: {}, geometry: JSON.parse(d.shape) }))],
  }), [rows, dimShapes]);
  const withValue = rows.filter((r) => r.value != null), noValue = rows.filter((r) => r.value == null);
  const max = zmax || Math.max(1, ...withValue.map((r) => Number(r.value)));
  const pickedSet = new Set(picked);
  if (pick) pickedSet.add(pick);
  const focusOn = focus && focus !== pick && rows.some((r) => r.id === focus);
  const traces = React.useMemo(() => [
    { name: "none", geojson: geo, locations: noValue.map((r) => r.id), z: noValue.map(() => 0),
      colorscale: [[0, C.noData], [1, C.noData]], marker: { opacity: 0.8, line: { width: 0.8, color: "#ffffff" } }, hoverinfo: "none" },
    { name: "areas", geojson: geo, locations: withValue.map((r) => r.id), z: withValue.map((r) => Number(r.value)),
      zmin, zmax: max, colorscale: colorscale || scale(light, dark), marker: { opacity, line: { width: 0.8, color: "#ffffff" } }, hoverinfo: "none" },
    { name: "picked", geojson: geo, locations: [...pickedSet], z: [...pickedSet].map(() => 0),
      colorscale: [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0)"]], marker: { line: { width: 3.5, color: C.picked } }, hoverinfo: "skip" },
    ...(dimShapes.length ? [{ name: "dim", geojson: geo, locations: dimShapes.map((d) => `dim:${d.id}`), z: dimShapes.map(() => 0),
      colorscale: [[0, "rgba(255,255,255,0.62)"], [1, "rgba(255,255,255,0.62)"]], marker: { line: { width: 0 } }, hoverinfo: "skip" }] : []),
    ...(focusOn ? [{ name: "focus", geojson: geo, locations: [focus], z: [0],
      colorscale: [[0, rgba(C.navy, 0.12)], [1, rgba(C.navy, 0.12)]], marker: { line: { width: 3, color: C.navy } }, hoverinfo: "skip" }] : []),
  ], [geo, rows, light, dark, max, zmin, colorscale, picked.join("|"), pick, focusOn ? focus : "", dimShapes]);
  const pickRow = pick ? rows.find((r) => r.id === pick) : null;
  const view = React.useMemo(() => (pickRow ? fitBounds(boundsOf(pickRow.shape), width, height, 1.8) : fitBounds(SEATTLE_BOUNDS, width, height)),
    [width, height, pickRow]);
  const row = hov ? rows.find((r) => r.id === hov.id) : null;
  const flip = hov && hov.pos && hov.pos.x > hov.pos.w - 280;
  return (
    <div style={{ position: "relative" }} onMouseLeave={() => setHov(null)}>
      <SafeMap traces={traces} view={view} height={height} viewKey={`area-map-${pickRow ? pick : "all"}`} ariaLabel={ariaLabel}
               onHover={(id, pos) => setHov(id ? { id, pos } : null)}
               onClick={(id) => { if (onPick && rows.some((r) => r.id === id)) onPick(id === pick ? "" : id); }} />
      {row && hov.pos ? (
        <div className="rh-hover" style={{ top: Math.min(hov.pos.y + 14, height - 110), ...(flip ? { right: hov.pos.w - hov.pos.x + 14 } : { left: hov.pos.x + 14 }) }}>
          {hover(row)}
        </div>
      ) : null}
    </div>
  );
}

// A gradient legend under a map: light -> dark, with the end labels.
export function Legend({ light, dark, left, right, width = 260, background }) {
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ height: 12, width, borderRadius: 3, background: background || gradient(light, dark) }} />
      <div style={{ display: "flex", justifyContent: "space-between", width, fontSize: 12, color: C.sub }}>
        <span>{left}</span><span>{right}</span>
      </div>
    </div>
  );
}

// ── Five clear steps instead of a smooth color ramp ─────────────────────────────────────────
// The same five equal groups as the ZIP ratings: each value is ranked against all the others
// (police areas for crime, ZIP codes for rent) and put in one fifth.
export const STEP_NAMES = ["Much lower", "Lower", "About average", "Higher", "Much higher"];
export function fifths(values) {
  const vals = values.map(Number).filter((v) => !Number.isNaN(v));
  const groupOf = (v) => (vals.length ? Math.min(4, Math.floor((5 * vals.filter((x) => x < Number(v)).length) / vals.length)) : null);
  const ranges = STEP_NAMES.map(() => null);
  for (const v of vals) {
    const g = groupOf(v);
    ranges[g] = ranges[g] ? [Math.min(ranges[g][0], v), Math.max(ranges[g][1], v)] : [v, v];
  }
  return { groupOf, ranges };
}
// Plotly colorscale for z = group index 0..4 (zmin 0, zmax 4): one flat color per step.
export const stepScale = (colors) => colors.map((c, i) => [i / 4, c]);
// Legend: five labeled boxes, e.g. "Much higher: 180+ a year". fmt formats a number.
export function StepLegend({ colors, ranges, fmt, unit = "" }) {
  const label = (i) => {
    const r = ranges[i];
    if (!r) return null;
    const next = ranges.slice(i + 1).find(Boolean);
    const prev = ranges.slice(0, i).reverse().find(Boolean);
    if (!prev) return `under ${fmt(next ? next[0] : r[1])}`;
    if (!next) return `${fmt(r[0])}+`;
    return `${fmt(r[0])}–${fmt(r[1])}`;
  };
  return (
    <div className="rh-steplegend" role="list">
      {STEP_NAMES.map((n, i) => (label(i) ? (
        <div key={n} role="listitem" className="rh-step">
          <span className="rh-step-box" style={{ background: colors[i] }} />
          <span><b>{n}:</b> {label(i)}{unit ? ` ${unit}` : ""}</span>
        </div>
      ) : null))}
    </div>
  );
}
