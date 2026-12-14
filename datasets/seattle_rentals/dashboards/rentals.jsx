import React, { useMemo, useState } from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { AboutBox, C, PageShell, FilterBar, Switch, FriendlyError, Tile, HowTo, fmt, fmt1, rounded, selectedZip, rentText } from "./shared/ui.jsx";
import { useRows, Chart, chartConfig } from "./shared/charts.jsx";
import { AreaMap, Legend, groupRanges, stepScale, StepLegend } from "./shared/map.jsx";
import { useBudget } from "./shared/budget.jsx";
import { RankedList, usePick } from "./shared/ranked.jsx";
import { SelectionPanel } from "./shared/selection.jsx";
import { mostlyText } from "./shared/problems.jsx";

// Rent layer colors, the same as the main map: light blue to navy in straight steps.
const RENT_SCALE = [[0, C.rentLight], [0.5, C.rentMid], [1, C.rentDark]];

// Explore: Rentals (queries in rentals.malloy). Wording rules: DECISIONS.md #21. Counts with no crime
// or housing meaning are slate gray (#17); violations stay green.

// The three building size groups, as in the size filter.
const GROUPS = ["Houses (1 home)", "Small apartment buildings (2–19 homes)", "Large apartment buildings (20+ homes)"];
const groupOf = (size) => (size === "1 home" ? GROUPS[0] : size === "2–4 homes" || size === "5–19 homes" ? GROUPS[1] : GROUPS[2]);
const pctOf = (part, whole) => (whole ? Math.round((100 * part) / whole) : 0);
const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

// One bar split into three: the share of rental homes in each size group, each part labeled.
const SHORT_NAME = { [GROUPS[0]]: "Houses", [GROUPS[1]]: "Small apartment buildings", [GROUPS[2]]: "Large apartment buildings" };
const homesSpec = {
  width: "container", height: 150,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: { ...chartConfig, view: { stroke: null } },
  transform: [
    { window: [{ op: "sum", field: "share", as: "end" }], sort: [{ field: "order" }], frame: [null, 0] },
    { calculate: "datum.end - datum.share", as: "start" },
    { calculate: "(datum.start + datum.end) / 2", as: "mid" },
  ],
  encoding: { y: { value: 70 } },
  layer: [
    { mark: { type: "bar", height: 46, stroke: "#fff", strokeWidth: 2 },
      encoding: {
        x: { field: "start", type: "quantitative", scale: { domain: [0, 1] }, axis: null }, x2: { field: "end" },
        color: { field: "group", type: "nominal", scale: { domain: GROUPS, range: ["#AEB8C7", "#5E6F88", C.rentalDark] }, legend: null },
        tooltip: [{ field: "group", title: "Size" }, { field: "pct", title: "Share of rental homes" }, { field: "homes", title: "Rental homes", format: "," }],
      } },
    // the % inside each part (white on the dark parts)
    { mark: { type: "text", fontSize: 15, fontWeight: 800 },
      encoding: { x: { field: "mid", type: "quantitative" }, text: { field: "pct" },
                  color: { condition: { test: "datum.order === 0", value: C.text }, value: "#fff" } } },
    // the name above or below each part, alternating so neighbors don't collide
    { mark: { type: "text", fontSize: 13, fontWeight: 600, color: C.text, baseline: "bottom" },
      transform: [{ filter: "datum.order !== 1" }],
      encoding: { x: { field: "mid", type: "quantitative" }, y: { value: 40 }, text: { field: "name" } } },
    { mark: { type: "text", fontSize: 13, fontWeight: 600, color: C.text, baseline: "top" },
      transform: [{ filter: "datum.order === 1" }],
      encoding: { x: { field: "mid", type: "quantitative" }, y: { value: 100 }, text: { field: "name" } } },
  ],
};

