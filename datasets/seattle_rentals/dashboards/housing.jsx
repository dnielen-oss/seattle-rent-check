import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { C, PageShell, ZipFilter, BuildingSearch, Switch, FriendlyError, fmt, fmtDay, per1000, selectedZip, vsAverage, capital } from "./shared/ui.jsx";
import { useRows, Chart, lineSpec, barSpec, chartConfig, changeWords } from "./shared/charts.jsx";

// Explore: Housing problems (queries in housing.malloy). Same design and wording rules as the
// main page (DECISIONS.md #21): question headings, one short answer each, details at the bottom.

const MIN_HOMES = 500; // ZIP codes with fewer rental homes aren't ranked (a few records would top the list)

function problemSpec() {
  return {
    width: "container", height: 330,
    autosize: { type: "fit", contains: "padding", resize: true },
    config: chartConfig,
    encoding: {
      y: { field: "problem", type: "nominal", sort: null, title: null, axis: { labelLimit: 200, labelFontSize: 12.5, labelColor: C.text, ticks: false, domain: false } },
      yOffset: { field: "kind", sort: ["Violations", "Complaints"] },
      x: { field: "count", type: "quantitative", title: null, axis: { grid: true, labels: false, ticks: false, domain: false } },
      color: { field: "kind", type: "nominal", scale: { domain: ["Violations", "Complaints"], range: [C.violation, C.complaint] }, legend: { orient: "top", title: null } },
    },
    layer: [
      { mark: { type: "bar", cornerRadiusEnd: 2 }, encoding: { tooltip: [{ field: "problem", title: "Problem" }, { field: "kind", title: " " }, { field: "count", title: "Count", format: "," }] } },
      { mark: { type: "text", align: "left", dx: 3, fontSize: 11, color: C.sub }, encoding: { text: { field: "count", format: "," } } },
    ],
  };
}

