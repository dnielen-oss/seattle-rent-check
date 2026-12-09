import React, { useMemo, useState } from "react";
import { VegaChart, useQuery, useUrlState } from "@malloyyo/dashboard";
import {
  C, PageShell, ZipFilter, BuildingSearch, Switch, FriendlyError, Tile, Swatch, useGoTo, buildingGivens, buildingHref,
  fmt, fmt1, per1000, inHundred, fmtDay, fmtMonth, since3y, titleAddress, plural, selectedZip, median, vsTypical,
} from "./shared/ui.jsx";
import { SafeMap, SEATTLE_BOUNDS, fitBounds, scale, gradient } from "./shared/map.jsx";

// Main page: "Should I rent here?" (queries in overview.malloy). For renters, not data people:
// every section is a renter's question with an answer computed for the current selection.

const CELL_LAT = 0.00225; // must match overview.malloy (about 250 m)
const CELL_LON = 0.00333;
const MAP_W = 640, MAP_H = 720; // the map card is taller than wide, like Seattle

// Map colors: soft purple shading for crime, strong green squares for housing problems.
const CRIME_SCALE = scale("#FBF4F8", "#A24F8A");
const VIOLATION_SCALE = scale("#BFE5D6", C.violation);
const COMPLAINT_SCALE = scale("#DDF1E8", "#2C9A79");

// ── How to use ───────────────────────────────────────────────────────────────────────────────
function HowTo() {
  return (
    <section className="rh-card" aria-label="How to use this page">
      <h3 style={{ marginBottom: 12 }}>How to use this page</h3>
      <ol className="rh-steps">
        <li><span><b>Pick a ZIP code</b> or type an address in <b>Find a building</b>, in the bar at the top.</span></li>
        <li><span><b>Check the map:</b> <span style={{ color: C.violent, fontWeight: 600 }}>purple shading</span> shows reported crime,{" "}
          <span style={{ color: C.violation, fontWeight: 600 }}>green squares</span> show housing problems.</span></li>
        <li><span><b>Click a building</b> in the list to see its full record, with links to the city's files.</span></li>
      </ol>
      <div className="rh-words">
        <div><b>Police beat</b>One of 51 small areas the Seattle Police Department counts crime in, a few blocks to a few miles wide.</div>
        <div><b><span style={{ color: C.complaintText }}>Complaint</span></b>Someone told the city about a problem, like no heat or mold. Not checked yet.</div>
        <div><b><span style={{ color: C.violation }}>Confirmed violation</span></b>A city inspector checked and found the problem. This is the stronger signal.</div>
        <div><b>Per 1,000 units</b>Counts divided by the number of rental apartments and houses, so big and small areas compare fairly.</div>
      </div>
    </section>
  );
}

// ── At a glance ──────────────────────────────────────────────────────────────────────────────
function AtAGlance({ h, city, crime, typical, zip, zipBeats, recent, since, loading }) {
  const k = (row, name) => row && Number(recent ? row[`${name}_3y`] : row[name]);
  const when = recent ? `since ${since}` : "since 2003";
  const avgViolent = crime && zipBeats.length ? Number(crime.violent_per_year) / zipBeats.length : null;
  return (
    <div className="rh-tiles">
      <Tile q="How many rentals are here?" loading={loading}
            value={h ? fmt(h.building_count) : "…"} unit="buildings"
            label={h ? `${fmt(h.unit_count)} rental units in ${fmt(h.rental_count)} registrations` : ""}
            compare={zip && city && h ? `${inHundred(h.unit_count, city.unit_count)} in 100 of Seattle's rental units` : "Registered with the city's rental inspection program"} />
      <Tile q="How many buildings had a confirmed violation?" color={C.violation} loading={loading}
            value={h ? inHundred(k(h, "buildings_with_violation"), h.building_count) : "…"} unit="in 100"
            label={h ? `buildings had at least one ${when} (${fmt(k(h, "buildings_with_violation"))} buildings)` : ""}
            compare={zip && city ? `Seattle overall: ${inHundred(k(city, "buildings_with_violation"), city.building_count)} in 100` : "Most buildings have none"} />
      <Tile q="How many housing problems were reported?" color={C.violation} loading={loading}
            value={h ? per1000(k(h, "violation_count"), h.unit_count) : "…"} unit="per 1,000 units"
            label={h ? <>confirmed violations {when}, plus <b style={{ color: C.complaintText }}>{per1000(k(h, "complaint_count"), h.unit_count)} complaints</b> per 1,000 units</> : ""}
            compare={zip && city ? `Seattle overall: ${per1000(k(city, "violation_count"), city.unit_count)} violations and ${per1000(k(city, "complaint_count"), city.unit_count)} complaints` : null} />
      <Tile q="How much crime is reported nearby?" color={C.violent} loading={loading}
            value={crime ? fmt(crime.violent_per_year) : "…"} unit="a year"
            label={crime ? <>violent crimes reported, plus <b style={{ color: C.propertyText }}>{fmt(crime.property_per_year)} property crimes</b></> : ""}
            compare={zip ? `In the ${plural(zipBeats.length, "police beat")} covering ${zip}: ${vsTypical(avgViolent, typical)} for violent crime`
                         : "All of Seattle, Dec 2023 – Nov 2026"} />
    </div>
  );
}

