import React from "react";
import { useQuery } from "@malloyyo/dashboard";
import {
  C, PageShell, BuildingSearch, FriendlyError, Tile, useGoTo,
  fmt, fmtDay, toDate, since3y, titleAddress, plural, inHundred, selectedZip, median, vsTypical,
} from "./shared/ui.jsx";

// Building page (queries in building.malloy). Opened from a building on the main page or the
// search box (BUILDING given in the address). Same design language as the main page: a verdict
// box on top (as on "Should I File?"), then the details.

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
                <th style={th}>Opened</th><th>What it was about (approx.)</th><th>Type</th><th>Status</th>
                <th style={th}>Last inspection</th><th>City record</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const old = cutoff && toDate(r.opened) < cutoff;
                return (
                  <tr key={r.record_id} style={old ? { color: C.sub } : undefined}>
                    <td style={{ whiteSpace: "nowrap", fontWeight: old ? 400 : 600 }}>{fmtDay(r.opened)}</td>
                    <td>{r.problem_type}{r.is_emergency ? <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: C.text, background: "#E6E9EE", borderRadius: 4, padding: "1px 6px", letterSpacing: ".04em" }}>EMERGENCY</span> : null}
                      {r.match !== "Same address" ? <div style={{ fontSize: 12, color: C.sub }}>Filed at {titleAddress(r.record_address)}, the same lot</div> : null}</td>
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
  const b = bQ.rows && bQ.rows[0];
  const regs = regsQ.rows || [];
  const recs = recQ.rows || [];
  const city = cityQ.rows && cityQ.rows[0];
  const builtOn = datesQ.rows && datesQ.rows[0] && datesQ.rows[0].built_on;
  const since = since3y(builtOn);
  const cutoff = toDate(builtOn) ? new Date(Date.UTC(toDate(builtOn).getUTCFullYear() - 3, toDate(builtOn).getUTCMonth(), toDate(builtOn).getUTCDate())) : null;
  const violations = recs.filter((r) => r.record_kind === "Violation");
  const complaints = recs.filter((r) => r.record_kind === "Complaint");
  const loading = bQ.loading || recQ.loading;
  const found = b && b.building_name;
  const units = b ? Number(b.unit_count) : 0;
  const v3 = b ? Number(b.violation_count_3y) : 0, c3 = b ? Number(b.complaint_count_3y) : 0;

  // Crime in this building's beat, next to a typical (median) land beat.
  const beats = beatsQ.rows || [];
  const beat = found ? b.beat_code : null;
  const myBeat = beats.find((r) => r.beat === beat);
  const typV = median(beats.map((r) => r.violent_per_year)), typP = median(beats.map((r) => r.property_per_year));

  const back = (
    <button className="rh-link" onClick={() => goTo("overview")} style={{ fontSize: 15 }}>
      ← Back to {zip ? `ZIP ${zip}` : "all of Seattle"}
    </button>
  );

  // The verdict box: green = nothing in 3 years, neutral = something on record, amber = not enough data.
  let verdict;
  if (!has) {
    verdict = <section className="rh-verdict none"><h2>No building picked</h2><p>Type an address in <b>Find a building</b> above, or pick one from the list on the main page.</p></section>;
  } else if (loading && !found) {
    verdict = <section className="rh-verdict"><p>Loading this building's record…</p></section>;
  } else if (!found) {
    verdict = <section className="rh-verdict none"><h2>We couldn't find this building</h2><p>It may not be a registered rental. Try <b>Find a building</b> above with part of the address.</p></section>;
  } else if (!units || !beat) {
    verdict = (
      <section className="rh-verdict none">
        <h2>Not enough data to compare this building</h2>
        <p>The city's registration lists {!units ? "no number of units" : "no map location"} for it, so we can't compare it fairly.
          Its {plural(b.violation_count, "confirmed violation")} and {plural(b.complaint_count, "complaint")} since 2003 are listed below.</p>
      </section>
    );
  } else if (v3 === 0 && c3 === 0) {
    const older = Number(b.violation_count) + Number(b.complaint_count);
    verdict = (
      <section className="rh-verdict good" aria-live="polite">
        <h2>Nothing reported since {since}</h2>
        <p>No complaints and no confirmed violations at this address in the last 3 years.{older ? ` There ${older === 1 ? "is 1 older record" : `are ${older} older records`}, listed below.` : " Nothing on record since 2003 either."}</p>
      </section>
    );
  } else {
    const share = city ? inHundred(city.buildings_with_violation_3y, city.building_count) : null;
    verdict = (
      <section className="rh-verdict" aria-live="polite">
        <h2><span style={{ color: C.violation }}>{plural(v3, "confirmed violation")}</span> and <span style={{ color: C.complaintText }}>{plural(c3, "complaint")}</span> since {since}</h2>
        <p>{v3 > 0
          ? <>A city inspector found a problem here {v3 === 1 ? "once" : `${v3} times`} in the last 3 years. Only about <b>{share} in 100</b> Seattle rental buildings had a confirmed violation in that time.</>
          : <>People reported problems, but the city hasn't confirmed a violation here in the last 3 years.</>}
          {" "}Read what each one was about below, and ask the landlord how it was fixed.</p>
      </section>
    );
  }

  const filtersBar = (
    <>
      <div style={{ paddingBottom: 6 }}>{back}</div>
      <BuildingSearch givens={givens} />
    </>
  );

  return (
    <PageShell current="building" filtersBar={filtersBar}>
      <header>
        <div className="rh-kicker">Building record{found ? ` · ZIP ${b.zip_code} · police beat ${b.beat_code || "unknown"}` : ""}</div>
        <h1>{found ? titleAddress(b.building_name) : "Building record"}</h1>
        {found ? <p className="rh-lead">{plural(units, "rental unit")} in {plural(b.rental_count, "registration")}, Seattle, WA {b.zip_code}</p> : null}
      </header>
      <FriendlyError errors={[bQ.error, recQ.error, regsQ.error]} what="Part of this building's record" />
      {verdict}

      {found ? (
        <>
          <div className="rh-tiles">
            <Tile q="Confirmed violations" color={C.violation} value={fmt(v3)} unit={`since ${since}`}
                  label={`${plural(b.violation_count, "violation")} since 2003`} compare={b.last_violation ? `Last one: ${fmtDay(b.last_violation)}` : "None on record"} />
            <Tile q="Complaints" color={C.complaintText} value={fmt(c3)} unit={`since ${since}`}
                  label={`${plural(b.complaint_count, "complaint")} since 2003`} compare={b.last_complaint ? `Last one: ${fmtDay(b.last_complaint)}` : "None on record"} />
            <Tile q="Violent crime in its police beat" color={C.violent} value={myBeat ? fmt(myBeat.violent_per_year) : "–"} unit="a year"
                  label={myBeat ? `reported in beat ${beat}` : "No beat on record"} compare={myBeat ? `${vsTypical(myBeat.violent_per_year, typV)}`.replace(/^./, (s) => s.toUpperCase()) : null} />
            <Tile q="Property crime in its police beat" color={C.propertyText} value={myBeat ? fmt(myBeat.property_per_year) : "–"} unit="a year"
                  label={myBeat ? `reported in beat ${beat}` : "No beat on record"} compare={myBeat ? `${vsTypical(myBeat.property_per_year, typP)}`.replace(/^./, (s) => s.toUpperCase()) : null} />
          </div>

          <RecordsTable title="Confirmed violations" color={C.violation} rows={violations} cutoff={cutoff}
            intro={<>Problems a city inspector checked and confirmed. {violations.length ? <>Records older than 3 years are in gray. Click a record number for the city's official page.</> : null}</>}
            empty="No confirmed housing violations at this address since 2003." />
          <RecordsTable title="Complaints" color={C.complaintText} rows={complaints} cutoff={cutoff}
            intro={<>Problems someone reported to the city. A complaint isn't checked yet; it may have been fixed or turned out to be no problem.</>}
            empty="No housing complaints at this address since 2003." />

          <section className="rh-card">
            <h3>How much crime is reported in its police beat?</h3>
            <p className="rh-answer">
              {myBeat ? <>Beat {beat}, around this building, reports about <b style={{ color: C.violent }}>{fmt(myBeat.violent_per_year)} violent</b> and{" "}
                <b style={{ color: C.propertyText }}>{fmt(myBeat.property_per_year)} property crimes</b> a year: {vsTypical(myBeat.violent_per_year, typV)} for violent crime,
                and {vsTypical(myBeat.property_per_year, typP)} for property crime.</> : "This building has no police beat on record."}
            </p>
            <p className="rh-note" style={{ marginTop: 0 }}>
              A police beat is one of 51 small areas the police count crime in; a typical beat is the middle one. Reported crimes, Dec 2023 – Nov 2026.
              Beats are larger than a block, so this describes the wider area, not this building.
            </p>
          </section>

          <section className="rh-card">
            <h3>Who registered this building as a rental?</h3>
            <p className="rh-answer">{regs.length === 1 ? "One rental registration covers this address." : `${regs.length} rental registrations share this address (condo buildings often register each unit).`} Owner names aren't shown; the city's page for each registration has the details.</p>
            <div style={{ maxHeight: regs.length > 12 ? 420 : undefined, overflow: "auto" }}>
              <table className="rh-table">
                <thead><tr><th>Registration</th><th>Address as registered</th><th className="num">Units</th><th>Registered</th><th>Expires</th></tr></thead>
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

          <section className="rh-card rh-about">
            <h3>About this record</h3>
            <ul>
              <li>Records are matched to this building by its address, or because they were filed at the same map point (usually a corner or neighboring address on the same lot). A record about one unit counts for the whole building.</li>
              <li>"What it was about" is guessed from keywords, because complaint descriptions aren't shown here: they can contain people's names. The city's record page has the official details.</li>
              <li>No landlord, owner or tenant names are included.</li>
            </ul>
            <p className="rh-note">{back}</p>
          </section>
        </>
      ) : null}
    </PageShell>
  );
}