// Lollipop: buildings with a violation, out of 100, by size group.
const lollipopSpec = {
  width: "container", height: 210,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: chartConfig,
  encoding: {
    y: { field: "group", type: "nominal", sort: GROUPS, title: null, axis: { labelFontSize: 13, labelColor: C.text, labelLimit: 240, ticks: false, domain: false,
         // two lines: the name, then "(2–19 homes)"
         labelLineHeight: 15, labelExpr: "indexof(datum.label, ' (') > 0 ? [slice(datum.label, 0, indexof(datum.label, ' (')), slice(datum.label, indexof(datum.label, ' (') + 1)] : datum.label" } },
    x: { field: "rate", type: "quantitative", title: "Properties with a violation, out of 100", axis: { tickCount: 5, grid: true } },
  },
  layer: [
    { mark: { type: "rule", color: C.violation, strokeWidth: 2.5, opacity: 0.55 }, encoding: { x: { datum: 0 }, x2: { field: "rate" } } },
    { mark: { type: "point", filled: true, size: 260, color: C.violation, opacity: 1 },
      encoding: { tooltip: [{ field: "group", title: "Size" }, { field: "rate", title: "In 100", format: ".1f" }, { field: "buildings", title: "Properties", format: "," }, { field: "with_v", title: "With a violation", format: "," }] } },
    { mark: { type: "text", align: "left", dx: 14, fontSize: 13, fontWeight: 600, color: C.violation }, encoding: { text: { field: "label" } } },
  ],
};

// Do pricier areas have fewer problems? One dot per ZIP: typical rent vs violations per 1,000 homes.
const scatterSpec = {
  width: "container", height: 380,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: chartConfig,
  encoding: {
    x: { field: "median_rent", type: "quantitative", title: "Typical rent a month", scale: { zero: false, nice: true }, axis: { format: "$,.0f", tickCount: 6 } },
    y: { field: "rate", type: "quantitative", title: "Violations per 1,000 homes", scale: { zero: true }, axis: { tickCount: 5 } },
    tooltip: [{ field: "zip", title: "ZIP" }, { field: "median_rent", title: "Typical rent", format: "$,.0f" },
              { field: "Rent", title: "Rent estimate" }, { field: "rate", title: "Violations per 1,000 homes", format: ".1f" },
              { field: "unit_count", title: "Rental homes", format: "," }],
  },
  transform: [{ calculate: "datum.rent_approx ? 'Approximate (wide margin)' : 'Solid'", as: "Rent" }],
  layer: [
    { transform: [{ filter: "!datum.rent_approx" }], mark: { type: "point", filled: true, size: 110, opacity: 0.9 },
      encoding: { color: { condition: { test: "datum.picked", value: C.picked }, value: C.violation } } },
    { transform: [{ filter: "datum.rent_approx" }], mark: { type: "point", filled: false, size: 110, strokeWidth: 2 },
      encoding: { color: { condition: { test: "datum.picked", value: C.picked }, value: C.violation } } },
    { mark: { type: "text", dy: -11, fontSize: 11, color: C.sub }, encoding: { text: { field: "zip" } } },
  ],
};