// ── The combined map ─────────────────────────────────────────────────────────────────────────
function NeighborhoodMap({ givens, zip, zipBeats, beats, water, recent, since, typical, answer }) {
  const [layers, setLayers] = useUrlState("layers", "both");
  const [crimeKind, setCrimeKind] = useUrlState("crime", "violent");
  const [housingKind, setHousingKind] = useUrlState("housing", "violation");
  const cellsQ = useQuery({ query: recent ? "heat_cells_3y" : "heat_cells_all", givens });
  const [hover, setHover] = useState(null);
  const cells = cellsQ.rows || [];
  const showCrime = layers !== "housing", showHousing = layers !== "crime";
  const cField = crimeKind === "violent" ? "violent_per_year" : "property_per_year";
  const hField = housingKind === "violation" ? "violation_count" : "complaint_count";
  const picked = useMemo(() => new Set(zip ? zipBeats.map((b) => b.beat) : []), [zip, zipBeats]);
  const cellKey = (r) => `${Number(r.lat_cell).toFixed(5)}|${Number(r.lon_cell).toFixed(5)}`;
  const shown = useMemo(() => cells.filter((r) => Number(r[hField]) > 0), [cells, hField]);
  const cMax = beats.reduce((m, r) => Math.max(m, Number(r[cField])), 0);
  const hMax = shown.reduce((m, r) => Math.max(m, Number(r[hField])), 0);

  const geo = useMemo(() => {
    const feats = [...beats, ...water].map((r) => ({ type: "Feature", id: r.beat, properties: {}, geometry: JSON.parse(r.shape) }));
    for (const r of cells) {
      const a = Number(r.lat_cell), o = Number(r.lon_cell);
      feats.push({ type: "Feature", id: cellKey(r), properties: {},
        geometry: { type: "Polygon", coordinates: [[[o, a], [o + CELL_LON, a], [o + CELL_LON, a + CELL_LAT], [o, a + CELL_LAT], [o, a]]] } });
    }
    return { type: "FeatureCollection", features: feats };
  }, [beats, water, cells]);

  const traces = useMemo(() => {
    const t = [];
    t.push({ name: "water", geojson: geo, locations: water.map((r) => r.beat), z: water.map(() => 0),
      colorscale: [[0, C.water], [1, C.water]], marker: { opacity: 0.45, line: { width: 0.6, color: "#fff" } }, hoverinfo: "none" });
    if (showCrime) {
      t.push({ name: "beats", geojson: geo, locations: beats.map((r) => r.beat), z: beats.map((r) => Number(r[cField])),
        zmin: 0, zmax: Math.max(1, cMax), colorscale: CRIME_SCALE, marker: { opacity: 0.55, line: { width: 0.8, color: "#ffffff" } }, hoverinfo: "none" });
    } else {
      // crime hidden: keep thin beat lines so the map still reads as areas
      t.push({ name: "beats", geojson: geo, locations: beats.map((r) => r.beat), z: beats.map(() => 0),
        colorscale: [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0)"]], marker: { line: { width: 0.6, color: "#9AA5B4" } }, hoverinfo: "none" });
    }
    if (picked.size) {
      t.push({ name: "picked", geojson: geo, locations: [...picked], z: [...picked].map(() => 0),
        colorscale: [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0)"]], marker: { line: { width: 3.5, color: C.picked } }, hoverinfo: "skip" });
    }
    if (showHousing) {
      t.push({ name: "squares", geojson: geo, locations: shown.map(cellKey), z: shown.map((r) => Number(r[hField])),
        zmin: 0, zmax: Math.max(1, hMax), colorscale: housingKind === "violation" ? VIOLATION_SCALE : COMPLAINT_SCALE,
        marker: { opacity: 0.95, line: { width: 0.5, color: "#ffffff" } }, hoverinfo: "none" });
    }
    return t;
  }, [geo, beats, water, cells, shown, picked, showCrime, showHousing, cField, hField, cMax, hMax, housingKind]);

  // Open on Seattle's city limits; with a ZIP picked, on that ZIP's housing squares.
  const view = useMemo(() => {
    if (zip && cells.length) {
      const lats = cells.map((r) => Number(r.lat_cell)), lons = cells.map((r) => Number(r.lon_cell));
      return fitBounds({ lat0: Math.min(...lats), lat1: Math.max(...lats) + CELL_LAT, lon0: Math.min(...lons), lon1: Math.max(...lons) + CELL_LON }, MAP_W, MAP_H, 1.35);
    }
    return fitBounds(SEATTLE_BOUNDS, MAP_W, MAP_H);
  }, [zip, cells]);

  const byBeat = useMemo(() => new Map(beats.map((r) => [r.beat, r])), [beats]);
  const byCell = useMemo(() => new Map(cells.map((r) => [cellKey(r), r])), [cells]);
  const rentalsIn = useMemo(() => new Map(zipBeats.map((b) => [b.beat, b])), [zipBeats]);
  const when = recent ? `since ${since}` : "since 2003";
  let card = null;
  if (hover) {
    const b = byBeat.get(hover.id), c = byCell.get(hover.id), w = water.find((r) => r.beat === hover.id);
    if (c) card = <><b>One block, about 250 m across</b><br />
      <span style={{ color: C.violation, fontWeight: 600 }}>{plural(c.violation_count, "confirmed violation")}</span>,{" "}
      <span style={{ color: C.complaintText, fontWeight: 600 }}>{plural(c.complaint_count, "complaint")}</span> {when}</>;
    else if (b) card = <><b>Police beat {b.beat}</b> <span style={{ color: C.sub }}>({b.precinct} precinct)</span><br />
      About <span style={{ color: C.violent, fontWeight: 600 }}>{fmt(b.violent_per_year)} violent</span> and{" "}
      <span style={{ color: C.propertyText, fontWeight: 600 }}>{fmt(b.property_per_year)} property</span> crimes reported a year:{" "}
      {vsTypical(b.violent_per_year, typical)} for violent crime.
      {zip ? <><br /><span style={{ color: C.sub }}>{rentalsIn.get(b.beat) ? `${plural(rentalsIn.get(b.beat).rental_count, "rental")} in ${zip} are in this beat.` : `None of ${zip}'s rentals are in this beat.`}</span></> : null}</>;
    else if (w) card = <><b>Water</b><br />Police harbor patrol area, with no rentals.</>;
  }
  const flip = hover && hover.pos && hover.pos.x > hover.pos.w - 300;

  return (
    <section className="rh-card">
      <h3>How much crime is reported nearby, and where are the housing problems?</h3>
      <p className="rh-answer">{answer}</p>
      <div style={{ display: "grid", gridTemplateColumns: `minmax(0, ${MAP_W}px) minmax(280px, 1fr)`, gap: 20, alignItems: "start" }}>
        <div style={{ position: "relative" }} onMouseLeave={() => setHover(null)}>
          <SafeMap traces={traces} view={view} height={MAP_H} viewKey={`map-${zip || "all"}-${cells.length ? "data" : "wait"}`}
                   ariaLabel={`Map of ${zip ? `ZIP ${zip}` : "Seattle"}: police beats shaded by reported crime, with squares for housing problems`}
                   onHover={(id, pos) => setHover(id ? { id, pos } : null)} />
          {card && hover.pos ? (
            <div className="rh-hover" style={{ top: Math.min(hover.pos.y + 14, MAP_H - 120), ...(flip ? { right: hover.pos.w - hover.pos.x + 14 } : { left: hover.pos.x + 14 }) }}>{card}</div>
          ) : null}
        </div>
        <div style={{ display: "grid", gap: 16 }}>
          <div>
            <div className="rh-flabel">Show on the map</div>
            <Switch label="Layers" value={layers} onChange={setLayers} options={[["both", "Both"], ["crime", "Crime only"], ["housing", "Housing problems only"]]} />
          </div>
          <div style={{ opacity: showCrime ? 1 : 0.45 }}>
            <div className="rh-flabel">Crime: shading of each police beat</div>
            <Switch label="Crime type" value={crimeKind} onChange={setCrimeKind} options={[["violent", "Violent"], ["property", "Property"]]} />
            <div style={{ height: 12, width: 240, borderRadius: 3, marginTop: 10, background: gradient("#FBF4F8", "#A24F8A"), opacity: 0.8 }} />
            <div style={{ display: "flex", justifyContent: "space-between", width: 240, fontSize: 12, color: C.sub }}>
              <span>fewer</span><span>{fmt(cMax)} {crimeKind} crimes a year</span>
            </div>
          </div>
          <div style={{ opacity: showHousing ? 1 : 0.45 }}>
            <div className="rh-flabel">Housing problems: squares about 250 m wide</div>
            <Switch label="Housing problems" value={housingKind} onChange={setHousingKind} options={[["violation", "Confirmed violations"], ["complaint", "Complaints"]]} />
            <div style={{ height: 12, width: 240, borderRadius: 3, marginTop: 10, background: housingKind === "violation" ? gradient("#BFE5D6", C.violation) : gradient("#DDF1E8", "#2C9A79") }} />
            <div style={{ display: "flex", justifyContent: "space-between", width: 240, fontSize: 12, color: C.sub }}>
              <span>1</span><span>{fmt(hMax)} {housingKind === "violation" ? "violations" : "complaints"} {when}</span>
            </div>
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            {zip ? <Swatch color="transparent" border={C.picked} label={`Police beats covering ${zip}`} /> : null}
            <Swatch color={C.water} label="Water (no rentals)" />
          </div>
          <div className="rh-note" style={{ marginTop: 0 }}>
            <b style={{ color: C.text }}>Hover</b> over a beat or a square for a short summary. Use + and − to zoom.
            <br /><br />
            <b style={{ color: C.text }}>Why shade whole beats instead of dots?</b> Police hide the exact location of about a third of violent
            crimes, but every report still has a beat, so counting by beat leaves none out.
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Crime over time ──────────────────────────────────────────────────────────────────────────
const chartBase = {
  width: "container", height: 200,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: { view: { stroke: null }, font: "system-ui, -apple-system, Segoe UI, sans-serif",
    axis: { labelColor: C.sub, titleColor: C.sub, gridColor: "#E6E9EE", domainColor: "#D0D5DD", tickColor: "#D0D5DD", labelFontSize: 12 } },
};
function monthChart(type, color) {
  return {
    ...chartBase,
    transform: [{ filter: { field: "crime_type", equal: type } }, { calculate: "toDate(slice(datum.month_start, 0, 10))", as: "month" }],
    layer: [
      { mark: { type: "area", color, opacity: 0.12 } },
      { mark: { type: "line", color, strokeWidth: 2.5 } },
      { mark: { type: "point", filled: true, size: 28, color }, encoding: { tooltip: [
        { field: "month", type: "temporal", title: "Month", format: "%B %Y", scale: { type: "utc" } },
        { field: "offense_count", title: `${type} crimes reported`, format: "," }] } },
    ],
    encoding: {
      x: { field: "month", type: "temporal", title: null, scale: { type: "utc" }, axis: { format: "%b %Y", labelAngle: 0, tickCount: 6 } },
      y: { field: "offense_count", type: "quantitative", title: null, axis: { tickCount: 4 } },
    },
  };
}
const VIOLENT_CHART = monthChart("Violent", C.violent);
const PROPERTY_CHART = monthChart("Property", C.property);

function trendWords(rows, type) {
  const list = rows.filter((r) => r.crime_type === type).sort((a, b) => String(a.month_start).localeCompare(String(b.month_start)));
  if (list.length < 24) return null;
  const sum = (xs) => xs.reduce((s, r) => s + Number(r.offense_count), 0);
  const last = sum(list.slice(-12)), prev = sum(list.slice(-24, -12));
  if (!prev) return null;
  const p = Math.round((100 * (last - prev)) / prev);
  return Math.abs(p) < 3 ? "about the same as" : p < 0 ? `${-p}% lower than` : `${p}% higher than`;
}

function CrimeTrend({ givens, zip }) {
  const rows = useQuery({ query: "crime_by_month", givens }).rows || [];
  const v = trendWords(rows, "Violent"), p = trendWords(rows, "Property");
  const where = zip ? `in the police beats covering ${zip}` : "in Seattle";
  return (
    <section className="rh-card">
      <h3>Is crime going up or down?</h3>
      <p className="rh-answer">
        {v && p ? <>In the last 12 months, reported <b style={{ color: C.violent }}>violent crime</b> {where} was <b>{v}</b> the year before, and{" "}
          <b style={{ color: C.propertyText }}>property crime</b> was <b>{p}</b> the year before.</> : "Reported crime each month for the last 3 years."}
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 24 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, color: C.violent, fontSize: 14 }}>Violent crimes reported each month</div>
          <VegaChart spec={VIOLENT_CHART} query="crime_by_month" givens={givens} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, color: C.propertyText, fontSize: 14 }}>Property crimes reported each month</div>
          <VegaChart spec={PROPERTY_CHART} query="crime_by_month" givens={givens} />
        </div>
      </div>
    </section>
  );
}

// ── Buildings ────────────────────────────────────────────────────────────────────────────────
function Buildings({ givens, h, zip, recent, since }) {
  const q = useQuery({ query: recent ? "top_buildings_3y" : "top_buildings_all", givens });
  const [shownN, setShownN] = useState(50);
  const goTo = useGoTo();
  const rows = q.rows || [];
  const withV = h ? Number(recent ? h.buildings_with_violation_3y : h.buildings_with_violation) : 0;
  const listed = rows.filter((r) => Number(r.violations) > 0 || Number(r.complaints) > 0);
  const top = listed[0];
  const here = zip ? zip : "Seattle";
  const when = recent ? `since ${since}` : "since 2003";
  const open = (b) => goTo("building", buildingGivens(b));
  return (
    <section className="rh-card">
      <h3>Which buildings have the most confirmed violations?</h3>
      <p className="rh-answer">
        {h ? <>{plural(withV, "building")} in {here} had a confirmed violation {when}{top && Number(top.violations) > 0
          ? <>. <b>{titleAddress(top.building)}</b> had the most: {plural(top.violations, "violation")} and {plural(top.complaints, "complaint")}.</> : "."}
          {" "}Click a building to see its record.</> : "Loading…"}
      </p>
      <FriendlyError errors={[q.error]} what="The list of buildings" />
      <table className="rh-table">
        <thead>
          <tr>
            <th className="num" style={{ width: 34 }}>#</th>
            <th>Building</th>
            <th>ZIP</th>
            <th className="num">Units</th>
            <th className="num" style={{ color: C.violation }}>Confirmed violations</th>
            <th className="num" style={{ color: C.complaintText }}>Complaints</th>
            <th className="num" title="Confirmed violations for every 10 rental units in the building">Violations per 10 units</th>
            <th className="num">Last violation</th>
          </tr>
        </thead>
        <tbody className={q.loading ? "rh-loading" : undefined}>
          {listed.slice(0, shownN).map((r, i) => (
            <tr key={r.building} className="go" onClick={() => open(r.building)}>
              <td className="num" style={{ color: C.faint }}>{i + 1}</td>
              <td><a className="rh-link" href={buildingHref(r.building)} onClick={(e) => { e.preventDefault(); e.stopPropagation(); open(r.building); }}>{titleAddress(r.building)}</a></td>
              <td>{r.zip_code}</td>
              <td className="num">{fmt(r.units)}</td>
              <td className="num" style={{ color: C.violation, fontWeight: 700 }}>{fmt(r.violations)}</td>
              <td className="num" style={{ color: C.complaintText, fontWeight: 600 }}>{fmt(r.complaints)}</td>
              <td className="num">{Number(r.units) ? fmt1((10 * Number(r.violations)) / Number(r.units)) : "–"}</td>
              <td className="num">{r.last_violation ? fmtMonth(r.last_violation) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        {shownN < Math.min(listed.length, 300) ? <button className="rh-more" onClick={() => setShownN((n) => n + 50)}>Show 50 more buildings</button> : null}
        <span className="rh-note" style={{ marginTop: 12 }}>
          Showing {fmt(Math.min(shownN, listed.length))} of {fmt(listed.length)}{listed.length === 300 ? "+" : ""} buildings with a complaint or violation {when}
          {listed.length === 300 ? "; the list stops at 300. Use Find a building for any other address." : "."}
        </span>
      </div>
    </section>
  );
}

// ── About this data ──────────────────────────────────────────────────────────────────────────
function About({ dates }) {
  return (
    <section className="rh-card rh-about">
      <h3>About this data</h3>
      <ul>
        <li><b>Rentals</b> are buildings registered with Seattle's Rental Registration and Inspection Ordinance (RRIO) program. A building is every registration at one address (condo towers register each unit separately).</li>
        <li><b>Complaints and violations</b> come from Seattle's code compliance records since 2003, filtered to housing problems: landlord/tenant issues, emergencies like no heat, and unfit buildings. Records are matched to a building by its address or the same map point, so one unit's problem counts for the whole building.</li>
        <li><b>Problem types</b> (heat, mold, pests…) are guessed from keywords, because the complaint descriptions aren't shown here: they can contain people's names. Each record links to the city's official page.</li>
        <li><b>Crime</b> is offenses reported to the Seattle Police Department, Dec 2023 – Nov 2026, counted by police beat. Not every crime is reported, and busy beats (downtown, nightlife) have more reports than the number of residents suggests. "Violent" and "property" follow SPD's categories; simple assault, drugs and fraud are in neither.</li>
        <li><b>For a ZIP code</b>, crime covers the whole police beats that contain its rentals. Beats don't follow ZIP lines, so this area is a bit larger than the ZIP.</li>
        <li><b>A typical beat</b> is the middle one of Seattle's 51 land beats. Water beats (harbor patrol) are shown in gray and left out.</li>
        <li>No landlord, owner or tenant names are included. About 3% of ZIP codes were missing in the city's data and were filled in from nearby rentals.</li>
      </ul>
      <p className="rh-note">
        Sources: Seattle Open Data (Rental Property Registration; Code Complaints and Violations; SPD Crime Data) and City of Seattle GIS (police beats).
        {dates ? ` Housing records through ${fmtDay(dates.housing_newest_record)}; crime ${fmtMonth(dates.crime_first_month)} – ${fmtMonth(dates.crime_last_month)}; updated ${fmtDay(dates.built_on)}.` : ""}
      </p>
    </section>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────────────────────
export default function Dashboard({ givens }) {
  const zip = selectedZip(givens);
  const [years, setYears] = useUrlState("years", "3");
  const recent = years === "3";
  const datesQ = useQuery({ query: "data_dates" });
  const dates = datesQ.rows && datesQ.rows[0];
  const since = since3y(dates && dates.built_on);
  const ovQ = useQuery({ query: "overview", givens });
  const cityQ = useQuery({ query: "city_overview" });
  const crimeQ = useQuery({ query: "crime_headline", givens });
  const beatsQ = useQuery({ query: "beat_map" });
  const waterQ = useQuery({ query: "water_beats" });
  const zipBeatsQ = useQuery({ query: "zip_beats_selected", givens });
  const byZipQ = useQuery({ query: recent ? "records_by_zip_3y" : "records_by_zip_all", givens });
  const h = ovQ.rows && ovQ.rows[0];
  const city = cityQ.rows && cityQ.rows[0];
  const crime = crimeQ.rows && crimeQ.rows[0];
  const beats = beatsQ.rows || [];
  const water = waterQ.rows || [];
  const zipBeats = zip ? zipBeatsQ.rows || [] : [];
  const typical = median(beats.map((b) => b.violent_per_year));
  const when = recent ? `since ${since}` : "since 2003";

  // The map's answer line, from the data.
  let answer = "";
  if (beats.length && h) {
    if (zip) {
      const avg = crime && zipBeats.length ? Number(crime.violent_per_year) / zipBeats.length : null;
      answer = <>The {plural(zipBeats.length, "police beat")} covering {zip} (outlined in amber) average <b style={{ color: C.violent }}>{vsTypical(avg, typical)}</b> for
        violent crime. Since {recent ? since : "2003"}, {zip} had <b style={{ color: C.violation }}>{plural(recent ? h.violation_count_3y : h.violation_count, "confirmed violation")}</b> and{" "}
        <b style={{ color: C.complaintText }}>{plural(recent ? h.complaint_count_3y : h.complaint_count, "complaint")}</b> at its rentals.</>;
    } else {
      const topBeat = [...beats].sort((a, b) => Number(b.violent_per_year) - Number(a.violent_per_year))[0];
      const zips = (byZipQ.rows || []).slice(0, 2).map((r) => r.zip);
      answer = <>Violent crime is highest downtown: beat {topBeat.beat} reports <b style={{ color: C.violent }}>{vsTypical(topBeat.violent_per_year, typical)}</b>.
        {zips.length ? <> Confirmed violations {when} cluster most in <b style={{ color: C.violation }}>{zips.join(" and ")}</b>.</> : null}</>;
    }
  }

  const filtersBar = (
    <>
      <ZipFilter />
      <BuildingSearch givens={givens} />
      <div>
        <div className="rh-flabel">Housing records from</div>
        <Switch label="Years of housing records" value={years} onChange={setYears} options={[["3", "Last 3 years"], ["all", "All years (since 2003)"]]} />
      </div>
    </>
  );
  const errors = [ovQ.error, cityQ.error, crimeQ.error, beatsQ.error, waterQ.error, zipBeatsQ.error];

  return (
    <PageShell current="overview" filtersBar={filtersBar}>
      <header>
        <div className="rh-kicker">{zip ? `ZIP code ${zip} · Seattle` : "All of Seattle"}</div>
        <h1>{zip ? `Should I rent in ${zip}?` : "Should I rent in Seattle?"}</h1>
        <p className="rh-lead">Before you sign a lease, see what's been reported around a building or neighborhood: housing complaints, problems the city confirmed, and crime.</p>
      </header>
      <HowTo />
      <FriendlyError errors={errors} />
      <h2 className="rh-h2">At a glance: {zip ? `ZIP ${zip}` : "all of Seattle"}</h2>
      <AtAGlance h={h} city={city} crime={crime} typical={typical} zip={zip} zipBeats={zipBeats} recent={recent} since={since}
                 loading={ovQ.loading || crimeQ.loading} />
      <NeighborhoodMap givens={givens} zip={zip} zipBeats={zipBeats} beats={beats} water={water} recent={recent} since={since}
                       typical={typical} answer={answer} />
      <Buildings givens={givens} h={h} zip={zip} recent={recent} since={since} />
      <CrimeTrend givens={givens} zip={zip} />
      <About dates={dates} />
    </PageShell>
  );
}
