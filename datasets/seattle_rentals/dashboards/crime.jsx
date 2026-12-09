import React, { useMemo } from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { C, PageShell, ZipFilter, BuildingSearch, Switch, FriendlyError, Tile, fmt, rounded, fmtMonth, selectedZip, average, vsAverage, capital, plural } from "./shared/ui.jsx";
import { useRows, SizedChart, PlotlyBox, chartConfig, trendWords } from "./shared/charts.jsx";
import { AreaMap, Legend } from "./shared/map.jsx";

// Explore: Crime (queries in crime.malloy). Areas are police beats, always shown by neighborhood
// name. "Seattle average" = the average of the 51 land areas (DECISIONS.md #22).

// Plain names for SPD's crime subcategories (rows of the heat grid).
const SUB = {
  "AGGRAVATED ASSAULT": "Aggravated assault", "ROBBERY": "Robbery", "RAPE": "Rape", "HOMICIDE": "Homicide",
  "LARCENY-THEFT": "Theft", "BURGLARY": "Burglary", "MOTOR VEHICLE THEFT": "Car theft", "ARSON": "Arson",
};
const subName = (s) => SUB[s] || (s ? s.charAt(0) + s.slice(1).toLowerCase() : s);

// Heat grid: one row per type of crime, one column per month; darker = busier than that type's
// usual month (so small and big types can share one grid).
const gridSpec = (width) => ({
  width: width - 150, height: { step: 26 }, config: { ...chartConfig, axis: { ...chartConfig.axis, grid: false } },
  transform: [
    { calculate: "toDate(slice(datum.month_start, 0, 10))", as: "month" },
    { joinaggregate: [{ op: "mean", field: "n", as: "usual" }], groupby: ["type"] },
    { calculate: "datum.n / datum.usual", as: "ratio" },
  ],
  mark: { type: "rect", cornerRadius: 2, stroke: "#fff", strokeWidth: 1 },
  encoding: {
    x: { field: "month", type: "ordinal", timeUnit: "utcyearmonth", title: null,
      axis: { format: "%b %Y", labelAngle: 0, labelExpr: "month(datum.value) === 0 || month(datum.value) === 6 ? timeFormat(datum.value, '%b %Y') : ''", ticks: false, domain: false } },
    y: { field: "type", type: "nominal", title: null, sort: { field: "order" }, axis: { labelFontSize: 12.5, labelColor: C.text, ticks: false, domain: false } },
    color: { field: "ratio", type: "quantitative", title: "vs. usual month",
      scale: { domain: [0.6, 1, 1.4], range: ["#F7EEF4", "#C27BAE", "#5E1F4E"], clamp: true },
      legend: { orient: "top", format: ".0%", gradientLength: 180, title: "Compared with a usual month", titleLimit: 300 } },
    tooltip: [{ field: "type", title: "Crime" }, { field: "month", type: "temporal", timeUnit: "utcyearmonth", title: "Month", format: "%B %Y" },
      { field: "n", title: "Reported", format: "," }, { field: "ratio", title: "vs. usual", format: ".0%" }],
  },
});

