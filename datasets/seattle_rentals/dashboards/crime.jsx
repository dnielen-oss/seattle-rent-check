import React, { useMemo } from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { C, PageShell, ZipFilter, BuildingSearch, Switch, FriendlyError, fmt, fmtMonth, selectedZip, average, vsAverage, capital, plural } from "./shared/ui.jsx";
import { useRows, Chart, lineSpec, barSpec, trendWords } from "./shared/charts.jsx";

// Explore: Crime (queries in crime.malloy). Crime is counted by police beat, called "area" on the
// page (DECISIONS.md #21). "Seattle average" = the average of the 51 land areas (#22).

export default function Dashboard({ givens }) {
  const zip = selectedZip(givens);
  const [kind, setKind] = useUrlState("crime", "violent");
  const trend = useRows("crime_trend", givens);
  const areas = useRows("areas_ranked");
  const areaZips = useRows("area_zips");
  const zipAreas = useRows("zip_areas", givens);
  const dates = useRows("crime_dates").rows[0];
  const field = kind === "violent" ? "violent_per_year" : "property_per_year";
  const color = kind === "violent" ? C.violent : C.property;

  // 1. The 3-year trend.
  const v = trendWords(trend.rows, "Violent"), p = trendWords(trend.rows, "Property");
  const violentRows = trend.rows.filter((r) => r.crime_type === "Violent");
  const propertyRows = trend.rows.filter((r) => r.crime_type === "Property");

  // 2. Areas ranked, each labeled with the ZIP code that has most of its rentals.
  const mainZip = useMemo(() => {
    const m = new Map();
    for (const r of areaZips.rows) if (!m.has(r.beat)) m.set(r.beat, r.zip); // rows are sorted by beat, most buildings first
    return m;
  }, [areaZips.rows]);
  const picked = useMemo(() => new Set(zip ? zipAreas.rows.map((r) => r.beat) : []), [zip, zipAreas.rows]);
  const avg = average(areas.rows.map((r) => r[field]));
  const ranked = areas.rows
    .map((r) => ({ beat: r.beat, label: `Area ${r.beat}${mainZip.get(r.beat) ? ` · near ${mainZip.get(r.beat)}` : ""}`,
      name: `Area ${r.beat}${mainZip.get(r.beat) ? `, near ${mainZip.get(r.beat)},` : ""}`, value: Number(r[field]), picked: picked.has(r.beat) }))
    .sort((a, b) => b.value - a.value);
  const shown = ranked.slice(0, 12);
  for (const r of ranked) if (r.picked && !shown.includes(r)) shown.push(r);
  const top = ranked[0];
  const zipAvg = picked.size ? average(ranked.filter((r) => r.picked).map((r) => r.value)) : null;

  const filtersBar = (<><ZipFilter /><BuildingSearch givens={givens} /></>);

  return (
    <PageShell current="crime" filtersBar={filtersBar}>
      <header>
        <div className="rh-kicker">Crime · {zip ? `Areas around ${zip}` : "All of Seattle"}</div>
        <h1>Crime in Seattle</h1>
        <p className="rh-lead">See if crime is going up, and which areas have the most.</p>
      </header>
      <FriendlyError errors={[trend.error, areas.error, areaZips.error]} />

      <section className="rh-card">
        <h3>Is crime going up?</h3>
        <p className="rh-answer">
          {v && p ? <>{zip ? `Around ${zip}: ` : ""}<b style={{ color: C.violent }}>Violent crime:</b> {v}. <b style={{ color: C.propertyText }}>Property crime:</b> {p}.</> : "Loading…"}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 24 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: C.violent, fontSize: 14 }}>Violent crimes each month</div>
            <Chart rows={violentRows} spec={lineSpec({ x: "month_start", y: "offense_count", color: C.violent, title: "Violent crimes", height: 220 })} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: C.propertyText, fontSize: 14 }}>Property crimes each month</div>
            <Chart rows={propertyRows} spec={lineSpec({ x: "month_start", y: "offense_count", color: C.property, title: "Property crimes", height: 220 })} />
          </div>
        </div>
      </section>

      <section className="rh-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h3>Which areas have the most crime?</h3>
          <Switch label="Crime" value={kind} onChange={setKind} options={[["violent", "Violent"], ["property", "Property"]]} />
        </div>
        <p className="rh-answer">
          {top && avg ? (zip && zipAvg != null
            ? <>The {plural(picked.size, "area")} around {zip} average {vsAverage(zipAvg, avg)}.</>
            : <><b>{top.name}</b> has the most {kind} crime: {vsAverage(top.value, avg)}.</>)
            : "Loading…"}
        </p>
        <Chart rows={shown} spec={barSpec({ value: "value", color, title: `${capital(kind)} crimes a year`, avg, height: 24 * shown.length + 24, labelWidth: 170 })} />
        <p className="rh-note">{capital(kind)} crimes a year in each area. Top 12{zip ? `, plus the areas around ${zip} in amber` : ""}. Dashed line: Seattle average ({fmt(avg)}).</p>
      </section>

      <section className="rh-card rh-about">
        <h3>About this data</h3>
        <ul>
          <li><b>Crime is counted in the police department's 51 areas, called beats.</b> Each area is labeled with the ZIP code that has most of its rental buildings. For a ZIP code, "around" means every area with its rentals.</li>
          <li>These are crimes reported to the Seattle Police Department{dates ? `, ${fmtMonth(dates.crime_first_month)} – ${fmtMonth(dates.crime_last_month)}` : ""}. Not every crime is reported.</li>
          <li>"Violent" and "property" follow the police department's categories. Simple assault, drugs and fraud are in neither.</li>
          <li><b>The Seattle average</b> is the average of the 51 land areas. Water areas (harbor patrol) are left out.</li>
          <li>Busy areas (downtown, nightlife) have more reports than their number of residents suggests. Areas also differ in size.</li>
          <li>The police hide the exact location of about a third of violent crimes, but every report has an area, so none are left out.</li>
          <li>Source: Seattle Open Data (SPD Crime Data) and City of Seattle GIS (police beats).</li>
        </ul>
      </section>
    </PageShell>
  );
}
