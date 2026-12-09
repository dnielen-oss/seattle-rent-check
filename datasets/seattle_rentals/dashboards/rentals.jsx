import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { C, PageShell, ZipFilter, BuildingSearch, Switch, FriendlyError, fmt, rounded, selectedZip } from "./shared/ui.jsx";
import { useRows, Chart, barSpec } from "./shared/charts.jsx";

// Explore: Rentals (queries in rentals.malloy). Same design and wording rules as the main page
// (DECISIONS.md #21). Counts with no crime or housing meaning are neutral gray (#17).

const pctOf = (part, whole) => (whole ? Math.round((100 * part) / whole) : 0);

export default function Dashboard({ givens }) {
  const zip = selectedZip(givens);
  const [years, setYears] = useUrlState("years", "3");
  const recent = years === "3";
  const sizes = useRows("rentals_by_size", givens);
  const byZip = useRows("rentals_by_zip");
  const where = zip ? `in ${zip}` : "in Seattle";
  const when = recent ? "in the last 3 years" : "since 2003";

  // 1. Building sizes.
  const rows = sizes.rows.map((r) => ({ ...r, buildings: Number(r.buildings), homes_total: Number(r.homes_total),
    with_v: Number(recent ? r.with_violation_3y : r.with_violation_all) }));
  const totalB = rows.reduce((s, r) => s + r.buildings, 0), totalH = rows.reduce((s, r) => s + r.homes_total, 0);
  const sizeRows = rows.map((r) => ({ label: r.size, buildings: r.buildings, homes: r.homes_total, picked: false }));
  const mostB = [...rows].sort((a, b) => b.buildings - a.buildings)[0];
  const mostH = [...rows].sort((a, b) => b.homes_total - a.homes_total)[0];

  // 2. Where: ZIP codes by rental homes (top 12, plus the picked ZIP).
  const zr = byZip.rows.map((r) => ({ label: r.zip, homes: Number(r.unit_count), buildings: Number(r.building_count), picked: r.zip === zip }));
  const shownZ = zr.slice(0, 12);
  const pickedZ = zr.find((r) => r.picked);
  if (pickedZ && !shownZ.includes(pickedZ)) shownZ.push(pickedZ);
  const allHomes = zr.reduce((s, r) => s + r.homes, 0);

  // 3. Buildings with a violation, by size ("X in 100").
  const vRows = rows.map((r) => ({ label: r.size, rate: r.buildings ? (100 * r.with_v) / r.buildings : 0, picked: false }));
  const small = vRows[0], big = vRows[vRows.length - 1];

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
      <FriendlyError errors={[sizes.error, byZip.error]} />

      <section className="rh-card">
        <h3>What kinds of rental buildings are there?</h3>
        <p className="rh-answer">
          {mostB && mostH ? <>Most rental buildings {where} have <b>{mostB.size.replace(" homes", "").replace(" home", "")} {mostB.size.endsWith("1 home") ? "home" : "homes"}</b> ({pctOf(mostB.buildings, totalB)}%).
            {" "}But most homes are in buildings with <b>{mostH.size}</b> ({pctOf(mostH.homes_total, totalH)}%).</> : "Loading…"}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 24 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Buildings, by size</div>
            <Chart rows={sizeRows} spec={barSpec({ value: "buildings", color: C.neutral, title: "Buildings", height: 170, labelWidth: 110 })} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Homes, by building size</div>
            <Chart rows={sizeRows} spec={barSpec({ value: "homes", color: C.neutral, title: "Homes", height: 170, labelWidth: 110 })} />
          </div>
        </div>
      </section>

      <section className="rh-card">
        <h3>Where are the rentals?</h3>
        <p className="rh-answer">
          {zr.length ? (zip && pickedZ
            ? <>{zip} has {rounded(pickedZ.homes)} rental homes, {pctOf(pickedZ.homes, allHomes)}% of Seattle's.</>
            : <><b>{zr[0].label}</b> has the most rental homes: about {rounded(zr[0].homes)}.</>)
            : "Loading…"}
        </p>
        <Chart rows={shownZ} spec={barSpec({ value: "homes", color: C.neutral, title: "Rental homes", height: 26 * shownZ.length + 20, labelWidth: 80 })} />
        <p className="rh-note">Rental homes in each ZIP code. Top 12{zip ? `, plus ${zip} in amber` : ""}.</p>
      </section>

      <section className="rh-card">
        <h3>How many buildings had a violation?</h3>
        <p className="rh-answer">
          {small && big ? <>Bigger buildings had more: <b style={{ color: C.violation }}>{fmt(big.rate)} in 100</b> with 50+ homes, <b style={{ color: C.violation }}>{small.rate < 1 ? "under 1" : fmt(small.rate)} in 100</b> for houses.</>: "Loading…"}
        </p>
        <Chart rows={vRows} spec={barSpec({ value: "rate", color: C.violation, title: "Buildings with a violation, in 100", format: ",.1f", height: 170, labelWidth: 110 })} />
        <p className="rh-note">Out of 100 buildings of each size. {recent ? "Last 3 years" : "Since 2003"}.</p>
      </section>

      <section className="rh-card rh-about">
        <h3>About this data</h3>
        <ul>
          <li><b>Rental buildings</b> are all buildings registered as rentals with the City of Seattle. A building is every registration at one address; condo towers register each unit separately. "Homes" are rental units.</li>
          <li><b>Building size</b> is the number of rental homes registered at the address. Buildings that list no homes are left out.</li>
          <li><b>Bigger buildings have more homes</b>, so more chances for a violation. Per home, they aren't necessarily worse.</li>
          <li>About 3% of ZIP codes were missing in the city's data and were filled in from nearby rentals.</li>
          <li>Source: Seattle Open Data (Rental Property Registration; Code Complaints and Violations).</li>
        </ul>
      </section>
    </PageShell>
  );
}
