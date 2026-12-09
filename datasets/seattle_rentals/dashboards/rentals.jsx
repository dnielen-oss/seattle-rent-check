import React, { useMemo } from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { C, PageShell, ZipFilter, BuildingSearch, Switch, FriendlyError, Tile, fmt, rounded, selectedZip } from "./shared/ui.jsx";
import { useRows, Chart, chartConfig } from "./shared/charts.jsx";
import { AreaMap, Legend } from "./shared/map.jsx";

// Explore: Rentals (queries in rentals.malloy). Wording rules: DECISIONS.md #21. Counts with no crime
// or housing meaning are slate gray (#17); violations stay green.

const SIZES = ["1 home", "2–4 homes", "5–19 homes", "20–49 homes", "50+ homes"];
const pctOf = (part, whole) => (whole ? Math.round((100 * part) / whole) : 0);
const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

// Two 100% bars: the share of buildings and the share of homes, split by building size.
const shareSpec = {
  width: "container", height: 150,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: chartConfig,
  encoding: {
    y: { field: "what", type: "nominal", title: null, sort: ["Buildings", "Homes"], axis: { labelFontSize: 14, labelFontWeight: 600, labelColor: C.text, ticks: false, domain: false } },
    x: { field: "share", type: "quantitative", stack: "normalize", title: null, axis: { format: ".0%", tickCount: 5, grid: false } },
    color: { field: "size", type: "nominal", scale: { domain: SIZES, range: C.sizes }, sort: SIZES, legend: { orient: "top", title: "Building size", direction: "horizontal" } },
    order: { field: "order" },
  },
  layer: [
    { mark: { type: "bar", height: { band: 0.7 } },
      encoding: { tooltip: [{ field: "what", title: " " }, { field: "size", title: "Building size" }, { field: "share", title: "Share", format: ".0%" }, { field: "count", title: "Count", format: "," }] } },
    { mark: { type: "text", fontSize: 12.5, fontWeight: 600 },
      encoding: { x: { field: "share", type: "quantitative", stack: "normalize", bandPosition: 0.5 }, text: { field: "label" },
        color: { condition: { test: "datum.order >= 3", value: "#fff" }, value: C.text } } },
  ],
};

// Lollipop: buildings with a violation, out of 100, by building size.
const lollipopSpec = {
  width: "container", height: 220,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: chartConfig,
  encoding: {
    y: { field: "size", type: "nominal", sort: SIZES, title: null, axis: { labelFontSize: 13, labelColor: C.text, ticks: false, domain: false } },
    x: { field: "rate", type: "quantitative", title: "Buildings with a violation, out of 100", axis: { tickCount: 5, grid: true } },
  },
  layer: [
    { mark: { type: "rule", color: C.violation, strokeWidth: 2.5, opacity: 0.55 }, encoding: { x: { datum: 0 }, x2: { field: "rate" } } },
    { mark: { type: "point", filled: true, size: 260, color: C.violation, opacity: 1 },
      encoding: { tooltip: [{ field: "size", title: "Building size" }, { field: "rate", title: "In 100", format: ".1f" }, { field: "buildings", title: "Buildings", format: "," }] } },
    { mark: { type: "text", align: "left", dx: 14, fontSize: 13, fontWeight: 600, color: C.violation }, encoding: { text: { field: "label" } } },
  ],
};

