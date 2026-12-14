import React, { useMemo, useState } from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { AboutBox, C, PageShell, FilterBar, Switch, FriendlyError, Tile, HowTo, fmt, rounded, fmtMonth, selectedZip, vsAverage, capital, plural } from "./shared/ui.jsx";
import { useRows, Chart, SizedChart, PlotlyBox, chartConfig, trendWords, lineSpec } from "./shared/charts.jsx";
import { AreaMap, groupRanges, stepScale, StepLegend } from "./shared/map.jsx";
import { useBudget } from "./shared/budget.jsx";

// Crimes each month (the full trend; the main page links here instead of repeating it).
const VIOLENT_LINE = lineSpec({ x: "month_start", y: "offense_count", color: C.violent, title: "Violent crimes" });
const PROPERTY_LINE = lineSpec({ x: "month_start", y: "offense_count", color: C.property, title: "Property crimes" });
import { RankedList, usePick } from "./shared/ranked.jsx";
import { SelectionPanel } from "./shared/selection.jsx";

// Explore: Crime (queries in crime.malloy). Areas are police beats, always shown by neighborhood
// name. "Seattle average" = the average of the 51 land areas (DECISIONS.md #22).

// Plain names for SPD's crime subcategories (rows of the heat grid).
const SUB = {
  "AGGRAVATED ASSAULT": "Aggravated assault", "ROBBERY": "Robbery", "RAPE": "Rape", "HOMICIDE": "Homicide",
  "LARCENY-THEFT": "Theft", "BURGLARY": "Burglary", "MOTOR VEHICLE THEFT": "Car theft", "ARSON": "Arson",
};
const subName = (s) => SUB[s] || (s ? s.charAt(0) + s.slice(1).toLowerCase() : s);

// Heat grid: one row per type of crime, one column per season (3 months), the count in every cell.
// Color compares each cell with that crime's average season, so small and big types share one grid.
const SEASONS = ["Winter", "Spring", "Summer", "Fall"]; // Dec–Feb, Mar–May, Jun–Aug, Sep–Nov
function seasonOf(monthStart) {
  const y = Number(String(monthStart).slice(0, 4)), m = Number(String(monthStart).slice(5, 7));
  const idx = m === 12 || m <= 2 ? 0 : m <= 5 ? 1 : m <= 8 ? 2 : 3;
  const year = m === 12 ? y + 1 : y; // December starts the next year's winter
  return { label: `${SEASONS[idx]} ${year}`, order: year * 4 + idx };
}
const gridSpec = (width) => ({
  width: width - 170, height: { step: 34 }, config: { ...chartConfig, axis: { ...chartConfig.axis, grid: false } },
  transform: [
    { joinaggregate: [{ op: "mean", field: "n", as: "usual" }], groupby: ["type"] },
    { calculate: "datum.n / datum.usual", as: "ratio" },
    { calculate: "datum.ratio >= 1.1 ? 'More than usual' : datum.ratio <= 0.9 ? 'Fewer than usual' : 'About usual'", as: "vs" },
  ],
  encoding: {
    x: { field: "season", type: "ordinal", title: null, sort: { field: "sorder" }, axis: { labelAngle: 0, labelFontSize: 11.5, ticks: false, domain: false, orient: "top",
      labelExpr: "replace(datum.value, ' 20', \" '\")", labelPadding: 6 } },
    y: { field: "type", type: "nominal", title: null, sort: { field: "order" }, axis: { labelFontSize: 12.5, labelColor: C.text, ticks: false, domain: false } },
  },
  layer: [
    { mark: { type: "rect", cornerRadius: 3, stroke: "#fff", strokeWidth: 2 },
      encoding: {
        color: { field: "ratio", type: "quantitative", title: "Compared with that crime's average season",
          scale: { domain: [0.75, 1, 1.25], range: [C.crimeLight, C.property, C.violent], clamp: true },
          legend: { orient: "bottom", direction: "horizontal", gradientLength: 220, titleLimit: 400, labelExpr: "datum.value <= 0.8 ? 'Fewer' : datum.value >= 1.2 ? 'More' : datum.value == 1 ? 'Usual' : ''" } },
        tooltip: [{ field: "type", title: "Crime" }, { field: "season", title: "Season" }, { field: "n", title: "Reported", format: "," },
          { field: "usual", title: "Average season", format: ",.0f" }, { field: "vs", title: "Compared" }],
      } },
    { mark: { type: "text", fontSize: 11.5, fontWeight: 600 },
      encoding: { text: { field: "n", format: "," }, color: { condition: { test: "datum.ratio >= 1.08", value: "#fff" }, value: C.text } } },
  ],
});