export default function Dashboard({ givens }) {
  const zip = selectedZip(givens);
  const [kind, setKind] = useUrlState("crime", "violent");
  const trend = useRows("crime_trend", givens);
  const cards = useRows("crime_cards", givens);
  const areas = useRows("areas_map");
  const zipAreas = useRows("zip_areas", givens);
  const kinds = useRows("crime_kinds", givens);
  const dates = useRows("crime_dates").rows[0];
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
    const keep = new Set([...totals].filter(([, n]) => n >= 300).map(([s]) => s)); // drop very rare types (too noisy per month)
    const order = (r) => (r.crime_type === "Violent" ? 0 : 100) - (totals.get(r.offense_sub_category) || 0) / 1e6;
    return trend.rows.filter((r) => keep.has(r.offense_sub_category))
      .map((r) => ({ month_start: r.month_start, type: `${subName(r.offense_sub_category)} (${r.crime_type.toLowerCase()})`, n: Number(r.offense_count), order: order(r) }));
  }, [trend.rows]);

  // 2. Areas map.
  const avg = average(areas.rows.map((r) => r[field]));
  const picked = zip ? zipAreas.rows.map((r) => r.beat) : [];
  const mapRows = useMemo(() => areas.rows.map((r) => ({ id: r.beat, shape: r.shape, value: Number(r[field]), name: r.area_name,
    violent: Number(r.violent_per_year), property: Number(r.property_per_year) })), [areas.rows, field]);
  const ranked = [...mapRows].sort((a, b) => b.value - a.value);
  const topViolent = [...mapRows].sort((a, b) => b.violent - a.violent)[0];
  const mineTop = picked.length ? [...mapRows].filter((r) => picked.includes(r.id)).sort((a, b) => b.violent - a.violent)[0] : null;
  const zipAvg = picked.length ? average(mapRows.filter((r) => picked.includes(r.id)).map((r) => r.value)) : null;

  // 3. Kinds of crime: a treemap (violent / property / other -> types).
  const kindRows = kinds.rows.map((r) => ({ ...r, n: Number(r.type_per_year) }));
  const topKind = [...kindRows].sort((a, b) => b.n - a.n)[0];
  const totalKinds = kindRows.reduce((s, r) => s + r.n, 0);
  const tree = useMemo(() => {
    if (!kindRows.length) return [];
    const fam = { Violent: C.violent, Property: C.property, Other: "#B8BEC8" };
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

  const filtersBar = (<><ZipFilter /><BuildingSearch givens={givens} /></>);

  return (
    <PageShell current="crime" filtersBar={filtersBar}>
      <header>
        <div className="rh-kicker">Crime · {zip ? `Areas around ${zip}` : "All of Seattle"}</div>
        <h1>Crime in Seattle</h1>
        <p className="rh-lead">See if crime is going up, where it happens, and what kinds are reported.</p>
      </header>
      <FriendlyError errors={[trend.error, cards.error, areas.error, kinds.error]} />

      <div className="rh-tiles">
        <Tile q={zip ? "Property crimes a year nearby" : "Property crimes a year"} color={C.propertyText}
              value={card ? fmt(card.property_per_year) : "…"} label="Theft, burglary, car theft and more" compare={zip ? `In the areas around ${zip}` : "All of Seattle"} />
        <Tile q="Violent crime vs. last year" color={C.violent}
              value={vPct == null ? "…" : Math.abs(vPct) < 3 ? "Same" : `${vPct > 0 ? "+" : ""}${vPct}%`}
              label="Last 12 months vs. the 12 before" compare={vPct != null && Math.abs(vPct) < 3 ? `Change: ${vPct > 0 ? "+" : ""}${vPct}%` : null} />
        <Tile q="Most common crime" color={C.propertyText} value={<span style={{ fontSize: 24 }}>{topKind ? topKind.plain_type : "…"}</span>}
              label={topKind ? `${rounded(topKind.n)} a year` : ""} compare={topKind && totalKinds ? `${Math.round((100 * topKind.n) / totalKinds)}% of all crimes` : null} />
        <Tile q={zip ? "Most violent crime nearby" : "Most violent crime"} color={C.violent}
              value={<span style={{ fontSize: 20, lineHeight: 1.2, display: "block" }}>{(zip ? mineTop : topViolent)?.name || "…"}</span>}
              label={(zip ? mineTop : topViolent) ? `${fmt((zip ? mineTop : topViolent).violent)} violent crimes a year` : ""} />
      </div>

      <section className="rh-card">
        <h3>Is crime going up?</h3>
        <p className="rh-answer">
          {v && p ? <>{zip ? `Around ${zip}: ` : ""}<b style={{ color: C.violent }}>Violent crime:</b> {v}. <b style={{ color: C.propertyText }}>Property crime:</b> {p}.</> : "Loading…"}
        </p>
        <SizedChart rows={grid} make={gridSpec} height={260} />
        <p className="rh-note">Each square is one month. Darker means busier than that crime's usual month. Hover for the count.</p>
      </section>

      <section className="rh-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h3>Which areas have the most crime?</h3>
          <Switch label="Crime" value={kind} onChange={setKind} options={[["violent", "Violent"], ["property", "Property"]]} />
        </div>
        <p className="rh-answer">
          {ranked.length && avg ? (zip && zipAvg != null
            ? <>The {plural(picked.length, "area")} around {zip} average {vsAverage(zipAvg, avg)}.</>
            : <><b>{ranked[0].name}</b> has the most: {vsAverage(ranked[0].value, avg)}.</>)
            : "Loading…"}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 560px) minmax(260px, 1fr)", gap: 24, alignItems: "start" }}>
          <AreaMap rows={mapRows} light={kind === "violent" ? "#F7EEF4" : "#FAF1F7"} dark={kind === "violent" ? C.violent : "#A9579A"}
                   picked={picked} height={640} ariaLabel={`Map of Seattle's police areas shaded by ${kind} crime per year`}
                   hover={(r) => <><b>{r.name}</b><br />
                     <span style={{ color: C.violent, fontWeight: 600 }}>{fmt(r.violent)} violent</span> and{" "}
                     <span style={{ color: C.propertyText, fontWeight: 600 }}>{rounded(r.property)} property</span> crimes a year.<br />
                     {capital(vsAverage(r.value, avg))} for {kind} crime.</>} />
          <div>
            <div className="rh-flabel">{capital(kind)} crimes a year</div>
            <Legend light={kind === "violent" ? "#F7EEF4" : "#FAF1F7"} dark={kind === "violent" ? C.violent : "#A9579A"} left="Fewer" right={ranked.length ? rounded(ranked[0].value) : ""} />
            {zip ? <div style={{ marginTop: 12, fontSize: 13 }}><span className="rh-key"><span className="rh-swatch" style={{ border: `2px solid ${C.picked}` }} />Areas around {zip}</span></div> : null}
            <div className="rh-flabel" style={{ marginTop: 20 }}>Most {kind} crime</div>
            <ol style={{ margin: "4px 0 0", paddingLeft: 20, fontSize: 14, lineHeight: 1.55 }}>
              {ranked.slice(0, 5).map((r) => <li key={r.id} style={{ marginBottom: 4 }}><b>{r.name}</b><br /><span style={{ color: C.sub }}>{fmt(r.value)} a year</span></li>)}
            </ol>
            <p className="rh-note">Seattle average: {fmt(avg)} a year. Hover the map for any area.</p>
          </div>
        </div>
      </section>

      <section className="rh-card">
        <h3>What kinds of crime are reported?</h3>
        <p className="rh-answer">
          {topKind && totalKinds ? <><b>{topKind.plain_type}</b> is the most common: {Math.round((100 * topKind.n) / totalKinds)}% of all crimes{zip ? ` around ${zip}` : ""}.</> : "Loading…"}
        </p>
        <PlotlyBox data={tree} layout={{}} height={440} ariaLabel="Treemap of reported crimes by type" />
        <p className="rh-note">Box size shows crimes a year. Dark purple: violent. Light purple: property. Gray: other.</p>
      </section>

      <section className="rh-card rh-about">
        <h3>About this data</h3>
        <ul>
          <li><b>Areas are police beats named by their main neighborhood.</b> The police count crime in 51 land beats. Each is named after the neighborhood(s) it covers most, from the city's Neighborhood Map Atlas. For a ZIP code, "around" means every beat with its rentals.</li>
          <li>These are crimes reported to the Seattle Police Department{dates ? `, ${fmtMonth(dates.crime_first_month)} – ${fmtMonth(dates.crime_last_month)}` : ""}. Not every crime is reported.</li>
          <li>"Violent" and "property" follow the police department's categories. Simple assault, threats, drugs and fraud are "other".</li>
          <li><b>The Seattle average</b> is the average of the 51 land beats. Busy beats (downtown, nightlife) have more reports than their number of residents suggests.</li>
          <li>The month grid compares each type of crime with its own usual month, so small and big types fit in one picture. Very rare types are left out.</li>
          <li>Crime types use the police department's detailed descriptions, in plain words. Records marked "not reportable" (a record-keeping label) are left out of the type chart.</li>
          <li>The police hide the exact location of about a third of violent crimes, but every report has a beat, so none are left out of the map.</li>
          <li>Source: Seattle Open Data (SPD Crime Data) and City of Seattle GIS (police beats, Neighborhood Map Atlas).</li>
        </ul>
      </section>
    </PageShell>
  );
}
