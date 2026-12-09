import React from "react";
import { useQuery } from "@malloyyo/dashboard";

// Building detail page (queries in building.malloy). Opened by clicking a building on the main
// page; the BUILDING given comes from the address bar (building.html?$BUILDING=…).

const COLORS = { violent: "#b42318", property: "#1f4fa3", complaint: "#c2410c", violation: "#6d28d9" };
const card = { background: "var(--dash-panel-bg)", border: "1px solid var(--dash-border)", borderRadius: "var(--dash-radius)", padding: 16, minWidth: 0 };
const muted = { color: "var(--dash-muted)", fontSize: 13, lineHeight: 1.45 };
const h2 = { margin: "0 0 4px", fontSize: 16 };
const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? "–" : Math.round(Number(n)).toLocaleString("en-US"));
const fmt1 = (n) => (n == null || Number.isNaN(Number(n)) ? "–" : Number(n).toFixed(1));
function toDate(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v;
  return new Date(String(v).slice(0, 10) + "T00:00:00Z");
}
const fmtDay = (v) => (toDate(v) ? toDate(v).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "–");

function Tile({ label, value, sub, color }) {
  return (
    <div style={{ ...card, flex: "1 1 150px", padding: "12px 14px" }}>
      <div style={{ ...muted, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 650, marginTop: 2, color: color || "inherit" }}>{value}</div>
      {sub ? <div style={{ ...muted, fontSize: 12, marginTop: 2 }}>{sub}</div> : null}
    </div>
  );
}

const th = { textAlign: "left", padding: "6px 8px", fontWeight: 600, fontSize: 12, color: "var(--dash-muted)" };
const td = { textAlign: "left", padding: "6px 8px", fontSize: 13, borderTop: "1px solid var(--dash-border)", verticalAlign: "top" };

