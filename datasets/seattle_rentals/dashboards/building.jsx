import React from "react";
import { useQuery } from "@malloyyo/dashboard";
import { SelectionPanel, zillowUrl, schoolsLine } from "./shared/selection.jsx";
import { AboutBox,
  C, PageShell, FilterBar, FriendlyError, Tile, useGoTo,
  fmt, milesText, fmtDay, toDate, rentText, titleAddress, plural, inHundred, selectedZip, vsAverage, capital,
} from "./shared/ui.jsx";

// Building page (queries in building.malloy). Opened from a building on the main page or the
// search box (BUILDING given in the address). Same design and wording rules as the main page:
// short sentences, the point first, a verdict box on top (as on "Should I File?").

const th = { whiteSpace: "nowrap" };

function RecordsTable({ title, color, rows, empty, intro, cutoff }) {
  return (
    <section className="rh-card">
      <h3 style={{ color }}>{title} <span style={{ color: C.sub, fontWeight: 400, fontSize: 15 }}>({rows.length})</span></h3>
      <p className="rh-answer">{intro}</p>
      {rows.length === 0 ? <p className="rh-note" style={{ marginTop: 0 }}>{empty}</p> : (
        <div style={{ overflowX: "auto" }}>
          <table className="rh-table">
            <thead>
              <tr>
                <th style={th}>Opened</th><th>Problem</th><th>Type</th><th>Status</th>
                <th style={th}>Last inspection</th><th>City record</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const old = cutoff && toDate(r.opened) < cutoff;
                return (
                  <tr key={r.record_id} style={old ? { color: C.sub } : undefined}>
                    <td style={{ whiteSpace: "nowrap", fontWeight: old ? 400 : 600 }}>{fmtDay(r.opened)}</td>
                    <td>{r.problem_type}{r.is_emergency ? <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: C.text, background: C.line, borderRadius: 4, padding: "1px 6px", letterSpacing: ".04em" }}>EMERGENCY</span> : null}
                      {r.match !== "Same address" ? <div style={{ fontSize: 12, color: C.sub }}>Filed at {titleAddress(r.record_address)} (same lot)</div> : null}</td>
                    <td>{r.record_type}</td>
                    <td>{r.status || "–"}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{r.last_inspection ? `${fmtDay(r.last_inspection)}${r.last_result ? ` · ${r.last_result}` : ""}` : "–"}</td>
                    <td><a className="rh-ext" href={r.record_url} target="_blank" rel="noopener noreferrer">{r.record_id} ↗</a></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function Dashboard({ givens }) {
  const goTo = useGoTo();
  const zip = selectedZip(givens);
  const has = !!(givens && givens.BUILDING);
  const bQ = useQuery({ query: "building", givens });
  const regsQ = useQuery({ query: "building_registrations", givens });
  const recQ = useQuery({ query: "building_records", givens });
  const beatsQ = useQuery({ query: "beat_crime_all" });
  const cityQ = useQuery({ query: "city_buildings" });
  const datesQ = useQuery({ query: "building_dates" });
  const rentsQ = useQuery({ query: "building_rents" });
  const rentInfoQ = useQuery({ query: "building_rent_info" });
  const b = bQ.rows && bQ.rows[0];
  const regs = regsQ.rows || [];
  const recs = recQ.rows || [];
  const city = cityQ.rows && cityQ.rows[0];
  const builtOn = datesQ.rows && datesQ.rows[0] && datesQ.rows[0].built_on;
  const cutoff = toDate(builtOn) ? new Date(Date.UTC(toDate(builtOn).getUTCFullYear() - 3, toDate(builtOn).getUTCMonth(), toDate(builtOn).getUTCDate())) : null;
  const violations = recs.filter((r) => r.record_kind === "Violation");
  const complaints = recs.filter((r) => r.record_kind === "Complaint");
  // "Mostly Mold, leaks & moisture." for this building's records (types are keyword guesses).
  const mostly = (rs) => {
    const n = new Map();
    for (const r of rs) if (r.problem_type && r.problem_type !== "Other / not described") n.set(r.problem_type, (n.get(r.problem_type) || 0) + 1);
    const top = [...n.entries()].sort((a, b) => b[1] - a[1])[0];
    return top ? `Most common: ${top[0]} (${top[1]} of ${rs.length}).` : "";
  };
  const loading = bQ.loading || recQ.loading;
  const found = b && b.building_name;
  const units = b ? Number(b.unit_count) : 0;
  const v3 = b ? Number(b.violation_count_3y) : 0, c3 = b ? Number(b.complaint_count_3y) : 0;

  // Crime in the police area (beat) this building is in, next to the Seattle average (51 land beats).
  const beats = beatsQ.rows || [];
  const beat = found ? b.beat_code : null;
  const myBeat = beats.find((r) => r.beat === beat);
  const avgV = beats.length ? Number(beats[0].seattle_avg_violent) : null, avgP = beats.length ? Number(beats[0].seattle_avg_property) : null; // area_crime

  const back = (
    <button className="rh-link" onClick={() => goTo("overview")} style={{ fontSize: 15 }}>
      ← Back to {zip ? zip : "all of Seattle"}
    </button>
  );

  // The verdict box: green = nothing in 3 years, neutral = something on record, gold = not enough data.
  let verdict;
  if (!has) {
    verdict = <section className="rh-verdict none"><h2>No property picked</h2><p>Search an address above, or pick a property on the main page.</p></section>;
  } else if (loading && !found) {
    verdict = <section className="rh-verdict"><p>Loading…</p></section>;
  } else if (!found) {
    verdict = <section className="rh-verdict none"><h2>Property not found</h2><p>It may not be a registered rental. Try searching part of the address.</p></section>;
  } else if (!units || !beat) {
    verdict = (
      <section className="rh-verdict none">
        <h2>Not enough data</h2>
        <p>The city lists no {!units ? "number of homes" : "location"} for this property, so we can't compare it.</p>
      </section>
    );
  } else if (v3 === 0 && c3 === 0) {
    const older = Number(b.violation_count) + Number(b.complaint_count);
    verdict = (
      <section className="rh-verdict good" aria-live="polite">
        <h2>Nothing reported in the last 3 years</h2>
        <p>{older ? `No complaints or violations since then. ${older === 1 ? "1 older record is" : `${older} older records are`} below.` : "No complaints or violations on record since 2003."}</p>
      </section>
    );
  } else {
    const share = city ? inHundred(city.buildings_with_violation_3y, city.building_count) : null;
    verdict = (
      <section className="rh-verdict" aria-live="polite">
        <h2>{v3 > 0 ? <>The city found <span style={{ color: C.violation }}>violations</span> here in the last 3 years</> : <>Complaints, but <span style={{ color: C.violation }}>no violations</span>, in the last 3 years</>}</h2>
        <p>{v3 > 0 ? <>Only {share} in 100 Seattle rental properties had a violation.</> : <>The city hasn't found a violation here.</>}</p>
      </section>
    );
  }

  const zipRent = b ? (rentsQ.rows || []).find((r) => r.zip === b.zip_code) : null;
  // "What's nearby": schools in the property's ZIP code, and the nearest supermarket (worked out in the data build).
  const schoolsQ = useQuery({ query: "nearby_schools" });
  const nearby = b
    ? <>
        {(schoolsQ.rows || []).length ? <div><b>Schools in {b.zip_code}:</b> {schoolsLine(schoolsQ.rows, b.zip_code)}. <span style={{ color: C.sub }}>Public and private, from the City of Seattle.</span></div> : null}
        {b.supermarket_miles != null ? <div><b>Nearest supermarket:</b> {milesText(b.supermarket_miles)}.</div> : null}
      </>
    : null;
  const rentInfo = rentInfoQ.rows && rentInfoQ.rows[0];
  const filtersBar = <FilterBar givens={givens} extra={<div style={{ alignSelf: "center" }}>{back}</div>} />;

  return (
    <PageShell current="building" filtersBar={filtersBar}
               panel={<SelectionPanel givens={givens} fallbackZip={b ? b.zip_code : null} />}>
      <header>
        <h1>{found ? titleAddress(b.building_name) : "Property record"}</h1>
        {found ? <p className="rh-lead">{plural(units, "rental home")} · Seattle, WA {b.zip_code}</p> : null}
      </header>
      <FriendlyError errors={[bQ.error, recQ.error, regsQ.error]} what="Part of this record" />
      {verdict}

      {found ? (
        <>
          <div className="rh-tiles">
            <Tile q="Violations" color={C.violation} value={fmt(v3)} unit="in 3 years"
                  line={`${fmt(b.violation_count)} since 2003.`} line2={mostly(violations)} />
            <Tile q="Complaints" color={C.complaintText} value={fmt(c3)} unit="in 3 years"
                  line={`${fmt(b.complaint_count)} since 2003.`} line2={mostly(complaints)} />
            <Tile q={`Typical rent in ${b.zip_code}`} color={C.rentDark}
                  value={zipRent ? rentText(zipRent) : "–"} unit="a month"
                  line={rentInfo ? `Seattle: $${fmt(rentInfo.seattle_median_rent)}. Per ZIP code, not this property.` : "Per ZIP code, not this property."} />
            <Tile q="Crime nearby" color={C.violent} value={myBeat ? fmt(myBeat.violent_per_year) : "–"} unit="violent a year"
                  line={myBeat ? `${capital(vsAverage(myBeat.violent_per_year, avgV))}.` : "No data."}
                  line2={myBeat ? `Plus ${fmt(myBeat.property_per_year)} property crimes a year (${vsAverage(myBeat.property_per_year, avgP)}).` : ""} />
          </div>

          <section className="rh-card" id="nearby">
            <h3>What's nearby</h3>
            <div className="rh-nearby">
              {nearby}
              <a className="rh-zillow" href={zillowUrl(b.zip_code)} target="_blank" rel="noopener noreferrer">See rentals in {b.zip_code} on Zillow ↗</a>
            </div>
          </section>

          <RecordsTable title="Violations" color={C.violation} rows={violations} cutoff={cutoff}
            intro="Problems a city inspector found. Gray rows are older than 3 years."
            empty="No violations since 2003." />
          <RecordsTable title="Complaints" color={C.complaintText} rows={complaints} cutoff={cutoff}
            intro="Problems someone reported. Not checked yet."
            empty="No complaints since 2003." />

          <section className="rh-card">
            <h3>City rental records</h3>
            <p className="rh-answer">{regs.length === 1 ? "1 record for this address. Click it for the city's page." : `${regs.length} records for this address. Click one for the city's page.`}</p>
            <div style={{ maxHeight: regs.length > 12 ? 420 : undefined, overflow: "auto" }}>
              <table className="rh-table">
                <thead><tr><th>City record</th><th>Address</th><th className="num">Homes</th><th>Since</th><th>Expires</th></tr></thead>
                <tbody>
                  {regs.map((r) => (
                    <tr key={r.permit_id}>
                      <td><a className="rh-ext" href={r.record_url} target="_blank" rel="noopener noreferrer">{r.permit_id} ↗</a></td>
                      <td>{r.address}</td>
                      <td className="num">{fmt(r.units)}</td>
                      <td>{fmtDay(r.registered_date)}</td>
                      <td>{fmtDay(r.expires_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <AboutBox title="About this record" summary="These are the city's official records for this address. Complaints are reports the city hasn't checked; violations are problems a city inspector found. Crime is counted by police area."
            footer={<p className="rh-note">{back}</p>}
            groups={[
              { title: "Properties & housing problems", items: [
                <>Records match this address, or were filed at the same map point (a corner or neighboring address on the same lot). A record about one unit counts for the whole property.</>,
                <>"Problem" is guessed from keywords. Complaint texts aren't shown because they can contain names. The city's record page has the details.</>,
                <>No landlord, owner or tenant names are shown.</>
              ] },
              { title: "Rent", items: [
                <>"Typical rent" is the median gross rent in this ZIP code from the Census Bureau's American Community Survey{rentInfo ? `, ${rentInfo.rent_years}` : ""} (5-year estimates), including utilities. It covers all renters, so new leases usually cost more. It isn't this property's rent.</>
              ] },
              { title: "Crime", items: [
                <>"Nearby" crime is the police department's area (beat) this property is in. The Seattle average is the average of the city's 51 land beats. Crimes are reported crimes, Dec 2023 – Nov 2026.</>
              ] },
              { title: "Nearby", items: [
                <>Schools are from the City of Seattle's map data: Seattle Public Schools buildings in use, public charter schools (counted as public) and private schools. Counts and locations only, with no names or ratings. A school counts for the ZIP code it sits in.</>,
                <>Supermarket distance is the straight-line distance to the nearest supermarket on OpenStreetMap (shop=supermarket, stores just outside the city included), so the walk or drive is longer. For a ZIP code it is the middle value across its rental properties, shown for ZIP codes with 10 or more. Map data © OpenStreetMap contributors.</>
              ] },
              { title: "Sources", items: [
                <>Sources: Seattle Open Data (Rental Property Registration; Code Complaints and Violations; SPD Crime Data), City of Seattle GIS (police areas, schools), King County GIS, the U.S. Census Bureau, and OpenStreetMap.</>
              ] }
            ]} />
        </>
      ) : null}
    </PageShell>
  );
}