// Which crimes went up or down? Bars go right (up) or left (down) from zero.
const changeSpec = {
  width: "container", height: 360,
  autosize: { type: "fit", contains: "padding", resize: true },
  config: chartConfig,
  transform: [{ calculate: "datum.change_share > 0 ? 'Up' : 'Down'", as: "Way" },
              { calculate: "(datum.change_share > 0 ? '+' : '') + format(datum.change_share, '.0%')", as: "Label" },
              { calculate: "max(datum.change_share, 0)", as: "LabelX" }],
  encoding: {
    y: { field: "plain_type", type: "nominal", sort: { field: "change_share", order: "descending" }, title: null,
         axis: { labelLimit: 200, labelFontSize: 12.5, labelColor: C.text, ticks: false, domain: false } },
  },
  layer: [
    { mark: { type: "bar", cornerRadiusEnd: 3, height: { band: 0.7 } },
      encoding: {
        x: { field: "change_share", type: "quantitative", title: "Change from the 12 months before", axis: { format: "+.0%", tickCount: 5, grid: true } },
        color: { field: "Way", type: "nominal", scale: { domain: ["Up", "Down"], range: [C.violent, C.property] }, legend: null },
        tooltip: [{ field: "plain_type", title: "Crime" }, { field: "Label", title: "Change" },
                  { field: "last_12_count", title: "Last 12 months", format: "," }, { field: "prev_12_count", title: "12 months before", format: "," }],
      } },
    // One label layer (filtered layers would break the sort): a rise's label at the bar's end, a
    // drop's label just right of zero, clear of the crime names on the left.
    { mark: { type: "text", align: "left", dx: 4, fontSize: 12, color: C.text },
      encoding: { x: { field: "LabelX", type: "quantitative" }, text: { field: "Label" } } },
    { mark: { type: "rule", color: C.text, strokeWidth: 1 }, encoding: { x: { datum: 0 }, y: null } },
  ],
};