export default function Dashboard({ givens: rawGivens }) {
  // "Max rent": queries follow the ZIP codes within the budget (shared/budget.jsx).
  const budget = useBudget(rawGivens);
  const givens = budget.givens;
  const zip = selectedZip(rawGivens);
  const [years, setYears] = useUrlState("years", "3");
  const recent = years === "3";
  const sizes = useRows("rentals_by_size", givens);
  // "Where do Seattle's renters live?" compares the three sizes, so it ignores the size filter.
  const sizeOn = !!(givens && givens.SIZE);
  const givensAllSizes = useMemo(() => { if (budget.pending) return givens; const g = { ...givens }; delete g.SIZE; return g; }, [givens, budget.pending]);
  const sizesAll = useRows("rentals_by_size", givensAllSizes);
  const totals = useRows("rentals_total", givens).rows[0]; // all properties, as on the main page
  const byZip = useRows("rentals_by_zip");
  const shapes = useRows("zip_shapes");
  const rentsQ = useRows("zip_rents");
  const rentInfo = useRows("rent_dates").rows[0];
  const [layer, setLayer] = useUrlState("maplayer", "homes");
  const [pick, setPick] = usePick();        // ZIP clicked in the list next to the map
  const [focus, setFocus] = useState(null); // ZIP hovered in that list
  // Most common violation type per ZIP (this page has no Violations/Complaints switch).
  const zipProblems = useRows(years === "3" ? "zip_problems_3y" : "zip_problems_all", givens);
  const mostly = (z) => mostlyText(zipProblems.rows, z, "violation");
  const where = budget.where(zip); // "in 98103", "in these 3 ZIP codes" (max rent) or "in Seattle"
  const part = !!(zip || budget.scope); // the page covers part of Seattle: compare with Seattle
  // Rent vs violations per ZIP, and how closely they go together (both from the model).
  const rv = useRows("rent_vs_violations", givens);
  const link = useRows("rent_violation_link", givens).rows[0];
  const rvRows = useMemo(() => rv.rows.map((r) => ({ ...r, rate: Number(recent ? r.per_1000_3y : r.per_1000_all), picked: r.zip === zip })), [rv.rows, recent, zip]);
  const rLink = link ? Number(recent ? link.r_3y : link.r_all) : null;
  const strength = rLink == null || Number.isNaN(rLink) ? null : Math.abs(rLink) < 0.1 ? "none" : Math.abs(rLink) < 0.3 ? "weak" : Math.abs(rLink) < 0.5 ? "moderate" : "clear";
  const linkWords = strength == null ? null : strength === "none"
    ? <>No clear pattern: ZIP codes with higher rent have about as many violations per 1,000 homes as cheaper ones.</>
    : <>A {strength} pattern: ZIP codes with higher rent tend to have {rLink < 0 ? "fewer" : "more"} violations per 1,000 homes, with many exceptions. Areas differ in many ways, so rent alone doesn't explain it.</>;

  // Building sizes.
  const rows = sizes.rows.map((r) => ({ size: r.size, order: Number(r.size_order), buildings: Number(r.buildings), homes: Number(r.homes_total),
    with_v: Number(recent ? r.with_violation_3y : r.with_violation_all) }));
  const totalB = rows.reduce((s, r) => s + r.buildings, 0), totalH = rows.reduce((s, r) => s + r.homes, 0);
  const one = rows.find((r) => r.size === "1 home"), big = rows.find((r) => r.size === "50+ homes");
  const groups = GROUPS.map((g) => {
    const rs = rows.filter((r) => groupOf(r.size) === g);
    return { group: g, buildings: rs.reduce((a, r) => a + r.buildings, 0), homes: rs.reduce((a, r) => a + r.homes, 0), with_v: rs.reduce((a, r) => a + r.with_v, 0) };
  });
  const homesBy = GROUPS.map((g) => sizesAll.rows.filter((r) => groupOf(r.size) === g).reduce((a, r) => a + Number(r.homes_total), 0));
  const totalHAll = homesBy.reduce((a, n) => a + n, 0);
  const homeRows = GROUPS.map((g, k) => ({ group: g, name: SHORT_NAME[g], order: k, homes: homesBy[k],
    share: totalHAll ? homesBy[k] / totalHAll : 0, pct: `${pctOf(homesBy[k], totalHAll)}%` }));
  const topH = totalHAll ? [...homeRows].sort((a, b) => b.homes - a.homes)[0] : null;

  // Where: rental homes per ZIP.
  const zr = byZip.rows.map((r) => ({ zip: r.zip, homes: Number(r.unit_count), buildings: Number(r.building_count) })).sort((a, b) => b.homes - a.homes);
  const allHomes = zr.reduce((s, r) => s + r.homes, 0);
  const stats = new Map(zr.map((r) => [r.zip, r]));
  const rents = new Map(rentsQ.rows.map((r) => [r.zip, r]));
  const mapRows = useMemo(() => shapes.rows.map((s) => {
    const z = stats.get(s.zip), rt = rents.get(s.zip);
    const rent = rt ? Number(rt.median_rent) : null, moe = rt ? Number(rt.rent_moe) : null;
    const approx = !!(rt && rt.rent_is_approximate); // wide margin (model): gray on the map, not ranked
    return { id: s.zip, shape: s.shape_geojson, value: layer === "rent" ? (approx ? null : rent) : z ? z.homes : null,
      homes: z ? z.homes : 0, buildings: z ? z.buildings : 0, rent, moe, approx, group: rt && rt.rent_group != null ? Number(rt.rent_group) : null };
  }), [shapes.rows, byZip.rows, rentsQ.rows, layer]);
  // Rent ranking: only ZIP codes with 500+ rental homes (tiny ZIPs have wide margins of error), as on the
  // violations map. The map itself still shades every ZIP, and hover shows each margin of error.
  // Rent colors: straight steps from the lowest to the highest rent on the map (as on the main page).
  const allRents = mapRows.filter((r) => r.rent != null && !r.approx).map((r) => r.rent);
  const rentLo = allRents.length ? Math.min(...allRents) : 0, rentHi = allRents.length ? Math.max(...allRents) : 1;
  const rentSteps = { ranges: groupRanges(mapRows, "rent", "group") }; // five equal groups of ZIP codes (rents.rent_group)
  const byRent = mapRows.filter((r) => r.rent != null && !r.approx && r.homes >= 500).sort((a, b) => b.rent - a.rent);
  const rank = zip ? zr.findIndex((r) => r.zip === zip) + 1 : 0;
  const mine = zip ? stats.get(zip) : null;

  // Violations by size group.
  const lolli = groups.map((g) => {
    const rate = g.buildings ? (100 * g.with_v) / g.buildings : 0;
    return { group: g.group, rate, buildings: g.buildings, with_v: g.with_v, label: rate < 1 ? "under 1 in 100" : `${fmt(rate)} in 100` };
  });
  const smallR = lolli[0], bigR = lolli[lolli.length - 1];

  const filtersBar = <FilterBar givens={rawGivens} size years rent />;

  return (
    <PageShell current="rentals" filtersBar={filtersBar}
               panel={<SelectionPanel givens={rawGivens} budgetLine={budget.line} budgetZips={budget.max == null ? null : budget.zips} />}>
      <header>
        <h1>Rental properties</h1>
        <p className="rh-lead">See what kinds of rentals there are, where they are, and how many had problems.</p>
      </header>
      <HowTo steps={[
        { text: "Pick a ZIP code or size.", target: "filters" },
        { text: "Check the cards and map.", target: "cards" },
        { text: "Then see the chart below.", target: "kinds" },
      ]} />
      <FriendlyError errors={[sizes.error, sizesAll.error, byZip.error, shapes.error]} />

      <div className="rh-tiles" id="cards">
        <Tile q={`Rental homes ${where}`} value={totalH ? fmt(totalH) : "…"}
              line={totals ? (part && allHomes ? `In ${fmt(totals.building_count)} properties, ${pctOf(totalH, allHomes)}% of Seattle's rental homes.` : `In ${fmt(totals.building_count)} rental properties.`) : ""} />
        <Tile q={`Typical rent ${where}`} color={C.rentDark}
              value={zip ? (rents.get(zip) ? rentText(rents.get(zip)) : "–") : budget.scope ? <span className="rh-range">{budget.rentRange}</span> : rentInfo ? `$${fmt(rentInfo.seattle_median_rent)}` : "…"}
              unit="a month"
              line={part && rentInfo ? `Seattle: $${fmt(rentInfo.seattle_median_rent)}.` : "Rent paid by renters, including utilities."} />
        <Tile q={`Rental homes ${where} in buildings with 50+`} value={big ? `${pctOf(big.homes, totalH)}%` : "…"}
              line={big ? `${fmt(big.buildings)} properties have 50 or more homes.` : ""} />
        <Tile q={`Homes per property ${where}`} value={totals ? fmt1(totals.homes_per_property) : "…"} unit="on average"
              line={part && allHomes ? `Seattle: ${fmt1(allHomes / zr.reduce((a, r) => a + r.buildings, 0))}.` : "Houses count as 1 home."} />
      </div>

      <section className="rh-card" id="zipmap">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h3>Where are the rentals?</h3>
          <Switch label="Map shows" value={layer} onChange={setLayer} options={[["homes", "Rental homes"], ["rent", "Typical rent"]]} />
        </div>
        <p className="rh-answer">
          {layer === "rent"
            ? (byRent.length ? (zip && rents.get(zip)
                ? <>Typical rent in {zip} is <b>{rentText(rents.get(zip))}</b> a month. Seattle: ${fmt(rentInfo && rentInfo.seattle_median_rent)}.</>
                : <>Darker ZIP codes have higher typical rent. Click one for its ratings.</>) : "Loading…")
            : zr.length ? (zip && mine
              ? <>{zip} has {rounded(mine.homes)} rental homes, {pctOf(mine.homes, allHomes)}% of Seattle's.</>
              : budget.scope ? (() => {
                  // A max rent is set: the ZIP codes over it are dimmed; name the biggest one within it.
                  const top = zr.find((r) => budget.inBudget.has(r.zip));
                  return <>ZIP codes over your max rent are dimmed.{top && budget.count > 1 ? <> Of {budget.scope}, {top.zip} has the most rental homes ({rounded(top.homes)}).</> : null}</>;
                })()
              : <>Rentals are most packed in and around downtown.</>)
            : "Loading…"}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 560px) minmax(240px, 1fr)", gap: 24, alignItems: "start" }}>
          <AreaMap dimShapes={zip ? budget.none : budget.outShapes} rows={layer === "rent" ? mapRows.map((r) => ({ ...r, value: r.value == null ? null : r.group })) : mapRows} light={layer === "rent" ? C.rentLight : C.rentalLight} dark={layer === "rent" ? C.rentDark : C.rentalDark}
                   picked={zip ? [zip] : []} height={640} opacity={layer === "rent" ? 0.75 : 0.65} pick={pick} focus={focus} onPick={setPick}
                   zmin={0} zmax={layer === "rent" ? 4 : undefined} colorscale={layer === "rent" ? stepScale(C.rentSteps) : undefined}
                   ariaLabel={layer === "rent" ? "Map of Seattle ZIP codes shaded by typical rent" : "Map of Seattle ZIP codes shaded by number of rental homes"}
                   hover={(r) => <><b>{r.id}</b><br />
                     {r.rent != null ? <>Typical rent: <b>{rentText({ median_rent: r.rent, rent_moe: r.moe, rent_is_approximate: r.approx })}</b> a month{r.moe && !r.approx ? ` (± $${fmt(r.moe)})` : ""}<br /></> : null}
                     {fmt(r.homes)} rental homes in {fmt(r.buildings)} properties
                     {mostly(r.id) ? <><br /><span style={{ color: C.sub }}>Violations: {mostly(r.id)}</span></> : null}</>} />
          <div>
            <div className="rh-flabel">{layer === "rent" ? "Typical rent a month" : "Rental homes"}</div>
            {layer === "rent"
              ? <StepLegend colors={C.rentSteps} ranges={rentSteps.ranges} fmt={(n) => `$${fmt(n)}`} unit="a month" />
              : <Legend light={C.rentalLight} dark={C.rentalDark} left="Fewer" right={zr[0] ? rounded(zr[0].homes) : ""} />}
            {zip ? <div style={{ marginTop: 12, fontSize: 13 }}><span className="rh-key"><span className="rh-swatch" style={{ border: `2px solid ${C.picked}` }} />{zip}</span></div> : null}
            <div className="rh-flabel" style={{ marginTop: 20 }}>{layer === "rent" ? "Highest typical rent" : "Most rental homes"}</div>
            <RankedList label={layer === "rent" ? "ZIP codes with the highest typical rent" : "ZIP codes with the most rental homes"}
              isZip pick={pick} setPick={setPick} setFocus={setFocus}
              items={layer === "rent"
                ? byRent.filter((r) => !budget.scope || budget.inBudget.has(r.id)).slice(0, 5).map((r) => ({ id: r.id, title: r.id, sub: `$${fmt(r.rent)} a month${mostly(r.id) ? ` · ${mostly(r.id)}` : ""}` }))
                : zr.filter((r) => !budget.scope || budget.inBudget.has(r.zip)).slice(0, 5).map((r) => ({ id: r.zip, title: r.zip, sub: `${rounded(r.homes)} homes${mostly(r.zip) ? ` · ${mostly(r.zip)}` : ""}` }))} />
            <p className="rh-note">{layer === "rent" ? `Rent paid, ${rentInfo ? rentInfo.rent_years : "2020–2024"}. Ranked: ZIPs with 500+ rental homes. Gray: approximate rent (margin over 10%). "Mostly": most common violation type.` : `"Mostly": most common violation type, ${years === "3" ? "last 3 years" : "since 2003"}. Click a ZIP to zoom to it.`}</p>
          </div>
        </div>
      </section>

      <div className="rh-pair">
      <section className="rh-card" id="kinds">
        <h3>{budget.scope && !zip ? `Where do renters in ${budget.scope} live?` : "Where do Seattle's renters live?"}</h3>
        <p className="rh-answer">
          {topH ? <><b>{topH.pct}</b> live in <b>{topH.name.toLowerCase()}</b>{zip ? ` in ${zip}` : ""}.</> : "Loading…"}
        </p>
        {totalHAll ? <Chart rows={homeRows} spec={homesSpec} /> : <p className="rh-note">Loading…</p>}
        {sizeOn ? <p className="rh-note">Shows all sizes.</p> : null}
      </section>
      <section className="rh-card" id="bysize">
        <h3>How many properties had a violation?</h3>
        <p className="rh-answer">
          {rows.length && smallR && bigR ? <>Large apartment buildings had more: <b style={{ color: C.violation }}>{fmt(bigR.rate)} in 100</b>, vs. <b style={{ color: C.violation }}>{smallR.rate < 1 ? "under 1" : fmt(smallR.rate)}</b> for houses.</> : "Loading…"}
        </p>
        {rows.length ? <Chart rows={lolli} spec={lollipopSpec} /> : <p className="rh-note">Loading…</p>}
        <p className="rh-note">Out of 100 properties of each size {where}. {recent ? "Last 3 years" : "Since 2003"}.</p>
      </section>
      </div>

      <section className="rh-card" id="rentvsviol">
        <h3>Do pricier areas have fewer problems?</h3>
        <p className="rh-answer">
          {linkWords || (rvRows.length ? "Loading…" : "Loading…")}
        </p>
        <Chart rows={rvRows} spec={scatterSpec} />
        <p className="rh-note">One dot per ZIP code with {fmt(500)}+ rental homes. Hollow dots: approximate rent (wide margin). {recent ? "Last 3 years" : "Since 2003"}.</p>
      </section>

      <AboutBox
        groups={[
          { title: "Properties & housing problems", items: [
            <><b>Rental properties</b> are all addresses registered as rentals with the City of Seattle. A property is every registration at one address; condo towers register each unit separately. "Homes" are rental units.</>,
            <><b>Building size</b> is the number of rental homes registered at the address: houses have 1, small apartment buildings 2–19, large apartment buildings 20 or more. A "house" can also be an ADU or one condo. Properties that list no homes are left out. All registered rentals are homes.</>,
            <><b>Bigger buildings have more homes</b>, so more chances for a violation. Per home, they aren't necessarily worse.</>
          ] },
          { title: "Rent", items: [
            <><b>Typical rent</b> is the median gross rent from the Census Bureau's American Community Survey, {rentInfo ? rentInfo.rent_years : "2020–2024"} (5-year estimates): half of renters pay more, half less, including utilities. It covers all renters, not only people who just moved, so new leases usually cost more. ZIP codes use the Census's ZIP code areas (ZCTAs), which closely match ZIP codes. Small ZIP codes have wider margins of error (shown on hover). Where the margin is more than 10% of the rent, the rent shows as approximate, is gray on the map and isn't ranked.</>,
            <><b>Do pricier areas have fewer problems?</b> places each ZIP code with 500+ rental homes by its typical rent and its violations per 1,000 homes. The answer says how closely the two go together (a correlation). It doesn't show that one causes the other: areas differ in many ways.</>
          ] },
          { title: "Map & nearby", items: [
            <><b>ZIP code shapes</b> come from King County GIS (ZIP codes with large water bodies removed). About 3% of rentals had no ZIP code and were given the ZIP of nearby rentals.</>,
            <>Supermarket distance is the straight-line distance to the nearest supermarket on OpenStreetMap (shop=supermarket, stores just outside the city included), so the walk or drive is longer. For a ZIP code it is the middle value across its rental properties, shown for ZIP codes with 10 or more. Map data © OpenStreetMap contributors.</>
          ] },
          { title: "Sources", items: [
            <>Source: Seattle Open Data (Rental Property Registration; Code Complaints and Violations), King County GIS, and the U.S. Census Bureau (American Community Survey 2020–2024).</>
          ] }
        ]} />
    </PageShell>
  );
}
