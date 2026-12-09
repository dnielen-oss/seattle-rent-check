import React, { useEffect, useMemo, useRef, useState } from "react";
import Plotly from "plotly.js-dist-min";
import { Controls, VegaChart, filters, useQuery, useUrlState } from "@malloyyo/dashboard";

// Main page of "Should I Rent Here? Seattle" (queries in overview.malloy). Top to bottom:
// headline numbers, ZIP filter + beat map, then details for the selection: a heat map of
// housing complaints/violations, crime by month, and buildings ranked by violations per 10 units.
//
// Maps: Plotly "choroplethmap" (MapLibre, no Mapbox token) on CARTO's free "positron" tiles, the
// same approach as the NYC closures map. The tiles load from CARTO's servers, so they show in the
// built site but not in `malloyyo dashboard dev` (its sandboxed preview has no network).

// ── look ──────────────────────────────────────────────────────────────────────────────────
// Fixed colors, so the same thing is the same color everywhere on the site.
const COLORS = {
  violent: "#b42318",   // ruby
  property: "#1f4fa3",  // sapphire
  other: "#6b7280",     // slate
  complaint: "#c2410c", // amber-orange
  violation: "#6d28d9", // violet
};
const card = {
  background: "var(--dash-panel-bg)",
  border: "1px solid var(--dash-border)",
  borderRadius: "var(--dash-radius)",
  padding: 16,
  minWidth: 0,
};
const muted = { color: "var(--dash-muted)", fontSize: 13, lineHeight: 1.45 };
const h2 = { margin: "0 0 4px", fontSize: 16 };
const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? "–" : Math.round(Number(n)).toLocaleString("en-US"));
const fmt1 = (n) => (n == null || Number.isNaN(Number(n)) ? "–" : Number(n).toFixed(1));
const fmt2 = (n) => (n == null || Number.isNaN(Number(n)) ? "–" : Number(n).toFixed(2));

// Dates arrive as Date objects or "YYYY-MM-DD[ hh:mm:ss]" strings; show them in UTC.
function toDate(v) {
  if (v == null) return null;
  if (v instanceof Date) return v;
  return new Date(String(v).slice(0, 10) + "T00:00:00Z");
}
const fmtDay = (v) => (toDate(v) ? toDate(v).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "–");
const fmtMonth = (v) => (toDate(v) ? toDate(v).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" }) : "–");

// The ZIP filter's value as plain text ("98103"), or null for all of Seattle.
function selectedZip(givens) {
  const v = givens && givens.ZIP;
  if (!v) return null;
  const s = String(v).replace(/^\s*f?['"]?|['"]?\s*$/g, "");
  return s || null;
}

// Link to a building's page. The same address `# drill { to=[building] }` produces, built
// with the same filter helper; custom pages can't use malloyyo's drill-enabled table.
const buildingHref = (b) => `building.html?${encodeURIComponent("$BUILDING")}=${encodeURIComponent(filters.oneOf(String(b)))}`;

// ── small pieces ──────────────────────────────────────────────────────────────────────────
function Tile({ label, value, sub, color }) {
  return (
    <div style={{ ...card, flex: "1 1 150px", padding: "12px 14px" }}>
      <div style={{ ...muted, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 650, marginTop: 2, color: color || "inherit" }}>{value}</div>
      {sub ? <div style={{ ...muted, fontSize: 12, marginTop: 2 }}>{sub}</div> : null}
    </div>
  );
}

function Toggle({ value, options, onChange, label }) {
  return (
    <div role="group" aria-label={label} style={{ display: "inline-flex", border: "1px solid var(--dash-border)", borderRadius: 6, overflow: "hidden" }}>
      {options.map(([v, text]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          style={{
            border: "none", padding: "5px 12px", fontSize: 13, cursor: "pointer",
            background: value === v ? "var(--dash-accent, #2563eb)" : "transparent",
            color: value === v ? "#fff" : "inherit",
          }}
        >{text}</button>
      ))}
    </div>
  );
}

// Sequential color ramp: light gray at 0, then the given hue, darker for more (square-root scale,
// so a few extreme areas don't wash out the rest).
function ramp(hex) {
  const to = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const stops = [[238, 238, 238], to.map((c) => Math.round(c + (255 - c) * 0.55)), to, to.map((c) => Math.round(c * 0.45))];
  return (t) => {
    const pos = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const i = Math.min(Math.floor(pos), stops.length - 2);
    const f = pos - i;
    const c = stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  };
}
function plotlyScale(hex) {
  const r = ramp(hex);
  return Array.from({ length: 21 }, (_, i) => [i / 20, r(Math.sqrt(i / 20))]);
}

function Legend({ hex, max, label }) {
  const r = ramp(hex);
  const ticks = [0, max / 4, max / 2, max].map((v) => Math.round(v)).filter((v, i, a) => a.indexOf(v) === i);
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ ...muted, fontSize: 12, marginBottom: 3 }}>{label}</div>
      <div style={{ display: "flex", height: 10, width: 240, borderRadius: 2, overflow: "hidden" }}>
        {Array.from({ length: 24 }, (_, i) => <div key={i} style={{ flex: 1, background: r(i / 23) }} />)}
      </div>
      <div style={{ position: "relative", width: 240, height: 16, ...muted, fontSize: 11 }}>
        {ticks.map((v) => (
          <span key={v} style={{ position: "absolute", left: `${(max ? Math.sqrt(v / max) : 0) * 100}%`, transform: "translateX(-50%)" }}>{fmt(v)}</span>
        ))}
      </div>
    </div>
  );
}