export default function Dashboard({ givens: rawGivens }) {
  // "Max rent": queries follow the ZIP codes within the budget (shared/budget.jsx).
  const budget = useBudget(rawGivens);
  const givens = budget.givens;
  const zip = selectedZip(rawGivens);
  const [kind, setKind] = useUrlState("crime", "violent");
  const [pick, setPick] = usePick();        // area clicked in the list next to the map
  const [focus, setFocus] = useState(null); // area hovered in that list
  const trend = useRows("crime_trend", givens);
  const cards = useRows("crime_cards", givens);
  const areas = useRows("areas_map");
  const zipAreas = useRows("zip_areas", givens);
  const kinds = useRows("crime_kinds", givens);
  const dates = useRows("crime_dates").rows[0];
  const changes = useRows("crime_changes", givens);
  const upMost = changes.rows.length ? changes.rows.reduce((a, b) => (Number(b.change_share) > Number(a.change_share) ? b : a)) : null;
  const downMost = changes.rows.length ? changes.rows.reduce((a, b) => (Number(b.change_share) < Number(a.change_share) ? b : a)) : null;
  const pct = (r) => Math.round(100 * Math.abs(Number(r.change_share)));
  const card = cards.rows[0];
  const field = kind === "violent" ? "violent_per_year" : "property_per_year";

  // 1. Trend: last 12 months vs the 12 before (by crime type), and the heat grid rows.
  const byType = useMemo(() => {
    const m = new Map();
    for (const r of trend.rows) {
      const k = `${r.month_start}|${r.crime_type}`;
      m.set(k, { month_start: r.month_start, crime_type: r.crime_type, offense_count: (m.get(k)?.offense_count || 0) + Number(r.offense_count) });
    }
    return [...m.values()];
  }, [trend.rows]);
  const v = trendWords(byType, "Violent"), p = trendWords(byType, "Property");
  // Monthly lines (moved here from the main page): one series per crime type.
  const violentRows = useMemo(() => byType.filter((r) => r.crime_type === "Violent"), [byType]);
  const propertyRows = useMemo(() => byType.filter((r) => r.crime_type === "Property"), [byType]);
  const vPct = useMemo(() => {
    const list = byType.filter((r) => r.crime_type === "Violent").sort((a, b) => String(a.month_start).localeCompare(String(b.month_start)));
    if (list.length < 24) return null;
    const sum = (xs) => xs.reduce((s, r) => s + r.offense_count, 0);
    const last = sum(list.slice(-12)), prev = sum(list.slice(-24, -12));
    return prev ? Math.round((100 * (last - prev)) / prev) : null;
  }, [byType]);
  const grid = useMemo(() => {
    const totals = new Map();
    for (const r of trend.rows) totals.set(r.offense_sub_category, (totals.get(r.offense_sub_category) || 0) + Number(r.offense_count));
    const keep = new Set([...totals].filter(([, n]) => n >= 300).map(([s]) => s)); // drop very rare types (too noisy)
    const cells = new Map();
    for (const r of trend.rows) {
      if (!keep.has(r.offense_sub_category)) continue;
      const se = seasonOf(r.month_start);
      const type = `${subName(r.offense_sub_category)} (${r.crime_type.toLowerCase()})`;
      const key = `${type}|${se.label}`;
      const order = (r.crime_type === "Violent" ? 0 : 100) - (totals.get(r.offense_sub_category) || 0) / 1e6;
      const c = cells.get(key) || { type, season: se.label, sorder: se.order, order, n: 0 };
      c.n += Number(r.offense_count);
      cells.set(key, c);
    }
    return [...cells.values()];
  }, [trend.rows]);

  // 2. Areas map.
  const gField = kind === "violent" ? "violent_group" : "property_group";
  const avg = areas.rows.length ? Number(areas.rows[0][kind === "violent" ? "seattle_avg_violent" : "seattle_avg_property"]) : null; // area_crime
  const picked = zip ? zipAreas.rows.map((r) => r.beat) : [];
  const mapRows = useMemo(() => areas.rows.map((r) => ({ id: r.beat, shape: r.shape, value: Number(r[field]), group: r[gField] == null ? null : Number(r[gField]), name: r.area_name,
    violent: Number(r.violent_per_year), property: Number(r.property_per_year) })), [areas.rows, field, gField]);
  const ranked = [...mapRows].sort((a, b) => b.value - a.value);
  // The map shows five clear steps (area_crime's groups of areas); the list and hovers keep the numbers.
  const steps = useMemo(() => ({ ranges: groupRanges(mapRows, "value", "group") }), [mapRows]);
  const stepRows = useMemo(() => mapRows.map((r) => ({ ...r, raw: r.value, value: r.group })), [mapRows]);
  const topViolent = [...mapRows].sort((a, b) => b.violent - a.violent)[0];
  const mineTop = picked.length ? [...mapRows].filter((r) => picked.includes(r.id)).sort((a, b) => b.violent - a.violent)[0] : null;

  // 3. Kinds of crime: a treemap (violent / property / other -> types).
  const kindRows = kinds.rows.map((r) => ({ ...r, n: Number(r.type_per_year) }));
  const topKind = [...kindRows].sort((a, b) => b.n - a.n)[0];
  const totalKinds = kindRows.reduce((s, r) => s + r.n, 0);
  const tree = useMemo(() => {
    if (!kindRows.length) return [];
    const fam = { Violent: C.violent, Property: C.property, Other: C.other };
    const parents = ["Violent", "Property", "Other"].filter((t) => kindRows.some((r) => r.crime_type === t));
    const labels = [...parents.map((t) => `${t} crime`), ...kindRows.map((r) => r.plain_type)];
    const ids = [...parents, ...kindRows.map((r) => `${r.crime_type}/${r.plain_type}`)];
    const par = [...parents.map(() => ""), ...kindRows.map((r) => r.crime_type)];
    const values = [...parents.map((t) => kindRows.filter((r) => r.crime_type === t).reduce((s, r) => s + r.n, 0)), ...kindRows.map((r) => r.n)];
    const colors = [...parents.map((t) => fam[t]), ...kindRows.map((r) => fam[r.crime_type])];
    return [{ type: "treemap", ids, labels, parents: par, values, branchvalues: "total",
      marker: { colors, line: { color: "#fff", width: 2 } }, textinfo: "label+value", texttemplate: "<b>%{label}</b><br>%{value:,.0f} a year",
      hovertemplate: "<b>%{label}</b><br>%{value:,.0f} a year<br>%{percentRoot:.0%} of all crimes<extra></extra>",
      tiling: { packing: "squarify", pad: 2 }, pathbar: { visible: false }, textfont: { size: 13 }, insidetextfont: { color: "#fff" } }];
  }, [kinds.rows]);

  const filtersBar = <FilterBar givens={rawGivens} rent />;
  // What the cards cover: the areas around a ZIP, around the ZIP codes within the max rent, or Seattle.
  const around = zip || budget.scope;
  const cover = around ? `around ${around}` : "in Seattle";
  const budgetAreas = !zip && budget.scope ? zipAreas.rows.map((r) => r.beat) : [];
  const budgetTop = budgetAreas.length ? [...mapRows].filter((r) => budgetAreas.includes(r.id)).sort((a, b) => b.violent - a.violent)[0] : null;
  const topHere = zip ? mineTop : budget.scope ? budgetTop : topViolent;

  return (
    <PageShell current="crime" filtersBar={filtersBar}
               panel={<SelectionPanel givens={rawGivens} budgetLine={budget.line} budgetZips={budget.max == null ? null : budget.zips} />}>
      <header>
        <h1>Crime in Seattle</h1>
        <p className="rh-lead">See if crime is going up, where it happens, and what kinds are reported.</p>
      </header>
      <HowTo steps={[
        { text: "Pick a ZIP code or address.", target: "filters" },
        { text: "Check the cards and map.", target: "cards" },
        { text: "Then see the trend below.", target: "trend" },
      ]} />
      <FriendlyError errors={[trend.error, cards.error, areas.error, kinds.error]} />

      <div className="rh-tiles" id="cards">
        <Tile q={`Property crimes a year ${cover}`} color={C.propertyText}
              value={card ? fmt(card.property_per_year) : "…"}
              line={around ? `In the areas around ${around}.` : "Theft, burglary, car theft and more."} />
        <Tile q={`Violent crime vs. last year, ${cover}`} color={C.violent}
              value={vPct == null ? "…" : Math.abs(vPct) < 3 ? "Same" : `${vPct > 0 ? "+" : ""}${vPct}%`}
              line={vPct == null ? "" : `Last 12 months vs. the 12 before (${vPct > 0 ? "+" : ""}${vPct}%).`} />
        <Tile q={`Most common crime ${cover}`} color={C.propertyText} value={<span style={{ fontSize: 24 }}>{topKind ? topKind.plain_type : "…"}</span>}
              line={topKind && totalKinds ? `About ${rounded(topKind.n)} a year, ${Math.round((100 * topKind.n) / totalKinds)}% of all crimes.` : ""} />
        <Tile q={`Area with the most violent crime ${cover}`} color={C.violent}
              value={<span style={{ fontSize: 20, lineHeight: 1.2, display: "block" }}>{topHere?.name || "…"}</span>}
              line={topHere ? `${fmt(topHere.violent)} violent crimes a year.` : ""} />
      </div>

      <section className="rh-card" id="areamap">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h3>Which areas have the most crime?</h3>
          <Switch label="Crime" value={kind} onChange={setKind} options={[["violent", "Violent"], ["property", "Property"]]} />
        </div>
        <p className="rh-answer">
          {ranked.length && avg ? (zip && picked.length
            ? <>The amber outline marks the {plural(picked.length, "area")} around {zip}. Click one for its numbers.</>
            : <>Darker areas have more {kind} crime. Click one for its numbers.</>)
            : "Loading…"}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 560px) minmax(260px, 1fr)", gap: 24, alignItems: "start" }}>
          <AreaMap dimShapes={zip ? budget.none : budget.outShapes} rows={stepRows} zmax={4} colorscale={stepScale(C.crimeSteps)}
                   picked={picked} height={640} opacity={0.75} pick={pick} focus={focus} onPick={setPick} ariaLabel={`Map of Seattle's police areas shaded by ${kind} crime per year`}
                   hover={(r) => <><b>{r.name}</b><br />
                     <span style={{ color: C.violent, fontWeight: 600 }}>{fmt(r.violent)} violent</span> and{" "}
                     <span style={{ color: C.propertyText, fontWeight: 600 }}>{rounded(r.property)} property</span> crimes a year.<br />
                     {capital(vsAverage(r.raw, avg))} for {kind} crime.</>} />
          <div>
            <div className="rh-flabel">{capital(kind)} crimes a year</div>
            <StepLegend colors={C.crimeSteps} ranges={steps.ranges} fmt={(n) => fmt(n)} unit="a year" />
            {zip ? <div style={{ marginTop: 12, fontSize: 13 }}><span className="rh-key"><span className="rh-swatch" style={{ border: `2px solid ${C.picked}` }} />Areas around {zip}</span></div> : null}
            <div className="rh-flabel" style={{ marginTop: 20 }}>Most {kind} crime</div>
            <RankedList label={`Areas with the most ${kind} crime`} pick={pick} setPick={setPick} setFocus={setFocus}
              items={ranked.filter((r) => !budget.scope || budgetAreas.includes(r.id)).slice(0, 5).map((r) => ({ id: r.id, title: r.name, sub: `${fmt(r.value)} a year` }))} />
            <p className="rh-note">Seattle average: {fmt(avg)} a year. Click an area to zoom to it; hover the map for any area.</p>
          </div>
        </div>
      </section>

      <section className="rh-card" id="trend">
        <h3>Is crime going up?</h3>
        <p className="rh-answer">
          {/* Violent crime's change is on the card above; this line adds property crime. */}
          {p ? <><b style={{ color: C.propertyText }}>Property crime:</b> {p}{/^(up|down)/.test(p) ? " from last year" : ""}{zip ? `, around ${zip}` : ""}.</> : "Loading…"}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 24 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: C.violent, fontSize: 14 }}>Violent crimes each month{zip ? " nearby" : ""}</div>
            <Chart spec={VIOLENT_LINE} rows={violentRows} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: C.propertyText, fontSize: 14 }}>Property crimes each month{zip ? " nearby" : ""}</div>
            <Chart spec={PROPERTY_LINE} rows={propertyRows} />
          </div>
        </div>
        <div style={{ fontWeight: 700, fontSize: 14, margin: "18px 0 4px" }}>By season and type</div>
        <SizedChart rows={grid} make={gridSpec} height={330} />
        <p className="rh-note">Each box shows the crimes reported in one season (3 months). Darker means more than that crime's average season. Hover for details.</p>
      </section>


      <section className="rh-card" id="types">
        <h3>What kinds of crime are reported?</h3>
        <p className="rh-answer">
          {topKind && totalKinds ? <><b>{topKind.plain_type}</b> is the most common: {Math.round((100 * topKind.n) / totalKinds)}% of all crimes{zip ? ` around ${zip}` : ""}.</> : "Loading…"}
        </p>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginBottom: 8 }}>
          <span className="rh-key"><span className="rh-swatch" style={{ background: C.violent }} />Violent crime</span>
          <span className="rh-key"><span className="rh-swatch" style={{ background: C.property }} />Property crime</span>
          <span className="rh-key"><span className="rh-swatch" style={{ background: C.other }} />Other crime</span>
        </div>
        <PlotlyBox data={tree} layout={{}} height={440} ariaLabel="Treemap of reported crimes by type" />
        <p className="rh-note">Each box shows one type of crime, sized by crimes a year. Hover for the share of all crimes.</p>
      </section>

      <section className="rh-card" id="changes">
        <h3>Which crimes went up or down?</h3>
        <p className="rh-answer">
          {upMost && downMost
            ? <>{Number(downMost.change_share) < 0 ? <><b style={{ color: C.propertyText }}>{downMost.plain_type}</b> fell the most ({pct(downMost)}% down). </> : null}
                {Number(upMost.change_share) > 0 ? <><b style={{ color: C.violent }}>{upMost.plain_type}</b> rose the most ({pct(upMost)}% up).</> : null}</>
            : changes.loading ? "Loading…" : "Too few crimes here to compare."}
        </p>
        <Chart rows={changes.rows} spec={changeSpec} />
        <p className="rh-note">The last 12 complete months vs. the 12 before{zip ? `, in the areas around ${zip}` : ""}. The 12 most common types with at least 30 crimes in the earlier year.</p>
      </section>

      <AboutBox
        groups={[
          { title: "Crime & areas", items: [
            <><b>Areas are police beats named by their main neighborhood.</b> The police count crime in 51 land beats. Each is named after the neighborhood(s) it covers most, from the city's Neighborhood Map Atlas. For a ZIP code, "around" means every beat holding at least 5% of its rentals (or 10 rentals, if that is fewer).</>,
            <>These are crimes reported to the Seattle Police Department{dates ? `, ${fmtMonth(dates.crime_first_month)} – ${fmtMonth(dates.crime_last_month)}` : ""}. Not every crime is reported.</>,
            <>"Violent" and "property" follow the police department's categories. Simple assault, threats, drugs and fraud are "other".</>,
            <><b>The Seattle average</b> is the average of the 51 land beats. Busy beats (downtown, nightlife) have more reports than their number of residents suggests.</>,
            <>The police hide the exact location of about a third of violent crimes, but every report has a beat, so none are left out of the map.</>
          ] },
          { title: "Charts", items: [
            <>The season grid shows crimes reported each season (Winter = Dec–Feb). Color compares each box with that crime's average season, so small and big types fit in one picture. Very rare types are left out.</>,
            <>Crime types use the police department's detailed descriptions, in plain words. Records marked "not reportable" (a record-keeping label) are left out of the type chart.</>,
            <><b>Which crimes went up or down?</b> compares the last 12 complete months with the 12 before, for the 12 most common types with at least 30 crimes in the earlier year. Small counts swing a lot, so smaller types are left out.</>
          ] },
          { title: "Map & nearby", items: [
            <>Supermarket distance is the straight-line distance to the nearest supermarket on OpenStreetMap (shop=supermarket, stores just outside the city included), so the walk or drive is longer. For a ZIP code it is the middle value across its rental properties, shown for ZIP codes with 10 or more. Map data © OpenStreetMap contributors.</>
          ] },
          { title: "Sources", items: [
            <>Source: Seattle Open Data (SPD Crime Data) and City of Seattle GIS (police beats, Neighborhood Map Atlas).</>
          ] }
        ]} />
    </PageShell>
  );
}