function RecordsTable({ title, color, rows, empty, note }) {
  return (
    <section style={card}>
      <h2 style={{ ...h2, color }}>{title} <span style={{ ...muted, fontSize: 14, fontWeight: 400 }}>({rows.length})</span></h2>
      <p style={{ ...muted, margin: "0 0 8px" }}>{note}</p>
      {rows.length === 0 ? <p style={{ ...muted, margin: 0 }}>{empty}</p> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={th}>Opened</th><th style={th}>Type</th><th style={th}>Problem (approx.)</th>
                <th style={th}>Status</th><th style={th}>Last inspection</th><th style={th}>Matched by</th><th style={th}>City record</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.record_id}>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{fmtDay(r.opened)}</td>
                  <td style={td}>{r.record_type}{r.is_emergency ? <span style={{ marginLeft: 6, fontSize: 11, color: COLORS.violent, fontWeight: 600 }}>EMERGENCY</span> : null}</td>
                  <td style={td}>{r.problem_type}</td>
                  <td style={td}>{r.status || "–"}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{r.last_inspection ? `${fmtDay(r.last_inspection)}${r.last_result ? ` · ${r.last_result}` : ""}` : "–"}</td>
                  <td style={td}>{r.match === "Same address" ? "Same address" : <span title={`Recorded at ${r.record_address}, the same map point as this building`}>Same parcel ({r.record_address})</span>}</td>
                  <td style={td}><a href={r.record_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--dash-accent, #2563eb)" }}>{r.record_id} ↗</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function BeatBox({ beat }) {
  const { rows } = useQuery({ query: "beat_crime_all" });
  if (!beat) return null;
  const all = rows || [];
  const row = all.find((r) => r.beat === beat);
  const median = (f) => {
    const s = all.map((r) => Number(r[f])).sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : null;
  };
  const line = (label, f, color) => {
    const m = median(f);
    const v = row ? Number(row[f]) : null;
    return (
      <tr style={{ borderTop: "1px solid var(--dash-border)" }}>
        <td style={{ ...muted, padding: "6px 8px 6px 0" }}>{label}</td>
        <td style={{ padding: "6px 8px", fontWeight: 600, color, textAlign: "right" }}>{fmt(v)}</td>
        <td style={{ ...muted, padding: "6px 0", textAlign: "right" }}>{v != null && m ? `${fmt1(v / m)}× the median beat (${fmt(m)})` : ""}</td>
      </tr>
    );
  };
  return (
    <section style={card}>
      <h2 style={h2}>Reported Crime in Police Beat {beat}</h2>
      <p style={{ ...muted, margin: "0 0 6px" }}>
        Offenses per year in the whole beat around this building, Dec 2023–Nov 2026, counted by the beat SPD records (including offenses
        whose exact location is hidden). Reported offenses only.
      </p>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <tbody>
          {line("Violent offenses per year", "violent_per_year", COLORS.violent)}
          {line("Property offenses per year", "property_per_year", COLORS.property)}
        </tbody>
      </table>
    </section>
  );
}

export default function Dashboard({ givens }) {
  const hasBuilding = !!(givens && givens.BUILDING);
  const b = useQuery({ query: "building", givens }).rows?.[0];
  const regs = useQuery({ query: "building_registrations", givens }).rows || [];
  const recQ = useQuery({ query: "building_records", givens });
  const recs = recQ.rows || [];
  const violations = recs.filter((r) => r.record_kind === "Violation");
  const complaints = recs.filter((r) => r.record_kind === "Complaint");
  const recent = (r) => toDate(r.opened) && toDate(r.opened) > new Date(Date.now() - 3 * 365.25 * 864e5);

  const back = <a href="overview.html" style={{ color: "var(--dash-accent, #2563eb)", fontSize: 13 }}>← Back to the main page</a>;
  if (!hasBuilding) {
    return (
      <div style={{ padding: "16px 24px" }}>
        {back}
        <h1 style={{ fontSize: 22 }}>Building details</h1>
        <p style={muted}>No building selected. Pick one from the list of buildings on the main page.</p>
      </div>
    );
  }
  const units = b ? Number(b.unit_count) : null;
  return (
    <div style={{ padding: "16px 24px", display: "flex", flexDirection: "column", gap: 16, maxWidth: 1200, margin: "0 auto" }}>
      <div>{back}</div>
      <header>
        <h1 style={{ margin: 0, fontSize: 24 }}>{b ? b.building_name : "…"}</h1>
        <p style={{ ...muted, fontSize: 14, margin: "4px 0 0" }}>
          {b ? <>Seattle, WA {b.zip_code} · police beat {b.beat_code || "–"} · {fmt(b.rental_count)} rental registration{Number(b.rental_count) === 1 ? "" : "s"} at this address</> : "Loading…"}
        </p>
      </header>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <Tile label="Rental units" value={b ? fmt(units) : "…"} sub={b ? `${fmt(b.rental_count)} registration${Number(b.rental_count) === 1 ? "" : "s"}` : null} />
        <Tile label="Confirmed violations" value={b ? fmt(b.violation_count) : "…"} color={COLORS.violation}
              sub={b ? `${fmt(b.violation_count_3y)} in the last 3 years · last ${fmtDay(b.last_violation)}` : null} />
        <Tile label="Complaints" value={b ? fmt(b.complaint_count) : "…"} color={COLORS.complaint}
              sub={b ? `${fmt(b.complaint_count_3y)} in the last 3 years · last ${fmtDay(b.last_complaint)}` : null} />
        <Tile label="Violations per 10 units" value={b && units ? fmt1((Number(b.violation_count) * 10) / units) : "…"} color={COLORS.violation}
              sub={b && units ? `last 3 years: ${fmt1((Number(b.violation_count_3y) * 10) / units)}` : null} />
      </div>
      <RecordsTable
        title="Confirmed Violations" color={COLORS.violation} rows={violations}
        empty="No confirmed housing violations on record at this address since 2003."
        note={`The city's own findings: Notices of Violation, Citations and Unfit Building orders. ${violations.filter(recent).length} of them in the last 3 years. Click a record number for the city's official page.`}
      />
      <RecordsTable
        title="Complaints" color={COLORS.complaint} rows={complaints}
        empty="No housing complaints on record at this address since 2003."
        note={`Requests someone filed with the city: an allegation or a question, not a finding. ${complaints.filter(recent).length} of them in the last 3 years.`}
      />
      <BeatBox beat={b && b.beat_code} />
      <section style={card}>
        <h2 style={h2}>Rental Registrations at This Address <span style={{ ...muted, fontSize: 14, fontWeight: 400 }}>({regs.length})</span></h2>
        <div style={{ maxHeight: 260, overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={th}>Registration</th><th style={th}>Address as registered</th><th style={th}>Units</th><th style={th}>Registered</th><th style={th}>Expires</th></tr></thead>
            <tbody>
              {regs.map((r) => (
                <tr key={r.permit_id}>
                  <td style={td}><a href={r.record_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--dash-accent, #2563eb)" }}>{r.permit_id} ↗</a></td>
                  <td style={td}>{r.address}</td>
                  <td style={td}>{fmt(r.units)}</td>
                  <td style={td}>{fmtDay(r.registered_date)}</td>
                  <td style={td}>{fmtDay(r.expires_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p style={{ ...muted, fontSize: 12 }}>
        Records are matched to this building by address, or by being recorded at the same map point (usually a corner or neighboring
        address of the same lot). A record about one unit counts for the whole building. Problem types are guessed from keywords and are
        approximate; complaint descriptions aren't shown because they can contain names. The city's record pages have the official details.
      </p>
    </div>
  );
}