// A Plotly street map that draws GeoJSON polygons. `layers` is a list of choroplethmap traces
// (without type/below). Hover/click report the feature id.
function PolygonMap({ layers, view, height, viewKey, onHover, onUnhover, ariaLabel }) {
  const ref = useRef(null);
  const handlers = useRef({});
  handlers.current = { onHover, onUnhover };
  const attached = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Add polygon traces only once they have data (an empty first trace can leave a hidden layer).
    const traces = layers.filter((t) => t.locations && t.locations.length)
      .map((t) => ({ type: "choroplethmap", below: "", featureidkey: "id", showscale: false, ...t }));
    Plotly.react(el, traces, {
      height,
      margin: { l: 0, r: 0, t: 0, b: 0 },
      paper_bgcolor: "rgba(0,0,0,0)",
      map: { style: "carto-positron", ...view },
      uirevision: viewKey, // keep the user's pan/zoom until the selection changes
    }, { responsive: true, displaylogo: false, scrollZoom: false }).then(() => {
      if (attached.current) return;
      attached.current = true;
      const keyOf = (e) => e && e.points && e.points[0] && e.points[0].location;
      el.on("plotly_hover", (e) => handlers.current.onHover && handlers.current.onHover(keyOf(e)));
      el.on("plotly_unhover", () => handlers.current.onUnhover && handlers.current.onUnhover());
    });
  }, [layers, view, height, viewKey]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => { if (el._fullLayout) Plotly.Plots.resize(el); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => ref.current && Plotly.purge(ref.current), []);

  return <div ref={ref} role="img" aria-label={ariaLabel} style={{ width: "100%", height, borderRadius: 6, overflow: "hidden" }} />;
}

const SEATTLE_VIEW = { center: { lat: 47.614, lon: -122.33 }, zoom: 9.95 };