export default function Dashboard({ givens }) {
  const zip = selectedZip(givens);
  const [years, setYears] = useUrlState("years", "3");
  const recent = years === "3";
  const byYear = useRows("housing", givens);
  const types = useRows(recent ? "problem_types_3y" : "problem_types_all", givens);
  const zips = useRows("zips_ranked");
  const dates = useRows("housing_dates").rows[0];
  const where = zip ? `in ${zip}` : "in Seattle";
  const when = recent ? "Last 3 years" : "Since 2003";

  // 1. Over time: the last 3 years against the 3 before.
  const yr = byYear.rows.map((r) => ({ ...r, opened_in: Number(r.opened_in) }));
  const lastYear = yr.length ? Math.max(...yr.map((r) => r.opened_in)) : null;
  const total = (field, from, to) => yr.filter((r) => r.opened_in >= from && r.opened_in <= to).reduce((s, r) => s + Number(r[field]), 0);
  const vChange = lastYear ? changeWords(total("violation_count", lastYear - 2, lastYear), total("violation_count", lastYear - 5, lastYear - 3)) : null;
  const cChange = lastYear ? changeWords(total("complaint_count", lastYear - 2, lastYear), total("complaint_count", lastYear - 5, lastYear - 3)) : null;

  // 2. Problem types, in long form for a grouped bar chart.
  const typeRows = types.rows.flatMap((r) => [
    { problem: r.problem, kind: "Violations", count: Number(r.violation_count) },
    { problem: r.problem, kind: "Complaints", count: Number(r.complaint_count) },
  ]);
  const known = types.rows.filter((r) => r.problem !== "Other / not described");
  const topV = [...known].sort((a, b) => b.violation_count - a.violation_count)[0];
  const topC = [...known].sort((a, b) => b.complaint_count - a.complaint_count)[0];

  // 3. ZIP codes ranked by violations per 1,000 homes (top 12, plus the picked ZIP).
  const vField = recent ? "violation_count_3y" : "violation_count";
  const ranked = zips.rows.filter((r) => Number(r.unit_count) >= MIN_HOMES)
    .map((r) => ({ label: r.zip, zip: r.zip, rate: (1000 * Number(r[vField])) / Number(r.unit_count), picked: r.zip === zip }))
    .sort((a, b) => b.rate - a.rate);
  const shown = ranked.slice(0, 12);
  const pickedRow = ranked.find((r) => r.picked);
  if (pickedRow && !shown.includes(pickedRow)) shown.push(pickedRow);
  const cityRate = zips.rows.length ? (1000 * zips.rows.reduce((s, r) => s + Number(r[vField]), 0)) / zips.rows.reduce((s, r) => s + Number(r.unit_count), 0) : null;
  const top = ranked[0];
  const rankOf = pickedRow ? ranked.indexOf(pickedRow) + 1 : null;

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
    <PageShell current="housing" filtersBar={filtersBar}>
      <header>
        <div className="rh-kicker">Housing problems · {zip ? `ZIP ${zip}` : "All of Seattle"}</div>
        <h1>Housing problems at rentals</h1>
        <p className="rh-lead">See how housing problems change over time, and where they happen most.</p>
      </header>
      <FriendlyError errors={[byYear.error, types.error, zips.error]} />

      <section className="rh-card">
        <h3>Are housing problems getting better or worse?</h3>
        <p className="rh-answer">
          {vChange && cChange ? <>Last 3 years vs. the 3 before, {where}: <b style={{ color: C.violation }}>violations {vChange}</b>,{" "}
            <b style={{ color: C.complaintText }}>complaints {cChange}</b>.</> : "Loading…"}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 24 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: C.violation, fontSize: 14 }}>Violations each year, since 2018</div>
            <Chart rows={yr} spec={lineSpec({ x: "opened_in", xType: "ordinal", y: "violation_count", color: C.violation, title: "Violations", tooltipX: "Year" })} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: C.complaintText, fontSize: 14 }}>Complaints each year, since 2018</div>
            <Chart rows={yr} spec={lineSpec({ x: "opened_in", xType: "ordinal", y: "complaint_count", color: C.complaint, title: "Complaints", tooltipX: "Year" })} />
          </div>
        </div>
      </section>

      <section className="rh-card">
        <h3>What problems are most common?</h3>
        <p className="rh-answer">
          {topV && topC ? (topV.problem === topC.problem
            ? <><b>{topV.problem}</b> is the most common problem {where}. {when}.</>
            : <>Most violations: <b style={{ color: C.violation }}>{topV.problem}</b>. Most complaints: <b style={{ color: C.complaintText }}>{topC.problem}</b>.</>)
            : "Loading…"}
        </p>
        <Chart rows={typeRows} spec={problemSpec()} />
      </section>

      <section className="rh-card">
        <h3>Which ZIP codes have the most violations?</h3>
        <p className="rh-answer">
          {top && cityRate ? (zip && pickedRow
            ? <>{zip} ranks {rankOf} of {ranked.length}: {per1000(pickedRow.rate, 1000)} violations per 1,000 homes, {vsAverage(pickedRow.rate, cityRate)}.</>
            : <><b>{top.zip}</b> has the most: {per1000(top.rate, 1000)} per 1,000 homes, {vsAverage(top.rate, cityRate)}.</>)
            : "Loading…"}
        </p>
        <Chart rows={shown} spec={barSpec({ value: "rate", color: C.violation, title: "Violations per 1,000 homes", format: ",.1f", avg: cityRate, height: 26 * shown.length + 20, labelWidth: 80 })} />
        <p className="rh-note">Violations per 1,000 rental homes. {when}.{zip && !pickedRow ? ` ${zip} has too few rental homes to rank.` : ""}</p>
      </section>

      <section className="rh-card rh-about">
        <h3>About this data</h3>
        <ul>
          <li>Counts are complaints and violations at registered rental buildings, matched by address or the same map point. Each record counts once.</li>
          <li><b>The charts start in 2018.</b> The city only began recording landlord-tenant complaints in 2016–2017, so complaints before that aren't comparable.</li>
          <li><b>Over time</b> uses the year a record was opened. {dates ? `${new Date(dates.built_on).getUTCFullYear()} runs through ${fmtDay(dates.housing_newest_record)}.` : ""} Older years only include buildings that are rentals today.</li>
          <li><b>Problem types</b> are guessed from keywords and are approximate. A record mentioning several problems gets one type.</li>
          <li><b>ZIP codes</b> with fewer than {fmt(MIN_HOMES)} rental homes aren't ranked; a few records would put them on top. The line shows Seattle as a whole.</li>
          <li>Source: Seattle Open Data (Code Complaints and Violations; Rental Property Registration).</li>
        </ul>
      </section>
    </PageShell>
  );
}