export default function Dashboard({ givens }) {
  const zip = selectedZip(givens);
  const [years, setYears] = useUrlState("years", "3");
  const recent = years === "3";
  const sizes = useRows("rentals_by_size", givens);
  const byZip = useRows("rentals_by_zip");
  const shapes = useRows("zip_shapes");
  const where = zip ? `in ${zip}` : "in Seattle";

  // Building sizes.
  const rows = sizes.rows.map((r) => ({ size: r.size, order: Number(r.size_order), buildings: Number(r.buildings), homes: Number(r.homes_total),
    with_v: Number(recent ? r.with_violation_3y : r.with_violation_all) }));
  const totalB = rows.reduce((s, r) => s + r.buildings, 0), totalH = rows.reduce((s, r) => s + r.homes, 0);
  const one = rows.find((r) => r.size === "1 home"), big = rows.find((r) => r.size === "50+ homes");
  const shareRows = rows.flatMap((r) => [
    { what: "Buildings", size: r.size, order: r.order, share: totalB ? r.buildings / totalB : 0, count: r.buildings },
    { what: "Homes", size: r.size, order: r.order, share: totalH ? r.homes / totalH : 0, count: r.homes },
  ]).map((r) => ({ ...r, label: r.share >= 0.06 ? `${Math.round(r.share * 100)}%` : "" }));

  // Where: rental homes per ZIP.
  const zr = byZip.rows.map((r) => ({ zip: r.zip, homes: Number(r.unit_count), buildings: Number(r.building_count) })).sort((a, b) => b.homes - a.homes);
  const allHomes = zr.reduce((s, r) => s + r.homes, 0);
  const stats = new Map(zr.map((r) => [r.zip, r]));
  const mapRows = useMemo(() => shapes.rows.map((s) => {
    const z = stats.get(s.zip);
    return { id: s.zip, shape: s.shape_geojson, value: z ? z.homes : null, homes: z ? z.homes : 0, buildings: z ? z.buildings : 0 };
  }), [shapes.rows, byZip.rows]);
  const rank = zip ? zr.findIndex((r) => r.zip === zip) + 1 : 0;
  const mine = zip ? stats.get(zip) : null;

  // Violations by size.
  const lolli = rows.map((r) => {
    const rate = r.buildings ? (100 * r.with_v) / r.buildings : 0;
    return { size: r.size, rate, buildings: r.buildings, label: rate < 1 ? "under 1 in 100" : `${fmt(rate)} in 100` };
  });
  const smallR = lolli[0], bigR = lolli[lolli.length - 1];

  const filtersBar = (
    <>
      <ZipFilter />
      <BuildingSearch givens={givens} />
      <div>
        <div className="rh-flabel">Years</div>
        <Switch label="Years" value={years} onChange={setYears} options={[["3", "Last 3 years"], ["all", "Since 2003"]]} />
      </div>
    </>
  );

  return (
    <PageShell current="rentals" filtersBar={filtersBar}>
      <header>
        <div className="rh-kicker">Rentals · {zip ? `ZIP ${zip}` : "All of Seattle"}</div>
        <h1>Rental buildings</h1>
        <p className="rh-lead">See what kinds of rentals there are, where they are, and how many had problems.</p>
      </header>
      <FriendlyError errors={[sizes.error, byZip.error, shapes.error]} />

      <div className="rh-tiles">
        <Tile q="Rental homes" value={totalH ? fmt(totalH) : "…"} label={zip ? `In ${zip}` : "In Seattle"}
              compare={zip && allHomes ? `${pctOf(totalH, allHomes)}% of Seattle's rental homes` : `In ${fmt(totalB)} buildings`} />
        <Tile q="Single-home rentals" value={one ? `${pctOf(one.buildings, totalB)}%` : "…"} label="of rental buildings have 1 home"
              compare="Mostly houses, ADUs and condos" />
        <Tile q="Homes in big buildings" value={big ? `${pctOf(big.homes, totalH)}%` : "…"} label="of rental homes are in buildings with 50+"
              compare={big ? `${fmt(big.buildings)} buildings that size` : null} />
        <Tile q={zip ? "Rank by rental homes" : "ZIP with the most rental homes"}
              value={zip ? (rank ? ordinal(rank) : "–") : zr[0] ? zr[0].zip : "…"}
              label={zip ? `of ${zr.length} ZIP codes` : zr[0] ? `${rounded(zr[0].homes)} rental homes` : ""}
              compare={zip ? `Most: ${zr[0] ? zr[0].zip : ""}` : "South Lake Union and Lower Queen Anne"} />
      </div>

      <section className="rh-card">
        <h3>What kinds of rental buildings are there?</h3>
        <p className="rh-answer">
          {one && big ? <>Most buildings have 1 home, but most homes are in buildings with 50+.</> : "Loading…"}
        </p>
        <Chart rows={shareRows} spec={shareSpec} />
        <p className="rh-note">Share of rental buildings and of rental homes {where}, by building size.</p>
      </section>

      <section className="rh-card">
        <h3>Where are the rentals?</h3>
        <p className="rh-answer">
          {zr.length ? (zip && mine
            ? <>{zip} has {rounded(mine.homes)} rental homes, {pctOf(mine.homes, allHomes)}% of Seattle's.</>
            : <>Rentals are most packed in and around downtown. <b>{zr[0].zip}</b> has the most.</>)
            : "Loading…"}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 560px) minmax(240px, 1fr)", gap: 24, alignItems: "start" }}>
          <AreaMap rows={mapRows} light={C.rentalLight} dark={C.rentalDark} picked={zip ? [zip] : []} height={640} opacity={0.8}
                   ariaLabel="Map of Seattle ZIP codes shaded by number of rental homes"
                   hover={(r) => <><b>{r.id}</b><br />{fmt(r.homes)} rental homes in {fmt(r.buildings)} buildings</>} />
          <div>
            <div className="rh-flabel">Rental homes</div>
            <Legend light={C.rentalLight} dark={C.rentalDark} left="Fewer" right={zr[0] ? rounded(zr[0].homes) : ""} />
            {zip ? <div style={{ marginTop: 12, fontSize: 13 }}><span className="rh-key"><span className="rh-swatch" style={{ border: `2px solid ${C.picked}` }} />{zip}</span></div> : null}
            <div className="rh-flabel" style={{ marginTop: 20 }}>Most rental homes</div>
            <ol style={{ margin: "4px 0 0", paddingLeft: 20, fontSize: 14, lineHeight: 1.7 }}>
              {zr.slice(0, 5).map((r) => <li key={r.zip}><b>{r.zip}</b> · {rounded(r.homes)} homes</li>)}
            </ol>
            <p className="rh-note">Hover the map for any ZIP code.</p>
          </div>
        </div>
      </section>

      <section className="rh-card">
        <h3>How many buildings had a violation?</h3>
        <p className="rh-answer">
          {smallR && bigR ? <>Bigger buildings had more: <b style={{ color: C.violation }}>{fmt(bigR.rate)} in 100</b> with 50+ homes, <b style={{ color: C.violation }}>{smallR.rate < 1 ? "under 1" : fmt(smallR.rate)}</b> for single homes.</> : "Loading…"}
        </p>
        <Chart rows={lolli} spec={lollipopSpec} />
        <p className="rh-note">Out of 100 buildings of each size {where}. {recent ? "Last 3 years" : "Since 2003"}.</p>
      </section>

      <section className="rh-card rh-about">
        <h3>About this data</h3>
        <ul>
          <li><b>Rental buildings</b> are all buildings registered as rentals with the City of Seattle. A building is every registration at one address; condo towers register each unit separately. "Homes" are rental units.</li>
          <li><b>Building size</b> is the number of rental homes registered at the address. Buildings that list no homes are left out. A single-home rental can be a house, an ADU or one condo.</li>
          <li><b>Bigger buildings have more homes</b>, so more chances for a violation. Per home, they aren't necessarily worse.</li>
          <li><b>ZIP code shapes</b> come from King County GIS (ZIP codes with large water bodies removed). About 3% of rentals had no ZIP code and were given the ZIP of nearby rentals.</li>
          <li>Source: Seattle Open Data (Rental Property Registration; Code Complaints and Violations) and King County GIS.</li>
        </ul>
      </section>
    </PageShell>
  );
}