// Center and zoom that fit a list of [lat, lon] points into a map of about width x height pixels.
// Web maps use 512-pixel tiles: at zoom z one pixel is 360 / (512 * 2^z) degrees of longitude, and
// a degree of latitude is 1 / cos(latitude) times longer on screen.
function fitView(points, height = 480, width = 1100) {
  if (!points.length) return SEATTLE_VIEW;
  const lats = points.map((p) => p[0]), lons = points.map((p) => p[1]);
  const [la0, la1, lo0, lo1] = [Math.min(...lats), Math.max(...lats) + CELL_LAT, Math.min(...lons), Math.max(...lons) + CELL_LON];
  const lat = (la0 + la1) / 2;
  const lonSpan = Math.max(lo1 - lo0, 0.01) * 1.25, latSpan = Math.max(la1 - la0, 0.008) * 1.25;
  const zLon = Math.log2((360 * width) / (512 * lonSpan));
  const zLat = Math.log2((360 * height * Math.cos((lat * Math.PI) / 180)) / (512 * latSpan));
  return { center: { lat, lon: (lo0 + lo1) / 2 }, zoom: Math.max(10, Math.min(15, zLon, zLat)) };
}

// ── 1. headline ──────────────────────────────────────────────────────────────────────────
function Headline({ givens, years, zip, zipBeats }) {
  const h = useQuery({ query: "overview", givens }).rows?.[0];
  const c = useQuery({ query: "crime_headline", givens }).rows?.[0];
  const recent = years === "3";
  const cp10 = h && (recent ? h.complaints_3y_per_10_units : h.complaints_per_10_units);
  const vp10 = h && (recent ? h.violations_3y_per_10_units : h.violations_per_10_units);
  const nC = h && (recent ? h.complaint_count_3y : h.complaint_count);
  const nV = h && (recent ? h.violation_count_3y : h.violation_count);
  const nB = h && (recent ? h.buildings_with_violation_3y : h.buildings_with_violation);
  const when = recent ? "last 3 years" : "all years since 2003";
  const crimeSub = zip ? "in the police beats covering this ZIP" : "reported, all of Seattle";
  return (
    <div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <Tile label="Registered rentals" value={h ? fmt(h.rental_count) : "…"} sub={h ? `${fmt(h.building_count)} buildings` : null} />
        <Tile label="Rental units" value={h ? fmt(h.unit_count) : "…"} sub="in those registrations" />
        <Tile label="Complaints per 10 units" value={h ? fmt2(cp10) : "…"} color={COLORS.complaint}
              sub={h ? `${fmt(nC)} complaints, ${when}` : null} />
        <Tile label="Confirmed violations per 10 units" value={h ? fmt2(vp10) : "…"} color={COLORS.violation}
              sub={h ? `${fmt(nV)} violations at ${fmt(nB)} buildings, ${when}` : null} />
        <Tile label="Violent crimes per year" value={c ? fmt(c.violent_per_year) : "…"} color={COLORS.violent} sub={crimeSub} />
        <Tile label="Property crimes per year" value={c ? fmt(c.property_per_year) : "…"} color={COLORS.property} sub={crimeSub} />
      </div>
      {zip ? (
        <p style={{ ...muted, margin: "8px 2px 0" }}>
          <strong>Crime for a ZIP code covers whole police beats.</strong> Crime is recorded by police beat, not ZIP code, so
          these numbers cover the {zipBeats.length} beat{zipBeats.length === 1 ? "" : "s"} that contain this ZIP's rentals
          ({zipBeats.map((b) => b.beat).join(", ")}). Beats don't follow ZIP lines, so this area is larger than the ZIP itself.
        </p>
      ) : null}
    </div>
  );
}

// ── 2. beat map ──────────────────────────────────────────────────────────────────────────
function BeatMap({ givens, zip, zipBeats }) {
  const { rows, loading, error } = useQuery({ query: "beat_map" });
  const water = useQuery({ query: "water_beats" }).rows || [];
  const [measure, setMeasure] = useUrlState("beatcrime", "violent");
  const [hovered, setHovered] = useState(null);
  // Water beats (Harbor Unit H1-H3, and 99 on Lake Union) are drawn gray, outside the color scale.
  const isWater = (r) => r.is_water === true || r.is_water === "true";
  const beats = (rows || []).filter((r) => !isWater(r));
  const field = measure === "violent" ? "violent_per_year" : "property_per_year";
  const hex = measure === "violent" ? COLORS.violent : COLORS.property;
  const max = beats.reduce((m, r) => Math.max(m, Number(r[field])), 0);
  const sorted = beats.map((r) => Number(r[field])).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  const selected = useMemo(() => new Set(zip ? zipBeats.map((b) => b.beat) : []), [zip, zipBeats]);
  const rentalsIn = useMemo(() => new Map(zipBeats.map((b) => [b.beat, b])), [zipBeats]);

  const geojson = useMemo(() => ({
    type: "FeatureCollection",
    features: [...beats, ...water].map((r) => ({ type: "Feature", id: r.beat, properties: {}, geometry: JSON.parse(r.shape) })),
  }), [beats, water]);
  const layers = useMemo(() => {
    const waterFill = {
      geojson, locations: water.map((r) => r.beat), z: water.map(() => 0),
      colorscale: [[0, "rgba(203,213,225,0.35)"], [1, "rgba(203,213,225,0.35)"]],
      marker: { line: { width: 0.6, color: "#ffffff" } }, hoverinfo: "none",
    };
    const fill = {
      geojson, locations: beats.map((r) => r.beat), z: beats.map((r) => Number(r[field])),
      zmin: 0, zmax: Math.max(1, max), colorscale: plotlyScale(hex),
      marker: { opacity: 0.75, line: { width: 0.8, color: "#ffffff" } }, hoverinfo: "none",
    };
    const outline = {
      geojson, locations: [...selected], z: [...selected].map(() => 0),
      colorscale: [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0)"]],
      marker: { line: { width: 3, color: "#111827" } }, hoverinfo: "skip",
    };
    return [waterFill, fill, outline];
  }, [geojson, beats, water, field, max, hex, selected]);

  const shown = hovered ? beats.find((r) => r.beat === hovered) : null;
  const shownWater = hovered && !shown ? water.find((r) => r.beat === hovered) : null;
  return (
    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
      <section style={{ ...card, flex: "999 1 560px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h2 style={h2}>Reported Crime by Police Beat</h2>
          <Toggle label="Crime type" value={measure} onChange={setMeasure} options={[["violent", "Violent"], ["property", "Property"]]} />
        </div>
        <p style={{ ...muted, margin: "0 0 10px" }}>
          {measure === "violent" ? "Violent" : "Property"} offenses per year in each of Seattle's 51 land police beats, Dec 2023–Nov 2026.
          {zip ? <> Beats outlined in black contain rentals in <strong>{zip}</strong>.</> : " Pick a ZIP code to outline its beats."}
          {" "}Beats differ in size and in how many people live, work and go out in them, so busy downtown beats stand out.
        </p>
        {error ? <p style={{ color: "var(--dash-danger)" }}>{String(error.message || error)}</p> : null}
        {loading && !rows ? <p style={muted}>Loading…</p> : null}
        <PolygonMap layers={layers} view={SEATTLE_VIEW} height={520} viewKey="beats" ariaLabel="Map of Seattle police beats shaded by reported crime per year"
                    onHover={(k) => setHovered(k || null)} onUnhover={() => setHovered(null)} />
        <Legend hex={hex} max={max} label={`${measure === "violent" ? "Violent" : "Property"} offenses per year`} />
      </section>
      <aside style={{ ...card, flex: "1 1 300px", maxWidth: 400 }}>
        <h2 style={h2}>{shown ? `Beat ${shown.beat}` : "Beat details"}</h2>
        {shown ? (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <tbody>
              {[
                ["Precinct", shown.precinct],
                ["Violent offenses per year", fmt(shown.violent_per_year)],
                ["Property offenses per year", fmt(shown.property_per_year)],
                [`${measure === "violent" ? "Violent" : "Property"} vs. the median beat`, median ? `${fmt1(Number(shown[field]) / median)}×` : "–"],
                ["Area", `${fmt1(shown.area_km2)} km²`],
                ...(zip ? [[`Rentals in ${zip} here`, rentalsIn.get(shown.beat) ? fmt(rentalsIn.get(shown.beat).rental_count) : "none"]] : []),
              ].map(([k, v]) => (
                <tr key={k} style={{ borderTop: "1px solid var(--dash-border)" }}>
                  <td style={{ ...muted, padding: "6px 8px 6px 0" }}>{k}</td>
                  <td style={{ padding: "6px 0", textAlign: "right" }}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : shownWater ? (
          <p style={{ ...muted, margin: 0 }}>Beat {shownWater.beat} is a water beat ({shownWater.beat === "99" ? "mostly Lake Union" : "SPD Harbor Unit"}),
            with almost no rentals. It's shown in gray and left out of the comparisons.</p>
        ) : <p style={{ ...muted, margin: 0 }}>Hover over a beat to see its numbers. Gray areas are water beats.</p>}
        <p style={{ ...muted, margin: "12px 0 0", fontSize: 12 }}>
          <strong>Why beats and not dots?</strong> SPD hides the exact location of about a third of violent offenses (almost all
          rapes and homicides) but few property crimes. A map of crime locations would make violent crime look rarer than it is.
          Every offense still has a beat, so counting by beat keeps them all.
        </p>
      </aside>
    </div>
  );
}

// ── 3a. heat map of housing records ──────────────────────────────────────────────────────
const CELL_LAT = 0.00225; // must match overview.malloy (about 250 m)
const CELL_LON = 0.00333;
function HeatMap({ givens, years, zip }) {
  const { rows, loading, error } = useQuery({ query: years === "3" ? "heat_cells_3y" : "heat_cells_all", givens });
  const [kind, setKind] = useUrlState("heat", "violation");
  const [hovered, setHovered] = useState(null);
  const cells = rows || [];
  const field = kind === "violation" ? "violation_count" : "complaint_count";
  const hex = kind === "violation" ? COLORS.violation : COLORS.complaint;
  const shownCells = useMemo(() => cells.filter((r) => Number(r[field]) > 0), [cells, field]);
  const max = shownCells.reduce((m, r) => Math.max(m, Number(r[field])), 0);
  const key = (r) => `${Number(r.lat_cell).toFixed(5)}|${Number(r.lon_cell).toFixed(5)}`;
  const byKey = useMemo(() => new Map(cells.map((r) => [key(r), r])), [cells]);
  const geojson = useMemo(() => ({
    type: "FeatureCollection",
    features: shownCells.map((r) => {
      const a = Number(r.lat_cell), o = Number(r.lon_cell);
      return { type: "Feature", id: key(r), properties: {},
        geometry: { type: "Polygon", coordinates: [[[o, a], [o + CELL_LON, a], [o + CELL_LON, a + CELL_LAT], [o, a + CELL_LAT], [o, a]]] } };
    }),
  }), [shownCells]);
  const layers = useMemo(() => [{
    geojson, locations: shownCells.map(key), z: shownCells.map((r) => Number(r[field])),
    zmin: 0, zmax: Math.max(1, max), colorscale: plotlyScale(hex),
    marker: { opacity: 0.8, line: { width: 0 } }, hoverinfo: "none",
  }], [geojson, shownCells, field, max, hex]);
  const view = useMemo(() => (zip ? fitView(cells.map((r) => [Number(r.lat_cell), Number(r.lon_cell)]), 480) : SEATTLE_VIEW), [zip, cells]);
  const h = hovered ? byKey.get(hovered) : null;
  const what = kind === "violation" ? "confirmed violations" : "complaints";

  return (
    <section style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h2 style={h2}>Where Housing Problems Are Reported</h2>
        <Toggle label="Record kind" value={kind} onChange={setKind} options={[["violation", "Confirmed violations"], ["complaint", "Complaints"]]} />
      </div>
      <p style={{ ...muted, margin: "0 0 10px" }}>
        {kind === "violation" ? "Confirmed housing violations" : "Housing complaints"} ({years === "3" ? "last 3 years" : "all years since 2003"}) in squares about 250 m across, at every address
        in {zip ? `ZIP ${zip}` : "Seattle"}, rented or not. A complaint is a request someone filed; a violation is the city's own finding.
        Darker squares had more. Squares with none aren't drawn.
      </p>
      {error ? <p style={{ color: "var(--dash-danger)" }}>{String(error.message || error)}</p> : null}
      {loading && !rows ? <p style={muted}>Loading…</p> : null}
      <PolygonMap layers={layers} view={view} height={480} viewKey={`heat-${zip || "all"}-${cells.length ? "fit" : "wait"}`} ariaLabel={`Map of housing ${what} in 250 m squares`}
                  onHover={(k) => setHovered(k || null)} onUnhover={() => setHovered(null)} />
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "flex-end" }}>
        <Legend hex={hex} max={max} label={`${kind === "violation" ? "Confirmed violations" : "Complaints"} per square`} />
        <div style={{ ...muted, minHeight: 20 }}>
          {h ? <>This square: <strong style={{ color: COLORS.violation }}>{fmt(h.violation_count)}</strong> confirmed violation{Number(h.violation_count) === 1 ? "" : "s"},{" "}
            <strong style={{ color: COLORS.complaint }}>{fmt(h.complaint_count)}</strong> complaint{Number(h.complaint_count) === 1 ? "" : "s"}</> : "Hover over a square for its numbers."}
        </div>
      </div>
    </section>
  );
}

// ── 3b. crime by month ───────────────────────────────────────────────────────────────────
const chartBase = {
  width: "container",
  height: 220,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: {
    view: { stroke: null },
    axis: { labelColor: "#4b5563", titleColor: "#4b5563", gridColor: "#e5e7eb", domainColor: "#d1d5db", tickColor: "#d1d5db" },
    legend: { orient: "top", title: null, labelColor: "#4b5563" },
  },
};
function monthChart(types) {
  return {
    ...chartBase,
    transform: [
      { filter: { field: "crime_type", oneOf: types } },
      { calculate: "toDate(slice(datum.month_start, 0, 10))", as: "month" },
    ],
    layer: [
      { mark: { type: "line", strokeWidth: 2 } },
      { mark: { type: "point", filled: true, size: 30 }, encoding: { tooltip: [
        { field: "month", type: "temporal", title: "Month", format: "%B %Y", scale: { type: "utc" } },
        { field: "crime_type", title: "Type" },
        { field: "offense_count", title: "Offenses", format: "," },
      ] } },
    ],
    encoding: {
      x: { field: "month", type: "temporal", title: null, scale: { type: "utc" }, axis: { format: "%b %Y", labelAngle: 0, tickCount: 6 } },
      y: { field: "offense_count", type: "quantitative", title: "Offenses per month" },
      color: { field: "crime_type", type: "nominal", title: null,
        scale: { domain: types, range: types.map((t) => COLORS[t.toLowerCase()]) },
        legend: types.length > 1 ? {} : null },
    },
  };
}
const violentChart = monthChart(["Violent"]);
const propertyChart = monthChart(["Property", "Other"]);

function CrimeByMonth({ givens, zip }) {
  return (
    <section style={card}>
      <h2 style={h2}>Reported Crime by Month{zip ? " in the Police Beats Covering This ZIP" : ""}</h2>
      <p style={{ ...muted, margin: "0 0 10px" }}>
        Offenses reported to SPD each month, by SPD's Offense Category, Dec 2023–Nov 2026. Violent offenses are shown on their own
        because there are about 7 times fewer. "Other" includes simple assault, drug, fraud and trespass reports.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...muted, fontWeight: 600, color: COLORS.violent }}>Violent</div>
          <VegaChart spec={violentChart} query="crime_by_month" givens={givens} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...muted, fontWeight: 600 }}>Property and other</div>
          <VegaChart spec={propertyChart} query="crime_by_month" givens={givens} />
        </div>
      </div>
    </section>
  );
}

// ── 3c. ranked buildings ─────────────────────────────────────────────────────────────────
function TopBuildings({ givens, years, zip }) {
  const recent = years === "3";
  const { rows, loading, error } = useQuery({ query: recent ? "top_buildings_3y" : "top_buildings_all", givens });
  const h = useQuery({ query: "overview", givens }).rows?.[0];
  const total = h ? Number(h.building_count) : null;
  const withV = h ? Number(recent ? h.buildings_with_violation_3y : h.buildings_with_violation) : null;
  const list = rows || [];
  const th = { textAlign: "right", padding: "6px 8px", fontWeight: 600, fontSize: 12, color: "var(--dash-muted)", position: "sticky", top: 0, background: "var(--dash-panel-bg)" };
  const td = { textAlign: "right", padding: "5px 8px", fontSize: 13, borderTop: "1px solid var(--dash-border)" };
  const when = recent ? "last 3 years" : "all years";
  return (
    <section style={card}>
      <h2 style={h2}>Buildings with the Most Confirmed Violations per 10 Units</h2>
      <p style={{ ...muted, margin: "0 0 6px" }}>
        Registered rental buildings in {zip ? `ZIP ${zip}` : "Seattle"}, ranked by confirmed violations ({when}) per 10 rental units, then by
        violations and complaints. A building is every registration at one address (condo towers register each unit separately).
        One violation in a 1-unit house is 10 per 10 units, so look at the counts too. <strong>Click an address</strong> for its records.
      </p>
      {total != null && total > 300 ? (
        <p style={{ ...muted, margin: "0 0 8px", color: "var(--dash-text, inherit)" }}>
          Showing the <strong>top 300 of {fmt(total)} buildings</strong>. {fmt(withV)} of them had a confirmed violation in {when === "all years" ? "any year" : "the last 3 years"}
          {withV != null && withV < 300 ? "; the rest of the list is buildings with complaints but no violation, then none at all." : "."}
        </p>
      ) : null}
      {error ? <p style={{ color: "var(--dash-danger)" }}>{String(error.message || error)}</p> : null}
      {loading && !rows ? <p style={muted}>Loading…</p> : null}
      <div style={{ maxHeight: 480, overflow: "auto", border: "1px solid var(--dash-border)", borderRadius: 6 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: "right", width: 36 }}>#</th>
              <th style={{ ...th, textAlign: "left" }}>Building (address)</th>
              <th style={th}>ZIP</th>
              <th style={th}>Units</th>
              <th style={{ ...th, color: COLORS.violation }}>Violations per 10 units</th>
              <th style={{ ...th, color: COLORS.violation }}>Violations</th>
              <th style={{ ...th, color: COLORS.complaint }}>Complaints</th>
              <th style={th}>Last violation</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={r.building}>
                <td style={{ ...td, color: "var(--dash-muted)" }}>{i + 1}</td>
                <td style={{ ...td, textAlign: "left" }}><a href={buildingHref(r.building)} style={{ color: "var(--dash-accent, #2563eb)" }}>{r.building}</a></td>
                <td style={td}>{r.zip_code}</td>
                <td style={td}>{fmt(r.units)}</td>
                <td style={{ ...td, fontWeight: 600 }}>{fmt1(r.violations_per_10)}</td>
                <td style={td}>{fmt(r.violations)}</td>
                <td style={td}>{fmt(r.complaints)}</td>
                <td style={td}>{r.last_violation ? fmtDay(r.last_violation) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── notes ────────────────────────────────────────────────────────────────────────────────
function Notes({ dates }) {
  return (
    <section style={{ ...card, background: "transparent" }}>
      <h2 style={{ ...h2, fontSize: 14 }}>What these numbers can and can't tell you</h2>
      <ul style={{ ...muted, margin: "4px 0 0", paddingLeft: 18 }}>
        <li><strong>Complaints are not violations.</strong> A complaint is a request someone filed: an allegation or a question. A violation is the city's own finding after inspection.</li>
        <li><strong>Only registered rentals</strong> are ranked. Housing records are matched to a building by its address or the same map point, so a record about one unit counts for the whole building.</li>
        <li><strong>Crime numbers are reported offenses</strong>, counted by police beat, Dec 2023–Nov 2026. Not every crime is reported, and beats with many visitors (downtown, nightlife) have more reports per resident.</li>
        <li><strong>Problem types are approximate:</strong> they come from keywords, because complaint descriptions aren't published here (they can contain names). Each record links to the city's official page.</li>
        <li>No landlord, owner or tenant names are included. ZIP codes missing in the city's data (about 3%) were filled in from nearby rentals.</li>
      </ul>
      {dates ? (
        <p style={{ ...muted, fontSize: 12, margin: "8px 0 0" }}>
          Sources: Seattle Open Data (Rental Property Registration; Code Complaints and Violations; SPD Crime Data) and City of Seattle GIS (police beats).
          Housing records through {fmtDay(dates.housing_newest_record)}; crime {fmtMonth(dates.crime_first_month)}–{fmtMonth(dates.crime_last_month)}; data built {fmtDay(dates.built_on)}.
        </p>
      ) : null}
    </section>
  );
}

// ── page ─────────────────────────────────────────────────────────────────────────────────
export default function Dashboard({ dashboard, givens }) {
  const zip = selectedZip(givens);
  const [years, setYears] = useUrlState("years", "3");
  const zipBeatsQ = useQuery({ query: "zip_beats_selected", givens });
  const zipBeats = zip ? (zipBeatsQ.rows || []) : [];
  const dates = useQuery({ query: "data_dates" }).rows?.[0];

  return (
    <div style={{ padding: "16px 24px", display: "flex", flexDirection: "column", gap: 16, maxWidth: 1400, margin: "0 auto" }}>
      <header>
        <h1 style={{ margin: 0, fontSize: 24 }}>Should I Rent Here? <span style={{ color: "var(--dash-muted)", fontWeight: 500 }}>·</span> {zip ? `ZIP ${zip}` : "All of Seattle"}</h1>
        <p style={{ ...muted, fontSize: 14, margin: "4px 0 0" }}>
          Housing complaints and confirmed code violations at Seattle's registered rentals, and reported crime around them.
          {dates ? ` Data through ${fmtDay(dates.housing_newest_record)}.` : ""}
        </p>
      </header>
      <div style={{ display: "flex", gap: 16, alignItems: "flex-end", flexWrap: "wrap" }}>
        <div style={{ flex: "0 1 auto" }}><Controls /></div>
        <div style={{ paddingBottom: 14 }}>
          <div style={{ ...muted, fontSize: 12, marginBottom: 4 }}>Housing records from</div>
          <Toggle label="Years of housing records" value={years} onChange={setYears} options={[["3", "Last 3 years"], ["all", "All years (since 2003)"]]} />
        </div>
      </div>
      <Headline givens={givens} years={years} zip={zip} zipBeats={zipBeats} />
      <BeatMap givens={givens} zip={zip} zipBeats={zipBeats} />
      <h2 style={{ margin: "8px 0 -4px", fontSize: 18 }}>Details for {zip ? `ZIP ${zip}` : "all of Seattle"}</h2>
      <HeatMap givens={givens} years={years} zip={zip} />
      <CrimeByMonth givens={givens} zip={zip} />
      <TopBuildings givens={givens} years={years} zip={zip} />
      <Notes dates={dates} />
    </div>
  );
}
